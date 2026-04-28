import { mkdir, readdir, appendFile } from 'node:fs/promises';
import { join } from 'path';

import type { ChatMessage } from './types.js';

interface SessionEntry {
  timestamp: string;
  message: ChatMessage;
}

export async function initSessionDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export async function saveMessage(sessionPath: string, message: ChatMessage): Promise<void> {
  const entry: SessionEntry = {
    timestamp: new Date().toISOString(),
    message,
  };
  await appendFile(sessionPath, JSON.stringify(entry) + '\n');
}

export async function loadSession(sessionPath: string): Promise<ChatMessage[]> {
  const file = Bun.file(sessionPath);
  if (!(await file.exists())) return [];

  const text = await file.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        const entry: SessionEntry = JSON.parse(line);
        return entry.message;
      } catch {
        return null;
      }
    })
    .filter((m): m is ChatMessage => m !== null && (m.role === 'user' || m.role === 'assistant' || m.role === 'system'));
}

export async function listSessions(dir: string): Promise<string[]> {
  const entries = await readdir(dir).catch(() => [] as string[]);
  return entries.filter((f: string) => f.endsWith('.jsonl')).sort();
}

export function newSessionPath(dir: string): string {
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  return join(dir, `${id}.jsonl`);
}
