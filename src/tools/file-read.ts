import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject, truncateOutput, getImageMimeType } from './utils.js';

export const fileReadTool = tool({
  description: 'Read the text contents of a file. For images, use @filename attachment instead.',
  inputSchema: z.object({
    path: z.string().describe('Absolute path to the file'),
    offset: z.number().optional().describe('Start reading from this line (1-indexed)'),
    limit: z.number().optional().describe('Maximum number of lines to return'),
  }),
  execute: async ({ path, offset, limit }): Promise<ToolResult> => {
    try {
      assertInProject(path);
      const fileStat = await Bun.file(path).stat();
      if (fileStat.isDirectory()) {
        return { type: 'error', message: `Path is a directory: ${path}` };
      }

      const ext = path.split('.').pop()?.toLowerCase();
      const mimeType = ext ? getImageMimeType(ext) : undefined;
      if (mimeType) {
        const stat = await Bun.file(path).stat();
        const size = stat.size;
        return {
          type: 'text',
          content: `[Image file: ${path}\nType: ${mimeType}\nSize: ${(size / 1024).toFixed(1)} KB\n\nNote: To analyze this image, attach it directly to your message instead of using file_read.]`,
        };
      }

      const content = await Bun.file(path).text();
      const lines = content.split('\n');

      const start = offset ? offset - 1 : 0;
      const end = limit ? start + limit : lines.length;
      const slice = lines.slice(start, end);

      const { text } = await truncateOutput(slice.join('\n'));

      return {
        type: 'file_content',
        path,
        content: text,
        totalLines: lines.length,
        ...(end < lines.length && { truncated: true, nextOffset: end + 1 }),
      };
    } catch (err: any) {
      if (err.code === 'ENOENT') return { type: 'error', message: `File not found: ${path}` };
      if (err.code === 'EACCES') return { type: 'error', message: `Permission denied: ${path}` };
      return { type: 'error', message: err.message };
    }
  },
});

export const fileReadMeta: ToolMetadata = {
  name: 'file_read',
  description: 'Read the contents of a file at the given path',
  isReadOnly: true,
  isDestructive: false,
  userFacingName: 'Read file',
  promptSnippet: 'Read text file contents (not images)',
  promptGuidelines: [
    'Use file_read to examine text files instead of cat, head, or tail.',
    'Supports line ranges via offset and limit parameters.',
    'For images, tell the user to attach them with @filename instead.',
  ],
};
