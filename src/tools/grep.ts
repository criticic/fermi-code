import { tool } from 'ai';
import { z } from 'zod';
import { readdir } from 'node:fs/promises';
import { join } from 'path';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject } from './utils.js';

export const grepTool = tool({
  description: 'Search file contents by regex',
  inputSchema: z.object({
    pattern: z.string().describe('Regex pattern to search for'),
    path: z.string().optional().describe('Directory or file to search (default: cwd)'),
    glob: z.string().optional().describe('File filter, e.g. "*.ts"'),
    ignoreCase: z.boolean().optional(),
  }),
  execute: async ({ pattern, path, glob, ignoreCase }): Promise<ToolResult> => {
    try {
      const target = path || process.cwd();
      assertInProject(target);
      const flags = ignoreCase ? 'i' : '';

      // Try ripgrep first
      try {
        const args = ['--json', '-n', '-C', '1', '--max-count', '100'];
        if (ignoreCase) args.push('-i');
        if (glob) args.push('-g', glob);
        args.push(pattern, target);

        const proc = Bun.spawn(['rg', ...args], { stdout: 'pipe', stderr: 'pipe' });
        const stdout = await Bun.readableStreamToText(proc.stdout);
        await proc.exited;

        const lines = stdout.split('\n').filter(Boolean);
        const matches: { file: string; line: number; content: string }[] = [];

        for (const line of lines) {
          try {
            const obj = JSON.parse(line);
            if (obj.type === 'match') {
              for (const m of obj.data.submatches) {
                matches.push({
                  file: obj.data.path?.text || target,
                  line: obj.data.line_number,
                  content: obj.data.lines?.text || '',
                });
              }
            }
          } catch { /* skip invalid json */ }
        }

        return { type: 'search_results', matches: matches.slice(0, 100) };
      } catch {
        // Fallback to Node.js implementation
      }

      // Node fallback
      const regex = new RegExp(pattern, flags);
      const results: { file: string; line: number; content: string }[] = [];
      const globMatcher = glob ? new Bun.Glob(glob) : null;

      async function searchDir(dir: string): Promise<void> {
        const entries = await readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name === 'node_modules' || entry.name === '.git') continue;
          const fullPath = join(dir, entry.name);
          if (entry.isDirectory()) {
            await searchDir(fullPath);
          } else if (entry.isFile()) {
            if (globMatcher && !globMatcher.match(entry.name)) continue;
            try {
              const content = await Bun.file(fullPath).text();
              const lines = content.split('\n');
              for (let i = 0; i < lines.length; i++) {
                const line = lines[i]!;
                if (regex.test(line)) {
                  results.push({ file: fullPath, line: i + 1, content: line });
                  if (results.length >= 100) return;
                }
              }
            } catch { /* skip unreadable */ }
          }
        }
      }

      const targetStat = await Bun.file(target).stat();
      if (targetStat.isDirectory()) {
        await searchDir(target);
      } else {
        const content = await Bun.file(target).text();
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i]!;
          if (regex.test(line)) {
            results.push({ file: target, line: i + 1, content: line });
            if (results.length >= 100) break;
          }
        }
      }

      return { type: 'search_results', matches: results };
    } catch (err: any) {
      return { type: 'error', message: err.message };
    }
  },
});

export const grepMeta: ToolMetadata = {
  name: 'grep',
  description: 'Search file contents by regex',
  isReadOnly: true,
  isDestructive: false,
  userFacingName: 'Grep',
  promptSnippet: 'Search file contents by regex',
  promptGuidelines: [
    'Use grep to search for text patterns across files.',
    'Prefer grep over shell grep for better output formatting.',
    'Supports regex patterns, file glob filters, and case-insensitive search.',
    'Results are limited to 100 matches.',
  ],
};
