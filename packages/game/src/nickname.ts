/**
 * Nickname safety for rooms with strangers (#9).
 *
 * The list is deliberately small and maintainable: it covers common slurs and
 * strong profanity, plus impersonation of the game itself. Per the moderation
 * decision (#120) the blocklist is strong, public rooms are on by default,
 * and there is no free-text chat. See docs/nickname-policy.md.
 */
const blockedWords = [
  "admin",
  "moderator",
  "kartparty",
  "official",
  "system",
  "support",
  "fuck",
  "shit",
  "bitch",
  "bastard",
  "wanker",
  "bollocks",
  "dickhead",
  "pussy",
  "cunt",
  "nigger",
  "nigga",
  "faggot",
  "retard",
  "spastic",
  "whore",
  "slut",
  "rape",
  "rapist",
  "paedo",
  "pedo",
  "nazi",
  "hitler",
  "motherfucker",
  "arsehole",
  "tosser",
  "prick",
  "knobhead",
  "nonce",
  "chink",
  "paki",
  "kike",
  "tranny",
  "shemale",
  "molest",
  "groomer",
] as const;

/** Zero-width, bidi and other invisible formatting characters. */
const invisiblePattern =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/;

/** Look-alike letters from other scripts, folded to the Latin letter they mimic. */
const lookAlikes: Record<string, string> = {
  а: "a",
  е: "e",
  о: "o",
  р: "p",
  с: "c",
  у: "y",
  х: "x",
  і: "i",
  ј: "j",
  ѕ: "s",
  һ: "h",
  ԁ: "d",
  α: "a",
  ε: "e",
  ι: "i",
  κ: "k",
  ν: "v",
  ο: "o",
  ρ: "p",
  τ: "t",
  υ: "u",
  χ: "x",
  ω: "w",
};

const leet: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "@": "a",
  $: "s",
  "!": "i",
  "+": "t",
};

/**
 * Fold a name down to the letters someone reading it would see: accents and
 * look-alikes normalised, leetspeak undone, spacing and punctuation removed,
 * repeated letters collapsed. "F u c k", "fück" and "fvck"-style spacing all
 * land in the same place. (v-for-u is not folded: it would block real names.)
 */
export function normaliseNickname(name: string): string {
  const folded = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split("")
    .map((char) => lookAlikes[char] ?? leet[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]/g, "");
  return folded.replace(/(.)\1+/g, "$1");
}

export type NicknameCheck = { ok: true } | { ok: false; message: string };

export function checkNickname(name: string): NicknameCheck {
  if (invisiblePattern.test(name))
    return {
      ok: false,
      message: "Please choose a name without hidden characters.",
    };
  const normalised = normaliseNickname(name);
  if (blockedWords.some((word) => normalised.includes(normaliseNickname(word))))
    return {
      ok: false,
      message: "Please choose a different name — that one is not allowed here.",
    };
  return { ok: true };
}

/**
 * Make a name unique within a room by adding " 2", " 3", … (trimming the base
 * so the result still fits the 16-character limit). Comparison is on the
 * normalised form, so "Ada" and "ADA" cannot sit side by side pretending to
 * be different people, and nobody can exactly imitate the host.
 */
export function uniqueNickname(name: string, taken: Iterable<string>): string {
  const takenNormalised = new Set([...taken].map(normaliseNickname));
  if (!takenNormalised.has(normaliseNickname(name))) return name;
  for (let suffix = 2; ; suffix++) {
    const tail = ` ${suffix}`;
    const candidate = `${name.slice(0, 16 - tail.length).trimEnd()}${tail}`;
    if (!takenNormalised.has(normaliseNickname(candidate))) return candidate;
  }
}
