import Link from "next/link";
import { connection } from "next/server";
import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { communityLinks } from "@/lib/seo/community-discovery";
import { problemLinkClass } from "./problem-list-links";

export async function CommunityProblemLinks({ topic, related = false }: { topic?: string; related?: boolean }) {
  if (!authoredSeoEnabled()) return null;
  await connection();
  const entries = await communityLinks(topic, related ? 3 : 6);
  if (!entries.length) return null;
  const items = entries.map(entry => (
    <li key={entry.id}><Link href={entry.path} prefetch={false} className={problemLinkClass}>{entry.title}</Link></li>
  ));
  if (related) return items;
  return (
    <section className="mt-6 min-w-0 space-y-2" aria-labelledby="community-problems-heading">
      <h2 id="community-problems-heading" className="text-lg font-medium">Community problems</h2>
      <ul className="flex flex-col">{items}</ul>
    </section>
  );
}
