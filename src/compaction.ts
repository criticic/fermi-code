import { generateText } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { AgentConfig } from './config.js';
import type { ChatMessage } from './types.js';

export interface CompactionSettings {
  enabled: boolean;
  reserveTokens: number;
  keepRecentTokens: number;
}

export const DEFAULT_COMPACTION_SETTINGS: CompactionSettings = {
  enabled: true,
  reserveTokens: 20_000,
  keepRecentTokens: 15_000,
};

/** Characters beyond which a message is truncated before summarization */
const TRUNCATE_CHARS = 4000;

/** Ratio of reserve tokens used as the summary output cap */
const SUMMARY_MAX_TOKEN_RATIO = 0.8;

/** Estimate tokens for a message using chars/4 heuristic */
export function estimateMessageTokens(msg: ChatMessage): number {
  let chars = 0;
  if (typeof msg.content === 'string') {
    chars = msg.content.length;
  } else {
    for (const part of msg.content) {
      if (part.type === 'text') chars += part.text.length;
      else chars += 1200; // image estimate
    }
  }
  return Math.ceil(chars / 4);
}

/** Estimate total context tokens from message array */
export function estimateContextTokens(messages: ChatMessage[]): number {
  return messages.reduce((sum, m) => sum + estimateMessageTokens(m), 0);
}

/** Check if compaction should trigger based on context size */
export function shouldCompact(
  messages: ChatMessage[],
  contextWindow: number,
  settings: CompactionSettings,
): boolean {
  if (!settings.enabled || contextWindow === 0) return false;
  const tokens = estimateContextTokens(messages);
  return tokens > contextWindow - settings.reserveTokens;
}

/** Check if error is context overflow */
export function isContextOverflow(err: any): boolean {
  const msg = String(err?.message ?? '');
  return (
    msg.includes('maximum context length') ||
    msg.includes('context length') ||
    msg.includes('prompt_too_long') ||
    err?.statusCode === 413 ||
    err?.status === 413
  );
}

/** Context window sizes for known models */
export function getContextWindow(model: string): number {
  if (model.includes('kimi-k2')) return 256_000;
  if (model.includes('kimi')) return 128_000;
  if (model.includes('glm')) return 128_000;
  if (model.includes('deepseek')) return 128_000;
  if (model.includes('gpt-4')) return 128_000;
  if (model.includes('claude')) return 200_000;
  return 128_000; // default
}

/** Find a safe cut point that preserves recent turns */
export function findCutPoint(
  messages: ChatMessage[],
  keepRecentTokens: number,
): number {
  // Walk backwards, accumulating tokens
  let accumulated = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    const tokens = estimateMessageTokens(msg);

    // If adding this message would exceed the budget, cut before it
    if (accumulated + tokens > keepRecentTokens) {
      // Find nearest safe cut point at or before i
      return findSafeCutPoint(messages, i);
    }
    accumulated += tokens;
  }
  return 0; // Keep all messages
}

/** Find nearest safe boundary (user or assistant message, not mid-tool) */
function findSafeCutPoint(messages: ChatMessage[], targetIndex: number): number {
  // Walk backward from target to find a user message start of a turn
  for (let i = targetIndex; i >= 0; i--) {
    const msg = messages[i]!;
    if (msg.role === 'user') return i;
    if (msg.role === 'assistant') return i;
  }
  return 0;
}

/** Prune tool outputs from older messages, keeping structure */
export function pruneToolOutputs(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((msg) => {
    if (msg.role !== 'assistant') return msg;
    if (typeof msg.content !== 'string') return msg;

    // Replace large tool output blocks with placeholders
    const pruned = msg.content.replace(
      /(Tool result|Output|Result):\s*[\s\S]{2000,}/g,
      '[Old tool result content cleared]',
    );
    if (pruned === msg.content) return msg;
    return { ...msg, content: pruned };
  });
}

/** Build the compaction prompt */
function buildCompactionPrompt(
  history: string,
  previousSummary?: string,
): string {
  const template = `Your task is to create a detailed summary of the conversation so far. The summary will replace older messages in the context window so the assistant can continue working without losing important information.

Output exactly this Markdown structure and keep the section order unchanged:

---
## Goal
- [single-sentence task summary]

## Progress
### Done
- [completed work or "(none)"]

### In Progress
- [current work or "(none)"]

## Key Decisions
- [decisions made and why, or "(none)"]

## Relevant Files
- [file or directory path: why it matters, or "(none)"]

## Next Steps
- [ordered next actions or "(none)"]

## Critical Context
- [important technical facts, errors, open questions, or "(none)"]
---

Rules:
- Keep every section, even when empty.
- Use terse bullets, not prose paragraphs.
- Preserve exact file paths, commands, error strings, and identifiers when known.
- Do not mention the summary process or that context was compacted.`;

  if (previousSummary) {
    return [
      'Update the previous summary below using the conversation history above.',
      'Preserve still-true details, remove stale details, and merge in new facts.',
      '',
      '<previous-summary>',
      previousSummary,
      '</previous-summary>',
      '',
      template,
      '',
      'Conversation history to summarize:',
      history,
    ].join('\n');
  }

  return [template, '', 'Conversation history to summarize:', history].join('\n');
}

