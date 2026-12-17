import "server-only";
import { createCipheriv, createDecipheriv, createHmac } from "node:crypto";

const nonceBytes = 12;
const uuidBytes = 16;
const tagBytes = 16;

function cursorKey(secret: string, purpose: "cipher" | "nonce") {
  return createHmac("sha256", secret).update(`physcratic:organic-discovery:dc1:${purpose}`).digest();
}

// The same boundary produces the same public URL. Use a separate nonce key
// so different UUIDs get independent nonces without exposing their values.
export function sealDiscoveryCursor(secret: string, uuid: string) {
  const plaintext = Buffer.from(uuid.replaceAll("-", ""), "hex");
  const nonce = createHmac("sha256", cursorKey(secret, "nonce")).update(plaintext).digest().subarray(0, nonceBytes);
  const cipher = createCipheriv("aes-256-gcm", cursorKey(secret, "cipher"), nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return `dc1.${Buffer.concat([nonce, ciphertext, cipher.getAuthTag()]).toString("base64url")}`;
}

export function openDiscoveryCursor(secret: string, token: string): string | null {
  if (!/^dc1\.[a-zA-Z0-9_-]{59}$/.test(token)) return null;
  const encoded = token.slice(4);
  const packed = Buffer.from(encoded, "base64url");
  if (packed.length !== nonceBytes + uuidBytes + tagBytes || packed.toString("base64url") !== encoded) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", cursorKey(secret, "cipher"), packed.subarray(0, nonceBytes));
    decipher.setAuthTag(packed.subarray(-tagBytes));
    const plaintext = Buffer.concat([decipher.update(packed.subarray(nonceBytes, -tagBytes)), decipher.final()]);
    return plaintext.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  } catch {
    return null;
  }
}
