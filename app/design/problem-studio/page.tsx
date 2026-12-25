import { notFound } from "next/navigation";
import { ProblemStudioDrafts } from "./drafts";

export const metadata = { title: "Problem Studio design drafts", robots: { index: false, follow: false } };
export default async function DraftPage({ searchParams }: { searchParams: Promise<{ focus?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ProblemStudioDrafts focus={(await searchParams).focus} />;
}
