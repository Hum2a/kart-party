import { useEffect } from "react";
import { LinkButton } from "../ui/primitives";

/** Shown for unknown URLs instead of silently serving the homepage (#8). */
export function NotFoundPage() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.append(meta);
    const previousTitle = document.title;
    document.title = "Page not found — Kart Party";
    return () => {
      meta.remove();
      document.title = previousTitle;
    };
  }, []);
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 pb-16 pt-16">
      <div className="chequer h-3 w-28 opacity-80" aria-hidden="true" />
      <h1 className="wordmark text-5xl leading-[0.95] sm:text-7xl">
        Wrong <span className="text-accent">turn</span>
      </h1>
      <p className="max-w-xl text-lg text-muted">
        That page does not exist — the link may be mistyped or out of date. The race is
        still on, though:
      </p>
      <div className="flex flex-wrap gap-3">
        <LinkButton to="/" className="min-w-40">
          Home
        </LinkButton>
        <LinkButton to="/practice" variant="secondary" className="min-w-40">
          Practise solo
        </LinkButton>
        <LinkButton to="/play" variant="secondary" className="min-w-40">
          Race friends
        </LinkButton>
      </div>
    </main>
  );
}
