import { z } from "zod";
import { ReadableRequestError, readReply, requestFailureMessage } from "./request-failure";
import { failureCopy } from "./request-failure-copy";
import {
  authoredDraftSchema,
  authoredDocumentSchema,
  privatePartSchema,
  type AuthoredDocument,
} from "./problem-authoring";

// Incomplete numeric fields stay blank in the editor/recovery copy; server contracts
// remain authoritative and prevent saving/publishing until they are finite numbers.
const numericValue = z
  .union([z.number().finite(), z.string().max(80)])
  .nullable();
const numericInput = z.strictObject({
  kind: z.literal("numeric"),
  value: numericValue,
  units: z.string().max(80),
  absTol: numericValue,
  relTol: numericValue,
  /** The author hid the unit from students. Absent means shown. */
  hideUnit: z.literal(true).optional(),
});
const expressionInput = z.strictObject({
  kind: z.literal("expression"),
  expected: z.string().max(180),
  variables: z
    .array(
      z.strictObject({
        name: z.string().max(32),
        domain: z.literal("real"),
        min: numericValue.optional(),
        max: numericValue.optional(),
        assumptions: z
          .array(z.enum(["positive", "nonnegative", "nonzero"]))
          .max(3),
      }),
    )
    .max(20),
  angleUnit: z.enum(["radians", "degrees"]),
  exclusions: z.array(z.string()),
});
export const editorDraftSchema = z.object({
  ...authoredDraftSchema.shape,
  content: z.strictObject({ ...authoredDocumentSchema.shape }),
  privateParts: z
    .array(
      privatePartSchema.extend({
        key: z
          .union([
            numericInput,
            expressionInput,
            z.strictObject({ kind: z.literal("manual") }),
          ])
          .nullable(),
      }),
    )
    .max(1500),
  state: z.enum(["draft", "published", "archived"]),
  slug: z.string(),
  publishedSolutionPolicy: z.literal("public-solutions-v1").optional(),
});
export type EditorDraft = z.infer<typeof editorDraftSchema>;
export type EditorBlock = AuthoredDocument["context"][number];
export const editorBase = "/api/authored-problems/drafts";
/** Autosave stays paused after this. Retry saving turns on once every box is valid. */
export const draftInvalidMessage = "Fix the highlighted boxes, then use Retry saving. Your work stays in this tab.";
/** Unpublishing only clears the published revision. Every revision row is kept. */
export const unpublishedMessage = "Unpublished. Earlier versions are kept.";
export class DraftRequestError extends ReadableRequestError {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message || "The request didn't go through.", status, message.trim().length > 0);
    this.name = "DraftRequestError";
  }
}
export async function draftRequest(
  path: string,
  method = "GET",
  body?: unknown,
  fetcher: typeof fetch = fetch,
) {
  const response = await fetcher(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    // Call sites parse what they use, as they did with response.json().
    return (await readReply(response)) as any;
  } catch (error) {
    if (error instanceof ReadableRequestError) throw new DraftRequestError(response.status, error.message);
    throw error;
  }
}
export function newProblem() {
  return {
    content: {
      title: "",
      topicTags: [],
      methodTags: [],
      estimatedDifficulty: null,
      context: [],
      sections: [],
      provenance: {
        kind: "original" as const,
        source: "",
        rightsDeclaration: "",
      },
      attachments: [],
    },
    privateParts: [],
  };
}
/** Select a private grading mode without replacing hints or worked solutions. */
export function setPartAnswerMode(draft: EditorDraft, partId: string, mode: "numeric" | "expression" | "manual") {
  const part = draft.content.sections.flatMap(s => s.parts).find(p => p.id === partId);
  if (!part) return;
  let entry = draft.privateParts.find(p => p.partId === partId);
  if (!entry) { entry = { partId, key: null, hints: [], solution: [] }; draft.privateParts.push(entry); }
  part.answerMode = mode;
  entry.key = mode === "numeric"
    ? { kind: mode, value: null, units: "", absTol: 0.01, relTol: 0 }
    : mode === "expression"
      ? { kind: mode, expected: "", variables: [], angleUnit: "radians", exclusions: [] }
      : { kind: "manual" };
}
export function newBlock(kind: "text" | "math"): EditorBlock {
  return kind === "text"
    ? { id: crypto.randomUUID(), kind, spans: [{ kind: "text", text: "" }] }
    : { id: crypto.randomUUID(), kind, latex: "" };
}
export function moveItem<T>(list: T[], index: number, delta: -1 | 1) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}
export function draftPayload(draft: EditorDraft) {
  return { content: draft.content, privateParts: draft.privateParts };
}
const fingerprint = (draft: EditorDraft) => JSON.stringify(draftPayload(draft));
type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
type Phase = "saved" | "editing" | "saving" | "error" | "conflict";
export type EditorSnapshot = {
  draft: EditorDraft;
  phase: Phase;
  dirty: boolean;
  busy: boolean;
  message: string;
  recovery: EditorDraft | null;
  recoveryRaw: string | null;
  storageWarning: boolean;
  /** What the last failure was. Publish and unpublish save the draft first, so their failure is not a lost save. */
  failed: "save" | "publish" | "unpublish";
};
/** The heading over the error panel. It says only what is true for the action that failed. */
export function errorHeading(phase: Phase, failed: EditorSnapshot["failed"]) {
  if (phase === "conflict") return "Resolve a version conflict";
  if (failed === "publish") return "Publishing did not finish";
  if (failed === "unpublish") return "Unpublishing did not finish";
  return "Your work has not been saved";
}
type Save = (draft: EditorDraft) => Promise<EditorDraft>;

