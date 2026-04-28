import { resolve } from 'path';
import { buildSubagentSection } from './agents.js';
import { buildEnvironmentSection } from './utils/prompt.js';

export interface LoaderConfig {
  text: string;
  style: 'gradient' | 'spinner' | 'minimal';
}

export interface DisplayConfig {
  toolDisplay: 'emoji' | 'grouped' | 'minimal' | 'hidden';
  reasoning: boolean;
  inputStyle: 'block' | 'bordered' | 'plain';
  loader: LoaderConfig;
}

export interface AgentConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  systemPrompt: string;
  maxSteps: number;
  maxCost: number;
  sessionDir: string;
  showBanner: boolean;
  display: DisplayConfig;
  slashCommands: boolean;
}

function buildSystemPrompt(cwd: string): string {
  return [
    'You are Fermi, an expert coding assistant operating in a terminal environment.',
    '',
    buildEnvironmentSection(cwd),
    '',
    '# Available Tools',
    '  file_read    — Read text file contents (text only; does NOT return image data)',
    '  file_write   — Write or overwrite a file',
    '  file_edit    — Search-and-replace edits with diff output',
    '  glob         — Find files by glob pattern',
    '  grep         — Search file contents by regex',
    '  list_dir     — List directory contents',
    '  shell        — Execute shell commands',
    '',
    '# Tool Preferences',
    '- Prefer file_read over cat/head/tail — it handles line ranges for text files.',
    '- Prefer file_edit over sed/awk — it shows a diff and validates changes.',
    '- Prefer grep and glob over shell find/grep — they are faster and safer.',
    '- Prefer file_write only for new files or complete rewrites.',
    '',
    '# File Attachments',
    '- Type @filename to attach a file. This triggers a file picker with fuzzy search.',
    '- For filenames with spaces, use quotes: @"file name.png" or @\'file name.png\'.',
    '- Image files (@screenshot.png) are sent as vision input to the model.',
    '- Text files (@src/main.ts) are inlined as text in the message.',
    '- file_read tool does NOT return image data. Use @filename for images instead.',
    '',
    '# Guidelines',
    '- Use your tools proactively. Explore the codebase to find answers instead of asking the user.',
    '- Keep working until the task is fully resolved before responding.',
    '- Do not guess or make up information — use your tools to verify.',
    '- Be concise and direct. Avoid unnecessary preamble or meta-commentary.',
    '- Show file paths clearly when working with files.',
    '- When editing code, make minimal targeted changes consistent with the existing style.',
    '- Do not use LaTeX or mathematical notation — it will not render in this terminal.',
    '',
    '# Safety',
    '- The shell tool can execute arbitrary commands. Be careful with destructive operations (rm, mv, etc.).',
    '- file_write and file_edit can overwrite existing files. Double-check the path before writing.',
    '- All file operations are restricted to the project directory.',
    '',
    '# Output Style',
    '- Responses will be rendered as markdown in a terminal.',
    '- Use code blocks with language tags for code snippets.',
    '- Use bullet points and numbered lists for structured information.',
    '- Reference files as relative paths when possible.',
    '',
    buildSubagentSection(),
  ].join('\n');
}

const DEFAULTS: AgentConfig = {
  apiKey: '',
  baseUrl: 'https://opencode.ai/zen/go/v1',
  model: 'kimi-k2.6',
  systemPrompt: buildSystemPrompt(process.cwd()),
  maxSteps: 20,
  maxCost: 1.0,
  sessionDir: '.sessions',
  showBanner: true,
  display: {
    toolDisplay: 'grouped',
    reasoning: true,
    inputStyle: 'bordered',
    loader: { text: 'Working', style: 'spinner' },
  },
  slashCommands: true,
};

export async function loadConfig(overrides: Partial<AgentConfig> = {}): Promise<AgentConfig> {
  let config = { ...DEFAULTS };

  const configPath = resolve('agent.config.json');
  const configFile = Bun.file(configPath);
  if (await configFile.exists()) {
    const file = JSON.parse(await configFile.text());
    if (file.display) {
      config.display = { ...config.display, ...file.display };
    }
    config = { ...config, ...file, display: config.display };
  }

  if (Bun.env.API_KEY) config.apiKey = Bun.env.API_KEY;
  if (Bun.env.API_BASE_URL) config.baseUrl = Bun.env.API_BASE_URL;
  if (Bun.env.AGENT_MODEL) config.model = Bun.env.AGENT_MODEL;
  if (Bun.env.AGENT_MAX_STEPS) config.maxSteps = Number(Bun.env.AGENT_MAX_STEPS);
  if (Bun.env.AGENT_MAX_COST) config.maxCost = Number(Bun.env.AGENT_MAX_COST);

  if (overrides.display) {
    config.display = { ...config.display, ...overrides.display };
  }
  config = { ...config, ...overrides, display: config.display };
  if (!config.apiKey) throw new Error('API_KEY is required. Get one at https://opencode.ai/auth');
  return config;
}
