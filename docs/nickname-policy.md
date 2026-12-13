# Nickname policy

Quick Play puts strangers in a room together, so names get basic safety checks
in `packages/game/src/nickname.ts`, shared by the web client and the room:

- A small, maintainable blocklist covers common slurs, strong profanity and
  impersonation of the game itself ("admin", "official", and similar).
- Names are normalised before checking — accents and look-alike letters from
  other scripts are folded, leetspeak is undone, and spacing, punctuation and
  repeated letters are removed — so "F u c k", "fück" and "sh1t" are caught.
- Zero-width, bidi and other invisible formatting characters are rejected.
- Duplicate names in a room get an automatic suffix ("Ada", "Ada 2"), compared
  on the normalised form so nobody can exactly imitate the host.
- The error copy is polite British English and does not repeat the name back.

Per the moderation decision (#120, made for Humza on 2026-12-13): the
blocklist is strong, public Quick Play rooms are listed by default (the host
can opt out), and there is no free-text chat — only emotes and preset cosy
phrases. Anyone can mute another racer's reactions and phrases on their own
device, and reporting a racer flags them with a minimal anonymous note kept
short-term in the room and mutes them for the reporter. The audience is
general, not specifically children; no accounts exist and no children's data
is collected.
