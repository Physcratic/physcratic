import { llmsFull } from "@/lib/seo/llms";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { withCommunityText } from "@/lib/seo/community-discovery";

export const dynamic = "force-dynamic";

export function GET() {
  const base = publicDiscoveryUrl();
  return withCommunityText(llmsFull(base), base, 192 * 1024, 24);
}
