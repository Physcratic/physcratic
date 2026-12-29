"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { z } from "zod";
import Image from "next/image";
import { AuthoredPdf, StatementPdfs } from "@/components/authored/statement-pdfs";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { ErrorText } from "./studio-ui";
import { RequestFailure, readReply, requestFailureMessage } from "@/lib/request-failure";
import { failureCopy } from "@/lib/request-failure-copy";
import { PdfDropZone, deleteUpload, uploadPdf, type DropProgress, type PdfAssignment } from "./pdf-drop";
import { useConfirm } from "./confirm-sheet";
import {
  collectAuthorMedia,
  authorMediaMaxBytes,
  authorMediaSizeMessage,
  authorMediaPath,
  authorMediaPurpose,
  type AuthorMediaInfo,
  type AuthorMediaPurpose,
} from "@/lib/author-media";
import {
  draftRequest,
  editorBase,
  type EditorDraft,
} from "@/lib/problem-authoring-editor";
const context = createContext<{
  problemId: string;
  disabled: boolean;
  pending: (delta: number) => void;
} | null>(null);
/** The media list of a saved draft. A new problem has no slug until its first save creates it, so there is nothing to ask for yet. */
function mediaKey(ctx: { problemId: string } | null, draft: EditorDraft): [string, number] | null {
  return ctx && draft.slug ? [`${editorBase}/${ctx.problemId}/media`, draft.version] : null;
}
export function AuthorMediaProvider({
  problemId,
  disabled,
  pending,
  children,
}: {
  problemId: string;
  disabled: boolean;
  pending: (delta: number) => void;
  children: ReactNode;
}) {
  return (
    <context.Provider value={{ problemId, disabled, pending }}>
      {children}
    </context.Provider>
  );
}
const fileInfo = z.object({
  id: z.uuid(),
  problemId: z.uuid(),
  purpose: authorMediaPurpose,
  filename: z.string().max(160),
  mediaType: z.string(),
  bytes: z.number().positive().max(authorMediaMaxBytes),
});
/**
 * The one upload used by every upload button and by the picture box. It checks the size, sends the file
 * to the private media route of this draft and checks the answer. `upload` returns null when it failed, and `error`
 * says why.
 */
