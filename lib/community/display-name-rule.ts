/**
 * Client rule for the Settings display name. A new or changed name must be 30 characters or fewer.
 * A saved name that is longer still loads and can be kept as it is. The server limit stays 80.
 * Characters are counted by code point, as the server counts them.
 */
export const DISPLAY_NAME_CLIENT_MAX = 30;
export const DISPLAY_NAME_TOO_LONG = `Use ${DISPLAY_NAME_CLIENT_MAX} characters or fewer for your display name.`;

export function displayNameError(next: string, saved: string): string {
  if (next === saved) return "";
  return [...next].length > DISPLAY_NAME_CLIENT_MAX ? DISPLAY_NAME_TOO_LONG : "";
}
