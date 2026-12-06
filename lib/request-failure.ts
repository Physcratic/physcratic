import { ApiRequestError } from "./api-client";

/**
 * Turns a failed request into words a student can read. It only ever returns its own sentences, a fallback the
 * caller wrote, or a message the server wrote for a person. The browser's exception text ("Failed to fetch",
 * "Load failed", a JSON parse error, a validation dump) never reaches the screen.
 */
export type RequestFailureKind = "offline" | "timeout" | "unreadable" | "server" | "rate-limit";

export const requestFailureText: Record<RequestFailureKind, string> = {
  offline: "Can't connect right now. Check your internet connection.",
  timeout: "The server took too long to answer.",
  unreadable: "The server sent a reply we couldn't read.",
  server: "Something went wrong on our side.",
  "rate-limit": "Too many tries in a short time. Wait a moment before trying again.",
};

/** A failure whose message was written for a person, by our server or our own code. Empty means none was given. */
export class ReadableRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly readable = message.trim().length > 0,
  ) {
    super(message);
    this.name = "ReadableRequestError";
  }
}

/** A failure whose cause is already known, such as a successful reply that was not JSON. */
export class RequestFailure extends Error {
  constructor(
    readonly kind: RequestFailureKind,
    readonly status?: number,
  ) {
    super(requestFailureText[kind]);
    this.name = "RequestFailure";
  }
}

function statusOf(error: unknown) {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && Number.isInteger(status) ? status : undefined;
}

function navigatorOnline() {
  return typeof navigator === "undefined" ? undefined : navigator.onLine;
}

export function requestFailureKind(error: unknown, online = navigatorOnline()): RequestFailureKind | null {
  if (error instanceof RequestFailure) return error.kind;
  if (error instanceof ApiRequestError) {
    if (error.kind === "network") return "offline";
    if (error.kind === "timeout") return "timeout";
    if (error.kind === "invalid-response") return "unreadable";
  }
  const status = statusOf(error);
  if (status === 429) return "rate-limit";
  if (status === 408 || status === 504) return "timeout";
  if (status !== undefined && status >= 500) return "server";
  if (status !== undefined) return null;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "TimeoutError") return "timeout";
  if (error instanceof SyntaxError || name === "ZodError") return "unreadable";
  // fetch rejects with a TypeError when it cannot reach the server: "Failed to fetch", "Load failed", "NetworkError".
  if (error instanceof TypeError || online === false) return "offline";
  return null;
}

/** The server's own words, when it gave some and the reply was not a server failure. */
function readableMessage(error: unknown) {
  const status = statusOf(error);
  if (status !== undefined && status >= 500) return null;
  if (error instanceof ReadableRequestError && error.readable) return error.message;
  if (error instanceof ApiRequestError && error.kind === "http" && error.serverMessage) return error.message;
  return null;
}

export type RequestFailureCopy = {
  /** Says what did not happen, such as "Not saved." */
  lead?: string;
  /** Replaces lead when the request may have gone through anyway, such as "Saving wasn't confirmed." */
  uncertainLead?: string;
  /** Used when the cause is unknown. Defaults to a plain sentence. */
  fallback?: string;
  /** This screen's words for a cause, in place of the general sentence, such as "The checker took too long." */
  kinds?: Partial<Record<RequestFailureKind, string>>;
  /** Always true of this screen, such as where the student's work is kept. */
  after?: string;
  /** Added only when the request may have gone through anyway: lost connection, timeout, unreadable reply, server error. */
  ifUncertain?: string;
};

const uncertain = new Set<RequestFailureKind>(["offline", "timeout", "unreadable", "server"]);

export function requestFailureMessage(error: unknown, copy: RequestFailureCopy = {}, online = navigatorOnline()) {
  const kind = requestFailureKind(error, online);
  const server = readableMessage(error)?.trim();
  // A server message without a full stop would run into the next sentence.
  const body = server
    ? /[.!?]$/.test(server) ? server : `${server}.`
    : kind ? copy.kinds?.[kind] ?? requestFailureText[kind] : copy.fallback ?? "Something went wrong.";
  const unsure = kind !== null && uncertain.has(kind) && !readableMessage(error);
  return [unsure ? copy.uncertainLead ?? copy.lead : copy.lead, body, copy.after, unsure ? copy.ifUncertain : undefined]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

/**
 * Runs the step that confirms a reply after it arrived, such as storing a receipt. If that step fails, the save may
 * still have gone through, so it reads as an unconfirmed reply rather than as the step's own error text.
 */
export function confirmReply<T>(confirm: () => T): T {
  try {
    return confirm();
  } catch {
    throw new RequestFailure("unreadable");
  }
}

function serverText(body: unknown) {
  return body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "";
}

/**
 * Reads a JSON reply. A failed status throws ReadableRequestError carrying the server's own words, if any.
 * A successful reply that is not JSON throws RequestFailure("unreadable").
 */
export async function readReply(response: Response): Promise<unknown> {
  let body: unknown = null;
  let parsed = true;
  if (response.status !== 204) {
    try {
      body = await response.json();
    } catch {
      parsed = false;
    }
  }
  if (!response.ok) throw new ReadableRequestError(serverText(body), response.status);
  if (!parsed) throw new RequestFailure("unreadable", response.status);
  return body;
}
