import type { RequestFailureCopy } from "./request-failure";

/**
 * What each screen says around the cause. Every promise here was checked against the code:
 * Studio keeps the draft in memory and in sessionStorage, and autosave pauses after an error until Retry saving.
 * The written solution keeps its working in the tab journal, and a pending save stays until Retry original save.
 * Nothing here says "we'll try again" because none of these screens retries a write by itself.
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
} satisfies Record<string, RequestFailureCopy>;
