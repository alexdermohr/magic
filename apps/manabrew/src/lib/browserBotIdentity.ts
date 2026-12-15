/**
 * A browser bot owns a distinct relay Device proof, derived from the existing
 * browser device secret rather than from the shared password or display name.
 * The room/name scope mirrors native bot ownership, with a different domain.
 * No human device proof or new secret store is sent to the bot.
 */
export async function browserBotDevice(
  device: string | undefined,
  roomId: string,
  username: string,
): Promise<string | undefined> {
  if (!device || !globalThis.crypto?.subtle) return undefined;
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(device),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(JSON.stringify(["manabrew-browser-bot-device-v1", roomId, username])),
    );
    return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** The browser owns this proof; the WASM bot keeps the existing wire protocol. */
export function bindBrowserBotAuthentication(frame: string, device: string | undefined): string {
  if (!device) return frame;
  const message = JSON.parse(frame);
  if (message.type !== "Authenticate") return frame;
  return JSON.stringify({ ...message, identity: { ...message.identity, device } });
}
