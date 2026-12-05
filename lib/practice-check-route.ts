import 'server-only';
import type { PracticeCheckAction } from './practice-check-api';

export function practiceChecksEnabled(env: Record<string, string | undefined> = process.env) {
  return env.PRACTICE_CHECKS_ENABLED === 'true';
}

function unavailable(action: PracticeCheckAction, disabled = false) {
  return Response.json({
    error: disabled ? (action === 'submit' ? 'Saving checks is turned off right now. Use Check without saving.' : 'Saving checks is turned off right now.') : 'Saved practice checks are temporarily unavailable.',
    // Turned off is not a passing fault, so the page does not resend the save on a timer. A new signal, such as the next Check press, sends it again.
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
