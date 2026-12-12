"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ForumComposer } from "@/components/forums/forum-composer";
import { ForumCounts } from "@/components/forums/forum-display";
import { MedalBadge } from "@/components/community/medal-badge";
import type { PublicMedal } from "@/lib/community/achievements";
import { ForumText } from "@/components/forums/forum-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ForumMutationUnconfirmed, forumBodyLimit, forumCategories, forumTitleLimit, type ForumCategory, type ForumFilters } from "@/lib/forums";

type PublicAuthor = { handle: string; displayName: string; medals: PublicMedal[] };
type PublicPost = { id: string; title: string; preview: string; category: ForumCategory; score: number; author: PublicAuthor | null };
type Thread = { id: string; title: string | null; category: ForumCategory; body: string | null; deleted: boolean; locked: boolean; score: number | null; revision: number | null; author: PublicAuthor | null };
type Reply = { id: string; depth: number; body: string | null; deleted: boolean; score: number | null; hasChildren: boolean; revision: number | null; author: PublicAuthor | null };
type EditSnapshot = { version: number; title: string | null; body: string };
type Viewer = { edit: EditSnapshot | null; canEdit: boolean; canDelete: boolean; canVote: boolean; voted: boolean; version: number | null };
type Page<T> = { items: T[]; nextCursor: string | null };

const ForumContext = createContext<{
  accountMatch: string | null; writes: boolean; signal: () => AbortSignal | undefined;
}>({ accountMatch: null, writes: false, signal: () => undefined });
const feedUrl = "/api/forums";
const button = "min-h-11 rounded-md border border-ring bg-background px-3 font-medium disabled:opacity-60";
const bodyClass = "min-h-24 border-ring bg-background";

class ForumRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function useForumApi() {
  const { accountMatch, signal: scope } = useContext(ForumContext);
  return useCallback(<Result,>(url: string, method = "GET", body?: unknown, signal?: AbortSignal) =>
    api<Result>(accountMatch, url, method, body, AbortSignal.any(
      [scope(), signal, AbortSignal.timeout(15000)].filter(value => value !== undefined),
    )), [accountMatch, scope]);
}

async function api<Result>(accountMatch: string | null, url: string, method: string, body: unknown, signal: AbortSignal): Promise<Result> {
  const mutation = method !== "GET";
  const headers = new Headers();
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (accountMatch && (mutation || url.endsWith("/viewer") || url.startsWith(feedUrl + "/moderation?"))) headers.set("X-Community-Account", accountMatch);
  const unconfirmed = () => new ForumMutationUnconfirmed(method === "POST" && url !== moderationUrl
    ? "Posting could not be confirmed. Retry the same draft."
    : "The change could not be confirmed. Check the latest content before trying again.");
  let result: Response;
  let data;
  try {
    result = await fetch(url, {
      method, signal, headers, cache: "no-store",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await result.json();
    signal.throwIfAborted();
  } catch (error) {
    if (mutation) throw unconfirmed();
    throw error;
  }
  if (!result.ok) {
    if (mutation && result.status >= 500) throw unconfirmed();
    throw new ForumRequestError(result.status, data.error || "Request failed. Try again.");
  }
  return data;
}

function useRead<Result>(url: string | null, refresh = 0) {
  const api = useForumApi();
  const [state, setState] = useState<{ data: Result; url: string; refresh: number }>();
  const [failure, setFailure] = useState<{ message: string; url: string; refresh: number }>();
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    api<Result>(url, "GET", undefined, abort.signal).then(data => { if (!abort.signal.aborted) { setState({ data, url, refresh }); setFailure(undefined); } })
      .catch(reason => { if (!abort.signal.aborted) { setState(undefined); setFailure({ message: reason.message, url, refresh }); } });
    return () => abort.abort();
  }, [api, url, refresh]);
  const fresh = state?.url === url && state?.refresh === refresh;
  const error = failure?.url === url && failure.refresh === refresh ? failure.message : "";
  return { value: state?.url === url ? state.data : undefined, fresh, error };
}

