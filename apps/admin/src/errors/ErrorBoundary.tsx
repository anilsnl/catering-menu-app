import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Rendered instead of `children` after a render error; `reset` renders `children` again. */
  fallback: (reset: () => void) => ReactNode;
  /** A change of this value (e.g. the route) clears the error. */
  resetKey?: string;
};

type State = { failed: boolean };

/**
 * Catches errors thrown while rendering `children` so one broken part does not unmount the whole app
 * (https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary).
 * React reports the caught error to the console (`onCaughtError`).
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  private readonly reset = () => this.setState({ failed: false });

  override render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children;
  }
}
