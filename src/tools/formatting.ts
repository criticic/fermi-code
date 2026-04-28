import type { ToolResult } from './types.js';
import { displayPath } from './utils.js';

export function formatToolResult(result: ToolResult): string {
  switch (result.type) {
    case 'text':
      return result.content;
    case 'file_content':
      return result.content;
    case 'file_list':
      return result.entries.join('\n');
    case 'search_results':
      return result.matches.map((m) => `${m.file}:${m.line}: ${m.content}`).join('\n');
    case 'shell_output':
      return result.output;
    case 'file_diff':
      return result.diff;
    case 'error':
      return `Error: ${result.message}`;
  }
}

/** Format a tool result for display in the UI (truncated preview) */
export function formatToolPreview(result: ToolResult): string {
  const text = formatToolResult(result);
  if (text.length > 200) return text.slice(0, 200) + '…';
  return text;
}

/** Summarize tool args for UI display */
export function summarizeToolArgs(name: string, args: Record<string, unknown>): string {
  const key =
    {
      shell: 'command',
      file_read: 'path',
      file_write: 'path',
      file_edit: 'path',
      glob: 'pattern',
      grep: 'pattern',
      list_dir: 'path',
      web_search: 'query',
      my_tool: 'param',
      task: 'description',
    }[name] ?? Object.keys(args)[0];
  if (!key || !(key in args)) return '';
  const val = String(args[key]);
  const display = key === 'path' ? displayPath(val) : val;
  return `${key}=${display.length > 40 ? display.slice(0, 40) + '…' : display}`;
}

/** Summarize tool result for UI display */
export function summarizeToolResult(name: string, result: ToolResult): string {
  switch (result.type) {
    case 'file_content':
      return `${result.totalLines} lines`;
    case 'file_list':
      return `${result.entries.length} entries`;
    case 'search_results':
      return `${result.matches.length} matches`;
    case 'shell_output':
      if (result.timedOut) return 'timed out';
      return result.exitCode === 0 ? 'done' : `exit ${result.exitCode}`;
    case 'file_diff':
      return `${result.editsApplied} edits`;
    case 'text':
      return `${result.content.length} chars`;
    case 'error':
      return `error: ${result.message}`;
    default:
      return '';
  }
}
