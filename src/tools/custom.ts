import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';

export const myCustomTool = tool({
  description: 'Describe what this tool does',
  inputSchema: z.object({
    param: z.string().describe('Description of the parameter'),
  }),
  execute: async ({ param }): Promise<ToolResult> => {
    return { type: 'text', content: `Custom tool result: ${param}` };
  },
});

export const myCustomMeta: ToolMetadata = {
  name: 'my_tool',
  description: 'Describe what this tool does',
  isReadOnly: true,
  isDestructive: false,
  userFacingName: 'Custom tool',
  promptSnippet: 'Custom user-defined tool',
  promptGuidelines: [
    'This is a custom tool. Update its description and behavior as needed.',
  ],
};
