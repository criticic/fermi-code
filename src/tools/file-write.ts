import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject } from './utils.js';

export const fileWriteTool = tool({
  description: 'Write content to a file, creating parent directories if needed',
  inputSchema: z.object({
    path: z.string().describe('Absolute path to the file'),
    content: z.string().describe('Content to write'),
  }),
  execute: async ({ path, content }): Promise<ToolResult> => {
    try {
      assertInProject(path);
      await Bun.write(path, content);
      return { type: 'text', content: `Written ${content.length} bytes to ${path}` };
    } catch (err: any) {
      return { type: 'error', message: err.message };
    }
  },
});

export const fileWriteMeta: ToolMetadata = {
  name: 'file_write',
  description: 'Write content to a file, creating parent directories if needed',
  isReadOnly: false,
  isDestructive: true,
  userFacingName: 'Write file',
  promptSnippet: 'Write or overwrite a file',
  promptGuidelines: [
    'Use file_write for new files or complete rewrites.',
    'Double-check the path before writing to avoid overwriting the wrong file.',
    'Parent directories are created automatically.',
  ],
};
