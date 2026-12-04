"use client";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import React, { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, KeyRound, LockKeyhole, Palette, UserRound, Image as ImageIcon, Eye, Check, CircleHelp, TriangleAlert } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { physicsTopics } from "@/lib/physics-taxonomy";
import { PROFILE_PUBLICATION_POLICY_VERSION, profilePatchSchema, profileEducationLevels, type ProfileMutation } from "@/lib/community/profile-contracts";
import { educationLabels, ownProfileResponse, profileRequest, ProfileRequestError, dismissProfileSetup, type OwnProfile, type PublicProfile } from "@/lib/community/profile-client";
import { emptyProfileMedia } from "@/lib/community/profile-media-contracts";
import { DISPLAY_NAME_CLIENT_MAX, displayNameError } from "@/lib/community/display-name-rule";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SkipLink } from "@/components/skip-link";
import { AppearanceSettings } from "./appearance-settings";
import { ReplayTours } from "@/components/tour/tour-help";
import { ProfileCard } from "./profile-card";
import { ProfileMediaControls } from "./profile-media-controls";
import { VerificationSettings } from "./verification-settings";
import { AchievementSettings } from "./achievement-settings";
import type { BadgeId, PublicMedal } from "@/lib/community/achievements";

import {ModerationHistory} from "./moderation-history";
import { AccountDeletionSection } from "@/components/account/account-deletion";
import { AccountSecurity } from "@/components/account/account-security";
import { CompletionHistory } from "@/components/personal-completions/completion-history";
import { actionRow, dangerCard, fieldClass, helpClass, inputClass, labelClass, SaveFeedback, SectionHeader, settingsCard, SettingsNotice } from "@/components/account/settings-section";

type Form = PublicProfile;
const initialForm: Form = { handle: "", displayName: "", bio: "", educationLevel: "prefer-not-to-say", favoriteTopicIds: [] };
function fromProfile(profile: OwnProfile | null): Form {
  if (!profile) return initialForm;
  const { handle, displayName, bio, educationLevel, favoriteTopicIds } = profile;
  return { handle, displayName, bio, educationLevel, favoriteTopicIds };
}

