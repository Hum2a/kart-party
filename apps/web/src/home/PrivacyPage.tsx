import { Link } from "react-router";
import { LinkButton } from "../ui/primitives";

const sections: { heading: string; body: React.ReactNode }[] = [
  {
    heading: "The short version",
    body: (
      <p>
        Kart Party has no accounts and asks for no personal details. Almost everything
        is stored on your own device. The only things kept on the server are what an
        online room needs while it runs, leaderboard scores you choose to submit, and
        anonymous safety reports. Visit and error counting, where switched on, is
        aggregate only.
      </p>
    ),
  },
  {
    heading: "Stored on your device",
    body: (
      <>
        <p>
          Your browser keeps your settings, name, driver and kart choices, best times,
          ghost recordings, unlocks, statistics, practice choices, muted racers, and a
          random device ID used only for leaderboard submissions and reports. A
          room-scoped token for rejoining a race is kept for the tab session only. None
          of this leaves your device unless you join a room or submit a score, as
          described below.
        </p>
        <p>
          It stays until you clear it: use “Clear stored data” in{" "}
          <Link className="underline" to="/settings">
            Settings
          </Link>
          , or clear site data in your browser. Clearing also mints a fresh device ID
          next time one is needed — there is no account to recover.
        </p>
      </>
    ),
  },
  {
    heading: "Online rooms",
    body: (
      <p>
        When you join a room, the server sees the name you chose, your driver and kart
        choices, and your driving inputs, so it can run the race for everyone. Rooms
        listed on Quick Play show only the room code, track and racer count — never
        names. A room and everything in it is wiped after six hours with nobody
        connected. Safety reports keep only the room code, the time and the reported
        racer’s in-room ID, short-term in that room, and never say who reported.
      </p>
    ),
  },
  {
    heading: "Leaderboards",
    body: (
      <p>
        Submitting a time-trial score is optional. Your saved ghost is sent for checking
        and then discarded; what stays is your display name, the time, and a hashed form
        of your device ID so one device holds one entry per board. Public boards show
        display names and times only. Entries reported by several racers are hidden
        pending review.
      </p>
    ),
  },
  {
    heading: "Visits and errors",
    body: (
      <p>
        Visits may be counted in aggregate with Cloudflare Web Analytics, which uses no
        cookies and does not track you across sites. The game may also send an anonymous
        error count — the game version and the kind of error, nothing about you or your
        device — so bugs can be found and fixed. No advertising trackers are used, and
        nothing is sold or shared for marketing.
      </p>
    ),
  },
  {
    heading: "Children",
    body: (
      <p>
        Kart Party is made for a general audience. There are no accounts, no free-text
        chat (only emotes and preset phrases), names are filtered, and no children’s
        data is collected.
      </p>
    ),
  },
  {
    heading: "Getting in touch",
    body: (
      <p>
        Use the feedback button in{" "}
        <Link className="underline" to="/settings">
          Settings
        </Link>
        , or open an issue on{" "}
        <a className="underline" href="https://github.com/Hum2a/kart-party/issues">
          GitHub
        </a>
        . Please do not post live room codes or anyone else’s personal details there.
        For security problems, follow the private route in the project’s security policy
        on GitHub instead.
      </p>
    ),
  },
];

/** Plain-English privacy note (#116), per the decision on #121. */
export function PrivacyPage() {
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 pb-16 pt-8">
      <header className="grid gap-3">
        <LinkButton
          to="/"
          variant="secondary"
          className="min-h-10 justify-self-start px-3 text-base"
        >
          ← Home
        </LinkButton>
        <h1 className="wordmark text-4xl sm:text-5xl">Privacy</h1>
        <p className="text-muted">What Kart Party stores, and what it never does.</p>
      </header>
      {sections.map((section) => (
        <section key={section.heading} className="panel grid gap-2 p-5">
          <h2 className="text-xl font-bold">{section.heading}</h2>
          <div className="grid gap-2 text-muted">{section.body}</div>
        </section>
      ))}
    </main>
  );
}
