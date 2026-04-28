import chalk from 'chalk';
import type { MarkdownTheme, EditorTheme } from '@mariozechner/pi-tui';

export const markdownTheme: MarkdownTheme = {
  heading: chalk.cyan.bold,
  link: chalk.cyan.underline,
  linkUrl: chalk.gray,
  code: chalk.yellow,
  codeBlock: chalk.yellow,
  codeBlockBorder: chalk.gray,
  quote: chalk.gray,
  quoteBorder: chalk.gray,
  hr: chalk.gray,
  listBullet: chalk.gray,
  bold: chalk.bold,
  italic: chalk.italic,
  strikethrough: chalk.strikethrough,
  underline: chalk.underline,
};

export const reasoningTheme: MarkdownTheme = {
  ...markdownTheme,
  heading: chalk.gray.bold,
  bold: chalk.gray.bold,
  italic: chalk.gray.italic,
};

export const editorTheme: EditorTheme = {
  borderColor: chalk.gray,
  selectList: {
    selectedPrefix: chalk.cyan,
    selectedText: chalk.white.bold,
    description: chalk.gray,
    scrollInfo: chalk.gray,
    noMatch: chalk.gray,
  },
};
