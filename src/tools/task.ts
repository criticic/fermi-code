import { z } from 'zod';
import { tool } from 'ai';
import { runAgent, type AgentEvent, type ChatMessage } from '../agent.js';
import type { AgentConfig } from '../config.js';
import { getAgentDefinition, buildSubagentSystemPrompt } from '../agents.js';
import { baseTools } from './registry.js';
import { saveMessage, loadSession } from '../session.js';
import type { ToolMetadata } from './types.js';
import { join, basename } from 'path';

const taskToolParams = z.object({
  description: z.string().describe('Short 3-5 word task description'),
  prompt: z.string().describe('The complete prompt/instructions for the subagent'),
  subagent_type: z.string().describe('Which agent type to use (general, scout, worker, planner)'),
  task_id: z.string().optional().describe('Optional: resume an existing subagent session by ID'),
});

export type TaskToolArgs = z.infer<typeof taskToolParams>;

export type SubagentActivityEvent =
  | { type: 'start'; description: string; subagentType: string }
  | { type: 'text'; description: string; delta: string }
  | { type: 'reasoning'; description: string; delta: string }
  | { type: 'tool_call'; description: string; name: string; callId: string; args: Record<string, unknown> }
  | { type: 'tool_result'; description: string; name: string; callId: string; output: unknown }
  | { type: 'end'; description: string; result: string };

function newSubagentSessionPath(dir: string): string {
  const id = `sub-${Date.now()}`;
  return join(dir, `${id}.jsonl`);
}

async function executeTaskTool(
  args: TaskToolArgs,
  parentConfig: AgentConfig,
  onActivity?: (event: SubagentActivityEvent) => void,
  abortSignal?: AbortSignal,
): Promise<string> {
  const agent = getAgentDefinition(args.subagent_type);
  if (!agent) {
    throw new Error(
      `Unknown subagent type: ${args.subagent_type}. Available: ${['general', 'scout', 'worker', 'planner'].join(', ')}`,
    );
  }

  onActivity?.({ type: 'start', description: args.description, subagentType: args.subagent_type });

  // Build subagent config with its own system prompt
  const subagentConfig: AgentConfig = {
    ...parentConfig,
    systemPrompt: buildSubagentSystemPrompt(agent),
    maxSteps: agent.maxSteps ?? parentConfig.maxSteps,
  };

  // Filter tools: recursion protection (no task tool) + agent-specific tool filter
  const allowedTools = agent.tools;
  const subagentTools: Record<string, any> = {};
  for (const [name, t] of Object.entries(baseTools)) {
    if (name === 'task') continue; // recursion protection
    if (allowedTools && !allowedTools.includes(name)) continue;
    subagentTools[name] = t;
  }

  // Session handling
  const sessionDir = parentConfig.sessionDir;
  let sessionPath: string;
  let messages: ChatMessage[] = [];

  if (args.task_id) {
    sessionPath = join(sessionDir, `${args.task_id}.jsonl`);
    messages = await loadSession(sessionPath);
  } else {
    sessionPath = newSubagentSessionPath(sessionDir);
  }

  // Add the task prompt as a user message
  const userMessage: ChatMessage = { role: 'user', content: args.prompt };
  messages.push(userMessage);
  await saveMessage(sessionPath, userMessage);

  try {
    const result = await runAgent(subagentConfig, messages, {
      tools: subagentTools,
      signal: abortSignal,
      onEvent: (event: AgentEvent) => {
        if (event.type === 'tool_call') {
          onActivity?.({
            type: 'tool_call',
            description: args.description,
            name: event.name,
            callId: `sub-${event.callId}`,
            args: event.args,
          });
        } else if (event.type === 'tool_result') {
          onActivity?.({
            type: 'tool_result',
            description: args.description,
            name: event.name,
            callId: `sub-${event.callId}`,
            output: event.output,
          });
        } else {
          onActivity?.({ ...event, description: args.description });
        }
      },
    });

    // Save assistant response
    const assistantMessage: ChatMessage = { role: 'assistant', content: result.text };
    await saveMessage(sessionPath, assistantMessage);

    const sessionId = basename(sessionPath, '.jsonl');

    const output = [
      `task_id: ${sessionId} (for resuming to continue this task if needed)`,
      '',
      '<task_result>',
      result.text,
      '</task_result>',
    ].join('\n');

    onActivity?.({ type: 'end', description: args.description, result: output });
    return output;
  } catch (err: any) {
    const sessionId = basename(sessionPath, '.jsonl');
    const output = [
      `task_id: ${sessionId}`,
      '',
      '<task_result>',
      `Error: Subagent failed: ${err.message}`,
      '</task_result>',
    ].join('\n');

    onActivity?.({ type: 'end', description: args.description, result: output });
    return output;
  }
}

export function createTaskTool(config: AgentConfig, onActivity?: (event: SubagentActivityEvent) => void) {
  return tool({
    description:
      'Spawn a subagent to perform a specific task. Use this to delegate work, explore the codebase in parallel, or get specialized help.',
    inputSchema: taskToolParams,
    execute: async (args: TaskToolArgs, { abortSignal }: { abortSignal?: AbortSignal }) => {
      return executeTaskTool(args, config, onActivity, abortSignal);
    },
  });
}

export const taskMeta: ToolMetadata = {
  name: 'task',
  description:
    'Spawn a subagent to perform a specific task. Use this to delegate work, explore the codebase in parallel, or get specialized help.',
  isReadOnly: false,
  isDestructive: false,
  userFacingName: 'task',
  promptSnippet: 'task         — Spawn a subagent for parallel or specialized work',
  promptGuidelines: [
    'Launch multiple subagents concurrently whenever possible to maximize performance.',
    'Use a single message with multiple task tool calls to run agents in parallel.',
    'Scout agents are great for exploration; worker agents for implementation; planner agents for design.',
    'Always provide a clear, self-contained prompt to the subagent.',
  ],
};
