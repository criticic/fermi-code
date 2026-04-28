import chalk from 'chalk';
import {
  TUI,
  Container,
  ProcessTerminal,
  Markdown,
  Loader,
  Text,
  CombinedAutocompleteProvider,
  type SlashCommand,
  type SelectItem,
} from '@mariozechner/pi-tui';
import { loadConfig } from './config.js';
import { runAgentWithRetry } from './agent.js';
import type { AgentEvent, ChatMessage } from './types.js';
import { initSessionDir, loadSession, saveMessage, newSessionPath } from './session.js';
import { dispatch, getCommands, type CommandContext } from './commands.js';
import { LOGO, modelLine } from './banner.js';
import { createTools, type SubagentActivityEvent } from './tools/index.js';
import type { ToolResult } from './tools/types.js';
import {
  shouldCompact,
  isContextOverflow,
  estimateContextTokens,
  getContextWindow,
  applyCompaction,
} from './compaction.js';
import { parseAttachments } from './attachments.js';
import { showModelSelector } from './ui/model-selector.js';
import { ExactLines, AppEditor, UserMessageComponent } from './ui/components.js';
import { AssistantMessageComponent } from './ui/assistant-message.js';
import { editorTheme, markdownTheme } from './ui/themes.js';
import './commands-init.js';

function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

