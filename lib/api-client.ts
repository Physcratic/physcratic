import type { SWRConfiguration } from "swr";

export const API_READ_TIMEOUT_MS = 20_000;
export const API_WRITE_TIMEOUT_MS = 60_000;

type ApiFailure = "http" | "network" | "timeout" | "invalid-response";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly kind: ApiFailure,
    readonly status?: number,
    /** True when the message is the server's own words rather than this client's fallback. */
    readonly serverMessage = false,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

/**
 * This client's own words, used when the server gave none. A read changes nothing, so it can be tried again.
 * A write that timed out, lost its connection, got an unreadable reply or a server error may have gone through.
 */
export const apiClientMessages = {
  readOffline: "We couldn't load this. Check your connection and try again.",
  readSlow: "We couldn't load this. It took too long. Try again.",
  readFailed: "We couldn't load this. Try again.",
  writeUnsure: "We're not sure this saved. Reload to check before you try again.",
  writeRefused: "This didn't save. Try again.",
} as const;

export function shouldRetryApiRead(error: unknown) {
  if (!(error instanceof ApiRequestError)) return false;
  if (error.kind === "network" || error.kind === "timeout") return true;
  // Rate limits need the server's cooldown, not a blind background retry.
  return (
    error.kind === "http" &&
    (error.status === 408 ||
      (error.status !== undefined && error.status >= 500 && error.status < 600))
  );
}

export const apiReadSWRConfig = {
  errorRetryCount: 2,
  errorRetryInterval: 5_000,
  shouldRetryOnError: shouldRetryApiRead,
} satisfies SWRConfiguration;

export async function fetchJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const callerSignal = init?.signal;
  callerSignal?.throwIfAborted();
  const controller = new AbortController();
  const timeoutReason = new DOMException("Request deadline exceeded", "TimeoutError");
  const isRead = ["GET", "HEAD"].includes((init?.method ?? "GET").toUpperCase());
  const timer = setTimeout(
    () => controller.abort(timeoutReason),
    isRead ? API_READ_TIMEOUT_MS : API_WRITE_TIMEOUT_MS,
  );
  const cancel = () => controller.abort(callerSignal?.reason);
  callerSignal?.addEventListener("abort", cancel, { once: true });

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      credentials: "same-origin",
    });
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      if (response.ok)
        throw new ApiRequestError(
          isRead ? apiClientMessages.readFailed : apiClientMessages.writeUnsure,
          "invalid-response",
          response.status,
        );
    }
    if (!response.ok) {
      const serverMessage =
        result &&
        typeof result === "object" &&
        "error" in result &&
        typeof result.error === "string"
          ? result.error
          : "";
      throw new ApiRequestError(
        serverMessage || (isRead ? apiClientMessages.readFailed : response.status >= 500 ? apiClientMessages.writeUnsure : apiClientMessages.writeRefused),
        "http",
        response.status,
        Boolean(serverMessage),
      );
    }
    return result as T;
  } catch (error) {
    if (controller.signal.aborted) {
      if (controller.signal.reason !== timeoutReason) throw controller.signal.reason;
      throw new ApiRequestError(
        isRead ? apiClientMessages.readSlow : apiClientMessages.writeUnsure,
        "timeout",
      );
    }
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(
      isRead ? apiClientMessages.readOffline : apiClientMessages.writeUnsure,
      "network",
    );
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", cancel);
  }
}
