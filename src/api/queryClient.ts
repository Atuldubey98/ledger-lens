import axios from 'axios';
import type { QueryResponse } from '../types/api';

const apiClient = axios.create({
  baseURL: '/api/v1',
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json'
  }
});

export interface SuggestionsPayload {
  suggestions: string[];
  provider: string;
}

export async function fetchSuggestions(signal?: AbortSignal): Promise<SuggestionsPayload> {
  const { data } = await apiClient.get<SuggestionsPayload>('/suggestions', { signal });
  return data;
}

export async function submitQuery(
  question: string,
  signal?: AbortSignal
): Promise<QueryResponse> {
  const response = await apiClient.post<QueryResponse>(
    '/query',
    { question },
    {
      signal,
      validateStatus: (status) => status >= 200 && status < 500
    }
  );
  return response.data;
}