function useWrite() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const write = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Request failed. Try again."); }
    finally { inFlight.current = false; setPending(false); }
  };
  return { pending, error, write };
}

function Alert({ message }: { message: string }) {
  return message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null;
}

function Author({ author }: { author: PublicAuthor | null }) {
  return author
    ? <div className="flex flex-wrap items-center gap-2">
      <a className="inline-flex min-h-11 items-center text-sm underline" href={"/u/" + encodeURIComponent(author.handle)}>{author.displayName}</a>
      {author.medals.map(medal => <MedalBadge key={medal.id} medal={medal} />)}
    </div>
    : <p className="text-sm">Community member</p>;
}

function Feed({ filters, navigation }: { filters?: ForumFilters; navigation?: ReactNode }) {
  const { accountMatch, writes } = useContext(ForumContext);
  const api = useForumApi();
  const [after, setAfter] = useState<string>();
  const query = new URLSearchParams(filters ?? {});
  if (after) query.set("after", after);
  const { value, error } = useRead<Page<PublicPost>>(feedUrl + "?" + query);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Forums</h1>
      {accountMatch && (
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- The loopback harness uses native navigation.
        <a className="inline-flex min-h-11 items-center underline" href="/forums/moderation">Moderation cases</a>
      )}
      {accountMatch && writes ? <ForumComposer publish={async draft => {
        const { id, held } = await api<{ id: string; held?: boolean }>(feedUrl, "POST", draft);
        window.location.assign(held ? "/forums/moderation" : "/forums/" + id);
      }} /> : writes && !accountMatch ? <p>Sign in with a verified account to write a post.</p> : null}
      {navigation}
      <Alert message={error} />
      {!value && !error && <p role="status">Loading posts</p>}
      {value?.items.length === 0 && <p>No posts in this category.</p>}
      {value?.items.map(post => (
        <article key={post.id} className="space-y-1 border-b py-3">
          <h2 className="text-lg font-semibold"><a className="inline-flex min-h-11 items-center underline" href={"/forums/" + post.id}>{post.title}</a></h2>
          <p>{forumCategories[post.category]}</p>
          <Author author={post.author} />
          <p className="[overflow-wrap:anywhere]">{post.preview}</p>
          <ForumCounts votes={post.score} />
        </article>
      ))}
      <div className="flex flex-wrap gap-2">
        {after && <button className={button} onClick={() => setAfter(undefined)}>First posts page</button>}
        {value?.nextCursor && <button className={button} onClick={() => setAfter(value.nextCursor!)}>Next posts page</button>}
      </div>
    </div>
  );
}

function ReplyForm({ url, parent, done }: { url: string; parent?: string; done: () => void }) {
  const api = useForumApi();
  const [body, setBody] = useState("");
  const [held, setHeld] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const request = useRef<{ body: string; id: string } | null>(null);
  const { write, pending, error } = useWrite();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    const requestId = request.current.id;
    void write(async () => {
      try {
        const result = await api<{ held?: boolean }>(url, "POST", { body, requestId, ...(parent && { parent }) });
        setHeld(Boolean(result.held));
      } catch (error) {
        if (error instanceof ForumMutationUnconfirmed) setUnconfirmed(true);
        throw error;
      }
      setUnconfirmed(false);
      setBody("");
      request.current = null;
      done();
    });
  };
  return <form onSubmit={submit} className="space-y-2">
    <label className="block text-sm font-medium">Reply body
      <Textarea value={body} className={bodyClass} maxLength={2000} disabled={pending} readOnly={unconfirmed} onChange={event => setBody(event.target.value)} />
    </label>
    <button className={button} disabled={pending || !body.trim()}>{pending ? "Posting" : unconfirmed ? "Retry reply" : "Post reply"}</button>
    {held && <p role="status">Reply held for moderation.</p>}
    <Alert message={error} />
  </form>;
}

