import type { AppConfig } from '../config.js';
import { AxiosLLMProvider } from './axiosProvider.js';
import { MockLLMProvider } from './mockProvider.js';
import type { LLMProvider } from './types.js';

export function createLLMProvider(config: AppConfig): LLMProvider {
  if (config.llmProvider === 'mock' || !config.llmApiKey) {
    return new MockLLMProvider();
  }
  return new AxiosLLMProvider(config.llmProvider, config.llmApiKey, config.llmModel);
}
