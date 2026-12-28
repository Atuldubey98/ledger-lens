import axios from 'axios';
import type { LLMProviderName } from '../config.js';
import { logger } from '../logger.js';
import {
  QueryValidationError,
  toSerializableQueryPlan,
  validateQueryPlan,
  type ValidatedQueryPlan
} from '../pipeline/validator.js';
import { buildSchemaSystemPrompt } from './schemaMetadata.js';
import type { LLMPlanResult, LLMProvider } from './types.js';

type RemoteProviderName = Exclude<LLMProviderName, 'mock'>;

interface ProviderEndpointConfig {
  defaultModel: string;
  buildRequest: (
    systemPrompt: string,
    question: string,
    model: string,
    apiKey: string
  ) => { url: string; headers: Record<string, string>; body: Record<string, unknown> };
  extractContent: (data: unknown) => string | null;
}

const PROVIDER_CONFIGS: Record<RemoteProviderName, ProviderEndpointConfig> = {
  openai: {
    defaultModel: 'gpt-4o-mini',
    buildRequest: (systemPrompt, question, model, apiKey) => ({
      url: 'https://api.openai.com/v1/chat/completions',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: {
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question }
        ]
      }
    }),
    extractContent: extractOpenAICompatibleContent
  },
  groq: {
    defaultModel: 'llama-3.3-70b-versatile',
    buildRequest: (systemPrompt, question, model, apiKey) => ({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: {
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question }
        ]
      }
    }),
    extractContent: extractOpenAICompatibleContent
  },
  openrouter: {
    defaultModel: 'openrouter/free',
    buildRequest: (systemPrompt, question, model, apiKey) => ({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'LedgerLens Conversational Data Analyst'
      },
      body: {
        model,
        temperature: 0,
        max_tokens: 1500,
        reasoning: { enabled: false },
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question }
        ]
      }
    }),
    extractContent: extractOpenAICompatibleContent
  },
  gemini: {
    defaultModel: 'gemini-2.0-flash',
    buildRequest: (systemPrompt, question, model, apiKey) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json'
      },
      body: {
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: question }]
          }
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json'
        }
      }
    }),
    extractContent: (data: unknown) => {
      if (!data || typeof data !== 'object') {
        return null;
      }
      const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
      const text = candidates?.[0]?.content?.parts?.[0]?.text;
      return typeof text === 'string' ? text : null;
    }
  }
};

function extractOpenAICompatibleContent(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const choices = (data as { choices?: Array<{ message?: { content?: string } }> }).choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : null;
}

const OPENROUTER_ATTEMPT_TIMEOUT_MS = 18_000;
const OPENROUTER_TOTAL_BUDGET_MS = 38_000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 30_000;
const DEFAULT_TOTAL_BUDGET_MS = 35_000;
const MIN_RETRY_REMAINING_MS = 4_000;
const RETRY_BACKOFF_MS = 250;

function extractProviderError(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const error = (data as { error?: unknown }).error;
  if (!error) {
    return null;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' && message.trim().length > 0
      ? message.trim()
      : 'Upstream provider returned an error payload.';
  }
  return 'Upstream provider returned an error payload.';
}

function extractResponseMeta(data: unknown): { model?: string; finishReason?: string } {
  if (!data || typeof data !== 'object') {
    return {};
  }
  const record = data as {
    model?: unknown;
    choices?: Array<{ finish_reason?: unknown }>;
  };
  return {
    model: typeof record.model === 'string' ? record.model : undefined,
    finishReason:
      typeof record.choices?.[0]?.finish_reason === 'string'
        ? record.choices[0].finish_reason
        : undefined
  };
}

