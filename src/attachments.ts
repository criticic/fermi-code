import { resolve } from 'path';
import type { ContentPart } from './types.js';
import { getImageMimeType } from './tools/utils.js';

/** Parse @filename references and return text with attachments */
export async function parseAttachments(text: string): Promise<{ text: string; attachments: ContentPart[] }> {
  // Match @filename, @"file name", or @'file name'
  const atRegex = /@("([^"]+)"|'([^']+)'|([^\s"'@]+))/g;
  const attachments: ContentPart[] = [];
  let cleaned = text;
  let match: RegExpExecArray | null;

  while ((match = atRegex.exec(text)) !== null) {
    const filePath = (match[2] ?? match[3] ?? match[4])!; // group 2=dbl-quoted, 3=single-quoted, 4=unquoted
    const fullMatch = match[0]!;
    try {
      const resolved = resolve(process.cwd(), filePath);
      const stat = await Bun.file(resolved).stat();
      if (stat.isDirectory()) continue;

      const ext = filePath.split('.').pop()?.toLowerCase();
      const isImage = ext && getImageMimeType(ext) !== undefined;

      if (isImage) {
        const data = await Bun.file(resolved).bytes();
        const mimeType = getImageMimeType(ext!);
        const base64 = Buffer.from(data).toString('base64');
        attachments.push({ type: 'image', image: base64, mimeType });
        cleaned = cleaned.replace(fullMatch, `[attached: ${filePath}]`);
      } else {
        const content = await Bun.file(resolved).text();
        attachments.push({ type: 'text', text: `\n--- Content of ${filePath} ---\n${content}\n--- End of ${filePath} ---\n` });
        cleaned = cleaned.replace(fullMatch, `[attached: ${filePath}]`);
      }
    } catch {
      // File not found or unreadable, leave @reference as-is
    }
  }

  return { text: cleaned, attachments };
}
