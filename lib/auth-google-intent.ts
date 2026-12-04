import { getOAuthState } from "better-auth/api";
import { z } from "zod";

export const googleFlowLifetime = 5 * 60 * 1000;
export const googleCallbackPath = "/callback/google";

const base = z.object({ id: z.uuid(), expiresAt: z.number().int() });
const googleFlow = z.discriminatedUnion("kind", [
  base.extend({ kind: z.literal("sign-in") }),
  base.extend({
    kind: z.literal("sign-up"),
    acceptedAt: z.number().int(),
    name: z.string().trim().min(1).max(80),
    termsAccepted: z.literal(true),
    termsVersion: z.string(),
    username: z.string().optional(),
    profileDisclosureVersion: z.string().optional(),
  }),
  base.extend({ kind: z.literal("link"), sessionId: z.string().min(1) }),
]);

export type GoogleFlow = z.infer<typeof googleFlow>;

export async function readGoogleFlow() {
  const state = await getOAuthState();
  const result = googleFlow.safeParse(state?.serverContext?.physcraticGoogle);
  if (result.success && result.data.expiresAt > Date.now()) return result.data;
  return null;
}
