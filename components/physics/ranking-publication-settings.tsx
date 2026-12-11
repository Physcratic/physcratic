"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { authClient } from "@/lib/auth-client";
import { apiReadSWRConfig, fetchJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";

type Preference = { handle: string | null };
const path = "/api/rankings/preference";

export function RankingPublicationSettings() {
  const session = authClient.useSession();
  const [open, setOpen] = useState(false);
  if (session.isPending || session.error || !session.data?.user.emailVerified) return null;
  return <details className={ds.layout.related} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className={typography.label}>My ranking visibility</summary>
    {open && <PreferenceForm key={session.data.user.id} userId={session.data.user.id} />}
  </details>;
}

function PreferenceForm({ userId }: { userId: string }) {
  const headers = { "X-Rankings-Account": userId };
  const { data, error, mutate } = useSWR([path,userId], () => fetchJson<Preference>(path, { headers }), apiReadSWRConfig);
  const { mutate: refresh } = useSWRConfig();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save(withdraw: boolean) {
    setBusy(true);
    setNotice("");
    try {
      const saved = await fetchJson<Preference>(path, { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(withdraw ? { action: "withdraw" } : { action: "publish", handle: name ?? data?.handle, consentVersion: 1 }) });
      await mutate(saved, false);
      setName(null);
      setNotice(saved.handle ? "Ranking visibility saved." : "Your ranking is private.");
      await refresh(key => typeof key === "string" && key.startsWith("/api/rankings?"), undefined, { revalidate: true });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Your visibility could not be confirmed.");
      void mutate();
    } finally { setBusy(false); }
  }
  if (error) return <div role="status">Ranking visibility could not be loaded. <Button variant="outline" onClick={() => void mutate()}>Retry</Button></div>;
  if (!data) return <p role="status">Loading visibility…</p>;
  return <form className={ds.layout.related} onSubmit={event => { event.preventDefault(); void save(false); }}>
    <p className={typography.body}>{data.handle ? `Your public ranking handle is ${data.handle}.` : "Your ranking is private."} Publishing shows your handle, Elo, change and contest count once you have a rated result.</p>
    <label className={typography.label} htmlFor="ranking-public-handle">Public ranking handle</label>
    <Input id="ranking-public-handle" autoComplete="off" minLength={3} maxLength={24} required pattern="[a-z0-9][a-z0-9_]{2,23}"
      aria-describedby="ranking-handle-format" value={name ?? data.handle ?? ""} onChange={event => setName(event.target.value)} disabled={busy} />
    <p id="ranking-handle-format" className={typography.meta}>Use 3 to 24 lowercase letters, numbers or underscores. Start with a letter or number.</p>
    <div className={ds.layout.inline}>
      <Button disabled={busy} type="submit">{data.handle ? "Save public handle" : "Publish my ranking"}</Button>
      {data.handle && <Button variant="outline" type="button" disabled={busy} onClick={() => void save(true)}>Make my ranking private</Button>}
    </div>
    <p role="status">{notice}</p>
  </form>;
}