async function main() {
  const config = await loadConfig();
  await initSessionDir(config.sessionDir);

  const terminal = new ProcessTerminal();
  const tui = new TUI(terminal);

  // Show banner or simple header
  if (config.showBanner) {
    tui.addChild(new ExactLines([...LOGO, modelLine(config.model), '']));
  } else {
    const width = Math.min(process.stdout.columns || 60, 60);
    tui.addChild(new Text(chalk.gray('─'.repeat(width))));
    tui.addChild(new Text(`  ${chalk.bold('fermi')}  ${chalk.gray('v0.1.0')}`));
    tui.addChild(new Text(`  ${chalk.gray('model')}  ${chalk.cyan(config.model)}`));
    if (config.slashCommands) {
      tui.addChild(new Text(`  ${chalk.gray('/model to change')}`));
    }
    tui.addChild(new Text(`  ${chalk.gray('@filename to attach')}`));
    tui.addChild(new Text(chalk.gray('─'.repeat(width))));
    tui.addChild(new Text(''));
  }

  // Chat container holds all messages
  const chatContainer = new Container();
  tui.addChild(chatContainer);

  let sessionPath = newSessionPath(config.sessionDir);
  const messages = await loadSession(sessionPath);

  const editor = new AppEditor(tui, editorTheme, { paddingX: 1 });
  editor.setOnInterrupt(() => {
    tui.stop();
    // Manually disable Kitty keyboard protocol and synchronized output
    // in case tui.stop() hasn't flushed yet
    process.stdout.write('\x1b[<u\x1b[?2026l');
    setTimeout(() => process.exit(0), 50);
  });
  tui.addChild(editor);
  tui.setFocus(editor);

  // Print function for commands
  const printToChat = (text: string) => {
    chatContainer.addChild(new Markdown(text, 0, 0, markdownTheme));
    chatContainer.addChild(new Text(''));
    tui.requestRender();
  };

  const cmdCtx: CommandContext = {
    config,
    messages,
    sessionPath,
    resetSession: () => {
      sessionPath = newSessionPath(config.sessionDir);
      return sessionPath;
    },
    totalTokens: { input: 0, output: 0 },
    print: printToChat,
    status: (text: string) => {
      chatContainer.addChild(new Text(chalk.gray(`  ${text}`)));
      tui.requestRender();
    },
    selectModel: async () => {
      const { getModelItems } = await import('./commands.js');
      const models = getModelItems();
      const items = models.map((m) => ({ value: m.id, label: m.name, description: m.id }));
      return showModelSelector(tui, items, config.model);
    },
  };

  // Setup slash command autocomplete
  if (config.slashCommands) {
    const slashCommands: SlashCommand[] = getCommands().map((cmd) => ({
      name: cmd.name,
      description: cmd.description,
    }));

    // Add model argument completions for /model
    const modelCmd = slashCommands.find((c) => c.name === 'model');
    if (modelCmd) {
      const { getModelItems } = await import('./commands.js');
      modelCmd.getArgumentCompletions = (prefix: string) => {
        const models = getModelItems();
        const filtered = prefix
          ? models.filter((m) => m.id.includes(prefix) || m.name.toLowerCase().includes(prefix))
          : models;
        return filtered.map((m) => ({ value: m.id, label: m.name, description: m.id }));
      };
    }

    const fdPath = process.platform === 'darwin'
      ? '/opt/homebrew/bin/fd'
      : process.platform === 'linux'
        ? '/usr/bin/fd'
        : 'fd';
    const provider = new CombinedAutocompleteProvider(slashCommands, process.cwd(), fdPath);
    editor.setAutocompleteProvider(provider);
  }

  let currentLoader: Loader | null = null;
  let currentAssistant: AssistantMessageComponent | null = null;

  async function executeAgentTurn(userText: string): Promise<void> {
    // Disable input while agent runs
    editor.disableSubmit = true;

    // Add loader
    currentLoader = new Loader(tui, chalk.cyan, chalk.gray, 'Working');
    chatContainer.addChild(currentLoader);
    currentLoader.start();
    tui.requestRender();

    // Reset assistant state
    currentAssistant = null;

    const handleEvent = (event: AgentEvent) => {
      if (currentLoader) {
        chatContainer.removeChild(currentLoader);
        currentLoader.stop();
        currentLoader = null;
      }

      if (!currentAssistant) {
        currentAssistant = new AssistantMessageComponent();
        chatContainer.addChild(currentAssistant);
      }

      switch (event.type) {
        case 'text':
          currentAssistant.addText(event.delta);
          break;
        case 'reasoning':
          currentAssistant.addReasoning(event.delta);
          break;
        case 'tool_call':
          currentAssistant.addToolCall(event.name, event.callId, event.args);
          break;
        case 'tool_result':
          currentAssistant.addToolResult(event.name, event.callId, event.output as ToolResult);
          break;
      }
      tui.requestRender();
    };

    const handleSubagentActivity = (event: SubagentActivityEvent) => {
      if (!currentAssistant) return;

      switch (event.type) {
        case 'start':
          currentAssistant.addSubagentStart(
            `subagent-${event.description}`,
            event.description,
            event.subagentType,
          );
          break;
        case 'text':
          currentAssistant.addSubagentText(event.description, event.delta);
          break;
        case 'reasoning':
          currentAssistant.addSubagentReasoning(event.description, event.delta);
          break;
        case 'tool_call':
          currentAssistant.addSubagentToolCall(
            event.description,
            event.name,
            event.callId,
            event.args,
          );
          break;
        case 'tool_result':
          currentAssistant.addSubagentToolResult(
            event.description,
            event.name,
            event.callId,
            event.output as ToolResult,
          );
          break;
        case 'end':
          currentAssistant.addSubagentEnd(event.description);
          break;
      }
      tui.requestRender();
    };

    let overflowRecovered = false;

    try {
      const tools = createTools(config, handleSubagentActivity);
      const result = await runAgentWithRetry(config, messages, { onEvent: handleEvent, tools });

      // Save assistant response
      messages.push({ role: 'assistant', content: result.text });
      await saveMessage(sessionPath, { role: 'assistant', content: result.text });

      cmdCtx.totalTokens.input += result.usage?.inputTokens ?? 0;
      cmdCtx.totalTokens.output += result.usage?.outputTokens ?? 0;

      // Show token usage
      const inT = result.usage?.inputTokens ?? 0;
      const outT = result.usage?.outputTokens ?? 0;
      const ctxTokens = estimateContextTokens(messages);
      const ctxWindow = getContextWindow(config.model);
      const compacted = messages.some((m) => m.role === 'system' && typeof m.content === 'string' && m.content.includes('Previous Context'));
      chatContainer.addChild(new Text(`  ${chalk.gray(`${formatTokens(inT)} in · ${formatTokens(outT)} out · ${formatTokens(ctxTokens)}/${formatTokens(ctxWindow)}${compacted ? ' · compacted' : ''}`)}`));
      chatContainer.addChild(new Text(''));
      tui.requestRender();

      // Check if compaction is needed
      if (shouldCompact(messages, ctxWindow, { enabled: true, reserveTokens: 20_000, keepRecentTokens: 15_000 })) {
        chatContainer.addChild(new Text(`  ${chalk.dim('Compacting context...')}`));
        tui.requestRender();

        try {
          const result = await applyCompaction(messages, config, false);
          await saveMessage(sessionPath, { role: 'system', content: `## Context Compacted\n${result.summary}` });
          chatContainer.addChild(new Text(`  ${chalk.green('✓')} ${chalk.dim(`Context compacted (${result.compactedCount} → summary + ${result.preservedCount} messages)`)}`));
        } catch (compactErr: any) {
          chatContainer.addChild(new Text(`  ${chalk.red(`Compaction failed: ${compactErr.message}`)}`));
        }
        chatContainer.addChild(new Text(''));
        tui.requestRender();
      }
    } catch (err: any) {
      // Emergency compaction on context overflow
      if (isContextOverflow(err) && !overflowRecovered) {
        overflowRecovered = true;
        chatContainer.addChild(new Text(`  ${chalk.yellow('Context overflow. Compacting and retrying...')}`));
        tui.requestRender();

        try {
          const result = await applyCompaction(messages, config, true);
          await saveMessage(sessionPath, { role: 'system', content: `## Context Compacted (Emergency)\n${result.summary}` });
          chatContainer.addChild(new Text(`  ${chalk.green('✓')} ${chalk.dim(`Compacted and retrying...`)}`));
          chatContainer.addChild(new Text(''));
          tui.requestRender();

          // Retry the turn
          await executeAgentTurn(userText);
          return;
        } catch (compactErr: any) {
          chatContainer.addChild(new Text(`  ${chalk.red(`Compaction failed: ${compactErr.message}`)}`));
          chatContainer.addChild(new Text(''));
          tui.requestRender();
        }
      }

      chatContainer.addChild(new Text(`  ${chalk.yellow(`Error: ${err.message}`)}`));
      chatContainer.addChild(new Text(''));
      tui.requestRender();
    } finally {
      editor.disableSubmit = false;
      tui.setFocus(editor);
      tui.requestRender();
    }
  }

  editor.onSubmit = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (config.slashCommands && trimmed.startsWith('/')) {
      await dispatch(trimmed, cmdCtx);
      tui.requestRender();
      return;
    }

    // Parse @filename attachments
    const { text: cleanedText, attachments } = await parseAttachments(trimmed);
    const hasAttachments = attachments.length > 0;

    // Add user message
    chatContainer.addChild(new UserMessageComponent(cleanedText));
    chatContainer.addChild(new Text(''));
    tui.requestRender();

    // Build message for agent
    const userMessage: ChatMessage = hasAttachments
      ? { role: 'user', content: [{ type: 'text', text: cleanedText }, ...attachments] }
      : { role: 'user', content: cleanedText };

    // Save user message
    messages.push(userMessage);
    await saveMessage(sessionPath, userMessage);

    await executeAgentTurn(trimmed);
  };

  tui.start();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
