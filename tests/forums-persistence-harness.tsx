import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ForumComposer } from "@/components/forums/forum-composer";
import { ForumCounts } from "@/components/forums/forum-display";
import { ForumText } from "@/components/forums/forum-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ForumMutationUnconfirmed, forumBodyLimit, forumCategories, forumTitleLimit, type ForumCategory } from "@/lib/forums";

type PublicAuthor = { handle: string; displayName: string };
type PublicPost = { id: string; title: string; preview: string; category: ForumCategory; score: number; author: PublicAuthor | null };
type Thread = { id: string; title: string | null; category: ForumCategory; body: string | null; deleted: boolean; locked: boolean; score: number | null; author: PublicAuthor | null };
type Reply = { id: string; depth: number; body: string | null; deleted: boolean; score: number | null; hasChildren: boolean; author: PublicAuthor | null };
type EditSnapshot = { version: number; title: string | null; body: string };
type Viewer = { edit: EditSnapshot | null; canEdit: boolean; canDelete: boolean; canVote: boolean; voted: boolean; version: number | null };
type Page<T> = { items: T[]; nextCursor: string | null };

const root = document.getElementById("root")!;
document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
const accountMatch = root.dataset.accountMatch;
const verified = Boolean(accountMatch);
const postId = window.location.pathname.split("/")[2];
const feedUrl = "/api/forums";
const button = "min-h-11 rounded-md border border-ring bg-background px-3 font-medium disabled:opacity-60";
const bodyClass = "min-h-24 border-ring bg-background";

async function api<Result>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<Result> {
  const mutation = method !== "GET";
  const headers = new Headers();
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (accountMatch && (mutation || url.endsWith("/viewer"))) headers.set("X-Community-Account", accountMatch);
  const unconfirmed = () => new ForumMutationUnconfirmed(method === "POST"
    ? "Posting could not be confirmed. Retry the same draft."
    : "The change could not be confirmed. Check the latest content before trying again.");
  let result: Response;
  let data;
  try {
    result = await fetch(url, {
      method, signal: mutation ? AbortSignal.timeout(15000) : signal, headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await result.json();
  } catch (error) {
    if (mutation) throw unconfirmed();
    throw error;
  }
  if (!result.ok) {
    if (mutation && result.status >= 500) throw unconfirmed();
    throw Error(data.error || "Request failed. Try again.");
  }
  return data;
}

function useRead<Result>(url: string | null, refresh = 0) {
  const [state, setState] = useState<{ data: Result; url: string; refresh: number }>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    api<Result>(url, "GET", undefined, abort.signal).then(data => { setState({ data, url, refresh }); setError(""); })
      .catch(reason => { if (!abort.signal.aborted) { setState(undefined); setError(reason.message); } });
    return () => abort.abort();
  }, [url, refresh]);
  return { value: state?.data, fresh: state?.url === url && state?.refresh === refresh, error };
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
    ? <a className="inline-flex min-h-11 items-center text-sm underline" href={"/u/" + encodeURIComponent(author.handle)}>{author.displayName}</a>
    : <p className="text-sm">Community member</p>;
}

function Feed() {
  const { value, error } = useRead<Page<PublicPost>>(feedUrl);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Forums</h1>
      {verified ? <ForumComposer publish={async draft => {
        const { id } = await api<{ id: string }>(feedUrl, "POST", draft);
        window.location.assign("/forums/" + id);
      }} /> : <p>Sign in with a verified account to write a post.</p>}
      <Alert message={error} />
      {!value && !error && <p role="status">Loading posts</p>}
      {value?.items.map(post => (
        <article key={post.id} className="space-y-1 border-b py-3">
          <h2 className="text-lg font-semibold"><a className="inline-flex min-h-11 items-center underline" href={"/forums/" + post.id}>{post.title}</a></h2>
          <p>{forumCategories[post.category]}</p>
          <Author author={post.author} />
          <p className="[overflow-wrap:anywhere]">{post.preview}</p>
          <ForumCounts votes={post.score} />
        </article>
      ))}
    </div>
  );
}

function ReplyForm({ url, parent, done }: { url: string; parent?: string; done: () => void }) {
  const [body, setBody] = useState("");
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
        await api(url, "POST", { body, requestId, ...(parent && { parent }) });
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
    <Alert message={error} />
  </form>;
}

