import { z } from "zod";

/** One archive task's saved notes, answer and reviewed mark, as the archive progress route accepts them. */
export const archiveProgressSchema = z.object({
  taskId: z.string().min(1).max(100),
  notes: z.string().max(12_000),
  answer: z.string().max(200),
  reviewed: z.boolean(),
});

export const archiveProgressMessages = {
  /** Notes are the only field long enough to make a save too large. */
  notesTooLong: "Your notes are too long to save. Shorten them and try again.",
  reload: "Reload the page and try again.",
  check: "Check the archive task, answer and notes.",
} as const;

/** The reply when the body could not be read: too large for the route, or not JSON. */
export function archiveProgressBodyError(reason: unknown): { error: string; status: number } {
  return reason instanceof RangeError
    ? { error: archiveProgressMessages.notesTooLong, status: 413 }
    : { error: archiveProgressMessages.reload, status: 400 };
}

/** Why a readable body cannot be saved, or null when it can be. `allowed` says whether a task ID exists. */
export function archiveProgressInputError(body: unknown, allowed: (taskId: string) => boolean): string | null {
  const parsed = archiveProgressSchema.safeParse(body);
  if (parsed.success) return allowed(parsed.data.taskId) ? null : archiveProgressMessages.check;
  const notes = (body as { notes?: unknown } | null)?.notes;
  if (typeof notes === "string" && notes.length > archiveProgressSchema.shape.notes.maxLength!) return archiveProgressMessages.notesTooLong;
  return archiveProgressMessages.check;
}
