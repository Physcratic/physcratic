import { googleIngressDiagnostic } from "@/lib/google-ingress-diagnostic";

export const runtime = "nodejs";

export function POST(request: Request) {
  return googleIngressDiagnostic(request);
}
