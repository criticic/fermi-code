import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';
import { truncateOutput } from './utils.js';

export const shellTool = tool({
  description: 'Execute a shell command and return output',
  inputSchema: z.object({
    command: z.string().describe('Shell command to execute'),
    timeout: z.number().optional().describe('Timeout in seconds (default: 120)'),
  }),
  execute: async ({ command, timeout }): Promise<ToolResult> => {
    const shell = Bun.env.SHELL || '/bin/bash';
    const seconds = timeout || 120;

    const proc = Bun.spawn([shell, '-c', command], {
      stdout: 'pipe',
      stderr: 'pipe',
    });

    // Manual timeout handling
    const timeoutId = setTimeout(() => {
      proc.kill('SIGTERM');
      setTimeout(() => proc.kill('SIGKILL'), 5000);
    }, seconds * 1000);

    try {
      const stdout = await Bun.readableStreamToText(proc.stdout);
      const stderr = await Bun.readableStreamToText(proc.stderr);
      const exitCode = await proc.exited;
      clearTimeout(timeoutId);

      const output = stdout + stderr;
      const lines = output.split('\n');
      const last2000 = lines.slice(-2000).join('\n');

      const { text, persistedPath } = await truncateOutput(last2000);

      return {
        type: 'shell_output',
        output: text,
        exitCode,
        ...(persistedPath && { persistedPath }),
      };
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (proc.killed) {
        return { type: 'shell_output', output: '', exitCode: 1, timedOut: true };
      }
      return { type: 'error', message: err.message };
    }
  },
});

export const shellMeta: ToolMetadata = {
  name: 'shell',
  description: 'Execute a shell command and return output',
  isReadOnly: false,
  isDestructive: true,
  userFacingName: 'Shell',
  promptSnippet: 'Execute shell commands (git, npm, docker, etc.)',
  promptGuidelines: [
    'Use shell for terminal operations like git, npm, docker, etc.',
    'DO NOT use shell for file operations — use file_read, file_write, file_edit, glob, grep instead.',
    'Be careful with destructive commands (rm, mv, etc.).',
    'Commands run in the current working directory by default.',
  ],
};