function Actions({ url, isReply, refresh, done }: { url: string; isReply: boolean; refresh: number; done: () => void }) {
  const api = useForumApi();
  const { accountMatch, writes } = useContext(ForumContext);
  const { value, fresh, error: loadError } = useRead<Viewer>(accountMatch && writes ? url + "/viewer" : null, refresh);
  const viewer = fresh ? value : undefined;
  const { pending, error, write } = useWrite();
  const [edit, setEdit] = useState<EditSnapshot | null>(null);
  const [deleteVersion, setDeleteVersion] = useState<number | null>(null);
  const [recheck, setRecheck] = useState(false);
  const noun = isReply ? "reply" : "post";
  const changeTarget = async (method: "PATCH" | "DELETE", input: object) => {
    try {
      await api(url, method, input);
    } catch (failure) {
      if (failure instanceof ForumMutationUnconfirmed || (failure instanceof ForumRequestError && failure.status === 409)) setRecheck(true);
      throw failure;
    }
  };
  const change = (event: FormEvent) => {
    event.preventDefault();
    if (!edit || !viewer?.canEdit || recheck) return;
    void write(async () => {
      await changeTarget("PATCH", { version: edit.version, body: edit.body, ...(!isReply && { title: edit.title }) });
      setEdit(null);
      done();
    });
  };
  if (!accountMatch || !writes) return null;
  return <div className="space-y-2">
    <Alert message={loadError || error} />
    {recheck ? <button className={button} onClick={() => void write(async () => {
      setEdit(null); setDeleteVersion(null); setRecheck(false); done();
    })}>Check latest</button> : edit ? <form onSubmit={change} className="space-y-2">
      {!isReply && <label className="block font-medium">Title
        <Input value={edit.title ?? ""} disabled={pending} onChange={event => setEdit({ ...edit, title: event.target.value })} maxLength={forumTitleLimit} />
      </label>}
      <label className="block font-medium">{isReply ? "Reply body" : "Body"}
        <Textarea value={edit.body} className={bodyClass} disabled={pending} onChange={event => setEdit({ ...edit, body: event.target.value })} maxLength={isReply ? 2000 : forumBodyLimit} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={pending || !viewer?.canEdit || !edit.body.trim() || (!isReply && !edit.title?.trim())}>{pending ? "Saving" : "Save edit"}</button>
        <button type="button" className={button} disabled={pending} onClick={() => setEdit(null)}>Cancel</button>
      </div>
    </form> : <div className="flex flex-wrap gap-2">
      {viewer?.canVote && <button className={button} disabled={pending} aria-pressed={viewer.voted}
        onClick={() => void write(async () => { await api(url + "/vote", "PUT", { desired: !viewer.voted }); done(); })}>
        {viewer.voted ? "Remove upvote" : "Upvote"}
      </button>}
      {viewer?.edit && <button className={button} disabled={pending} onClick={() => {
        setEdit(viewer.edit); setDeleteVersion(null);
      }}>Edit {noun}</button>}
      {viewer?.canDelete && <button className={button} disabled={pending} onClick={() => setDeleteVersion(viewer.version)}>Delete {noun}</button>}
    </div>}
    {!recheck && deleteVersion !== null && <div className="space-x-2">
      <button className={button} disabled={pending || !viewer?.canDelete} onClick={() => void write(async () => {
        await changeTarget("DELETE", { version: deleteVersion });
        setDeleteVersion(null);
        done();
      })}>{pending ? "Deleting" : "Confirm deletion"}</button>
      <button className={button} disabled={pending} onClick={() => setDeleteVersion(null)}>Cancel</button>
    </div>}
  </div>;
}

