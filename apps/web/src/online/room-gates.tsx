import { useEffect, useState } from "react";
import { nicknameSchema } from "@kart-party/game";
import { Button, LinkButton, TextField } from "../ui/primitives";
import { saveName, savedIdentity, type Identity } from "../live/identity";
import { lookupRoom, type RoomLookup } from "../api/rooms";

/** Getting into a room: check the code, then ask for a name. */
export function InviteGate({
  code,
  onReady,
}: {
  code: string;
  onReady: (identity: Identity) => void;
}) {
  const [lookup, setLookup] = useState<RoomLookup>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void lookupRoom(code).then((result) => {
      if (current) setLookup(result);
    });
    return () => {
      current = false;
    };
  }, [code, attempt]);

  if (lookup === "found") return <NameGate code={code} onReady={onReady} />;
  if (lookup === "missing")
    return <Notice title="This room has closed">Ask the host for a new invite.</Notice>;
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-16">
      <h1 className="wordmark text-4xl">
        {lookup === "unavailable"
          ? "Could not reach the room"
          : `Checking room ${code}…`}
      </h1>
      {lookup === "unavailable" && (
        <Button
          className="justify-self-start"
          onClick={() => {
            setLookup(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </Button>
      )}
      <LinkButton to="/play" className="justify-self-start">
        Back
      </LinkButton>
    </main>
  );
}

export function Notice({
  title,
  children,
  reload = false,
}: {
  title: string;
  children: React.ReactNode;
  reload?: boolean;
}) {
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-16">
      <h1 className="wordmark text-4xl">{title}</h1>
      <p className="text-muted">{children}</p>
      {reload && (
        <Button className="justify-self-start" onClick={() => location.reload()}>
          Reload game
        </Button>
      )}
      <LinkButton to="/play" className="justify-self-start">
        Back
      </LinkButton>
    </main>
  );
}

function NameGate({
  code,
  onReady,
}: {
  code: string;
  onReady: (identity: Identity) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="mx-auto grid max-w-xl gap-6 px-4 pt-12">
      <h1 className="wordmark text-4xl">
        Join room <span className="font-mono not-italic text-accent">{code}</span>
      </h1>
      <form
        className="panel grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = nicknameSchema.safeParse(name);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Choose a name.");
            return;
          }
          saveName(parsed.data);
          onReady(savedIdentity(parsed.data));
        }}
      >
        <TextField
          label="Your name"
          value={name}
          maxLength={16}
          autoFocus
          autoComplete="nickname"
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
          error={error}
        />
        <Button type="submit">Join</Button>
      </form>
    </main>
  );
}
