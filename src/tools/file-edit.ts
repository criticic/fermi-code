import { tool } from 'ai';
import { z } from 'zod';
import type { ToolMetadata, ToolResult } from './types.js';
import { assertInProject } from './utils.js';

export const fileEditTool = tool({
  description: 'Apply search-and-replace edits to a file with diff output',
  inputSchema: z.object({
    path: z.string().describe('Absolute path to the file'),
    edits: z.array(
      z.object({
        old_text: z.string().describe('Text to search for'),
        new_text: z.string().describe('Replacement text'),
      }),
    ).describe('Array of edits to apply'),
  }),
  execute: async ({ path, edits }): Promise<ToolResult> => {
    try {
      assertInProject(path);
      const content = await Bun.file(path).text();
      let result = content;
      const applied: { old_text: string; new_text: string }[] = [];

      for (const edit of edits) {
        const replacer = findReplacer(result, edit.old_text);
        if (!replacer) {
          return { type: 'error', message: `old_text not found in ${path}: "${edit.old_text.slice(0, 50)}"` };
        }
        result = replacer.replace(result, edit.old_text, edit.new_text);
        applied.push(edit);
      }

      await Bun.write(path, result);

      // Generate unified diff
      const originalLines = content.split('\n');
      const resultLines = result.split('\n');
      const diff = generateDiff(path, originalLines, resultLines);

      return { type: 'file_diff', path, editsApplied: applied.length, diff };
    } catch (err: any) {
      if (err.code === 'ENOENT') return { type: 'error', message: `File not found: ${path}` };
      if (err.code === 'EACCES') return { type: 'error', message: `Permission denied: ${path}` };
      return { type: 'error', message: err.message };
    }
  },
});

export const fileEditMeta: ToolMetadata = {
  name: 'file_edit',
  description: 'Apply search-and-replace edits to a file with diff output',
  isReadOnly: false,
  isDestructive: true,
  userFacingName: 'Edit file',
  promptSnippet: 'Search-and-replace edits with diff output',
  promptGuidelines: [
    'Use file_edit instead of sed or awk — it validates changes and shows a diff.',
    'Ensure old_text is unique in the file, or provide more surrounding context.',
    'Preserve exact indentation (tabs/spaces) from the original file.',
    'For multiple edits to the same file, batch them in a single call.',
  ],
};

// ── Fuzzy matching strategies ────────────────────────────────────────────────

interface Replacer {
  name: string;
  replace(text: string, oldText: string, newText: string): string;
}

function findReplacer(text: string, oldText: string): Replacer | null {
  const strategies: Replacer[] = [
    {
      name: 'exact',
      replace: (t, o, n) => t.replace(o, n),
    },
    {
      name: 'line-trimmed',
      replace: (t, o, n) => {
        const oldTrimmed = o.split('\n').map((l) => l.trim()).join('\n');
        const regex = new RegExp(escapeRegex(oldTrimmed).replace(/\\s\+/g, '\\s+'), 'g');
        return t.replace(regex, n);
      },
    },
    {
      name: 'whitespace-normalized',
      replace: (t, o, n) => {
        const oldNormalized = o.replace(/\s+/g, '\\s+');
        const regex = new RegExp(escapeRegex(oldNormalized), 'g');
        return t.replace(regex, n);
      },
    },
    {
      name: 'fuzzy-levenshtein',
      replace: (t, o, n) => {
        const idx = fuzzyFind(t, o);
        if (idx === -1) return t;
        return t.slice(0, idx) + n + t.slice(idx + o.length);
      },
    },
  ];

  for (const strategy of strategies) {
    const test = strategy.replace(text, oldText, '');
    if (test !== text) {
      // Return a replacer that only replaces the first occurrence
      return {
        name: strategy.name,
        replace: (t, o, n) => {
          const result = strategy.replace(t, o, n);
          // Only replace first occurrence
          if (result === t) return t;
          const idx = t.indexOf(o);
          if (idx !== -1 && strategy.name === 'exact') {
            return t.slice(0, idx) + n + t.slice(idx + o.length);
          }
          return result;
        },
      };
    }
  }
  return null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Find the best fuzzy match using Levenshtein distance within 10% threshold */
function fuzzyFind(text: string, pattern: string): number {
  if (pattern.length === 0) return 0;
  const threshold = Math.ceil(pattern.length * 0.1);
  let bestIdx = -1;
  let bestDist = Infinity;

  for (let i = 0; i <= text.length - pattern.length; i++) {
    const substr = text.slice(i, i + pattern.length);
    const dist = levenshtein(substr, pattern);
    if (dist <= threshold && dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m]![n]!;
}

function generateDiff(path: string, oldLines: string[], newLines: string[]): string {
  const diff: string[] = [`--- ${path}`, `+++ ${path}`];
  let i = 0, j = 0;

  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      i++;
      j++;
      continue;
    }

    const oldStart = i;
    const newStart = j;
    let oldCount = 0;
    let newCount = 0;

    while (i < oldLines.length && (j >= newLines.length || oldLines[i] !== newLines[j])) {
      i++;
      oldCount++;
    }
    while (j < newLines.length && (i >= oldLines.length || oldLines[i] !== newLines[j])) {
      j++;
      newCount++;
    }

    const contextBefore = Math.max(0, oldStart - 2);
    const contextAfter = Math.min(oldLines.length, i + 2);

    diff.push(`@@ -${oldStart + 1},${oldCount} +${newStart + 1},${newCount} @@`);
    for (let k = contextBefore; k < oldStart; k++) {
      diff.push(` ${oldLines[k]}`);
    }
    for (let k = oldStart; k < oldStart + oldCount; k++) {
      diff.push(`-${oldLines[k]}`);
    }
    for (let k = newStart; k < newStart + newCount; k++) {
      diff.push(`+${newLines[k]}`);
    }
    for (let k = i; k < contextAfter; k++) {
      diff.push(` ${oldLines[k]}`);
    }
  }

  return diff.join('\n');
}
