import type { AppEnv } from '../config/env.js';

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionRequest {
  messages: LlmChatMessage[];
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
}

export interface LlmCompletionResult {
  content: string;
  model: string;
}

export interface ExternalLlmClient {
  readonly model: string;
  isConfigured(): boolean;
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;
}

export class LlmNotConfiguredError extends Error {
  public readonly code = 'LLM_NOT_CONFIGURED' as const;

  constructor(
    message = 'External LLM API is not configured. Set LLM_API_KEY and LLM_MODEL in your IONOS environment.',
  ) {
    super(message);
    this.name = 'LlmNotConfiguredError';
  }
}

/**
 * Lightweight external HTTP LLM client for IONOS Shared Server.
 * Never loads or runs local ML/LLM models — strictly delegates via LLM_API_KEY & LLM_MODEL.
 */
export class HttpExternalLlmClient implements ExternalLlmClient {
  public readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(env: AppEnv, fetchImpl: typeof fetch = fetch) {
    this.apiKey = env.LLM_API_KEY.trim();
    this.model = env.LLM_MODEL;
    this.baseUrl = env.LLM_BASE_URL.replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    if (!this.isConfigured()) {
      throw new LlmNotConfiguredError();
    }

    const endpoint = `${this.baseUrl}/chat/completions`;
    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages,
      temperature: request.temperature ?? 0.1,
      max_tokens: request.maxTokens ?? 2000,
    };

    if (request.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const response = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown upstream error');
      throw new Error(`External LLM API returned HTTP ${response.status}: ${errorText.slice(0, 300)}`);
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('External LLM API returned an empty completion.');
    }

    return {
      content,
      model: data.model ?? this.model,
    };
  }
}
