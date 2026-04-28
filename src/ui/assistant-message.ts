import chalk from 'chalk';
import { Container, Markdown, Text } from '@mariozechner/pi-tui';
import { markdownTheme, reasoningTheme } from './themes.js';
import type { ToolResult } from '../tools/types.js';
import { summarizeToolArgs, summarizeToolResult } from '../tools/formatting.js';

export type SubagentBlock =
  | { type: 'reasoning'; text: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; callId: string; name: string; args: Record<string, unknown>; done: boolean; result?: ToolResult };

export type SubagentContainerBlock = {
  type: 'subagent';
  callId: string;
  description: string;
  subagentType: string;
  done: boolean;
  blocks: SubagentBlock[];
};

export type TopLevelBlock =
  | { type: 'reasoning'; text: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; callId: string; name: string; args: Record<string, unknown>; done: boolean; result?: ToolResult }
  | SubagentContainerBlock;

function renderBlockLine(
  block: SubagentBlock | TopLevelBlock,
  indent: string,
): Text | Markdown | null {
  if (block.type === 'reasoning') {
    return new Text(`${indent}${chalk.gray.italic(block.text)}`, 0, 0);
  }
  if (block.type === 'text') {
    return new Markdown(block.text, 0, 0, markdownTheme);
  }
  if (block.type === 'tool') {
    const icon = block.done ? chalk.green('✓') : chalk.yellow('⚡');
    const argStr = summarizeToolArgs(block.name, block.args);
    const resultStr = block.result ? summarizeToolResult(block.name, block.result) : '';
    const parts = [`${indent}${icon} ${chalk.bold(block.name)}`];
    if (argStr) parts.push(chalk.dim(argStr));
    if (resultStr) parts.push(chalk.gray(`→ ${resultStr}`));
    return new Text(parts.join(' '), 0, 0);
  }
  return null;
}

/** Component that shows assistant reasoning + text + tools. */
export class AssistantMessageComponent extends Container {
  private contentContainer = new Container();
  private blocks: TopLevelBlock[] = [];

  constructor() {
    super();
    this.addChild(this.contentContainer);
  }

  private renderSubagentBlock(block: SubagentContainerBlock): void {
    const header = `  ▸ ${chalk.cyan(block.subagentType)}: ${chalk.dim(block.description)}`;
    this.contentContainer.addChild(new Text(header, 0, 0));

    for (const sub of block.blocks) {
      const child = renderBlockLine(sub, '    ');
      if (child) this.contentContainer.addChild(child);
    }

    if (block.done) {
      this.contentContainer.addChild(new Text(`  ▸ ${chalk.cyan(block.subagentType)} done`, 0, 0));
    }
  }

  private rebuild(): void {
    this.contentContainer.clear();
    for (const block of this.blocks) {
      if (block.type === 'subagent') {
        this.renderSubagentBlock(block);
      } else {
        const child = renderBlockLine(block, '  ');
        if (child) this.contentContainer.addChild(child);
      }
    }
  }

  addReasoning(delta: string): void {
    const last = this.blocks[this.blocks.length - 1];
    if (last && last.type === 'reasoning') {
      last.text += delta;
    } else {
      this.blocks.push({ type: 'reasoning', text: delta });
    }
    this.rebuild();
  }

  addText(delta: string): void {
    const last = this.blocks[this.blocks.length - 1];
    if (last && last.type === 'text') {
      last.text += delta;
    } else {
      this.blocks.push({ type: 'text', text: delta });
    }
    this.rebuild();
  }

  addToolCall(name: string, callId: string, args: Record<string, unknown>): void {
    this.blocks.push({ type: 'tool', callId, name, args, done: false });
    this.rebuild();
  }

  addToolResult(name: string, callId: string, result?: ToolResult): void {
    const block = this.blocks.find(
      (b): b is Extract<TopLevelBlock, { type: 'tool' }> =>
        b.type === 'tool' && b.callId === callId,
    );
    if (block) {
      block.done = true;
      block.result = result;
      this.rebuild();
    }
  }

  addSubagentStart(callId: string, description: string, subagentType: string): void {
    this.blocks.push({ type: 'subagent', callId, description, subagentType, done: false, blocks: [] });
    this.rebuild();
  }

  addSubagentText(description: string, delta: string): void {
    const block = this.findSubagentBlock(description);
    if (!block) return;
    const last = block.blocks[block.blocks.length - 1];
    if (last && last.type === 'text') {
      last.text += delta;
    } else {
      block.blocks.push({ type: 'text', text: delta });
    }
    this.rebuild();
  }

  addSubagentReasoning(description: string, delta: string): void {
    const block = this.findSubagentBlock(description);
    if (!block) return;
    const last = block.blocks[block.blocks.length - 1];
    if (last && last.type === 'reasoning') {
      last.text += delta;
    } else {
      block.blocks.push({ type: 'reasoning', text: delta });
    }
    this.rebuild();
  }

  addSubagentToolCall(description: string, name: string, callId: string, args: Record<string, unknown>): void {
    const block = this.findSubagentBlock(description);
    if (!block) return;
    block.blocks.push({ type: 'tool', callId, name, args, done: false });
    this.rebuild();
  }

  addSubagentToolResult(description: string, name: string, callId: string, result?: ToolResult): void {
    const block = this.findSubagentBlock(description);
    if (!block) return;
    const toolBlock = block.blocks.find(
      (b): b is SubagentBlock & { type: 'tool' } => b.type === 'tool' && b.callId === callId,
    );
    if (toolBlock) {
      toolBlock.done = true;
      toolBlock.result = result;
      this.rebuild();
    }
  }

  addSubagentEnd(description: string): void {
    const block = this.findSubagentBlock(description);
    if (!block) return;
    block.done = true;
    this.rebuild();
  }

  private findSubagentBlock(description: string): SubagentContainerBlock | undefined {
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i]!;
      if (b.type === 'subagent' && !b.done && b.description === description) {
        return b as SubagentContainerBlock;
      }
    }
    return undefined;
  }
}
