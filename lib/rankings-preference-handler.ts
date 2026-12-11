import "server-only";
import { z } from "zod";
import { rankingPreferenceInput } from "./ranking-publication";
import { readSubmissionJson, RequestBodyTimeoutError } from "./submission-request";

type Dependencies = {
  origin: (request: Request) => boolean;
  user: (request: Request) => Promise<{id: string; emailVerified?: boolean} | null | undefined>;
  installed: () => Promise<boolean>;
  reserve: (id: string) => Promise<boolean>;
  read: (id: string) => Promise<{ handle: string | null }>;
  save: (id: string, input: z.infer<typeof rankingPreferenceInput>) => Promise<{ handle: string | null }>;
};

const reply = (data: unknown, status: number) => Response.json(data, { status, headers: {
  "Cache-Control": "private, no-store", ...(status === 429 ? { "Retry-After": "60" } : {}),
} });

export function rankingPreferenceHandler(enabled: () => boolean, load: () => Promise<Dependencies>) {
  return async function handle(request: Request) {
    if (!enabled()) return reply({ error: "Rankings are unavailable." }, 404);
    const write = request.method === "POST";
    try {
      const deps = await load();
      if (write && !deps.origin(request)) return reply({ error: "Request origin rejected." }, 403);
      const user = await deps.user(request);
      if (!user) return reply({ error: "Sign in to change ranking visibility." }, 401);
      if (!user.emailVerified) return reply({ error: "Verify your email to change ranking visibility." }, 403);
      if (request.headers.get("X-Rankings-Account") !== user.id) return reply({ error: "Your account changed. Reload rankings." }, 409);
      if (!await deps.installed()) return reply({ error: "Ranking visibility settings are unavailable." }, 503);
      if (!write) return reply(await deps.read(user.id), 200);
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply({ error: "Send a JSON request." }, 415);
      if (!await deps.reserve(user.id)) return reply({ error: "Too many changes. Try again in a minute." }, 429);
      const input = rankingPreferenceInput.safeParse(await readSubmissionJson(request, 1024));
      if (!input.success) return reply({ error: "Choose a valid handle and confirm publication." }, 400);
      return reply(await deps.save(user.id, input.data), 200);
    } catch (error) {
      if (error instanceof SyntaxError) return reply({error:"Invalid JSON."}, 400);
      if (error instanceof RangeError) return reply({error:"Request is too large."}, 413);
      if (error instanceof RequestBodyTimeoutError) return reply({error:"Request timed out."}, 408);
      if ((error as { code?: string })?.code === "23505") return reply({error:"That handle is taken. Choose another."}, 409);
      return reply({error:"Ranking visibility is temporarily unavailable. Please retry."}, 503);
    }
  };
}
