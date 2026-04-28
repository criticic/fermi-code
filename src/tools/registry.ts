import { fileReadTool, fileReadMeta } from './file-read.js';
import { fileWriteTool, fileWriteMeta } from './file-write.js';
import { fileEditTool, fileEditMeta } from './file-edit.js';
import { globTool, globMeta } from './glob.js';
import { grepTool, grepMeta } from './grep.js';
import { listDirTool, listDirMeta } from './list-dir.js';
import { shellTool, shellMeta } from './shell.js';
import { myCustomTool, myCustomMeta } from './custom.js';
import type { ToolMetadata } from './types.js';

const registry = [
  { name: 'file_read', tool: fileReadTool, meta: fileReadMeta },
  { name: 'file_write', tool: fileWriteTool, meta: fileWriteMeta },
  { name: 'file_edit', tool: fileEditTool, meta: fileEditMeta },
  { name: 'glob', tool: globTool, meta: globMeta },
  { name: 'grep', tool: grepTool, meta: grepMeta },
  { name: 'list_dir', tool: listDirTool, meta: listDirMeta },
  { name: 'shell', tool: shellTool, meta: shellMeta },
  { name: 'my_tool', tool: myCustomTool, meta: myCustomMeta },
];

export {
  fileReadTool,
  fileReadMeta,
  fileWriteTool,
  fileWriteMeta,
  fileEditTool,
  fileEditMeta,
  globTool,
  globMeta,
  grepTool,
  grepMeta,
  listDirTool,
  listDirMeta,
  shellTool,
  shellMeta,
  myCustomTool,
  myCustomMeta,
};

export const baseTools = Object.fromEntries(registry.map((r) => [r.name, r.tool]));

export const baseToolMetadata: Record<string, ToolMetadata> = Object.fromEntries(
  registry.map((r) => [r.name, r.meta]),
);
