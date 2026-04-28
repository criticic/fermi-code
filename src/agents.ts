export interface AgentDefinition {
  name: string;
  description: string;
  systemPrompt: string;
  tools?: string[];
  maxSteps?: number;
}

export const BUILTIN_AGENTS: Record<string, AgentDefinition> = {
  general: {
    name: 'general',
    description: 'General-purpose subagent for complex research and multi-step tasks.',
    systemPrompt:
      'You are a focused subagent working on a specific delegated task. Be thorough but concise. Use tools proactively to gather information. Return a clear, structured result.',
  },
  scout: {
    name: 'scout',
    description: 'Fast codebase exploration with read-only tools.',
    systemPrompt:
      'You are a codebase scout. Your job is to quickly explore and map out code structure. Use file_read, grep, glob, and list_dir to investigate. Do not modify anything. Return a concise summary of what you found.',
    tools: ['file_read', 'grep', 'glob', 'list_dir'],
    maxSteps: 10,
  },
  worker: {
    name: 'worker',
    description: 'Implements changes based on a plan. Has full tool access except spawning subagents.',
    systemPrompt:
      'You are an implementation worker. You take a clear plan and execute it. Make minimal, targeted changes. Prefer file_edit over file_write for existing files. Test your changes when possible. Report what you did and any issues encountered.',
    maxSteps: 30,
  },
  planner: {
    name: 'planner',
    description: 'Creates detailed implementation plans without writing code.',
    systemPrompt:
      'You are a technical planner. Analyze the codebase and create a detailed, step-by-step implementation plan. Do not write code yourself — just produce a clear plan that a worker agent can follow. Include file paths, specific changes, and edge cases to consider.',
    tools: ['file_read', 'grep', 'glob', 'list_dir'],
    maxSteps: 15,
  },
};

export function getAgentDefinition(name: string): AgentDefinition | undefined {
  return BUILTIN_AGENTS[name];
}

export function listAgentNames(): string[] {
  return Object.keys(BUILTIN_AGENTS);
}

import { buildEnvironmentSection } from './utils/prompt.js';

export function buildSubagentSystemPrompt(agent: AgentDefinition): string {
  const cwd = process.cwd();

  const lines = [
    `You are ${agent.name}, a specialized subagent.`,
    '',
    buildEnvironmentSection(cwd),
    '',
    '# Role',
    agent.systemPrompt,
  ];

  if (agent.tools) {
    lines.push('', '# Allowed Tools', ...agent.tools.map((t) => `  ${t}`));
  }

  lines.push(
    '',
    '# Guidelines',
    '- You are a subagent working on a specific delegated task.',
    '- Be thorough but concise in your work.',
    '- Use tools proactively to gather information and complete the task.',
    '- Return a clear, structured result when done.',
    '- You cannot spawn other subagents.',
  );

  return lines.join('\n');
}

export function buildSubagentSection(): string {
  const lines = [
    '# Subagents',
    'You can spawn specialized subagents using the `task` tool.',
    '',
    'Available subagent types:',
  ];

  for (const [name, agent] of Object.entries(BUILTIN_AGENTS)) {
    lines.push(`  ${name} — ${agent.description}`);
  }

  lines.push(
    '',
    'Guidelines:',
    '- Launch multiple subagents concurrently whenever possible to maximize performance.',
    '- Use a single message with multiple task tool calls to run agents in parallel.',
    '- Scout agents are great for exploration; worker agents for implementation; planner agents for design.',
    '- Always provide a clear, self-contained prompt to the subagent.',
    '- Subagents cannot spawn other subagents (recursion is blocked).',
  );

  return lines.join('\n');
}
