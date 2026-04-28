/** Maximum size before persisting tool output to disk */
export const MAX_TOOL_OUTPUT_CHARS = 100_000;

/** Directory for persisted tool outputs */
export const TOOL_OUTPUT_DIR = '.sessions/tool-output';

export interface ToolMetadata {
  name: string;
  description: string;
  isReadOnly: boolean;
  isDestructive: boolean;
  userFacingName: string;
  /** One-line description for the "Available Tools:" list in the system prompt */
  promptSnippet: string;
  /** Extra guideline bullets injected into the system prompt when this tool is active */
  promptGuidelines: string[];
}

export type ToolResult =
  | { type: 'text'; content: string }
  | { type: 'file_content'; path: string; content: string; totalLines: number; truncated?: boolean; nextOffset?: number }
  | { type: 'file_list'; path: string; entries: string[] }
  | { type: 'search_results'; matches: Array<{ file: string; line: number; content: string }> }
  | { type: 'shell_output'; output: string; exitCode: number; timedOut?: boolean }
  | { type: 'file_diff'; path: string; editsApplied: number; diff: string }
  | { type: 'error'; message: string };
