// What the completion button says when the server refuses a mark. The button stays hidden for these, so the
// message is the only thing the reader sees.
export const COMPLETION_REFUSED_MESSAGES = {
  401: "You were signed out. Sign in again to save your mark.",
  403: "Your mark was not saved. Reload the page and try again. If it keeps happening, sign out and sign in again.",
  404: "This problem is no longer available, so it cannot be marked.",
  409: "Your account changed in another tab. Reload the page to continue.",
} as const;

export type CompletionRefusal = keyof typeof COMPLETION_REFUSED_MESSAGES;

export function completionRefusal(status: number): CompletionRefusal | null {
  return status in COMPLETION_REFUSED_MESSAGES ? status as CompletionRefusal : null;
}
