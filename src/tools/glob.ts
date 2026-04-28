import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject } from './utils.js';

export const globTool = tool({
  description: 'Find files by glob pattern',
  inputSchema: z.object({
    pattern: z.string().describe('Glob pattern, e.g. "src/**/*.ts"'),
    path: z.string().optional().describe('Directory to search in (default: cwd)'),
  }),
  execute: async ({ pattern, path }): Promise<ToolResult> => {
    try {
      const cwd = path || process.cwd();
      assertInProject(cwd);
      const glob = new Bun.Glob(pattern);
      const matches: string[] = [];
      for await (const file of glob.scan(cwd)) {
        matches.push(file);
        if (matches.length >= 1000) break;
      }
      return { type: 'file_list', path: cwd, entries: matches };
    } catch (err: any) {
      return { type: 'error', message: err.message };
    }
  },
});

export const globMeta: ToolMetadata = {
  name: 'glob',
  description: 'Find files by glob pattern',
  isReadOnly: true,
  isDestructive: false,
  userFacingName: 'Glob',
  promptSnippet: 'Find files by glob pattern',
  promptGuidelines: [
    'Use glob to discover files by pattern (e.g. "src/**/*.ts").',
    'Prefer glob over shell find/ls for file discovery.',
    'Results are limited to 1000 matches.',
  ],
};
