import { Component, useEffect, useRef, type ReactNode } from "react";
import { Button, LinkButton } from "./primitives";
import { feedbackUrl } from "./feedback";
import { reportClientError } from "./error-report";
import { getSettings } from "../settings/settings";

function RecoveryActions() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-4 px-4 py-10">
      <h1 ref={heading} tabIndex={-1} className="wordmark text-4xl">
        This screen couldn’t load
      </h1>
      <p className="text-muted">
        Reload the page to try again, or go back to the home screen.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
        <LinkButton to="/" variant="secondary">
          Home
        </LinkButton>
        <a
          className="skin-control inline-flex min-h-11 items-center px-4 font-bold underline"
          href={feedbackUrl({ graphics: getSettings().graphics })}
          target="_blank"
          rel="noreferrer"
        >
          Send feedback
        </a>
      </div>
      <p className="text-sm text-muted">
        Feedback opens a prefilled GitHub issue with only the game version, browser and
        graphics setting. An anonymous error count (version and error kind only) helps
        us spot breakage — see Privacy.
      </p>
    </main>
  );
}

/** A rejected lazy route or render error can be recovered from outside that route. */
export class AppRecovery extends Component<
  { children: ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    reportClientError("render");
    this.props.onError?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.onError ? null : <RecoveryActions />;
  }
}