function ProfileEditor({ userId, verified, mediaEnabled, achievementsEnabled, earnedAchievementsEnabled, medalVerificationUrl, onboarding, completionHistory }: {
  userId: string; verified: boolean; mediaEnabled: boolean; achievementsEnabled: boolean; earnedAchievementsEnabled: boolean; medalVerificationUrl?: string; onboarding: boolean; completionHistory?: ReactNode;
}) {
  const [form, setForm] = useState(initialForm), [saved, setSaved] = useState<OwnProfile | null>(null);
  const [loading, setLoading] = useState(true), [loadFailed, setLoadFailed] = useState(false), [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [success, setSuccess] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false), [feedbackAt, setFeedbackAt] = useState<"profile" | "danger">("profile");
  const [images, setImages] = useState(emptyProfileMedia);
  const [medals, setMedals] = useState<PublicMedal[]>([]);
  const [badgeIds, setBadgeIds] = useState<BadgeId[]>([]);
  const alive = useRef(true), saveController = useRef<AbortController | null>(null);
  // The pressed Danger zone button disappears, so focus moves to what remains: Cancel, Deactivate profile, or the card after confirming.
  const dangerRef = useRef<HTMLElement>(null), deactivateRef = useRef<HTMLButtonElement>(null), cancelRef = useRef<HTMLButtonElement>(null);
  const [focusNext, setFocusNext] = useState<"cancel" | "deactivate" | "card" | null>(null);
  useEffect(() => {
    if (!focusNext) return;
    ({ cancel: cancelRef, deactivate: deactivateRef, card: dangerRef })[focusNext].current?.focus();
    setFocusNext(null);
  }, [focusNext]);
  const dirty = JSON.stringify(form) !== JSON.stringify(fromProfile(saved));
  useEffect(() => { alive.current = true; return () => { alive.current = false; saveController.current?.abort(); }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadFailed(false); setError("");
    profileRequest("/api/community/profile", { headers: { "X-Community-Account": userId }, signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      const profile = ownProfileResponse.parse(data).profile;
      if (profile && profile.userId !== userId) throw new Error("Profile identity mismatch");
      setSaved(profile); setForm(fromProfile(profile));
    }).catch(() => { if (!controller.signal.aborted) { setLoadFailed(true); setError("Your profile could not be loaded. Appearance settings are still available."); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload, userId]);
  useEffect(() => {
    if (!dirty || loading) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, loading]);
  async function save(event: FormEvent) {
    event.preventDefault();
    setError(""); setSuccess("");
    setFeedbackAt("profile");
    if (displayNameError(form.displayName, saved?.displayName ?? "")) { document.getElementById("profile-display-name")?.focus(); return; }
    const parsed = profilePatchSchema.safeParse(form);
    if (!parsed.success) { setError("Check your username, name and biography limits. Choose only the listed topics."); return; }
    await mutate(parsed.data);
  }
  async function mutate(body: ProfileMutation) {
    if (saving || !verified) return;
    setError(""); setSuccess(""); setSaving(true); setFeedbackAt("deactivate" in body ? "danger" : "profile");
    const controller = new AbortController(); saveController.current = controller;
    try {
      const response = await profileRequest("/api/community/profile", { method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Community-Account": userId }, body: JSON.stringify(body),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) });
      if (!alive.current) return;
      const profile = ownProfileResponse.parse(response).profile;
      if (!profile || profile.userId !== userId) throw new Error("Profile response unavailable");
      setSaved(profile);
      if ("deactivate" in body) setSuccess("Profile deactivated.");
      else if ("acknowledge" in body) setSuccess("Public profile published.");
      else {
        setForm(fromProfile(profile));
        setSuccess("Profile saved.");
      }
      setConfirmDeactivate(false);
      dismissProfileSetup(userId, "completed");
    } catch (e) { if (alive.current) setError(e instanceof ProfileRequestError ? e.message : "Your profile could not be saved. Reload to check your saved details before retrying."); }
    finally { if (alive.current) { setSaving(false); if ("deactivate" in body) setFocusNext("card"); } }
  }
  const loadingCard = (body: ReactNode) => <section id="profile-settings" aria-labelledby="profile-heading" className={settingsCard}><SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" />{body}{completionHistory}</section>;
  if (loading) return loadingCard(<p role="status" className={helpClass}>Loading your profile…</p>);
  if (loadFailed) return loadingCard(<><SaveFeedback error={error} /><Button variant="outline" onClick={() => setReload(n => n + 1)}>Retry profile</Button></>);
  const nameError = displayNameError(form.displayName, saved?.displayName ?? "");
  const bioCount = [...form.bio].length;
  return <>
    <section id="profile-settings" aria-labelledby="profile-heading" className="scroll-mt-6 space-y-6">
      {onboarding && !saved && <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted p-4 text-sm"><p>Profile setup is optional.</p><Link href="/dashboard" onClick={() => dismissProfileSetup(userId)} className="inline-flex min-h-11 items-center rounded px-2 font-medium underline underline-offset-4">Skip for now</Link></div>}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <form onSubmit={save} className={`min-w-0 ${settingsCard}`}>
          <SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" description="Choose your public identity and what others can see." />
          {!verified && <SettingsNotice>Verify your email before saving a profile. Appearance settings are available now.</SettingsNotice>}
          <fieldset disabled={saving || !verified} className="min-w-0 space-y-6">
            <legend className="sr-only">Profile details</legend>
            <div className={fieldClass}><label htmlFor="profile-display-name" className={labelClass}>Display name</label><Input id="profile-display-name" autoComplete="off" maxLength={160} value={form.displayName} placeholder="How you would like to appear" onChange={e => setForm(f => ({ ...f, displayName: e.target.value }))} aria-invalid={nameError ? true : undefined} aria-describedby={nameError ? "display-name-help display-name-error" : "display-name-help"} className={inputClass} /><p id="display-name-help" className={helpClass}>The name other people see. Leave blank to use your username. {DISPLAY_NAME_CLIENT_MAX} characters or fewer.</p>{nameError && <p id="display-name-error" className="text-sm text-danger-ink">{nameError}</p>}</div>
            <div className={fieldClass}><label htmlFor="profile-handle" className={`flex items-center gap-2 ${labelClass}`}>Username {saved && <LockKeyhole aria-hidden="true" className="size-4 text-muted-foreground" />}</label><Input id="profile-handle" required minLength={3} maxLength={24} pattern="[a-z0-9][a-z0-9_]{2,23}" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={form.handle} readOnly={Boolean(saved)} placeholder="e.g. bob_physics" onChange={e => setForm(f => ({ ...f, handle: e.target.value.toLowerCase() }))} aria-describedby="handle-help" className={`${inputClass} read-only:bg-muted`} /><p id="handle-help" className={helpClass}>{saved ? "Your username is permanent. You can still edit your display name." : "Use 3 to 24 lowercase letters, numbers or underscores. It is permanent after your first save."}</p></div>
            <div className={fieldClass}><label htmlFor="profile-bio" className={labelClass}>Biography</label><Textarea id="profile-bio" value={form.bio} maxLength={1000} rows={4} className={`resize-y ${inputClass}`} placeholder="A little about your interest in physics" onChange={e => setForm(f => ({ ...f, bio: e.target.value }))} aria-invalid={bioCount > 500 ? true : undefined} aria-describedby="bio-help" /><p id="bio-help" className={bioCount > 500 ? "text-sm text-danger-ink" : helpClass}>{bioCount > 500 ? `Use 500 characters or fewer. You have ${bioCount}.` : "Max 500 characters"}</p></div>
            <div className={fieldClass}><label htmlFor="profile-education" className={labelClass}>Education level</label><select id="profile-education" value={form.educationLevel} onChange={e => setForm(f => ({ ...f, educationLevel: e.target.value as Form["educationLevel"] }))} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{profileEducationLevels.map(value => <option key={value} value={value}>{educationLabels[value]}</option>)}</select></div>
            <fieldset className="space-y-2"><legend className={labelClass}>Favourite physics topics</legend><div className="grid gap-2 sm:grid-cols-2">{physicsTopics.map(topic => <label key={topic.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm"><input type="checkbox" className="size-4 shrink-0 accent-[hsl(var(--foreground))]" checked={form.favoriteTopicIds.includes(topic.id)} onChange={e => setForm(f => ({ ...f, favoriteTopicIds: e.target.checked ? [...f.favoriteTopicIds, topic.id] : f.favoriteTopicIds.filter(id => id !== topic.id) }))} />{topic.label}</label>)}</div></fieldset>
          </fieldset>
          {feedbackAt === "profile" && <SaveFeedback error={error} success={success} />}
          <div className={actionRow}><Button type="submit" disabled={saving || !verified}>{saving ? "Saving…" : saved ? "Save changes" : "Create profile"}</Button>{dirty && <Button type="button" variant="ghost" disabled={saving} onClick={() => { setForm(fromProfile(saved)); setError(""); setSuccess(""); }}>Discard changes</Button>}{saved?.publicVisibility && <Link className="inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm underline underline-offset-4" href={`/u/${saved.handle}`}><Eye aria-hidden="true" className="size-4" />View saved public profile</Link>}</div>
          {saved?.publicationState === "private" && <div className="space-y-4 border-t pt-6">
            <p className="text-sm leading-6">Your profile stays private until you publish. Anyone can then see your username, display name, biography, education level and favourite topics. Your public name can appear beside your published problems.</p>
            <Button type="button" variant="outline" disabled={saving || !verified || dirty} onClick={() => mutate({ acknowledge: PROFILE_PUBLICATION_POLICY_VERSION })}>Acknowledge and publish</Button>
            {dirty && <p className={helpClass}>Save or discard your edits before publishing.</p>}
          </div>}
        </form>
        <section className="min-w-0 space-y-4 xl:sticky xl:top-6" aria-labelledby="preview-heading"><div className="flex items-center justify-between"><h2 id="preview-heading" className="text-sm font-medium">Live preview</h2><span className="rounded-full border px-2 py-1 text-xs text-muted-foreground">{saved?.publicVisibility ? "Public" : "Private"}</span></div><ProfileCard profile={{ ...form, displayName: form.displayName.trim() || form.handle }} media={images} badgeIds={badgeIds} medals={medals} compact headingLevel={3} /><p className="px-1 text-sm leading-6 text-muted-foreground">Details are a preview until you save. Uploaded images save separately.</p></section>
      </div>
      {completionHistory}
    </section>
    {achievementsEnabled && <AchievementSettings showEarned={earnedAchievementsEnabled} medalVerificationUrl={medalVerificationUrl} profileSaved={Boolean(saved)} verified={verified} onPreviewChange={setBadgeIds} onMedalsChange={setMedals} />}
    <ProfileMediaControls ownerId={userId} enabled={mediaEnabled} saved={Boolean(saved)} verified={verified} onChange={setImages} />
    {(saved?.publicationState === "public" || saved?.publicationState === "deactivated") && <section ref={dangerRef} tabIndex={-1} id="danger-settings" aria-labelledby="danger-heading" className={dangerCard}>
      <SectionHeader id="danger-heading" title="Danger zone" icon={TriangleAlert} tone="danger" />
      {saved.publicationState === "public" ? <div className="space-y-4">
        <p id="deactivate-help" className={helpClass}>Deactivate profile hides your public profile and your public author name. It keeps your login and saved details. It is not account deletion, and you cannot undo it from Settings.</p>
        {confirmDeactivate ? <div className="flex flex-wrap gap-4">
          <Button type="button" variant="destructive" disabled={saving || !verified} onClick={() => mutate({ deactivate: true })}>Confirm profile deactivation</Button>
          <Button ref={cancelRef} type="button" variant="outline" disabled={saving} onClick={() => { setConfirmDeactivate(false); setFocusNext("deactivate"); }}>Cancel</Button>
        </div> : <Button ref={deactivateRef} type="button" variant="outline" aria-describedby="deactivate-help" className="border-danger/60 text-danger-ink" disabled={saving || !verified} onClick={() => { setConfirmDeactivate(true); setFocusNext("cancel"); }}>Deactivate profile</Button>}
      </div> : <SettingsNotice>Your profile is deactivated. Your public profile and public author name are hidden. Your login and saved details are kept, and you can still edit them.</SettingsNotice>}
      {feedbackAt === "danger" && <SaveFeedback error={error} success={success} />}
    </section>}
  </>;
}

export function AccountSettings({ deletionEnabled=false, emailReady = true, moderationEnabled=false,profilesEnabled, mediaEnabled, achievementsEnabled = false, earnedAchievementsEnabled = true, medalVerificationUrl, verificationEnabled = false, onboarding = false, completionsEnabled = false }: {
  deletionEnabled?: boolean; emailReady?: boolean; moderationEnabled?:boolean;profilesEnabled: boolean; mediaEnabled: boolean; achievementsEnabled?: boolean; earnedAchievementsEnabled?: boolean; medalVerificationUrl?: string; verificationEnabled?: boolean; onboarding?: boolean; completionsEnabled?: boolean;
}) {
  const { data, isPending, isRefetching, error, refetch } = authClient.useSession();
  const user = data?.user;
  const completionHistory = completionsEnabled && !isPending && !error && user
    ? <CompletionHistory key={user.id} account={user.id} active={!isRefetching} />
    : null;
  return <div className="min-h-dvh bg-background text-foreground">
    <SkipLink targetId="settings-main">Skip to settings</SkipLink>
    <header className="border-b"><div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8"><Link href="/dashboard" className="inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-md text-lg font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><BrandMark size={32} className="shrink-0 rounded-md" /><span className="truncate">Physcratic</span></Link><Link href="/dashboard?view=problems" className="inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft aria-hidden="true" className="size-4" />Back to Arena</Link></div></header>
    <main id="settings-main" tabIndex={-1} className="mx-auto max-w-6xl px-5 py-8 focus:outline-none sm:px-8 sm:py-12"><div className="mb-8 space-y-2"><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Account Settings</h1><p className="text-sm leading-6 text-muted-foreground">Manage your profile, sign-in, privacy and appearance.</p></div>
      <div className="grid items-start gap-8 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-10"><nav aria-label="Settings sections" className="flex flex-wrap gap-2 lg:sticky lg:top-6 lg:flex-col">{[...(moderationEnabled ? [["Reports and appeals", "#moderation-history", Check]] : []), ...(verificationEnabled && user ? [["Verification", "#verification-settings", Check]] : []), ["Profile", "#profile-settings", UserRound], ...(user ? [["Email and password", "#email-settings", KeyRound]] : []), ["Appearance", "#appearance-settings", Palette], ["Help and tours", "#tours-settings", CircleHelp], ...(profilesEnabled && user ? [["Images", "#image-settings", ImageIcon], ...(achievementsEnabled ? [[earnedAchievementsEnabled ? "Achievements" : "Verified medals", "#achievement-settings", Check]] : [])] : [])].map(([label, href, Icon]) => {
        const SectionIcon = Icon as typeof UserRound;
        return <a key={label as string} href={href as string} className="flex min-h-11 items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-sm hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><SectionIcon aria-hidden="true" className="size-4" />{label as string}</a>;
      })}</nav>
        <div className="min-w-0 space-y-8">
          {!profilesEnabled ? <section id="profile-settings" aria-labelledby="profile-heading" className={settingsCard}><SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" /><SettingsNotice>Community profiles are not available yet. Your appearance settings and existing account features still work.</SettingsNotice>{user && <p className="text-sm">Display name: <span className="font-medium">{user.name}</span></p>}{completionHistory}</section>
            : isPending ? <section id="profile-settings" aria-labelledby="profile-heading" className={settingsCard}><SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" /><p role="status" className={helpClass}>Loading your account…</p></section>
            : error ? <section id="profile-settings" aria-labelledby="profile-heading" className={settingsCard}><SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" /><SaveFeedback error="Your account could not be loaded." /><Button variant="outline" onClick={() => refetch()}>Retry account</Button></section>
            : !user ? <section id="profile-settings" aria-labelledby="profile-heading" className={settingsCard}><SectionHeader id="profile-heading" title="Profile" icon={UserRound} tone="public" /><p className={helpClass}>Sign in to create or edit your profile.</p><Button asChild><Link href="/sign-in?returnTo=%2Fsettings">Sign in</Link></Button></section>
            : <ProfileEditor key={user.id} userId={user.id} verified={user.emailVerified === true} mediaEnabled={mediaEnabled} achievementsEnabled={achievementsEnabled} earnedAchievementsEnabled={earnedAchievementsEnabled} medalVerificationUrl={medalVerificationUrl} onboarding={onboarding} completionHistory={completionHistory} />}
          {user && <AccountSecurity key={user.id} email={user.email} emailReady={emailReady} />}
          {verificationEnabled && user && <VerificationSettings key={user.id} verified={user.emailVerified === true} />}
          {moderationEnabled && <ModerationHistory/>}
          {deletionEnabled && <AccountDeletionSection accountId={user?.id} verified={user?.emailVerified === true} />}
          <AppearanceSettings />
          <ReplayTours />
        </div>
      </div>
    </main>
  </div>;
}
