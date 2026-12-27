import axios from 'axios';
import type { LLMProviderName } from '../config.js';
import { logger } from '../logger.js';
import type { ValidatedQueryPlan } from '../pipeline/validator.js';
import { toSerializableQueryPlan } from '../pipeline/validator.js';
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

function parseJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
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
    const userPrompt = previousPlan
      ? [
          `User question: ${question}`,
          '',
          'Previous validated query plan (modify ONLY if the user question is a follow-up; ignore it for a new unrelated question):',
          JSON.stringify(toSerializableQueryPlan(previousPlan))
        ].join('\n')
      : question;
    const request = config.buildRequest(this.systemPrompt, userPrompt, this.model, this.apiKey);
    const startedAt = Date.now();

    logger.debug('Calling LLM provider', {
      provider: this.name,
      model: this.model,
      hasPreviousPlan: Boolean(previousPlan)
    });

    const postWithHardTimeout = async (body: Record<string, unknown>) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        return await axios.post(request.url, body, {
          headers: request.headers,
          timeout: 30000,
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let response;
      try {
        response = await postWithHardTimeout(request.body);
      } catch (err) {
        if (
          this.providerKey === 'openrouter' &&
          axios.isAxiosError(err) &&
          err.response?.status === 400 &&
          'response_format' in request.body
        ) {
          logger.warn('OpenRouter rejected response_format, retrying without it', {
            provider: this.name,
            model: this.model
          });
          const fallbackBody = { ...request.body };
          delete fallbackBody.response_format;
          response = await postWithHardTimeout(fallbackBody);
        } else {
          throw err;
        }
      }

      const content = config.extractContent(response.data);
      if (!content) {
        logger.warn('LLM provider returned empty content', {
          provider: this.name,
          model: this.model,
          durationMs: Date.now() - startedAt
        });
        return {
          status: 'rejected',
          reason: 'provider_error',
          provider: this.name,
          message: 'The language model returned an empty response. Please try rephrasing your question.'
        };
      }

      const jsonPlan = parseJsonObject(content);
      logger.info('LLM query plan generated', {
        provider: this.name,
        model: this.model,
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

      return {
        status: 'ok',
        provider: this.name,
        plan: jsonPlan
      };
    } catch (err) {
      if (axios.isAxiosError(err)) {
        logger.error('LLM provider request failed', {
          provider: this.name,
          model: this.model,
          statusCode: err.response?.status,
          code: err.code,
          durationMs: Date.now() - startedAt
        });
      } else {
        logger.error('LLM provider returned invalid JSON plan', {
          provider: this.name,
          model: this.model,
          error: err instanceof Error ? err.message : 'Unknown error',
          durationMs: Date.now() - startedAt
        });
      }
      return {
        status: 'rejected',
        reason: 'provider_error',
        provider: this.name,
        message: 'Unable to generate a validated query plan from the configured LLM provider right now.'
      };
    }
  }
}
