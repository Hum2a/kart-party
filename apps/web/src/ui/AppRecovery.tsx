import { Component, useEffect, useRef, type ReactNode } from "react";
import { Button, LinkButton } from "./primitives";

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
      </div>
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
    this.props.onError?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.onError ? null : <RecoveryActions />;
  }
}