function Actions({ url, isReply, refresh, done }: { url: string; isReply: boolean; refresh: number; done: () => void }) {
  const { value, fresh, error: loadError } = useRead<Viewer>(verified ? url + "/viewer" : null, refresh);
  const viewer = fresh ? value : undefined;
  const { pending, error, write } = useWrite();
  const [edit, setEdit] = useState<EditSnapshot | null>(null);
  const [deleteVersion, setDeleteVersion] = useState<number | null>(null);
  const noun = isReply ? "reply" : "post";
  const change = (event: FormEvent) => {
    event.preventDefault();
    if (!edit || !viewer?.canEdit) return;
    void write(async () => {
      await api(url, "PATCH", { version: edit.version, body: edit.body, ...(!isReply && { title: edit.title }) });
      setEdit(null);
      done();
    });
  };
  if (!verified) return null;
  return <div className="space-y-2">
    <Alert message={loadError || error} />
    {edit ? <form onSubmit={change} className="space-y-2">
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
    {deleteVersion !== null && <div className="space-x-2">
      <button className={button} disabled={pending || !viewer?.canDelete} onClick={() => void write(async () => {
        await api(url, "DELETE", { version: deleteVersion });
        setDeleteVersion(null);
        done();
      })}>{pending ? "Deleting" : "Confirm deletion"}</button>
      <button className={button} disabled={pending} onClick={() => setDeleteVersion(null)}>Cancel</button>
    </div>}
  </div>;
}

function Replies({ url, parent, refresh, done, open }: { url: string; parent?: string; refresh: number; done: () => void; open: boolean }) {
  const [pagination, setPagination] = useState<{ refresh: number; extra: Reply[]; next: string | null }>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const { pending, error: moreError, write } = useWrite();
  const listUrl = url + (parent ? "?parent=" + parent : "");
  const { value, error } = useRead<Page<Reply>>(listUrl, refresh);
  const current = pagination?.refresh === refresh ? pagination : undefined;
  const more = current ? current.next : value?.nextCursor;
  const loadMore = () => void write(async () => {
    const pageUrl = listUrl + (parent ? "&" : "?") + "after=" + encodeURIComponent(more ?? "");
    const page = await api<Page<Reply>>(pageUrl);
    setPagination({ refresh, extra: [...current?.extra ?? [], ...page.items], next: page.nextCursor });
  });
  if (error) return <Alert message={error} />;
  const replies = [...value?.items ?? [], ...current?.extra ?? []];
  return <div className="space-y-3">
    <Alert message={moreError} />
    {replies.map(reply => <article key={reply.id} aria-label="Reply" className="min-w-0 space-y-2 border-l border-ring pl-3">
      {reply.deleted ? <p>This reply was deleted.</p> : <>
        <Author author={reply.author} />
        <ForumText value={reply.body ?? ""} />
        <ForumCounts votes={reply.score ?? 0} />
        <Actions url={url + "/" + reply.id} isReply refresh={refresh} done={done} />
        {open && reply.depth < 4 && <details><summary className="min-h-11 cursor-pointer">Reply here</summary>
          <ReplyForm url={url} parent={reply.id} done={done} />
        </details>}
      </>}
      {reply.hasChildren && <>
        <button type="button" className={button} aria-expanded={expanded.has(reply.id)} onClick={() => setExpanded(previous => {
          const next = new Set(previous);
          if (next.has(reply.id)) next.delete(reply.id); else next.add(reply.id);
          return next;
        })}>{expanded.has(reply.id) ? "Hide replies" : "Show replies"}</button>
        {expanded.has(reply.id) && <Replies url={url} parent={reply.id} refresh={refresh} done={done} open={open} />}
      </>}
    </article>)}
    {more && <button className={button} disabled={pending} onClick={loadMore}>More replies</button>}
  </div>;
}

function ThreadPage({ id }: { id: string }) {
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
      </>}
    </article>
    <section aria-labelledby="fixture-discussion" className="space-y-3 border-t pt-3">
      <h2 id="fixture-discussion" className="text-lg font-semibold">Discussion</h2>
      {verified && !thread.locked && <ReplyForm url={url + "/replies"} done={done} />}
      <Replies url={url + "/replies"} refresh={refresh} done={done} open={verified && !thread.locked} />
    </section>
  </>;
  return <div className="space-y-4">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- The loopback harness uses native navigation. */}
    <a className="inline-flex min-h-11 items-center underline" href="/forums">Back to Forums</a>
    {content}
  </div>;
}

createRoot(root).render(<main className="mx-auto max-w-3xl px-4 py-6">{postId ? <ThreadPage id={postId} /> : <Feed />}</main>);
