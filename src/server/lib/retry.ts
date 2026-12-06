export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
}

function defaultShouldRetry(error: unknown): boolean {
  if (error instanceof Error) {
    const statusMatch = /\b(429|503|502|504)\b/.exec(error.message);
    if (statusMatch) {
      return true;
    }
  }

  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status: unknown }).status;
    return status === 429 || status === 503 || status === 502 || status === 504;
  }

  return false;
}

export async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxAttempts = 4,
    initialDelayMs = 500,
    maxDelayMs = 8000,
    shouldRetry = defaultShouldRetry,
  } = options;

  let attempt = 0;
  let delayMs = initialDelayMs;

  while (true) {
    attempt += 1;
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxAttempts || !shouldRetry(error)) {
        throw error;
      }

      const jitter = Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, delayMs + jitter));
      delayMs = Math.min(delayMs * 2, maxDelayMs);
    }
  }
}
