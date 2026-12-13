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

The list is deliberately conservative. The final tone — how strict to be, and
whether mild profanity is allowed between friends in private rooms — is
Humza's moderation decision; when it lands, update the list and this page
together.
