import "server-only";
import type { ForumAttribution, ForumFeedPost, ForumFilters, ForumPost, ForumReply, ForumThread } from "./forums";

type Visibility = "visible" | "held" | "hidden" | "deleted";
type FixturePost = ForumPost & { body: string; visibility: Visibility };
type FixtureReply = {
  id: string;
  body: string;
  attribution: ForumAttribution;
  createdAt: string;
  votes: number;
  visibility: Visibility;
};

const neutral = { kind: "neutral" } as const;
const mira: ForumAttribution = {
  kind: "public",
  displayName: "Mira Chen",
  medals: [{
    id: "medal:10000000-0000-4000-8000-000000000001",
    competition: "IPhO",
    competitionName: "International Physics Olympiad",
    award: "gold",
    year: 2025,
    country: "",
  }],
};
const noor: ForumAttribution = { kind: "public", displayName: "Noor Imani", medals: [] };
const eli: ForumAttribution = { kind: "public", displayName: "Eli Santos", medals: [] };
const physics = {
  category: "physics",
  attribution: mira,
  visibility: "visible",
} as const;

const posts: readonly FixturePost[] = [
  {
    ...physics,
    id: "pendulum-amplitude",
    title: "When does the period of a pendulum start to depend on amplitude?",
    body: String.raw`I timed a pendulum at three release angles and got nearly the same period at 5° and 10°. At 30° it was noticeably slower. Is there a simple way to estimate when the small angle approximation stops being good enough?

For length L and gravitational acceleration g, my starting point is
$$T_0 = 2\pi\sqrt{\frac{L}{g}}$$
I would like to compare its error with the variation from timing ten swings by hand.`,
    createdAt: "2026-11-29T10:00:00Z",
    votes: 18,
    replyCount: 19,
  },
  {
    id: "constraint-diagrams",
    category: "olympiad",
    attribution: noor,
    visibility: "visible",
    title: "Drawing better constraint diagrams for connected blocks",
    body: "I keep writing the acceleration constraint before I have settled on a sign convention. What do you mark on a diagram to catch a pulley moving with the load?",
    createdAt: "2026-11-28T14:15:00Z",
    votes: 31,
    replyCount: 0,
  },
  {
    ...physics,
    id: "wave-packet",
    attribution: eli,
    title: "Phase velocity and group velocity in a wave packet with two nearby frequencies",
    body: String.raw`I can track the peaks in a plot of the sum of two waves. The envelope moves at a different speed. How do you tell which one carries the energy?
$$v_g = \frac{\Delta\omega}{\Delta k}$$`,
    createdAt: "2026-11-27T09:30:00Z",
    votes: 12,
    replyCount: 0,
  },
  {
    id: "reading-experimental-solutions",
    category: "general",
    attribution: neutral,
    visibility: "visible",
    title: "How do you take notes on an experimental solution?",
    body: "My notes often repeat the official solution. I want a shorter record of the choices that mattered, especially when a calibration or a graph changed the plan.",
    createdAt: "2026-11-26T11:25:00Z",
    votes: 7,
    replyCount: 0,
  },
  {
    id: "dimensional-checks",
    category: "olympiad",
    attribution: eli,
    visibility: "visible",
    title: "Dimensional checks under time pressure",
    body: "In timed practice I catch missing factors by checking a limiting case, but often forget to do it until the end. Where do you build the check into your solution?",
    createdAt: "2026-11-25T15:45:00Z",
    votes: 9,
    replyCount: 0,
  },
  ...(["held", "hidden", "deleted"] as const).map(visibility => ({
    ...physics,
    id: visibility + "-experiment",
    visibility,
    title: visibility + "-marker",
    body: "Restricted fixture",
    createdAt: "2026-11-30T12:00:00Z",
    votes: 90,
    replyCount: 1,
  })),
];

function reply(id: string, body: string, overrides: Partial<FixtureReply> = {}): FixtureReply {
  return {
    id, body, attribution: noor, createdAt: "2026-11-29T12:10:00Z", votes: 2, visibility: "visible", ...overrides,
  };
}

