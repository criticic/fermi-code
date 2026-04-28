export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; image: string; mimeType?: string };

export type ChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string | ContentPart[];
};

export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; name: string; callId: string; args: Record<string, unknown> }
  | { type: 'tool_result'; name: string; callId: string; output: unknown }
  | { type: 'reasoning'; delta: string };
