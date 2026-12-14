import {
  clientMessageSchema,
  commandRateLimit,
  emoteRateLimit,
  maxClientMessageBytes,
  type ClientMessage,
  type RateLimit,
} from "@kart-party/game";
import { inputRateLimit } from "./room-types.ts";

/**
 * Connection layer: turning raw socket frames into validated client
 * messages and choosing their rate-limit bucket. The room class owns what
 * each message does; nothing here touches room state.
 */
export function parseClientMessage(
  raw: string | ArrayBuffer,
): { message: ClientMessage } | { error: string } {
  const size = typeof raw === "string" ? raw.length : raw.byteLength;
  if (size > maxClientMessageBytes) return { error: "Message too large." };
  try {
    const parsed = clientMessageSchema.safeParse(
      JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)),
    );
    if (!parsed.success) throw new Error("invalid");
    return { message: parsed.data };
  } catch {
    return { error: "Unrecognised message." };
  }
}

export function rateLimitFor(message: ClientMessage): RateLimit {
  return message.type === "input"
    ? inputRateLimit
    : message.type === "emote" || message.type === "phrase"
      ? emoteRateLimit
      : commandRateLimit;
}

export function rateBucketKey(message: ClientMessage, playerId?: string): string {
  const bucket =
    message.type === "input"
      ? "i"
      : message.type === "emote" || message.type === "phrase"
        ? "e"
        : "c";
  return `${bucket}:${playerId ?? "anon"}:${message.type === "hello" ? "hello" : ""}`;
}

/** Whether a refused message earns a "slow down" reply (inputs stay silent). */
export function rateLimitReplies(message: ClientMessage): boolean {
  return (
    message.type !== "input" && message.type !== "emote" && message.type !== "phrase"
  );
}
