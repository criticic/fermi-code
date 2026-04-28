import type { AgentConfig } from './config.js';
import type { ChatMessage } from './types.js';
import chalk from 'chalk';

const CYAN = chalk.cyan;
const GRAY = chalk.gray;
const GREEN = chalk.green;

export interface CommandContext {
  config: AgentConfig;
  messages: ChatMessage[];
  sessionPath: string;
  resetSession: () => string;
  totalTokens: { input: number; output: number };
  /** Print a message to the TUI chat area */
  print: (text: string) => void;
  /** Show a temporary status message */
  status: (text: string) => void;
  /** Show interactive model selector, returns selected model ID or null */
  selectModel: () => Promise<string | null>;
}

export interface SlashCommand {
  name: string;
  description: string;
  execute: (args: string, ctx: CommandContext) => Promise<void>;
}

const commands: SlashCommand[] = [];

export function registerCommand(cmd: SlashCommand): void {
  commands.push(cmd);
}

export function getCommands(): SlashCommand[] {
  return commands;
}

/** Minimal tokenizer: splits on whitespace but respects double and single quotes. */
function tokenize(input: string): string[] {
  const tokens: string[] = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    tokens.push(match[1] ?? match[2] ?? match[3] ?? '');
  }
  return tokens;
}

export async function dispatch(input: string, ctx: CommandContext): Promise<boolean> {
  const parts = tokenize(input);
  const rawName = parts[0] ?? '';
  const rest = parts.slice(1);
  const name = rawName.replace(/^\//, ''); // strip leading /
  const cmd = commands.find((c) => c.name === name);
  if (!cmd) {
    ctx.print(`Unknown command: ${rawName}. Type /help for available commands.`);
    return true;
  }
  await cmd.execute(rest.join(' '), ctx);
  return true;
}

const OPENCODE_GO_MODELS = [
  { id: 'glm-5.1', name: 'GLM-5.1' },
  { id: 'glm-5', name: 'GLM-5' },
  { id: 'kimi-k2.5', name: 'Kimi K2.5' },
  { id: 'kimi-k2.6', name: 'Kimi K2.6' },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' },
  { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
  { id: 'mimo-v2-pro', name: 'MiMo-V2-Pro' },
  { id: 'mimo-v2-omni', name: 'MiMo-V2-Omni' },
  { id: 'mimo-v2.5-pro', name: 'MiMo-V2.5-Pro' },
  { id: 'mimo-v2.5', name: 'MiMo-V2.5' },
  { id: 'minimax-m2.7', name: 'MiniMax M2.7' },
  { id: 'minimax-m2.5', name: 'MiniMax M2.5' },
  { id: 'qwen3.6-plus', name: 'Qwen3.6 Plus' },
  { id: 'qwen3.5-plus', name: 'Qwen3.5 Plus' },
];

export function getModelItems(): { id: string; name: string }[] {
  return OPENCODE_GO_MODELS;
}

registerCommand({
  name: 'model',
  description: 'Switch to a different model',
  execute: async (args, ctx) => {
    if (!args.trim()) {
      // Interactive model selector
      const selected = await ctx.selectModel();
      if (selected) {
        ctx.config.model = selected;
        ctx.print(`${GREEN('✓')} Model → ${CYAN(selected)}`);
      } else {
        ctx.print('Cancelled.');
      }
      return;
    }

    const searchTerm = args.trim().toLowerCase();
    let matches = OPENCODE_GO_MODELS;
    if (searchTerm) {
      matches = OPENCODE_GO_MODELS.filter(
        (m) => m.id.includes(searchTerm) || m.name.toLowerCase().includes(searchTerm),
      );
    }
    if (!matches.length) {
      ctx.print(`No models matching "${args}".`);
      return;
    }
    if (matches.length === 1) {
      ctx.config.model = matches[0]!.id;
      ctx.print(`${GREEN('✓')} Model → ${CYAN(matches[0]!.id)}`);
      return;
    }
    const lines = [`Current: ${ctx.config.model}`, ''];
    matches.forEach((m, i) => {
      lines.push(`${String(i + 1).padStart(2)}) ${m.name} ${GRAY(`(${m.id})`)}`);
    });
    ctx.print(lines.join('\n'));
  },
});

registerCommand({
  name: 'new',
  description: 'Start a fresh conversation',
  execute: async (_args, ctx) => {
    ctx.messages.length = 0;
    ctx.sessionPath = ctx.resetSession();
    ctx.print(`${GREEN('✓')} New session started.`);
  },
});

registerCommand({
  name: 'help',
  description: 'List available commands',
  execute: async (_args, ctx) => {
    const lines: string[] = [];
    for (const cmd of getCommands()) {
      lines.push(`${CYAN(('/' + cmd.name).padEnd(12))}${GRAY(cmd.description)}`);
    }
    ctx.print(lines.join('\n'));
  },
});

registerCommand({
  name: 'exit',
  description: 'Exit the agent',
  execute: async () => {
    process.exit(0);
  },
});