// Fixture siblings are indexed by parent so the view traverses only its bounded
// projection. A later PostgreSQL query can fetch a sibling page the same way.
const pendulumReplies: Readonly<Record<string, readonly FixtureReply[]>> = {
  root: [
    reply("small-correction", String.raw`Use the first correction for an angle in radians. At 30° the fractional change is about 1.7 percent, so timing several swings is worth it.
$$\frac{T}{T_0} \approx 1 + \frac{\theta_0^2}{16}$$`, { votes: 9 }),
    reply("removed-method", "deleted-marker", { visibility: "deleted" }),
    reply("phone-video", "A phone video can help. Count crossings in the same direction and time from the first crossing to the last, rather than timing one swing at a time.", { attribution: eli, votes: 4 }),
    reply("held-reply", "held-marker", { visibility: "held" }),
    reply("uncertainty", "Repeat the whole measurement at each angle so you can compare the spread between runs.", { attribution: neutral }),
    reply("other-method", "I would use a photogate if one is available."),
    reply("pivot-friction", "Check whether the pivot moves when the string changes direction."),
    reply("swing-plane", "Mark the swing plane on the floor so the bob does not trace an ellipse."),
    reply("length-reference", "Measure from the pivot to the centre of the bob."),
    reply("angle-scale", "Use the same protractor position for every release."),
    reply("longer-string", "A longer string makes the time difference easier to see."),
    reply("period-fit", "Fit crossing time against cycle number instead of timing one interval."),
    reply("frame-rate", "Write down the camera frame rate before estimating timing uncertainty."),
    reply("alternating-runs", "Alternate low and high initial angles to catch drift."),
    reply("decaying-amplitude", "Check how much the amplitude decays over the ten swings."),
  ],
  "small-correction": [
    reply("radians", "Using degrees directly in that expression was my mistake. The change is much smaller than I first got.", { attribution: mira }),
  ],
  radians: [
    reply("timing-error", String.raw`For a ten-swing timing, estimate the start and stop uncertainty on the total elapsed time before dividing by ten.
$$\Delta T \approx \frac{\Delta t}{10}$$`, { attribution: eli }),
  ],
  "timing-error": [
    reply("timing-repeat", "Then compare it with the spread over repeated trials. That gives you a second, empirical check.", { attribution: neutral }),
  ],
  "timing-repeat": [reply("too-deep", "fifth-level")],
  "removed-method": [reply("release-from-rest", "Whatever method you use, release the bob from rest rather than giving it a push.", { attribution: eli })],
  "held-reply": [reply("private-descendant", "restricted-descendant")],
};
const fixtureReplies: Readonly<Record<string, typeof pendulumReplies>> = {
  "pendulum-amplitude": pendulumReplies,
  "hidden-experiment": { root: [reply("hidden-child", "restricted-descendant")] },
};

function publicPost(post: FixturePost): ForumPost {
  const { id, title, category, attribution, createdAt, votes, replyCount } = post;
  return { id, title, category, attribution, createdAt, votes, replyCount };
}

function excerpt(body: string) {
  const firstParagraph = body.split(/\n\s*\n|\$\$/, 1)[0].trim();
  return firstParagraph.length > 220 ? firstParagraph.slice(0, 219).trimEnd() + "…" : firstParagraph;
}

export function forumFeed({ category, sort }: ForumFilters): ForumFeedPost[] {
  return posts.filter(post => post.visibility === "visible" && (category === "all" || post.category === category))
    .sort((a, b) => (sort === "top" ? b.votes - a.votes : 0) ||
      b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map(post => ({ ...publicPost(post), preview: excerpt(post.body) }));
}

export function forumThread(id: string): ForumThread | null {
  const post = posts.find(candidate => candidate.id === id && candidate.visibility === "visible");
  if (!post) return null;
  const byParent = fixtureReplies[id] ?? {};
  let remaining = 16;

  function getReplies(parent: string, depth: number): ForumReply[] {
    if (depth > 4 || remaining === 0) return [];
    const replies: ForumReply[] = [];
    const siblings = byParent[parent] ?? [];
    for (const row of siblings) {
      if (remaining === 0 || replies.length === 4) break;
      if (row.visibility === "held" || row.visibility === "hidden") continue;
      remaining--;
      const base = { id: row.id, depth, replies: getReplies(row.id, depth + 1) };
      if (row.visibility === "deleted") replies.push({ ...base, kind: "deleted" });
      else replies.push({ ...base, kind: "visible", body: row.body, attribution: row.attribution, createdAt: row.createdAt, votes: row.votes });
    }
    return replies;
  }

  return { ...publicPost(post), body: post.body, replies: getReplies("root", 1) };
}
