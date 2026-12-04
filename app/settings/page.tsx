import {accountDeletionEnabled} from "@/lib/account-deletion/route";
import React from "react";
import type { Metadata } from "next";
import { verificationUiEnabled } from "@/lib/community/medal-route";
import { GoogleSettingsProvider } from "@/components/account/account-security";
import { AccountSettings } from "@/components/community/account-settings";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { profileMediaEnabled } from "@/lib/community/profile-media-route";
import { communityAchievementsEnabled, communityShowcaseEnabled, externalMedalShowcaseEnabled } from "@/lib/community/achievements-route";
import {communityModerationUiEnabled} from '@/lib/community/moderation-route';
import { medalVerificationForm } from "@/lib/community/external-medals";
import { googleSignInSettings } from "@/lib/auth-google";
import { authEmailReady } from "@/lib/auth-email-transport";
import { personalCompletionsEnabled } from "@/lib/personal-completions-route";
export const metadata: Metadata = { title: "Account Settings", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const settings = <AccountSettings deletionEnabled={accountDeletionEnabled()} moderationEnabled={communityModerationUiEnabled()} verificationEnabled={verificationUiEnabled()} profilesEnabled={communityProfilesEnabled()} mediaEnabled={profileMediaEnabled()} achievementsEnabled={communityShowcaseEnabled()} earnedAchievementsEnabled={communityAchievementsEnabled()} medalVerificationUrl={externalMedalShowcaseEnabled() ? medalVerificationForm() : undefined} onboarding={query.onboarding === "1"} emailReady={authEmailReady()} completionsEnabled={personalCompletionsEnabled()} />;
  return googleSignInSettings()
    ? <GoogleSettingsProvider status={query.google}>{settings}</GoogleSettingsProvider>
    : settings;
}
