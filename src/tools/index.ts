import type { AgentConfig } from '../config.js';
import { baseTools, baseToolMetadata } from './registry.js';
import { createTaskTool, taskMeta, type SubagentActivityEvent } from './task.js';

export { baseTools, baseToolMetadata } from './registry.js';
export { type SubagentActivityEvent } from './task.js';

export function createTools(config: AgentConfig, onSubagentActivity?: (event: SubagentActivityEvent) => void) {
  return {
    ...baseTools,
    task: createTaskTool(config, onSubagentActivity),
  };
}

export function createToolMetadata() {
  return {
    ...baseToolMetadata,
    task: taskMeta,
  };
}

export { type ToolMetadata, type ToolResult } from './types.js';
export { formatToolResult, formatToolPreview, summarizeToolArgs, summarizeToolResult } from './formatting.js';
export { displayPath } from './utils.js';
