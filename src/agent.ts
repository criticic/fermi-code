import { streamText, stepCountIs } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { AgentConfig } from './config.js';
import type { AgentEvent, ChatMessage, ContentPart } from './types.js';
import { withRetry } from './utils/retry.js';

export type { AgentEvent, ChatMessage, ContentPart } from './types.js';

function toSDKMessages(input: string | ChatMessage[]): any[] {
  if (typeof input === 'string') {
    return [{ role: 'user', content: input }];
  }
  return input.map((m) => {
    if (typeof m.content === 'string') return { role: m.role, content: m.content };
    return {
      role: m.role,
      content: m.content.map((part) => {
        if (part.type === 'text') return { type: 'text', text: part.text };
        return { type: 'image', image: part.image };
      }),
    };
  });
}

export async function runAgent(
  config: AgentConfig,
  input: string | ChatMessage[],
  options?: { onEvent?: (event: AgentEvent) => void; signal?: AbortSignal; tools?: Record<string, any> },
) {
  const provider = createOpenAICompatible({
    name: 'opencode',
    baseURL: config.baseUrl,
    apiKey: config.apiKey,
  });

  const result = streamText({
    model: provider.chatModel(config.model),
    system: config.systemPrompt.replace('{cwd}', process.cwd()),
    messages: toSDKMessages(input),
    tools: options?.tools,
    stopWhen: stepCountIs(config.maxSteps),
    maxRetries: 3,
    experimental_onToolCallStart({ toolCall }) {
      options?.onEvent?.({
        type: 'tool_call',
        name: toolCall.toolName,
        callId: toolCall.toolCallId,
        args: toolCall.input as Record<string, unknown>,
      });
    },
    experimental_onToolCallFinish({ toolCall, output, error }) {
      options?.onEvent?.({
        type: 'tool_result',
        name: toolCall.toolName,
        callId: toolCall.toolCallId,
        output: error ? { type: 'error', message: String(error) } : output,
      });
    },
  });

  // Consume the stream to drive the agent forward
  for await (const part of result.fullStream) {
    if (options?.signal?.aborted) break;

    switch (part.type) {
      case 'text-delta':
        options?.onEvent?.({ type: 'text', delta: part.text });
        break;
      case 'reasoning-delta':
        options?.onEvent?.({ type: 'reasoning', delta: part.text });
        break;
      case 'error': {
        throw part.error;
      }
    }
  }

  const text = await result.text;
  const usage = await result.usage;

  return {
    text,
    usage: {
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
    },
  };
}

export async function runAgentWithRetry(
  config: AgentConfig,
  input: string | ChatMessage[],
  options?: { onEvent?: (event: AgentEvent) => void; signal?: AbortSignal; maxRetries?: number; tools?: Record<string, any> },
) {
  return withRetry(
    () => runAgent(config, input, options),
    { maxRetries: options?.maxRetries ?? 3 },
  );
}
