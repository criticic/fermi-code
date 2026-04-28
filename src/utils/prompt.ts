/** Build the environment section shared between system prompts. */
export function buildEnvironmentSection(cwd: string): string {
  const date = new Date().toDateString();
  const platform = process.platform;

  return [
    '# Environment',
    `  Working directory: ${cwd}`,
    `  Platform: ${platform}`,
    `  Today's date: ${date}`,
  ].join('\n');
}