function Replies({ url, postId, parent, refresh, done, open }: { url: string; postId: string; parent?: string; refresh: number; done: () => void; open: boolean }) {
  const [position, setPosition] = useState<{ refresh: number; cursor: string }>();
  const [expanded, setExpanded] = useState<string>();
  const query = new URLSearchParams();
  if (parent) query.set("parent", parent);
  const after = position?.refresh === refresh ? position.cursor : undefined;
  if (after) query.set("after", after);
  const { value, error } = useRead<Page<Reply>>(url + "?" + query, refresh);
  if (error) return <Alert message={error} />;
  return <div className="space-y-3">
    {!value && <p role="status">Loading replies</p>}
    {value?.items.map(reply => <article key={reply.id} aria-label="Reply" className="min-w-0 space-y-2 border-l border-ring pl-3">
      {reply.deleted ? <p>This reply was deleted.</p> : <>
        <Author author={reply.author} />
        <ForumText value={reply.body ?? ""} />
        <ForumCounts votes={reply.score ?? 0} />
        <Actions url={url + "/" + reply.id} isReply refresh={refresh} done={done} />
        {postId && reply.revision !== null && <CaseForm caption="Report reply" action={{ op: "report", target: { kind: "reply", postId, replyId: reply.id }, revision: reply.revision }} />}
        {open && reply.depth < 4 && <details><summary className="min-h-11 cursor-pointer">Reply here</summary>
          <ReplyForm url={url} parent={reply.id} done={done} />
        </details>}
      </>}
      {reply.hasChildren && <>
        <button type="button" className={button} aria-expanded={expanded === reply.id}
          onClick={() => setExpanded(previous => previous === reply.id ? undefined : reply.id)}>
          {expanded === reply.id ? "Hide replies" : "Show replies"}</button>
        {expanded === reply.id && <Replies url={url} postId={postId} parent={reply.id} refresh={refresh} done={done} open={open} />}
      </>}
    </article>)}
    <div className="flex flex-wrap gap-2">
      {after && <button className={button} onClick={() => { setPosition(undefined); setExpanded(undefined); }}>First replies page</button>}
      {value?.nextCursor && <button className={button} onClick={() => {
        setPosition({ refresh, cursor: value.nextCursor! }); setExpanded(undefined);
      }}>Next replies page</button>}
    </div>
  </div>;
}

function ThreadPage({ id }: { id: string }) {
  const { accountMatch, writes } = useContext(ForumContext);
  const canReply = Boolean(accountMatch && writes);
  const [refresh, setRefresh] = useState(0);
  const done = () => setRefresh(value => value + 1);
  const url = feedUrl + "/" + id;
  const { value: thread, error } = useRead<Thread>(url, refresh);
  let content: ReactNode = null;
  if (error) content = <Alert message={error} />;
  else if (!thread) content = <p role="status">Loading thread</p>;
  else content = <>
    <article aria-labelledby="fixture-thread" className="space-y-3">
      <h1 id="fixture-thread" className="text-2xl font-semibold [overflow-wrap:anywhere]">{thread.deleted ? "This post was deleted." : thread.title}</h1>
      {!thread.deleted && <>
        <Author author={thread.author} />
        <ForumText value={thread.body ?? ""} />
        <ForumCounts votes={thread.score ?? 0} />
        <Actions url={url} isReply={false} refresh={refresh} done={done} />
        {thread.revision !== null && <CaseForm caption="Report post" action={{ op: "report", target: { kind: "post", postId: id }, revision: thread.revision }} />}
      </>}
    </article>
    <section aria-labelledby="fixture-discussion" className="space-y-3 border-t pt-3">
      <h2 id="fixture-discussion" className="text-lg font-semibold">Discussion</h2>
      {canReply && !thread.locked && <ReplyForm url={url + "/replies"} done={done} />}
      <Replies url={url + "/replies"} postId={id} refresh={refresh} done={done} open={canReply && !thread.locked} />
    </section>
  </>;
  return <div className="space-y-4">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- The loopback harness uses native navigation. */}
    <a className="inline-flex min-h-11 items-center underline" href="/forums">Back to Forums</a>
    {content}
  </div>;
}

