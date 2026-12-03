import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ForumComposer } from "@/components/forums/forum-composer";
import { ForumCounts } from "@/components/forums/forum-display";
import { ForumText } from "@/components/forums/forum-text";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { forumBodyLimit, forumCategories, forumTitleLimit, type ForumCategory } from "@/lib/forums";

type PublicAuthor = { handle: string; displayName: string };
type PublicPost = { id: string; title: string; preview: string; category: ForumCategory; score: number; author: PublicAuthor | null };
type Thread = { id: string; title: string | null; category: ForumCategory; body: string | null; deleted: boolean; locked: boolean; score: number | null; author: PublicAuthor | null };
type Reply = { id: string; depth: number; body: string | null; deleted: boolean; score: number | null; hasChildren: boolean; author: PublicAuthor | null };
type Viewer = { canEdit: boolean; canDelete: boolean; canVote: boolean; voted: boolean; version: number | null };
type Page<T> = { items: T[]; nextCursor: string | null };

const root = document.getElementById("root")!;
document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
const verified = root.dataset.verified === "true";
const postId = window.location.pathname.split("/")[2];
const feedUrl = "/api/forums";
const button = "min-h-11 rounded-md border border-ring bg-background px-3 font-medium disabled:opacity-60";
const bodyClass = "min-h-24 border-ring bg-background";

async function api<Result>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<Result> {
  const result = await fetch(url, {
    method, signal, headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw Error(data.error || "Request failed. Try again.");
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
  const request = useRef<{ body: string; id: string } | null>(null);
  const { write, pending, error } = useWrite();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    const requestId = request.current.id;
    void write(async () => {
      await api(url, "POST", { body, requestId, ...(parent && { parent }) });
      setBody("");
      request.current = null;
      done();
    });
  };
  return <form onSubmit={submit} className="space-y-2">
    <label className="block text-sm font-medium">Reply body
      <Textarea value={body} className={bodyClass} maxLength={2000} disabled={pending} onChange={event => setBody(event.target.value)} />
    </label>
    <button className={button} disabled={pending || !body.trim()}>{pending ? "Posting" : "Post reply"}</button>
    <Alert message={error} />
  </form>;
}

function Actions({ url, isReply, originalTitle, originalBody, refresh, done }: {
  url: string; isReply: boolean; originalTitle?: string; originalBody: string; refresh: number; done: () => void;
}) {
  const { value, fresh, error: loadError } = useRead<Viewer>(verified ? url + "/viewer" : null, refresh);
  const viewer = fresh ? value : undefined;
  const { pending, error, write } = useWrite();
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [title, setTitle] = useState(originalTitle ?? "");
  const [body, setBody] = useState(originalBody);
  const noun = isReply ? "reply" : "post";
  const change = (event: FormEvent) => {
    event.preventDefault();
    void write(async () => {
      await api(url, "PATCH", { version: viewer?.version, body, ...(!isReply && { title }) });
      setEdit(false);
      done();
    });
  };
  if (!verified) return null;
  return <div className="space-y-2">
    <Alert message={loadError || error} />
    {edit && viewer?.canEdit ? <form onSubmit={change} className="space-y-2">
      {!isReply && <label className="block font-medium">Title
        <Input value={title} disabled={pending} onChange={event => setTitle(event.target.value)} maxLength={forumTitleLimit} />
      </label>}
      <label className="block font-medium">{isReply ? "Reply body" : "Body"}
        <Textarea value={body} className={bodyClass} disabled={pending} onChange={event => setBody(event.target.value)} maxLength={isReply ? 2000 : forumBodyLimit} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={pending || !body.trim() || (!isReply && !title.trim())}>{pending ? "Saving" : "Save edit"}</button>
        <button type="button" className={button} disabled={pending} onClick={() => setEdit(false)}>Cancel</button>
      </div>
    </form> : <div className="flex flex-wrap gap-2">
      {viewer?.canVote && <button className={button} disabled={pending} aria-pressed={viewer.voted}
        onClick={() => void write(async () => { await api(url + "/vote", "PUT", { desired: !viewer.voted }); done(); })}>
        {viewer.voted ? "Remove upvote" : "Upvote"}
      </button>}
      {viewer?.canEdit && <button className={button} disabled={pending} onClick={() => {
        setTitle(originalTitle ?? ""); setBody(originalBody); setEdit(true); setConfirm(false);
      }}>Edit {noun}</button>}
      {viewer?.canDelete && <button className={button} disabled={pending} onClick={() => setConfirm(true)}>Delete {noun}</button>}
    </div>}
    {confirm && viewer?.canDelete && <div className="space-x-2">
      <button className={button} disabled={pending} onClick={() => void write(async () => {
        await api(url, "DELETE", { version: viewer.version });
        setConfirm(false);
        done();
      })}>{pending ? "Deleting" : "Confirm deletion"}</button>
      <button className={button} disabled={pending} onClick={() => setConfirm(false)}>Cancel</button>
    </div>}
  </div>;
}

function Replies({ url, parent, refresh, done, open }: { url: string; parent?: string; refresh: number; done: () => void; open: boolean }) {
  const [extra, setExtra] = useState<Reply[]>([]);
  const [next, setNext] = useState<string | null>();
  const { pending, error: moreError, write } = useWrite();
  const listUrl = url + (parent ? "?parent=" + parent : "");
  const { value, error } = useRead<Page<Reply>>(listUrl, refresh);
  const more = next === undefined ? value?.nextCursor : next;
  const loadMore = () => void write(async () => {
    const pageUrl = listUrl + (parent ? "&" : "?") + "after=" + encodeURIComponent(more ?? "");
    const page = await api<Page<Reply>>(pageUrl);
    setExtra(existing => [...existing, ...page.items]);
    setNext(page.nextCursor);
  });
  if (error) return <Alert message={error} />;
  const replies = [...value?.items ?? [], ...extra];
  return <div className="space-y-3">
    <Alert message={moreError} />
    {replies.map(reply => <article key={reply.id} aria-label="Reply" className="min-w-0 space-y-2 border-l border-ring pl-3">
      {reply.deleted ? <p>This reply was deleted.</p> : <>
        <Author author={reply.author} />
        <ForumText value={reply.body ?? ""} />
        <ForumCounts votes={reply.score ?? 0} />
        <Actions url={url + "/" + reply.id} isReply originalBody={reply.body ?? ""} refresh={refresh} done={done} />
        {open && reply.depth < 4 && <details><summary className="min-h-11 cursor-pointer">Reply here</summary>
          <ReplyForm url={url} parent={reply.id} done={done} />
        </details>}
      </>}
      {reply.hasChildren && <Replies url={url} parent={reply.id} refresh={refresh} done={done} open={open} />}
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
        <Actions url={url} isReply={false} originalTitle={thread.title ?? ""} originalBody={thread.body ?? ""} refresh={refresh} done={done} />
      </>}
    </article>
    <section aria-labelledby="fixture-discussion" className="space-y-3 border-t pt-3">
      <h2 id="fixture-discussion" className="text-lg font-semibold">Discussion</h2>
      {verified && !thread.locked && <ReplyForm url={url + "/replies"} done={done} />}
      <Replies key={refresh} url={url + "/replies"} refresh={refresh} done={done} open={verified && !thread.locked} />
    </section>
  </>;
  return <div className="space-y-4">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- The loopback harness uses native navigation. */}
    <a className="inline-flex min-h-11 items-center underline" href="/forums">Back to Forums</a>
    {content}
  </div>;
}

createRoot(root).render(<main className="mx-auto max-w-3xl px-4 py-6">{postId ? <ThreadPage id={postId} /> : <Feed />}</main>);
