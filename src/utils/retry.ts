export interface RetryOptions {
  maxRetries?: number;
  shouldRetry?: (err: any) => boolean;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxRetries = 3,
    shouldRetry = (err) => {
      const s = err?.status ?? err?.statusCode;
      return s === 429 || (s >= 500 && s < 600);
    },
    baseDelayMs = 1000,
    maxDelayMs = 30000,
  } = options;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      if (!shouldRetry(err) || attempt === maxRetries) throw err;
      await new Promise((r) => setTimeout(r, Math.min(baseDelayMs * 2 ** attempt, maxDelayMs)));
    }
  }
  throw new Error('Unreachable');
}
