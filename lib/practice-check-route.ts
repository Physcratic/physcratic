import 'server-only';
import type { PracticeCheckAction } from './practice-check-api';

export function practiceChecksEnabled(env: Record<string, string | undefined> = process.env) {
  return env.PRACTICE_CHECKS_ENABLED === 'true';
}

export const practiceRouteMessages = {
  disabledSave: 'Saving checks is turned off right now. Use Check without saving.',
  disabledRead: 'Saved checks are turned off right now.',
  unavailable: 'Saved practice checks are temporarily unavailable.',
} as const;

/**
 * Turned off is final for a save: the same request is refused again until the setting changes, so the answer panel
 * shows the message with no retry note and the retrier stops instead of backing off. A temporary failure stays
 * unconfirmed and is retried.
 */
function unavailable(action: PracticeCheckAction, disabled = false) {
  return Response.json({
    error: disabled ? (action === 'submit' ? practiceRouteMessages.disabledSave : practiceRouteMessages.disabledRead) : practiceRouteMessages.unavailable,
    ...(action === 'submit' ? { saveState: disabled ? 'rejected' : 'unconfirmed' } : {}),
  }, { status: 503, headers: {
    'Cache-Control': 'private, no-store',
    'Vary': 'Cookie, X-Practice-Account',
    'X-Content-Type-Options': 'nosniff',
    ...(disabled && action === 'progress' ? { 'X-Practice-Progress-State': 'disabled' } : {}),
  } });
}

// Check server configuration before importing any database or session bindings.
export function createPracticeCheckRoute(
  enabled = practiceChecksEnabled,
  load = () => import('./practice-check-server'),
) {
  return async (action: PracticeCheckAction, request: Request): Promise<Response> => {
    if (!enabled()) return unavailable(action, true);
    try { return await (await load()).practiceCheckApi(action, request); }
    catch { return unavailable(action); }
  };
}

export const practiceCheckRoute = createPracticeCheckRoute();