export class DraftEditorSession {
  private value: EditorSnapshot;
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private flight?: Promise<boolean>;
  private generation = 0;
  private closed = false;
  private saved: string;
  private uncertainSave = false;
  constructor(
    draft: EditorDraft,
    private save: Save,
    private storage?: Storage,
    private key = "",
    private delay = 1800,
  ) {
    this.saved = fingerprint(draft);
    this.value = {
      draft,
      phase: "saved",
      dirty: false,
      busy: false,
      message: "All changes saved",
      recovery: null,
      recoveryRaw: null,
      storageWarning: !storage,
      failed: "save",
    };
    try {
      const raw = storage?.getItem(key);
      if (raw) {
        const decoded = JSON.parse(raw);
        const parsed = editorDraftSchema.safeParse(decoded.draft ?? decoded);
        if (
          parsed.success &&
          parsed.data.problemId === draft.problemId &&
          (decoded.pendingSave === true ||
            fingerprint(parsed.data) !== this.saved)
        ) {
          this.value.recovery = parsed.data;
          this.uncertainSave = decoded.pendingSave === true;
        } else if (parsed.success) storage?.removeItem(key);
        else this.value.recoveryRaw = raw;
      }
    } catch {
      this.value.storageWarning = true;
      try {
        this.value.recoveryRaw = storage?.getItem(key) ?? null;
      } catch {}
    }
  }
  snapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private emit(patch: Partial<EditorSnapshot>) {
    if (this.closed) return;
    this.value = { ...this.value, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  private backup() {
    try {
      if (this.value.dirty)
        this.storage?.setItem(
          this.key,
          JSON.stringify({
            draft: this.value.draft,
            pendingSave: this.uncertainSave,
          }),
        );
      else this.storage?.removeItem(this.key);
    } catch {
      this.emit({ storageWarning: true });
    }
  }
  edit(recipe: (draft: EditorDraft) => void) {
    if (this.value.busy || this.value.recovery || this.value.recoveryRaw)
      return;
    const draft = structuredClone(this.value.draft);
    recipe(draft);
    this.generation++;
    const paused =
      this.value.phase === "conflict" || this.value.phase === "error";
    this.emit({
      draft,
      dirty: this.uncertainSave || fingerprint(draft) !== this.saved,
      ...(paused
        ? {}
        : { phase: "editing" as const, message: "Unsaved changes" }),
    });
    this.backup();
    clearTimeout(this.timer);
    if (!paused)
      this.timer = setTimeout(() => {
        void this.flush();
      }, this.delay);
  }
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.flight) return this.flight;
    if (
      this.value.phase === "conflict" ||
      this.value.recovery ||
      this.value.recoveryRaw
    )
      return Promise.resolve(false);
    this.flight = this.performSave().finally(() => {
      this.flight = undefined;
    });
    return this.flight;
  }
  private async performSave() {
    while (this.value.dirty && !this.closed) {
      const parsed = authoredDraftSchema.safeParse({
        problemId: this.value.draft.problemId,
        version: this.value.draft.version,
        ...draftPayload(this.value.draft),
      });
      if (!parsed.success) {
        this.emit({
          phase: "error",
          message:
            draftInvalidMessage,
        });
        return false;
      }
      const generation = this.generation;
      const submitted = structuredClone(this.value.draft);
      this.uncertainSave = true;
      this.emit({ phase: "saving", message: "Saving…" });
      this.backup();
      try {
        const server = editorDraftSchema.parse(await this.save(submitted));
        if (this.closed) return false;
        this.uncertainSave = false;
        this.saved = fingerprint(server);
        const draft =
          generation === this.generation
            ? server
            : {
                ...this.value.draft,
                version: server.version,
                state: server.state,
                slug: server.slug,
                publishedSolutionPolicy: server.publishedSolutionPolicy,
              };
        const dirty = fingerprint(draft) !== this.saved;
        this.emit({
          draft,
          dirty,
          phase: dirty ? "editing" : "saved",
          message: dirty ? "Saving newer edits…" : "All changes saved",
        });
        this.backup();
      } catch (error) {
        this.fail(error);
        return false;
      }
    }
    if (!this.closed)
      this.emit({ phase: "saved", message: "All changes saved" });
    return !this.closed;
  }
  fail(error: unknown, action: "save" | "publish" | "unpublish" = "save") {
    const conflict = error instanceof DraftRequestError && error.status === 409;
    this.emit({
      phase: conflict ? "conflict" : "error",
      failed: action,
      message: conflict
        ? "A newer version exists. Autosave is paused and your changes are kept in this tab."
        : requestFailureMessage(
            error,
            action === "publish"
              ? failureCopy.studioPublish
              : action === "unpublish"
                ? failureCopy.studioUnpublish
                : failureCopy.studioSave,
          ),
    });
    this.backup();
  }
  restoreRecovery() {
    const recovery = this.value.recovery;
    if (!recovery) return;
    const current = this.value.draft;
    const conflict = recovery.version !== current.version;
    this.generation++;
    this.emit({
      draft: { ...recovery, state: current.state, slug: current.slug, publishedSolutionPolicy: current.publishedSolutionPolicy },
      recovery: null,
      dirty: true,
      phase: conflict ? "conflict" : "editing",
      message: conflict
        ? "Recovered work uses an older version. Compare before replacing server content."
        : "Local work restored; review and save.",
    });
    this.backup();
    // Restoration is explicit, but saving is a second deliberate action.
  }
  discardRecovery() {
    this.uncertainSave = false;
    this.emit({ recovery: null, recoveryRaw: null });
    this.backup();
  }
  // Explicit conflict decisions only. No automatic merge or silent replacement.
  useServer(server: EditorDraft) {
    this.uncertainSave = false;
    this.generation++;
    this.saved = fingerprint(server);
    this.emit({
      draft: server,
      dirty: false,
      phase: "saved",
      message: "Loaded server version",
      recovery: null,
      recoveryRaw: null,
    });
    this.backup();
  }
  keepLocal(server: EditorDraft) {
    this.generation++;
    this.saved = fingerprint(server);
    this.emit({
      draft: {
        ...this.value.draft,
        version: server.version,
        state: server.state,
        slug: server.slug,
        publishedSolutionPolicy: server.publishedSolutionPolicy,
      },
      dirty: true,
      phase: "editing",
      message:
        "Local work kept over the loaded server version. Save when ready.",
    });
    this.backup();
  }
  async publish(
    action: "publish" | "unpublish",
    request: (draft: EditorDraft) => Promise<{ version: number; revision?: { solutionPolicy?: "public-solutions-v1" } } | undefined>,
  ) {
    if (
      this.value.busy ||
      this.value.recovery ||
      this.value.phase === "conflict"
    )
      return false;
    this.emit({ busy: true });
    try {
      if (!(await this.flush())) return false;
      const result = await request(this.value.draft);
      if (!result) return false;
      this.emit({
        draft: {
          ...this.value.draft,
          version: result.version,
          state: action === "publish" ? "published" : "archived",
          publishedSolutionPolicy: action === "publish" ? result.revision?.solutionPolicy : undefined,
        },
        phase: "saved",
        message:
          action === "publish"
            ? "Published successfully"
            : unpublishedMessage,
      });
      this.backup();
      return true;
    } catch (error) {
      this.fail(error, action);
      return false;
    } finally {
      this.emit({ busy: false });
    }
  }
  activate() {
    this.closed = false;
  }
  dispose() {
    this.closed = true;
    clearTimeout(this.timer);
    this.listeners.clear();
  }
}