export function useAuthorMediaUpload(purpose: AuthorMediaPurpose) {
  const ctx = useContext(context);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const upload = useCallback(
    async (file: File): Promise<AuthorMediaInfo | null> => {
      if (!ctx) return null;
      setMessage("");
      setError("");
      if (file.size <= 0 || file.size > authorMediaMaxBytes) {
        setError(authorMediaSizeMessage);
        return null;
      }
      setBusy(true);
      ctx.pending(1);
      try {
        const form = new FormData();
        form.set("file", file);
        form.set("purpose", purpose);
        const response = await fetch(`${editorBase}/${ctx.problemId}/media`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          body: form,
          signal: AbortSignal.timeout(30000),
        });
        const result = fileInfo.parse(await readReply(response));
        if (result.problemId !== ctx.problemId || result.purpose !== purpose)
          throw new RequestFailure("unreadable");
        setMessage(`Uploaded ${result.filename}. Save document changes to attach it.`);
        return result;
      } catch (e) {
        setError(requestFailureMessage(e, failureCopy.studioMediaUpload));
        return null;
      } finally {
        ctx.pending(-1);
        setBusy(false);
      }
    },
    [ctx, purpose],
  );
  return { available: !!ctx, locked: !ctx || ctx.disabled || busy, busy, message, error, upload };
}
export function UploadControl({
  purpose,
  label,
  onUploaded,
  disabled = false,
  inputRef,
}: {
  purpose: AuthorMediaPurpose;
  label: string;
  onUploaded: (file: AuthorMediaInfo) => void;
  disabled?: boolean;
  /** Lets a parent move focus to this file input. */
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const { available, locked, busy, message, error, upload } = useAuthorMediaUpload(purpose);
  if (!available) return null;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        ref={inputRef}
        type="file"
        className="block min-h-11 w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border file:bg-background file:text-foreground file:px-3 file:py-2 file:text-sm"
        aria-describedby={`${id}-status`}
        accept={
          purpose.endsWith("pdf")
            ? "application/pdf"
            : "image/png,image/jpeg,image/webp"
        }
        disabled={locked || disabled}
        onChange={async (e) => {
          const input = e.currentTarget,
            file = input.files?.[0];
          input.value = "";
          if (!file) return;
          const result = await upload(file);
          if (result) onUploaded(result);
        }}
      />
      <p
        id={`${id}-status`}
        role={error ? "alert" : "status"}
        className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}
      >
        {busy ? "Uploading privately…" : error || message}
      </p>
    </div>
  );
}
export function MediaImage({
  mediaId,
  alt,
  caption,
}: {
  mediaId: string;
  alt: string;
  caption?: string;
}) {
  const ctx = useContext(context),
    [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [mediaId]);
  if (!ctx)
    return <p className="text-sm">Image preview requires a problem context.</p>;
  return (
    <figure className="space-y-2">
      {failed ? (
        <p role="status" className="text-sm text-destructive">
          This image is unavailable. Save or replace the reference. Your other
          work is retained.
        </p>
      ) : (
        <Image
          // Keep authorization and private cache policy on the media route, not the optimizer.
          unoptimized
          width={0}
          height={0}
          style={{ width: "auto", height: "auto" }}
          src={authorMediaPath(ctx.problemId, mediaId)}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="mx-auto max-h-96 max-w-full rounded-md object-contain"
          onError={() => setFailed(true)}
        />
      )}{" "}
      {caption && (
        <figcaption className="text-center text-sm text-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
/** A small picture for the block order list. The block's name says what it is, so the picture itself is not read out. */
export function MediaThumb({ mediaId }: { mediaId: string }) {
  const ctx = useContext(context),
    [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [mediaId]);
  if (!ctx || failed) return null;
  return (
    <Image
      unoptimized
      width={0}
      height={0}
      style={{ width: "auto", height: "auto" }}
      src={authorMediaPath(ctx.problemId, mediaId)}
      alt=""
      draggable={false}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="max-h-16 max-w-24 shrink-0 rounded-md object-contain"
      onError={() => setFailed(true)}
    />
  );
}

export function StatementPdfLinks({ ids }: { ids: string[] }) {
  const ctx = useContext(context);
  return ctx ? <StatementPdfs problemId={ctx.problemId} ids={ids} /> : null;
}

export function MediaAttachments({
  draft,
  edit,
}: {
  draft: EditorDraft;
  edit: (fn: (d: EditorDraft) => void) => void;
}) {
  const ctx = useContext(context);
  const { data: files = [], error: loadError, mutate } = useSWR<AuthorMediaInfo[]>(
    mediaKey(ctx, draft),
    async ([url]: [string, number]) => {
      const result = await draftRequest(url);
      return result.files;
    },
    { revalidateOnFocus: false },
  );
  if (!ctx) return null;
  const pdfs = draft.content.attachments.filter((a) =>
    a.purpose.endsWith("pdf"),
  );
  const { problemId, pending } = ctx;
  /** A drop here attaches to this draft. A dropped PDF takes the place of the one with the same purpose. */
  async function attach(dropped: PdfAssignment[], progress: DropProgress) {
    const done: (AuthorMediaInfo & { purpose: PdfAssignment["purpose"] })[] = [];
    pending(1);
    try {
      for (const [i, { file, purpose }] of dropped.entries()) {
        progress(i + 1, dropped.length, file.name);
        done.push({ ...(await uploadPdf(problemId, file, purpose)), purpose });
      }
    } catch (e) {
      // Nothing is half attached: an upload that went through before the failure is deleted again.
      const kept = (await Promise.allSettled(done.map((f) => deleteUpload(problemId, f.id)))).filter((r) => r.status === "rejected").length;
      const why = requestFailureMessage(e, failureCopy.studioUpload);
      return { error: `${why} ${kept ? `${kept} uploaded ${kept === 1 ? "file was" : "files were"} kept and not attached.` : "Nothing was attached."}` };
    } finally {
      pending(-1);
    }
    edit((d) => {
      for (const f of done) d.content.attachments = [...d.content.attachments.filter((a) => a.purpose !== f.purpose), { id: f.id, purpose: f.purpose }];
    });
    void mutate((previous = []) => [...previous, ...done], { revalidate: false });
    // The done words name each file's role, so a solution attached as the statement is seen at once.
    return { done: done.map((f) => `Attached ${f.filename} as the ${f.purpose === "statement-pdf" ? "statement" : "solution"}.`).join(" ") };
  }
  const body = <>
      <PdfDropZone disabled={ctx.disabled} hasStatement={pdfs.some((a) => a.purpose === "statement-pdf")} onPdfs={attach} />
      <div className="grid gap-6 sm:grid-cols-2">
        {(["statement-pdf", "solution-pdf"] as const).filter(purpose => !pdfs.some(ref => ref.purpose === purpose)).map((purpose) => (
          <UploadControl
            key={purpose}
            purpose={purpose}
            label={
              purpose === "statement-pdf"
                ? "Upload problem PDF"
                : "Upload a solution PDF"
            }
            onUploaded={(file) => {
              edit((d) => {
                d.content.attachments.push({ id: file.id, purpose });
              });
              void mutate((previous = []) => [...previous, file], { revalidate: false });
            }}
          />
        ))}
      </div>
      {pdfs.map((ref) => {
        const file = files.find((f) => f.id === ref.id);
        return (
          <div key={ref.id} className="space-y-3 rounded-md border p-4">
            <p className="text-sm font-medium">
              {ref.purpose === "solution-pdf"
                ? "Solution PDF"
                : "Statement PDF"}, {file?.filename ?? "Saved attachment"}
            </p>
            <AuthoredPdf url={authorMediaPath(ctx.problemId, ref.id)} label={ref.purpose === "solution-pdf" ? "Solution PDF" : "Statement PDF"} />
            <UploadControl
              purpose={ref.purpose as "statement-pdf" | "solution-pdf"}
              label={ref.purpose === "solution-pdf" ? "Replace the solution PDF" : "Replace statement PDF"}
              onUploaded={(next) => {
                edit((d) => {
                  d.content.attachments = d.content.attachments.map((a) =>
                    a.id === ref.id ? { id: next.id, purpose: ref.purpose } : a,
                  );
                });
                void mutate((previous = []) => [...previous, next], { revalidate: false });
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                edit((d) => {
                  d.content.attachments = d.content.attachments.filter(
                    (a) => a.id !== ref.id,
                  );
                })
              }
            >
              {ref.purpose === "solution-pdf" ? "Remove the solution PDF" : "Remove PDF reference"}
            </Button>
          </div>
        );
      })}
      {loadError && <div role="alert"><ErrorText>Could not load attachment names. Your attachments are retained. Reload to retry.</ErrorText></div>}

    </>;
  return <section aria-label="Problem PDFs" className="space-y-4">{body}</section>;
}

/** An upload counts as old after 24 hours, as in the server's cleanup sweep. */
export const OLD_UPLOAD_MS = 24 * 60 * 60 * 1000;
/**
 * Delete old uploads: this problem's files older than 24 hours that no saved draft, no published version and no unsaved edit here uses.
 * The server checks the saved draft and the published versions again, and keeps any file one of them still uses.
 */
export function OldUploads({ draft }: { draft: EditorDraft }) {
  const ctx = useContext(context);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const { data: files = [], mutate } = useSWR<AuthorMediaInfo[]>(
    mediaKey(ctx, draft),
    async ([url]: [string, number]) => (await draftRequest(url)).files,
    { revalidateOnFocus: false },
  );
  if (!ctx) return null;
  let used: Set<string>;
  try { used = new Set(collectAuthorMedia(draft.content, draft.privateParts).map((r) => r.id)); } catch { return null; }
  // The same 24-hour rule as the cleanup sweep, so a file another tab or a recovery copy has just uploaded is never offered.
  const old = files.filter((f) => !f.inDraft && !f.inHistory && !used.has(f.id) && !!f.createdAt && Date.now() - Date.parse(f.createdAt) >= OLD_UPLOAD_MS);
  if (!old.length && !note) return null;
  const problemId = ctx.problemId;
  return (
    <div className="space-y-2">
      {old.length > 0 && (
        <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={busy || ctx.disabled} onClick={async () => {
          const count = `${old.length} ${old.length === 1 ? "upload" : "uploads"}`;
          if (!(await confirm({ title: "Delete old uploads?", message: `${count} that this draft and its published versions do not use will be deleted. This cannot be undone.`, confirmLabel: "Delete uploads", danger: true }))) return;
          setBusy(true);
          const results = await Promise.allSettled(old.map((f) => deleteUpload(problemId, f.id)));
          const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
          setNote(`Deleted ${results.length - refused.length} of ${old.length}.${refused.length ? ` ${requestFailureMessage(refused[0].reason, failureCopy.studioOldUploads)}` : ""}`);
          await mutate();
          setBusy(false);
        }}>
          Delete old uploads
        </Button>
      )}
      {note && <p role="status" className="text-base">{note}</p>}
    </div>
  );
}

/**
 * One solution PDF for the whole problem, on the Worked solution step. It counts as the worked solution, so an author can
 * publish with only the PDF. Adding, replacing or removing it never touches the typed worked solutions or the hints.
 * Students reach it only through the public worked solution read, under the same rules as the typed solution.
 */
export function SolutionPdfField({
  draft,
  edit,
}: {
  draft: EditorDraft;
  edit: (fn: (d: EditorDraft) => void) => void;
}) {
  const ctx = useContext(context);
  // The one file input on screen: Upload when there is no PDF, Replace when there is one.
  const input = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState("");
  const [focusNext, setFocusNext] = useState(false);
  const attached = draft.content.attachments.some((a) => a.purpose === "solution-pdf");
  const locked = !ctx || ctx.disabled;
  // An upload locks the form, so focus waits until the control that is now on screen can take it.
  useEffect(() => {
    const el = input.current;
    if (!focusNext || !el || el.matches(":disabled")) return;
    el.focus();
    setFocusNext(false);
  }, [focusNext, locked, attached]);
  const { data: files = [], mutate } = useSWR<AuthorMediaInfo[]>(
    mediaKey(ctx, draft),
    async ([url]: [string, number]) => (await draftRequest(url)).files,
    { revalidateOnFocus: false },
  );
  if (!ctx) return null;
  const ref = draft.content.attachments.find((a) => a.purpose === "solution-pdf");
  const name = ref && files.find((f) => f.id === ref.id)?.filename;
  const attach = (file: AuthorMediaInfo) => {
    edit((d) => {
      // One solution PDF per problem. A new one takes the place of the old one, and nothing else changes.
      d.content.attachments = [...d.content.attachments.filter((a) => a.purpose !== "solution-pdf"), { id: file.id, purpose: "solution-pdf" }];
    });
    void mutate((previous = []) => [...previous, file], { revalidate: false });
    setSaid(`Attached ${file.filename}.`);
    setFocusNext(true);
  };
  return (
    <section aria-labelledby="studio-solution-pdf" className="space-y-3 rounded-lg border p-4">
      <h3 id="studio-solution-pdf" className="text-lg font-medium">Solution PDF</h3>
      <p role="status" className="sr-only">{said}</p>
      <p className="text-sm text-muted-foreground">
        Have the official solution as a PDF? Upload it here for the whole problem. It counts as the worked solution, so typing one for each part is optional. Students can open it from the Worked solution tab. Files must be at most 3 MB.
      </p>
      {ref ? (
        <div className="space-y-3">
          <p className="break-words text-sm font-medium">Solution PDF attached: {name ?? "saved file"}</p>
          <a
            href={authorMediaPath(ctx.problemId, ref.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
          >
            Open the solution PDF
          </a>
          <UploadControl purpose="solution-pdf" label="Replace the solution PDF" onUploaded={attach} inputRef={input} />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              edit((d) => {
                d.content.attachments = d.content.attachments.filter((a) => a.purpose !== "solution-pdf");
              });
              setSaid("Removed the solution PDF.");
              setFocusNext(true);
            }}
          >
            Remove the solution PDF
          </Button>
        </div>
      ) : (
        <UploadControl purpose="solution-pdf" label="Upload a solution PDF" onUploaded={attach} inputRef={input} />
      )}
    </section>
  );
}