/** Serialize messages to plain text for summarization */
function serializeForSummary(messages: ChatMessage[]): string {
  const lines: string[] = [];
  for (const msg of messages) {
    const role = msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';
    let content = '';
    if (typeof msg.content === 'string') {
      content = msg.content;
    } else {
      content = msg.content
        .map((p) => (p.type === 'text' ? p.text : '[image attached]'))
        .join('\n');
    }
    // Truncate very long messages
    if (content.length > TRUNCATE_CHARS) {
      content = content.slice(0, TRUNCATE_CHARS) + '\n[... ' + (content.length - TRUNCATE_CHARS) + ' more characters]';
    }
    lines.push(`[${role}]: ${content}`);
  }
  return lines.join('\n\n');
}

export interface CompactionResult {
  summary: string;
  compactedCount: number;
  preservedCount: number;
}

/** Compact messages: summarize older turns, preserve recent ones */
export async function compactMessages(
  messages: ChatMessage[],
  config: AgentConfig,
  previousSummary?: string,
): Promise<CompactionResult> {
  const settings = DEFAULT_COMPACTION_SETTINGS;

  // Find cut point
  const cutIndex = findCutPoint(messages, settings.keepRecentTokens);
  const head = messages.slice(0, cutIndex);
  const tail = messages.slice(cutIndex);

  if (head.length === 0) {
    // Nothing to compact
    return { summary: previousSummary ?? '', compactedCount: 0, preservedCount: tail.length };
  }

  // Prune tool outputs in head before summarizing
  const prunedHead = pruneToolOutputs(head);

  // Serialize for summarization
  const historyText = serializeForSummary(prunedHead);

  // Generate summary using the same provider
  const provider = createOpenAICompatible({
    name: 'opencode',
    baseURL: config.baseUrl,
    apiKey: config.apiKey,
  });

  const prompt = buildCompactionPrompt(historyText, previousSummary);
  const maxTokens = Math.floor(SUMMARY_MAX_TOKEN_RATIO * settings.reserveTokens); // ~16k

  const result = await generateText({
    model: provider.chatModel(config.model),
    system: 'You are a context summarization assistant. Read the conversation and produce a structured summary following the exact format specified. Do NOT continue the conversation. Do NOT respond to questions. ONLY output the structured summary.',
    prompt,
    maxOutputTokens: maxTokens,
  });

  let summary = result.text;

  // Strip any analysis or thinking blocks
  summary = summary.replace(/<analysis>[\s\S]*?<\/analysis>/g, '');
  summary = summary.replace(/<thinking>[\s\S]*?<\/thinking>/g, '');

  // Extract content between --- markers if present
  const match = summary.match(/---\n([\s\S]*?)\n---/);
  if (match) summary = match[1]!;

  return {
    summary,
    compactedCount: head.length,
    preservedCount: tail.length,
  };
}

/** Build compacted message array with summary + preserved tail */
export function buildCompactedMessages(
  summary: string,
  tail: ChatMessage[],
): ChatMessage[] {
  const compacted: ChatMessage[] = [
    { role: 'system', content: `## Previous Context (Compacted)\n\n${summary}` },
    ...tail,
  ];
  return compacted;
}

/** Extract the previous summary from messages, if present */
export function extractPreviousSummary(messages: ChatMessage[]): string | undefined {
  const summaryMsg = messages.find(
    (m) => m.role === 'system' && typeof m.content === 'string' && m.content.startsWith('## Previous Context'),
  );
  if (summaryMsg && typeof summaryMsg.content === 'string') {
    return summaryMsg.content.replace('## Previous Context (Compacted)\n\n', '');
  }
  return undefined;
}

export interface AppliedCompaction {
  summary: string;
  compactedCount: number;
  preservedCount: number;
  isEmergency: boolean;
}

/** Compact messages and rebuild the array in-place. Returns details of what was done. */
export async function applyCompaction(
  messages: ChatMessage[],
  config: AgentConfig,
  isEmergency: boolean,
): Promise<AppliedCompaction> {
  const previousSummary = extractPreviousSummary(messages);

  if (isEmergency && messages.length > 0 && messages[messages.length - 1]!.role === 'assistant') {
    messages.pop();
  }

  const compaction = await compactMessages(messages, config, previousSummary);
  const tailStart = messages.length - compaction.preservedCount;
  const tail = messages.slice(tailStart);
  const compactedMessages = buildCompactedMessages(compaction.summary, tail);

  messages.length = 0;
  messages.push(...compactedMessages);

  return {
    summary: compaction.summary,
    compactedCount: compaction.compactedCount,
    preservedCount: compaction.preservedCount,
    isEmergency,
  };
}
