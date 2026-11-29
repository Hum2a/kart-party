import { useEffect, useRef } from "react";
import { LinkButton } from "../ui/primitives";
import { appVersion } from "../version";
import { markReleaseSeen } from "./release-seen";
import releases from "./releases.json";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

export default function WhatsNewPage() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "What’s new · Kart Party";
    heading.current?.focus();
    markReleaseSeen(appVersion);
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <main className="mx-auto grid max-w-3xl gap-8 px-4 pb-16 pt-8 sm:pt-12">
      <header className="grid gap-4">
        <LinkButton to="/" variant="secondary" className="justify-self-start">
          Back to home
        </LinkButton>
        <h1 ref={heading} tabIndex={-1} className="wordmark text-5xl sm:text-6xl">
          What’s new
        </h1>
        <p className="text-muted">You’re playing Kart Party {appVersion}.</p>
      </header>

      {releases.map((release) => (
        <article
          key={release.version}
          aria-labelledby={`release-${release.version}`}
          className="panel grid gap-5 p-5 sm:p-8"
        >
          <header className="grid gap-2">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span className="font-mono font-bold text-highlight">
                v{release.version}
              </span>
              {release.date && (
                <time dateTime={release.date}>
                  {dateFormat.format(new Date(release.date))}
                </time>
              )}
            </p>
            <h2 id={`release-${release.version}`} className="wordmark text-3xl">
              {release.title}
            </h2>
            <p className="text-muted">{release.summary}</p>
          </header>
          {release.changes.map(({ title, items }) => (
            <section key={title} className="grid gap-2 border-t border-line pt-4">
              <h3 className="font-bold">{title}</h3>
              <ul className="list-disc space-y-1 pl-5 text-muted">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </article>
      ))}
    </main>
  );
}
