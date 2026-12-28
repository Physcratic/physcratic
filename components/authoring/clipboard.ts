"use client";

/**
 * Puts plain text on the clipboard. A copy event made inside the key press or tap works in every browser without asking for
 * permission, and the Clipboard API is the fallback. Resolves false when neither worked.
 */
export async function copyPlain(text: string): Promise<boolean> {
  let done = false;
  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/plain", text);
    event.preventDefault();
    // Only this copy runs. A maths field that has the selection would put its own text on the clipboard.
    event.stopImmediatePropagation();
    done = true;
  };
  window.addEventListener("copy", onCopy, true);
  try {
    document.execCommand("copy");
  } catch {
    // The fallback below runs.
  } finally {
    window.removeEventListener("copy", onCopy, true);
  }
  if (done) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
