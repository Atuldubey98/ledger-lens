import axios, { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AxiosLLMProvider } from '../../server/llm/axiosProvider.js';
import { executeQueryPipeline } from '../../server/pipeline/executePipeline.js';
import type Database from 'better-sqlite3';

function makeOpenRouterResponse(data: unknown): AxiosResponse {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config: {} as AxiosResponse['config']
  };
}

function makeAxiosHttpError(status: number, code = 'ERR_BAD_REQUEST'): AxiosError {
  return new AxiosError(
    `Request failed with status code ${status}`,
    code,
    undefined,
    undefined,
    {
      data: { error: { message: `HTTP ${status}` } },
      status,
      statusText: String(status),
      headers: {},
      config: {} as AxiosResponse['config']
    }
  );
}

const VALID_PLAN = {
  intent: 'monthly_onboarding_by_segment',
  table: 'onboarding_applications',
  joins: [],
  columns: [],
  metrics: [
    {
      agg: 'COUNT',
      table: 'onboarding_applications',
      column: 'id',
      alias: 'application_count'
    }
  ],
  groupBy: [
    {
      table: 'onboarding_applications',
      column: 'submitted_at',
      alias: 'month',
      bucket: 'month'
    },
    {
      table: 'onboarding_applications',
      column: 'segment',
      alias: 'segment'
    }
  ],
  filters: [],
  orderBy: [{ field: 'month', direction: 'ASC' }],
  limit: 60,
  visualizationType: 'line',
  pivot: true
};

describe('AxiosLLMProvider (OpenRouter resilience)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends reasoning disabled and max_tokens for OpenRouter and strips think blocks', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce(
      makeOpenRouterResponse({
        model: 'nvidia/nemotron-3.5-lightning:free',
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: `<think>planning...</think>\n${JSON.stringify(VALID_PLAN)}`
            }
          }
        ]
      })
    );

    const provider = new AxiosLLMProvider('openrouter', 'test-key', 'openrouter/free');
    const result = await provider.generateQueryPlan('Show monthly onboarding by segment');

    expect(result.status).toBe('ok');
    expect(postSpy).toHaveBeenCalledTimes(1);
    const body = postSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(body.reasoning).toEqual({ enabled: false });
    expect(body.max_tokens).toBe(1500);
  });

  it('retries without reasoning and response_format when OpenRouter returns 400', async () => {
    const postSpy = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(makeAxiosHttpError(400))
      .mockRejectedValueOnce(makeAxiosHttpError(400))
      .mockResolvedValueOnce(
        makeOpenRouterResponse({
          model: 'test/free-model',
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(VALID_PLAN) } }]
        })
      );

    const provider = new AxiosLLMProvider('openrouter', 'test-key', 'openrouter/free');
    const result = await provider.generateQueryPlan('Show monthly onboarding by segment');

    expect(result.status).toBe('ok');
    expect(postSpy).toHaveBeenCalledTimes(3);
    expect((postSpy.mock.calls[1][1] as Record<string, unknown>).reasoning).toBeUndefined();
    expect((postSpy.mock.calls[2][1] as Record<string, unknown>).response_format).toBeUndefined();
  });

  it('retries on HTTP 200 error payload, empty content, and transient 503', async () => {
    const postSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValueOnce(makeOpenRouterResponse({ error: { message: 'Overloaded' } }))
      .mockResolvedValueOnce(
        makeOpenRouterResponse({
          model: 'slow/reasoning:free',
          choices: [{ finish_reason: 'length', message: { content: '' } }]
        })
      )
      .mockResolvedValueOnce(
        makeOpenRouterResponse({
          model: 'fast/model:free',
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(VALID_PLAN) } }]
        })
      );

    const provider = new AxiosLLMProvider('openrouter', 'test-key', 'openrouter/free');
    const result = await provider.generateQueryPlan('Show monthly onboarding by segment');

    expect(result.status).toBe('ok');
    expect(postSpy).toHaveBeenCalledTimes(3);
  });

  it('retries once with validation feedback when the model omits a required join', async () => {
    const missingJoinPlan = {
      intent: 'top_customers_by_transaction_value',
      table: 'customers',
      joins: [],
      columns: [],
      metrics: [
        {
          agg: 'SUM',
          table: 'transactions',
          column: 'amount',
          alias: 'total_value'
        }
      ],
      groupBy: [
        {
          table: 'customers',
          column: 'name',
          alias: 'customer_name'
        }
      ],
      orderBy: [{ field: 'total_value', direction: 'DESC' }],
      limit: 5,
      visualizationType: 'table',
      pivot: false
    };

    const correctedPlan = {
      ...missingJoinPlan,
      joins: [{ table: 'transactions', type: 'LEFT' }]
    };

    const postSpy = vi
      .spyOn(axios, 'post')
      .mockResolvedValueOnce(
        makeOpenRouterResponse({
          model: 'nvidia/nemotron-3.5-lightning:free',
          choices: [
            { finish_reason: 'stop', message: { content: JSON.stringify(missingJoinPlan) } }
          ]
        })
      )
      .mockResolvedValueOnce(
        makeOpenRouterResponse({
          model: 'nvidia/nemotron-3.5-lightning:free',
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(correctedPlan) } }]
        })
      );

    const provider = new AxiosLLMProvider('openrouter', 'test-key', 'openrouter/free');
    const result = await provider.generateQueryPlan('Top 5 customers by transaction value');

    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect((result.plan as { joins: unknown[] }).joins).toEqual([
        { table: 'transactions', type: 'LEFT' }
      ]);
    }
    expect(postSpy).toHaveBeenCalledTimes(2);
    const secondPrompt = (
      postSpy.mock.calls[1][1] as { messages: Array<{ role: string; content: string }> }
    ).messages[1].content;
    expect(secondPrompt).toContain('UNJOINED_TABLE');
  });

  it('does not retry when the model explicitly rejects an off-topic question', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce(
      makeOpenRouterResponse({
        model: 'fast/model:free',
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                rejected: true,
                reason: 'off_topic',
                message: 'Outside banking scope.'
              })
            }
          }
        ]
      })
    );

    const provider = new AxiosLLMProvider('openrouter', 'test-key', 'openrouter/free');
    const result = await provider.generateQueryPlan('What is the weather in Paris?');

    expect(result.status).toBe('rejected');
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it('returns a clean rejected response when SQLite execution throws', async () => {
    const failingDb = {
      prepare: () => {
        throw new Error('SQLITE_ERROR: simulated failure');
      }
    } as unknown as Database.Database;

    const response = await executeQueryPipeline(
      'Show monthly onboarding by segment',
      {
        name: 'test-provider',
        async generateQueryPlan() {
          return { status: 'ok', provider: 'test-provider', plan: VALID_PLAN };
        }
      },
      failingDb
    );

    expect(response.status).toBe('rejected');
    expect(response.rejectionReason).toBe('query_execution_failed');
  });
});