const moderationUrl = feedUrl + "/moderation";
type TargetRow = { postId: string; replyId: string | null; revision: number; reviewVersion: number };
const staleLabels = {
  deleted: "The author deleted this content.",
  "account-erasure": "This case was closed during review.",
  "content-changed": "The content was edited.",
  "review-changed": "A later moderation decision superseded this case.",
};

type CaseRow = TargetRow & {
  id: string; kind: "report" | "appeal"; state: string; version: number; reason: string; resolution: string | null;
  evidence: { title: string | null; body: string } | null; currentRevision: number; currentReviewVersion: number;
  threadRevision: number | null; lockVersion: number; locked: boolean; staleBasis: keyof typeof staleLabels | null;
};
type RestrictedRow = TargetRow & { title: string | null; body: string; visibility: "held" | "hidden" };
type ModerationData = {
  role: string | null; cases: CaseRow[]; held: RestrictedRow[]; caseNext: string | null; restrictedNext: string | null;
};
function caseTarget(row: TargetRow) {
  return row.replyId ? { kind: "reply", postId: row.postId, replyId: row.replyId } : { kind: "post", postId: row.postId };
}

function CaseForm({ caption, action, done }: { caption: string; action: Record<string, unknown>; done?: () => void }) {
  const api = useForumApi();
  const { pending, write, error } = useWrite();
  const [snapshot, setSnapshot] = useState<typeof action>();
  const [reason, setReason] = useState("");
  const [saved, setSaved] = useState(false);
  const [recheck, setRecheck] = useState(false);
  const request = useRef<{ reason: string; id: string } | null>(null);
  const { accountMatch, writes } = useContext(ForumContext);
  const creating = snapshot?.op === "report" || snapshot?.op === "appeal";
  const [retry, setRetry] = useState(false);
  if (!accountMatch || !writes) return null;
  return <details>
    <summary className="min-h-11 cursor-pointer" onClick={() => setSnapshot(current => current ?? action)}>{caption}</summary>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      if (!snapshot || recheck || saved || !reason.trim()) return;
      void write(async () => {
        if (request.current?.reason !== reason) request.current = { reason, id: crypto.randomUUID() };
        const requestFields = creating ? { requestId: request.current.id } : {};
        try {
          await api(moderationUrl, "POST", { ...snapshot, ...requestFields, reason });
        } catch (failure) {
          if (failure instanceof ForumMutationUnconfirmed) {
            if (creating) setRetry(true);
            else setRecheck(true);
          }
          if (failure instanceof ForumRequestError && failure.status === 409) {
            setRetry(false);
            setRecheck(true);
          }
          throw failure;
        }
        setSaved(true);
        done?.();
      });
    }}>
      <label className="block text-sm">Reason
        <Textarea className={bodyClass} value={reason} maxLength={1000} onChange={event => setReason(event.target.value)}
          disabled={pending || saved || retry || recheck} />
      </label>
      <button className={button} disabled={!snapshot || pending || saved || recheck || !reason.trim()}>
        {retry ? "Retry the same submission" : "Submit " + caption.toLowerCase()}
      </button>
      {recheck && <button className={button} type="button" onClick={done ?? (() => location.reload())}>Check latest</button>}
      {saved && <p role="status">Submitted</p>}
      <Alert message={error} />
    </form>
  </details>;
}

