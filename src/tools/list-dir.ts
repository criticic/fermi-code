import { tool } from 'ai';
import { z } from 'zod';
import { readdir } from 'node:fs/promises';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject } from './utils.js';

export const listDirTool = tool({
  description: 'List directory contents',
  inputSchema: z.object({
    path: z.string().optional().describe('Directory path (default: cwd)'),
  }),
  execute: async ({ path }): Promise<ToolResult> => {
    try {
      const target = path || process.cwd();
      assertInProject(target);
      const entries = await readdir(target, { withFileTypes: true });
      const sorted = entries
        .sort((a: any, b: any) => a.name.localeCompare(b.name))
        .map((e: any) => (e.isDirectory() ? `${e.name}/` : e.name));
      return { type: 'file_list', path: target, entries: sorted.slice(0, 500) };
    } catch (err: any) {
      if (err.code === 'ENOENT') return { type: 'error', message: `Directory not found: ${path}` };
      if (err.code === 'EACCES') return { type: 'error', message: `Permission denied: ${path}` };
      return { type: 'error', message: err.message };
    }
  },
});

export const listDirMeta: ToolMetadata = {
  name: 'list_dir',
  description: 'List directory contents',
  isReadOnly: true,
  isDestructive: false,
  userFacingName: 'List directory',
  promptSnippet: 'List directory contents',
  promptGuidelines: [
    'Use list_dir to explore directory structure.',
    'Directories are shown with a trailing slash (/).',
    'Results are limited to 500 entries.',
  ],
};
