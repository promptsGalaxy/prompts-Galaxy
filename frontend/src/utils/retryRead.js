// Retry only explicitly selected, idempotent reads. Never retry cancellations,
// authorization failures, rate limits, or mutations.
const retryableCodes = new Set(["ERR_NETWORK", "ECONNABORTED", "ETIMEDOUT"]);
const retryableStatuses = new Set([408, 500, 502, 503, 504]);

function abortError(signal) {
  return signal?.reason ?? new DOMException("Request aborted", "AbortError");
}

function waitForRetry(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function retryRead(request, { signal, delayMs = 500 + Math.floor(Math.random() * 500) } = {}) {
  if (signal?.aborted) throw abortError(signal);
  try {
    return await request();
  } catch (error) {
    if (signal?.aborted || error?.code === "ERR_CANCELED" || error?.name === "AbortError") throw error;
    const retryable = error?.response
      ? retryableStatuses.has(error.response.status)
      : retryableCodes.has(error?.code);
    if (!retryable) throw error;
    await waitForRetry(delayMs, signal);
    if (signal?.aborted) throw abortError(signal);
    return request();
  }
}
