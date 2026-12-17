import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { communityText, parseDiscoveryRange, textResponse, unavailableMessage } from "@/lib/seo/community-discovery";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!authoredSeoEnabled()) return textResponse("Not found.\n", 404);
  const range = parseDiscoveryRange(request);
  if (!range || range.through) return textResponse("Invalid community cursor.\n", 400);
  const text = await communityText(publicDiscoveryUrl(), range.after, 16 * 1024, 24);
  return text === null ? textResponse(unavailableMessage, 503) : textResponse(text);
}
