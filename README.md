# Fermi

Fermi is a terminal-based AI coding assistant that runs in your project directory. It provides an interactive TUI for chatting with large language models, with built-in tools for file operations, codebase exploration, shell execution, and parallel subagent delegation.

## Features

- **Interactive Terminal UI** — Rich markdown rendering, syntax highlighting, and real-time streaming responses powered by [`@mariozechner/pi-tui`](https://github.com/badlogic/pi-tui).
- **File Operations** — Read, write, and edit files with diff output. Edit tool supports fuzzy matching (exact, line-trimmed, whitespace-normalized, and Levenshtein distance).
- **Codebase Exploration** — Fast `glob` and `grep` (with ripgrep fallback) for discovering and searching files.
- **Shell Execution** — Run terminal commands with configurable timeouts and safety warnings.
- **Subagent Delegation** — Spawn specialized subagents (`scout`, `worker`, `planner`, `general`) to work in parallel on complex tasks.
- **Context Compaction** — Automatically summarizes older conversation history when approaching the model's context window limit.
- **Session Persistence** — Conversations are saved as JSONL files in `.sessions/` for resumability.
- **File Attachments** — Attach text or image files inline using `@filename` syntax.
- **Slash Commands** — Quick actions like `/model`, `/new`, `/help`, and `/exit`.
- **Retry & Resilience** — Exponential backoff for transient API errors and emergency compaction on context overflow.

## Requirements

- [Bun](https://bun.sh/) >= 1.0
- An API key from [OpenCode Go](https://opencode.ai/auth)

## Installation

```bash
# Clone the repository
git clone <repo-url>
cd fermi

# Install dependencies
bun install

# Copy the example environment file and add your API key
cp .env.example .env
```

Edit `.env` and set your `API_KEY`.

## Usage

```bash
# Start the agent
bun start

# Start with hot reload (development)
bun run dev
```

Once running, type messages to chat with the agent. Use `@filename` to attach files:

```
Check out @src/main.ts and tell me what it does
```

For filenames with spaces, use quotes:

```
Review @"my file.ts" and suggest improvements
```

### Slash Commands

| Command | Description |
|---------|-------------|
| `/model` | Switch to a different model (interactive selector) |
| `/new`   | Start a fresh conversation |
| `/help`  | List available commands |
| `/exit`  | Quit the application |

## Configuration

Configuration is loaded from environment variables (`.env`) and an optional `agent.config.json` file in the working directory.

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `API_KEY` | **Yes** | — | Your OpenCode Go API key |
| `API_BASE_URL` | No | `https://opencode.ai/zen/go/v1` | OpenAI-compatible endpoint |
| `AGENT_MODEL` | No | `kimi-k2.6` | Model ID to use |
| `AGENT_MAX_STEPS` | No | `20` | Maximum agent steps per turn |
| `AGENT_MAX_COST` | No | `1.0` | Maximum cost per turn |

### `agent.config.json`

You can optionally create an `agent.config.json` for display preferences:

```json
{
  "display": {
    "toolDisplay": "grouped",
    "reasoning": true,
    "inputStyle": "bordered",
    "loader": {
      "text": "Working",
      "style": "spinner"
    }
  },
  "showBanner": true,
  "slashCommands": true
}
```

### Supported Models

Fermi supports all OpenCode Go models, including:

- `kimi-k2.6`, `kimi-k2.5`
- `glm-5.1`, `glm-5`
- `deepseek-v4-pro`, `deepseek-v4-flash`
- `mimo-v2-pro`, `mimo-v2.5-pro`
- `qwen3.6-plus`, `qwen3.5-plus`
- `minimax-m2.7`, `minimax-m2.5`

## Architecture

```
src/
├── cli.ts              # Entry point — TUI setup, event loop, user input handling
├── config.ts           # Configuration loading (env + agent.config.json)
├── agent.ts            # Core agent runner using Vercel AI SDK
├── types.ts            # Shared type definitions
├── session.ts          # Session persistence (JSONL format)
├── commands.ts         # Slash command registry and implementation
├── compaction.ts       # Context window compaction/summarization
├── attachments.ts      # @filename attachment parsing
├── agents.ts           # Subagent type definitions (general, scout, worker, planner)
├── banner.ts           # ASCII logo and header
├── tools/
│   ├── index.ts        # Tool composition (base tools + task tool)
│   ├── registry.ts     # Tool registry
│   ├── types.ts        # Tool result types
│   ├── formatting.ts   # Tool result formatting for UI
│   ├── utils.ts        # Path safety, image MIME types, output truncation
│   ├── file-read.ts    # Read text files with line ranges
│   ├── file-write.ts   # Write/overwrite files
│   ├── file-edit.ts    # Search-and-replace with diff output
│   ├── glob.ts         # File discovery by glob pattern
│   ├── grep.ts         # Regex search with ripgrep fallback
│   ├── list-dir.ts     # Directory listing
│   ├── shell.ts        # Shell command execution
│   ├── task.ts         # Subagent spawning tool
│   └── custom.ts       # Template for custom tools
├── ui/
│   ├── themes.ts       # Markdown and editor color themes
│   ├── components.ts   # User message, editor, and utility components
│   ├── assistant-message.ts  # Assistant message rendering (text, reasoning, tools, subagents)
│   └── model-selector.ts     # Interactive model picker
└── utils/
    ├── retry.ts        # Exponential backoff retry wrapper
    └── prompt.ts       # Environment section builder for system prompts
```

## Available Tools

The agent has access to the following tools:

| Tool | Description | Read-Only |
|------|-------------|-----------|
| `file_read` | Read text file contents with optional line ranges | Yes |
| `file_write` | Write or overwrite a file | No |
| `file_edit` | Apply search-and-replace edits with unified diff output | No |
| `glob` | Find files by glob pattern | Yes |
| `grep` | Search file contents by regex | Yes |
| `list_dir` | List directory contents | Yes |
| `shell` | Execute shell commands | No |
| `task` | Spawn a specialized subagent | No |

## Subagents

Subagents are specialized agents that can be spawned in parallel to handle specific tasks:

| Type | Purpose | Tools |
|------|---------|-------|
| `general` | General-purpose research and multi-step tasks | All (except task) |
| `scout` | Fast codebase exploration | `file_read`, `grep`, `glob`, `list_dir` |
| `worker` | Implement changes based on a plan | All (except task) |
| `planner` | Create implementation plans without writing code | `file_read`, `grep`, `glob`, `list_dir` |

## Development

```bash
# Type check
bunx tsc --noEmit

# Run with hot reload
bun run dev
```

## License

MIT
