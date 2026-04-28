import { resolve, relative } from 'path';
import { MAX_TOOL_OUTPUT_CHARS, TOOL_OUTPUT_DIR } from './types.js';

export { MAX_TOOL_OUTPUT_CHARS, TOOL_OUTPUT_DIR };

/** Make a path relative to cwd for display */
export function displayPath(p: string): string {
  const rel = relative(process.cwd(), resolve(p));
  return rel.startsWith('..') || rel.startsWith('/') ? p : rel || '.';
}

/** Supported image extensions */
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp'] as const;

/** Get MIME type for an image extension, or undefined if not supported */
export function getImageMimeType(ext: string): string | undefined {
  switch (ext.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    default:
      return undefined;
  }
}

/** Assert that a path is within the project root (prevents external directory access) */
export function assertInProject(path: string): void {
  const cwd = process.cwd();
  const resolved = resolve(path);
  const rel = relative(cwd, resolved);
  if (rel.startsWith('..') || rel.startsWith('/')) {
    throw new Error(`Path is outside project directory: ${path}`);
  }
}

/** Truncate large output and persist to disk if needed */
export async function truncateOutput(output: string): Promise<{ text: string; persistedPath?: string }> {
  if (output.length <= MAX_TOOL_OUTPUT_CHARS) {
    return { text: output };
  }

  const timestamp = Date.now();
  const filename = `output_${timestamp}.txt`;
  const dir = resolve(TOOL_OUTPUT_DIR);
  const path = resolve(dir, filename);

  await Bun.write(path, output);

  const preview = output.slice(0, 5000);
  const truncatedText =
    preview +
    `\n\n[Output truncated: ${output.length} characters total]` +
    `\n[Full output saved to: ${path}]`;

  return { text: truncatedText, persistedPath: path };
}