function OwnerDelete({ row, onRemoved, onRefresh }: { row: RestrictedRow; onRemoved: () => void; onRefresh: () => void }) {
  const api = useForumApi();
  const [snapshot, setSnapshot] = useState<RestrictedRow>();
  const [recheck, setRecheck] = useState(false);
  const { pending, write, error } = useWrite();
  const label = row.replyId ? "reply" : "post";
  return <details>
    <summary className="min-h-11 cursor-pointer" onClick={() => {
      if (!pending && !recheck) setSnapshot(row);
    }}>Delete my {label}</summary>
    {snapshot && <form aria-label={`Confirm deletion of this ${label}`} className="space-y-2" onSubmit={event => {
      event.preventDefault();
      if (recheck) return;
      void write(async () => {
        const url = feedUrl + "/" + snapshot.postId + (snapshot.replyId ? "/replies/" + snapshot.replyId : "");
        try {
          await api(url, "DELETE", { version: snapshot.revision, reviewVersion: snapshot.reviewVersion });
        } catch (failure) {
          if (failure instanceof ForumMutationUnconfirmed || (failure instanceof ForumRequestError && failure.status === 409)) setRecheck(true);
          throw failure;
        }
        onRemoved();
      });
    }}>
      <p>Delete this {label}? Private moderation records may be kept. Other members’ replies will be preserved.</p>
      <button className={button} disabled={pending || recheck}>Confirm deletion</button>
      {recheck && <button className={button} type="button" onClick={onRefresh}>Check latest</button>}
      <Alert message={error} />
    </form>}
  </details>;
}

