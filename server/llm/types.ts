import type { ValidatedQueryPlan } from '../pipeline/validator.js';

export interface LLMPlanSuccess {
  status: 'ok';
  plan: unknown;
  provider: string;
}

export interface LLMPlanRejection {
  status: 'rejected';
  reason: 'off_topic' | 'unsafe' | 'provider_error';
  message: string;
  provider: string;
}

export type LLMPlanResult = LLMPlanSuccess | LLMPlanRejection;

export interface LLMProvider {
  readonly name: string;
  generateQueryPlan(
    question: string,
    previousPlan?: ValidatedQueryPlan
  ): Promise<LLMPlanResult>;
}
