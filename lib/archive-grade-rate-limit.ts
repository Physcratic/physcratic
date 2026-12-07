import "server-only";

/**
 * In-process limit on the stateless archive checker, per client. A token bucket: a client starts with `burst` checks
 * and earns them back at `perMinute`. Clients without a trusted address share one larger bucket. Each server instance
 * counts on its own, so this bounds the work one client causes per instance. It stores no answers and no addresses,
 * only the keyed hash the caller gives, and forgets the oldest client when it holds `maxClients`.
 */
export type ArchiveGradeLimiter = { take(client: string): { allowed: true } | { allowed: false; retryAfterSeconds: number } };
export type ArchiveGradeLimitPolicy = { burst: number; perMinute: number; sharedBurst: number; sharedPerMinute: number; maxClients: number };
export const archiveGradeLimitPolicy: ArchiveGradeLimitPolicy = { burst: 20, perMinute: 30, sharedBurst: 300, sharedPerMinute: 600, maxClients: 5000 };
export const sharedArchiveClient = "unknown";

export function createArchiveGradeLimiter(policy: ArchiveGradeLimitPolicy = archiveGradeLimitPolicy, now: () => number = Date.now): ArchiveGradeLimiter {
  const buckets = new Map<string, { tokens: number; at: number }>();
  return {
    take(client) {
      const shared = client === sharedArchiveClient;
      const burst = shared ? policy.sharedBurst : policy.burst;
      const perMs = (shared ? policy.sharedPerMinute : policy.perMinute) / 60000;
      const time = now();
      const previous = buckets.get(client);
      const bucket = previous ? { tokens: Math.min(burst, previous.tokens + Math.max(0, time - previous.at) * perMs), at: time } : { tokens: burst, at: time };
      buckets.delete(client);
      if (!previous && buckets.size >= policy.maxClients) buckets.delete(buckets.keys().next().value!);
      if (bucket.tokens < 1) {
        buckets.set(client, bucket);
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((1 - bucket.tokens) / perMs / 1000)) };
      }
      buckets.set(client, { tokens: bucket.tokens - 1, at: time });
      return { allowed: true };
    },
  };
}