function ModerationWorkspace() {
  const { accountMatch, writes } = useContext(ForumContext);
  const [staff, setStaff] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [caseAfter, setCaseAfter] = useState<string>();
  const [restrictedAfter, setRestrictedAfter] = useState<string>();
  const [removal, setRemoval] = useState(false);
  const reload = () => {
    setRemoval(false);
    setRefresh(value => value + 1);
  };
  const confirmRemoval = () => {
    reload();
    setRemoval(true);
  };
  const selectScope = (next: boolean) => {
    if (staff === next) return;
    setCaseAfter(undefined);
    setRestrictedAfter(undefined);
    setRemoval(false);
    setStaff(next);
  };
  const query = new URLSearchParams({ scope: staff ? "staff" : "mine" });
  if (caseAfter) query.set("caseAfter", caseAfter);
  if (restrictedAfter) query.set("restrictedAfter", restrictedAfter);
  const { value, fresh, error } = useRead<ModerationData>(accountMatch ? moderationUrl + "?" + query : null, refresh);
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, []);
  return <div className="space-y-4" onSubmitCapture={() => setRemoval(false)}>
    <h1 className="text-2xl font-semibold">Forum moderation</h1>
    {!accountMatch ? <p>Sign in with a verified account to view your cases.</p> : <>
      <nav aria-label="Moderation workspace" className="flex gap-2">
        <button className={button} aria-pressed={!staff} onClick={() => selectScope(false)}>My cases</button>
        <button className={button} aria-pressed={staff} onClick={() => selectScope(true)}>Staff queue</button>
      </nav>
      <Alert message={error} />
      {removal && <p role="status">Your content was deleted.</p>}
      {!fresh && !error && <p role="status">Checking access</p>}
      {fresh && value && !error && <>
        <section aria-label="Cases" className="space-y-3">
          <h2 className="text-lg font-semibold">Cases</h2>
          {!value.cases.length && <p>No cases on this page.</p>}
          {value.cases.map(row => {
            const action = { op: "resolve-" + row.kind, target: caseTarget(row), caseId: row.id, caseVersion: row.version,
              revision: row.revision, reviewVersion: row.reviewVersion };
            return <article className="space-y-2 rounded-md border p-3 [overflow-wrap:anywhere]" key={row.id}>
              <h3 className="font-semibold">{row.kind === "report" ? "Report" : "Appeal"}</h3>
              <p>{row.reason}</p><p>{row.state}</p>
              {row.staleBasis && <p>{staleLabels[row.staleBasis]}</p>}
              {row.resolution && <p>{row.resolution}</p>}
              {staff && <details><summary className="min-h-11 cursor-pointer">Private evidence</summary>
                {row.evidence && <><p>{row.evidence.title}</p><ForumText value={row.evidence.body} /></>}
              </details>}
              {staff && row.staleBasis && (row.kind === "report" || value.role === "admin") &&
                <CaseForm caption="Close superseded case" action={{ ...action, op: "close-stale",
                  currentRevision: row.currentRevision, currentReviewVersion: row.currentReviewVersion }} done={reload} />}
              {staff && !row.staleBasis && row.kind === "report" && <>
                <CaseForm caption="Hide reported content" action={{ ...action, decision: "actioned" }} done={reload} />
                <CaseForm caption="Dismiss report" action={{ ...action, decision: "dismissed" }} done={reload} />
              </>}
              {staff && !row.staleBasis && value.role === "admin" && row.kind === "appeal" && <>
                <CaseForm caption="Accept appeal" action={{ ...action, decision: "accepted", reviewVersion: row.reviewVersion }} done={reload} />
                <CaseForm caption="Reject appeal" action={{ ...action, decision: "rejected", reviewVersion: row.reviewVersion }} done={reload} />
              </>}
              {staff && !row.staleBasis && row.threadRevision !== null && (!row.locked || value.role === "admin") && <CaseForm caption={row.locked ? "Reopen thread" : "Lock thread"}
                action={{ op: "lock", target: { kind: "post", postId: row.postId }, decision: row.locked ? "open" : "locked",
                  revision: row.threadRevision, reviewVersion: row.lockVersion }} done={reload} />}
            </article>;
          })}
          <div className="flex flex-wrap gap-2">
            {caseAfter && <button className={button} onClick={() => { setRemoval(false); setCaseAfter(undefined); }}>First cases page</button>}
            {value.caseNext && <button className={button} onClick={() => { setRemoval(false); setCaseAfter(value.caseNext!); }}>Next cases page</button>}
          </div>
        </section>
        <section aria-label="Restricted content" className="space-y-3">
          <h2 className="text-lg font-semibold">Restricted content</h2>
          {!value.held.length && <p>No restricted content on this page.</p>}
          {value.held.map(row => <article className="space-y-2 rounded-md border p-3 [overflow-wrap:anywhere]" key={row.replyId ?? row.postId}>
            <h3 className="font-semibold">{row.title ?? (row.replyId ? "Restricted reply" : "Restricted post")}</h3>
            <p>{row.visibility === "held" ? "Held for review" : "Hidden"}</p>
            {staff ? <ForumText value={row.body} /> : <p>{row.body}</p>}
            {staff && row.visibility === "held" && <CaseForm caption="Hide content" action={{ op: "review", target: caseTarget(row), revision: row.revision,
              reviewVersion: row.reviewVersion, decision: "hidden" }} done={reload} />}
            {staff && value.role === "admin" && <CaseForm caption="Restore content" action={{ op: "review", target: caseTarget(row),
              revision: row.revision, reviewVersion: row.reviewVersion, decision: "visible" }} done={reload} />}
            {!staff && <CaseForm caption="Appeal restriction" action={{ op: "appeal", target: caseTarget(row),
              revision: row.revision, reviewVersion: row.reviewVersion }} done={reload} />}
            {!staff && writes && <OwnerDelete row={row} onRemoved={confirmRemoval} onRefresh={reload} />}
          </article>)}
          <div className="flex flex-wrap gap-2">
            {restrictedAfter && <button className={button} onClick={() => { setRemoval(false); setRestrictedAfter(undefined); }}>First restricted content page</button>}
            {value.restrictedNext && <button className={button} onClick={() => { setRemoval(false); setRestrictedAfter(value.restrictedNext!); }}>Next restricted content page</button>}
          </div>
        </section>
      </>}
    </>}
  </div>;
}

export function ForumWorkspace({ page, filters, navigation, accountMatch, writes }: {
  page: "feed" | "moderation" | { postId: string };
  filters?: ForumFilters;
  navigation?: ReactNode;
  accountMatch: string | null;
  writes: boolean;
}) {
  const scope = useRef<AbortController>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, []);
  const signal = useCallback(() => scope.current?.signal, []);
  return <ForumContext.Provider value={{ accountMatch, writes, signal }}>
    {page === "moderation" ? <ModerationWorkspace /> : page === "feed"
      ? <Feed filters={filters} navigation={navigation} /> : <ThreadPage id={page.postId} />}
  </ForumContext.Provider>;
}
