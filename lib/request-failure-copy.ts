import type { RequestFailureCopy } from "./request-failure";

/**
 * What each screen says around the cause. Every promise here was checked against the code:
 * Studio keeps the draft in memory and in sessionStorage, and autosave pauses after an error until Retry saving.
 * The written solution keeps its working in the tab journal, and a pending save stays until Retry original save.
 * Nothing above answerCheck says "we'll try again" because none of those screens retries a write by itself.
 * The answer panel does: a pending saved check is sent again by lib/pending-save-retry.ts after 2, 5, 15, 30 and 60
 * seconds, and again on the next Check press, when the browser is back online or when the tab is shown again.
 * The panel adds that promise itself (answerSaveRetry), only for a save that is still pending and was not refused for good.
 */
export const failureCopy = {
  studioSave: {
    lead: "Not saved.",
    uncertainLead: "Saving wasn't confirmed.",
    after: "Your changes are kept in this tab. Use Retry saving when you're ready.",
  },
  studioPublish: {
    lead: "Couldn't publish.",
    uncertainLead: "Publishing wasn't confirmed.",
    after: "Your draft is kept in this tab.",
    ifUncertain: "Reload Studio to see whether it went through before publishing again.",
  },
  studioUnpublish: {
    lead: "Couldn't unpublish.",
    uncertainLead: "Unpublishing wasn't confirmed.",
    after: "Your draft is kept in this tab.",
    ifUncertain: "Reload Studio to see whether it went through before trying again.",
  },
  studioDrafts: { lead: "Couldn't load your drafts." },
  studioOpenDraft: { lead: "Couldn't open this draft." },
  studioServerCopy: {
    lead: "Couldn't load the server copy.",
    after: "Your changes are kept in this tab.",
  },
  studioCleanup: {
    lead: "Cleanup didn't finish.",
    ifUncertain: "Reload the list to check before trying again.",
  },
  studioDelete: {
    lead: "Couldn't delete this draft.",
    uncertainLead: "Deleting wasn't confirmed.",
    ifUncertain: "Reload the list to check before trying again.",
  },
  studioUpload: { lead: "Upload didn't finish." },
  studioMediaUpload: {
    lead: "Upload didn't finish.",
    after: "Files already attached are unchanged.",
  },
  studioOldUploads: { fallback: "Some were kept." },
  solutionUpload: {
    lead: "Upload didn't finish.",
    after: "Your working is kept in this tab.",
  },
  /** Loading the problem's version before a written solution. Nothing was sent, so nothing is uncertain. */
  solutionSource: {
    kinds: {
      offline: "Can't connect. Check your internet and try again.",
      timeout: "The server took too long. Try again.",
      unreadable: "The server sent a reply we couldn't read. Try again in a minute.",
      server: "Something went wrong on our side. Try again in a minute.",
      "rate-limit": "Too many tries. Try again a bit later.",
    },
    fallback: "Try again, or reload the page.",
    after: "Your working is kept in this tab.",
  },
  solutionSave: {
    lead: "Not saved.",
    uncertainLead: "Saving wasn't confirmed.",
    fallback: "Check your attempt and save again.",
    after: "Your working is kept in this tab.",
    ifUncertain: "Use Retry original save to check whether it went through.",
  },
  discussionRead: { lead: "Couldn't load the discussion." },
  discussionWrite: { fallback: "Your comment wasn't confirmed." },
  contestLoad: { lead: "Couldn't load this contest." },
  contestJoin: {
    lead: "Couldn't join this contest.",
    uncertainLead: "Joining wasn't confirmed.",
    ifUncertain: "Reload this page to see whether you joined.",
  },
  solutionPermission: {
    lead: "Couldn't save this change.",
    uncertainLead: "This change wasn't confirmed.",
    after: "Reload permission metadata before changing it again.",
  },
  /** A check that is not saved: guests, imported problems and Check without saving. */
  answerCheck: {
    kinds: {
      offline: "Can't connect. Check your internet and try again.",
      timeout: "The checker took too long. Try again.",
      unreadable: "The checker didn't answer properly. Try again in a minute.",
      server: "The checker isn't working right now. Try again in a minute.",
    },
    fallback: "The checker had a problem. Try again.",
  },
  /** A saved check. The panel retries it, so the cause says nothing about trying again. answerSaveRetry follows. */
  answerSave: {
    kinds: {
      offline: "Can't connect. Check your internet.",
      timeout: "The checker took too long.",
      unreadable: "The checker didn't answer properly.",
      server: "The checker isn't working right now.",
    },
    fallback: "The checker had a problem.",
  },
} satisfies Record<string, RequestFailureCopy>;

/** Added after a saved check that is still pending and will be sent again. See the note at the top. */
export const answerSaveRetry = "We haven't saved it yet. We'll try again shortly, or you can check without saving.";
