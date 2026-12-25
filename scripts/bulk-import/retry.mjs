import { RETRY_ATTEMPTS, RETRY_BASE_MS } from "./constants.mjs";

export function defaultSleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function isTransientError(error) {
  if (!error) return false;
  const status = Number(error.statusCode ?? error.status ?? error.code);
  if (status === 408 || status === 429 || status >= 500) return true;
  const message = String(error.message ?? error).toLowerCase();
  return (
    message.includes("timeout") ||
    message.includes("temporar") ||
    message.includes("econnreset") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("503") ||
    message.includes("502") ||
    message.includes("504")
  );
}

/**
 * @template T
 * @param {(attempt: number) => Promise<T>} operation
 * @param {{
 *   attempts?: number,
 *   baseMs?: number,
 *   retryAll?: boolean,
 *   sleep?: (ms: number) => Promise<void>,
 *   shouldRetry?: (error: unknown, attempt: number) => boolean,
 * }} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(operation, options = {}) {
  const attempts = options.attempts ?? RETRY_ATTEMPTS;
  const baseMs = options.baseMs ?? RETRY_BASE_MS;
  const sleep = options.sleep ?? defaultSleep;
  const shouldRetry = options.shouldRetry ?? ((error) => isTransientError(error) || options.retryAll === true);

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      const retry = attempt < attempts && shouldRetry(error, attempt);
      if (!retry) throw error;
      await sleep(baseMs * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}