function isRetryableAxiosError(err: unknown): boolean {
  if (!axios.isAxiosError(err)) {
    return false;
  }
  const status = err.response?.status;
  if (status === 408 || status === 429 || (status !== undefined && status >= 500)) {
    return true;
  }
  const code = err.code ?? '';
  return (
    code === 'ECONNABORTED' ||
    code === 'ETIMEDOUT' ||
    code === 'ERR_CANCELED' ||
    code === 'ECONNRESET' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN'
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) {
      throw new Error('LLM response did not contain a JSON object.');
    }
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('LLM response was not a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export class AxiosLLMProvider implements LLMProvider {
  public readonly name: string;
  private readonly providerKey: RemoteProviderName;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly systemPrompt: string;

  constructor(providerKey: RemoteProviderName, apiKey: string, model: string) {
    this.providerKey = providerKey;
    this.name = providerKey;
    this.apiKey = apiKey;
    this.model = model || PROVIDER_CONFIGS[providerKey].defaultModel;
    this.systemPrompt = buildSchemaSystemPrompt();
  }

  public async generateQueryPlan(
    question: string,
    previousPlan?: ValidatedQueryPlan
  ): Promise<LLMPlanResult> {
    const config = PROVIDER_CONFIGS[this.providerKey];
    const baseUserPrompt = previousPlan
      ? [
          `User question: ${question}`,
          '',
          'Previous validated query plan (modify ONLY if the user question is a follow-up; ignore it for a new unrelated question):',
          JSON.stringify(toSerializableQueryPlan(previousPlan))
        ].join('\n')
      : question;

    const isOpenRouter = this.providerKey === 'openrouter';
    const maxAttempts = isOpenRouter ? 3 : 2;
    const perAttemptCapMs = isOpenRouter
      ? OPENROUTER_ATTEMPT_TIMEOUT_MS
      : DEFAULT_ATTEMPT_TIMEOUT_MS;
    const totalBudgetMs = isOpenRouter ? OPENROUTER_TOTAL_BUDGET_MS : DEFAULT_TOTAL_BUDGET_MS;
    const startedAt = Date.now();
    const deadlineAt = startedAt + totalBudgetMs;

    let currentUserPrompt = baseUserPrompt;
    let lastValidationFailurePlan: Record<string, unknown> | null = null;
    let lastErrorMessage =
      'Unable to generate a validated query plan from the configured LLM provider right now.';

    logger.debug('Calling LLM provider', {
      provider: this.name,
      model: this.model,
      hasPreviousPlan: Boolean(previousPlan),
      maxAttempts
    });

    const postWithHardTimeout = async (
      url: string,
      headers: Record<string, string>,
      body: Record<string, unknown>,
      timeoutMs: number
    ) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await axios.post(url, body, {
          headers,
          timeout: timeoutMs,
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
    };

    const canRetryNow = (attempt: number): boolean =>
      attempt < maxAttempts && deadlineAt - Date.now() > MIN_RETRY_REMAINING_MS;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const remainingMs = deadlineAt - Date.now();
      if (attempt > 1 && remainingMs <= MIN_RETRY_REMAINING_MS) {
        break;
      }
      const attemptTimeoutMs = Math.max(1_000, Math.min(perAttemptCapMs, remainingMs));
      const request = config.buildRequest(
        this.systemPrompt,
        currentUserPrompt,
        this.model,
        this.apiKey
      );

      try {
        let response;
        try {
          response = await postWithHardTimeout(
            request.url,
            request.headers,
            request.body,
            attemptTimeoutMs
          );
        } catch (err) {
          if (isOpenRouter && axios.isAxiosError(err) && err.response?.status === 400) {
            const fallbackBody: Record<string, unknown> = { ...request.body };
            let strippedSomething = false;
            if ('reasoning' in fallbackBody) {
              delete fallbackBody.reasoning;
              delete fallbackBody.max_tokens;
              strippedSomething = true;
            }
            if (strippedSomething) {
              logger.warn('OpenRouter rejected reasoning config, retrying without it', {
                provider: this.name,
                model: this.model,
                attempt
              });
              try {
                const retryMs = Math.max(1_000, Math.min(perAttemptCapMs, deadlineAt - Date.now()));
                response = await postWithHardTimeout(
                  request.url,
                  request.headers,
                  fallbackBody,
                  retryMs
                );
              } catch (err2) {
                if (
                  axios.isAxiosError(err2) &&
                  err2.response?.status === 400 &&
                  'response_format' in fallbackBody
                ) {
                  logger.warn('OpenRouter rejected response_format, retrying without it', {
                    provider: this.name,
                    model: this.model,
                    attempt
                  });
                  const bareBody = { ...fallbackBody };
                  delete bareBody.response_format;
                  const retryMs2 = Math.max(
                    1_000,
                    Math.min(perAttemptCapMs, deadlineAt - Date.now())
                  );
                  response = await postWithHardTimeout(
                    request.url,
                    request.headers,
                    bareBody,
                    retryMs2
                  );
                } else {
                  throw err2;
                }
              }
            } else if ('response_format' in fallbackBody) {
              logger.warn('OpenRouter rejected response_format, retrying without it', {
                provider: this.name,
                model: this.model,
                attempt
              });
              delete fallbackBody.response_format;
              const retryMs = Math.max(1_000, Math.min(perAttemptCapMs, deadlineAt - Date.now()));
              response = await postWithHardTimeout(
                request.url,
                request.headers,
                fallbackBody,
                retryMs
              );
            } else {
              throw err;
            }
          } else {
            throw err;
          }
        }

        const meta = extractResponseMeta(response.data);
        const bodyError = extractProviderError(response.data);
        if (bodyError) {
          logger.warn('LLM provider returned error payload in 200 response', {
            provider: this.name,
            model: meta.model ?? this.model,
            attempt,
            error: bodyError,
            durationMs: Date.now() - startedAt
          });
          if (canRetryNow(attempt)) {
            await delay(RETRY_BACKOFF_MS);
            continue;
          }
          break;
        }

        const content = config.extractContent(response.data);
        if (!content || content.trim().length === 0) {
          logger.warn('LLM provider returned empty content', {
            provider: this.name,
            model: meta.model ?? this.model,
            finishReason: meta.finishReason,
            attempt,
            durationMs: Date.now() - startedAt
          });
          lastErrorMessage =
            'The language model returned an empty response. Please try rephrasing your question.';
          if (canRetryNow(attempt)) {
            await delay(RETRY_BACKOFF_MS);
            continue;
          }
          break;
        }

        let jsonPlan: Record<string, unknown>;
        try {
          jsonPlan = parseJsonObject(content);
        } catch (parseErr) {
          logger.warn('LLM provider returned invalid JSON plan', {
            provider: this.name,
            model: meta.model ?? this.model,
            finishReason: meta.finishReason,
            attempt,
            error: parseErr instanceof Error ? parseErr.message : 'Unknown JSON parse error',
            durationMs: Date.now() - startedAt
          });
          if (canRetryNow(attempt)) {
            await delay(RETRY_BACKOFF_MS);
            continue;
          }
          break;
        }

        logger.info('LLM query plan generated', {
          provider: this.name,
          model: meta.model ?? this.model,
          finishReason: meta.finishReason,
          attempt,
          durationMs: Date.now() - startedAt,
          rejected: jsonPlan.rejected === true
        });

        if (jsonPlan.rejected === true) {
          const message =
            typeof jsonPlan.message === 'string' && jsonPlan.message.trim().length > 0
              ? jsonPlan.message.trim()
              : 'That question is outside the scope of the banking analytics dataset.';
          return {
            status: 'rejected',
            reason: jsonPlan.reason === 'unsafe' ? 'unsafe' : 'off_topic',
            provider: this.name,
            message
          };
        }

        try {
          validateQueryPlan(jsonPlan);
          return {
            status: 'ok',
            provider: this.name,
            plan: jsonPlan
          };
        } catch (validationErr) {
          lastValidationFailurePlan = jsonPlan;
          if (validationErr instanceof QueryValidationError) {
            logger.warn('LLM query plan failed pre-check validation', {
              provider: this.name,
              model: meta.model ?? this.model,
              attempt,
              code: validationErr.code,
              detail: validationErr.message
            });
            if (canRetryNow(attempt)) {
              currentUserPrompt = [
                baseUserPrompt,
                '',
                `Your previous JSON plan failed validation (${validationErr.code}: ${validationErr.message}). Return ONLY a corrected valid JSON plan.`
              ].join('\n');
              continue;
            }
          }
          return {
            status: 'ok',
            provider: this.name,
            plan: jsonPlan
          };
        }
      } catch (err) {
        const retryable = isRetryableAxiosError(err);
        if (axios.isAxiosError(err)) {
          logger.error('LLM provider request failed', {
            provider: this.name,
            model: this.model,
            attempt,
            retryable,
            statusCode: err.response?.status,
            code: err.code,
            durationMs: Date.now() - startedAt
          });
        } else {
          logger.error('LLM provider unexpected error', {
            provider: this.name,
            model: this.model,
            attempt,
            error: err instanceof Error ? err.message : 'Unknown error',
            durationMs: Date.now() - startedAt
          });
        }
        if (retryable && canRetryNow(attempt)) {
          await delay(RETRY_BACKOFF_MS);
          continue;
        }
        break;
      }
    }

    if (lastValidationFailurePlan) {
      return {
        status: 'ok',
        provider: this.name,
        plan: lastValidationFailurePlan
      };
    }

    return {
      status: 'rejected',
      reason: 'provider_error',
      provider: this.name,
      message: lastErrorMessage
    };
  }
}
