export function defaultSleep(ms: number): Promise<void>;
export function isTransientError(error: unknown): boolean;
export function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options?: {
    attempts?: number;
    baseMs?: number;
    retryAll?: boolean;
    sleep?: (ms: number) => Promise<void>;
    shouldRetry?: (error: unknown, attempt: number) => boolean;
  },
): Promise<T>;
