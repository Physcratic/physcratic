import { llmsIndex } from "@/lib/seo/llms";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { withCommunityText } from "@/lib/seo/community-discovery";

export const dynamic = "force-dynamic";

export function GET() {
  const base = publicDiscoveryUrl();
  return withCommunityText(llmsIndex(base), base, 5120, 4);
}
