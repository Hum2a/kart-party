import {
  deviceIdSchema,
  driverStyleSchema,
  kartBodySchema,
  kartPaintSchema,
  nicknameSchema,
  type DriverStyle,
  type KartBody,
  type KartPaint,
} from "@kart-party/game";

/**
 * Per-browser conveniences: the last name and driver used. The random
 * room-scoped token lives in this tab's session storage, so a refresh rejoins
 * as the same racer while a second tab joins as someone new.
 * Storage can be missing or refuse writes (private windows); every access is
 * guarded and the app works without it.
 */
const nameKey = "kart-party:name";
const driverKey = "kart-party:driver";
const paintKey = "kart-party:paint";
const bodyKey = "kart-party:body";
const tokenKey = (code: string) => `kart-party:token:${code}`;
const deviceKey = "kart-party:device";

type Area = "localStorage" | "sessionStorage";
function read(key: string, area: Area = "localStorage"): string | null {
  try {
    return globalThis[area]?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string | null, area: Area = "localStorage"): void {
  try {
    if (value === null) globalThis[area]?.removeItem(key);
    else globalThis[area]?.setItem(key, value);
  } catch {
    // Unavailable storage only means the next visit starts fresh.
  }
}

export function savedName(): string {
  const parsed = nicknameSchema.safeParse(read(nameKey) ?? "");
  return parsed.success ? parsed.data : "";
}
export const saveName = (name: string) => write(nameKey, name);

export function savedDriver(): DriverStyle | undefined {
  const parsed = driverStyleSchema.safeParse(read(driverKey));
  return parsed.success ? parsed.data : undefined;
}
export const saveDriver = (style: DriverStyle) => write(driverKey, style);

export function savedPaint(): KartPaint | undefined {
  const parsed = kartPaintSchema.safeParse(read(paintKey));
  return parsed.success ? parsed.data : undefined;
}
export const savePaint = (paint: KartPaint) => write(paintKey, paint);

export function savedBody(): KartBody | undefined {
  const parsed = kartBodySchema.safeParse(read(bodyKey));
  return parsed.success ? parsed.data : undefined;
}
export const saveBody = (body: KartBody) => write(bodyKey, body);

/** Who this browser races as. Everything but the name is optional. */
export type Identity = {
  name: string;
  driver?: DriverStyle;
  paint?: KartPaint;
  body?: KartBody;
};
export const savedIdentity = (name: string): Identity => ({
  name,
  driver: savedDriver(),
  paint: savedPaint(),
  body: savedBody(),
});

export const savedToken = (code: string) =>
  read(tokenKey(code), "sessionStorage") ?? undefined;
export const saveToken = (code: string, token: string | null) =>
  write(tokenKey(code), token, "sessionStorage");

/**
 * The device-bound anonymous ID for leaderboards (#122). Minted once, kept
 * in local storage, and only ever sent with a leaderboard submission or
 * report, where the server hashes it before storage. Clearing site data
 * mints a fresh one; there is no account to recover.
 */
export function deviceId(): string {
  const saved = deviceIdSchema.safeParse(read(deviceKey) ?? "");
  if (saved.success) return saved.data;
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const minted = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  write(deviceKey, minted);
  return minted;
}
