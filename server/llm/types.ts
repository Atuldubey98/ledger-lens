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
  generateQueryPlan(question: string): Promise<LLMPlanResult>;
}
