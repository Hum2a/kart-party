import { useState } from "react";
import { useNavigate } from "react-router";
import { nicknameSchema, roomCodeSchema } from "@kart-party/game";
import { Button, LinkButton, TextField } from "../ui/primitives";
import { saveName, savedName } from "../live/identity";
import { createRoom, lookupRoom } from "../api/rooms";
import { useMusic } from "../audio/use-music";
import { SoundButton } from "../audio/SoundSettings";
import { QuickPlay } from "./QuickPlay";
import { useOnline } from "../pwa/install";
import { AnimatePresence, motion } from "motion/react";

export function PlayPage() {
  useMusic("menu");
  const navigate = useNavigate();
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState("");
  const [nameError, setNameError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [busy, setBusy] = useState<"create" | "create-listed" | "join" | null>(null);
  // Public Quick Play is on by default (#120); the host can opt out here or
  // unlist later in the lobby. Names are filtered and there is no free-text
  // chat, so a listed room stays safe for strangers.
  const [listed, setListed] = useState(true);
  const online = useOnline();

  const checkName = () => {
    const parsed = nicknameSchema.safeParse(name);
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? "Choose a name.");
      return undefined;
    }
    saveName(parsed.data);
    return parsed.data;
  };

  const create = async (listed: boolean) => {
    if (busy || !online || !checkName()) return;
    setNameError("");
    setBusy(listed ? "create-listed" : "create");
    const created = await createRoom(fetch, listed);
    setBusy(null);
    if (created.ok) navigate(`/r/${created.code}`);
    else setNameError(created.message);
  };

  return (
    <main className="mx-auto grid max-w-xl gap-6 px-4 pb-16 pt-8">
      <header>
        <div className="mb-4 flex items-center gap-3">
          <LinkButton to="/" variant="secondary" className="min-h-10 px-3 text-base">
            ← Home
          </LinkButton>
          <SoundButton />
        </div>
        <h1 className="wordmark text-4xl sm:text-5xl">Race friends</h1>
        <p className="text-muted">
          Up to eight people, each on their own device. Share the four-letter code.
        </p>
      </header>
      <AnimatePresence initial={false}>
        {online ? null : (
          <motion.p
            key="offline"
            role="status"
            className="panel border-highlight p-4 font-bold"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            You are offline. Racing friends needs a connection, but{" "}
            <a className="underline" href="/practice">
              practice
            </a>{" "}
            and the{" "}
            <a className="underline" href="/school">
              driving school
            </a>{" "}
            still work.
          </motion.p>
        )}
      </AnimatePresence>
      <div className="panel grid gap-5 p-5">
        <TextField
          label="Your name"
          value={name}
          maxLength={16}
          autoComplete="nickname"
          onChange={(event) => {
            setName(event.target.value);
            setNameError("");
          }}
          error={nameError}
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
          <input
            type="checkbox"
            className="size-5 accent-[var(--accent)]"
            checked={listed}
            onChange={(event) => setListed(event.target.checked)}
          />
          List on quick play
          <span className="text-sm font-normal text-muted">
            Strangers can find and join; untick for a friends-only room
          </span>
        </label>
        <Button disabled={busy !== null || !online} onClick={() => void create(listed)}>
          {busy === "create" || busy === "create-listed"
            ? "Creating…"
            : "Create a room"}
        </Button>
      </div>
      <form
        className="panel grid gap-4 p-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !online) return;
          if (!checkName()) return;
          const parsed = roomCodeSchema.safeParse(code);
          if (!parsed.success) {
            setCodeError("A room code is four letters.");
            return;
          }
          setCodeError("");
          setBusy("join");
          const lookup = await lookupRoom(parsed.data);
          setBusy(null);
          if (lookup === "found") navigate(`/r/${parsed.data}`);
          else
            setCodeError(
              lookup === "missing"
                ? "No room has that code. Check it with the host."
                : "Could not check that room. Check your connection and try again.",
            );
        }}
      >
        <TextField
          label="Room code"
          value={code}
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          className="[&_input]:font-mono [&_input]:text-2xl [&_input]:uppercase [&_input]:tracking-[0.4em]"
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
            setCodeError("");
          }}
          error={codeError}
        />
        <Button type="submit" variant="secondary" disabled={busy !== null || !online}>
          {busy === "join" ? "Checking…" : "Join room"}
        </Button>
      </form>
      <QuickPlay
        onJoin={(room) => {
          if (!busy && online && checkName()) navigate(`/r/${room}`);
        }}
        onCreate={() => void create(true)}
        creating={busy === "create-listed"}
        disabled={busy !== null || !online}
      />
    </main>
  );
}
