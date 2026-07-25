import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string | null;
}

/**
 * Site-wide safety net. Previously a single uncaught render error anywhere
 * in the tree (e.g. the useSyncExternalStore infinite-loop bug in
 * operatorStore.ts) would unmount the ENTIRE app, leaving the dark
 * background with nothing rendered — perceived as a "black screen". This
 * catches that class of crash and shows a recoverable panel instead, with a
 * one-click reload, rather than silently going blank.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "Something went wrong." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("ClusterMind AI — caught render error:", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0d0e0f",
          color: "#e3e2e2",
          fontFamily: "JetBrains Mono, monospace",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 440,
            textAlign: "center",
            border: "1px solid #343535",
            borderRadius: 16,
            padding: "32px 28px",
            background: "#1b1c1c",
          }}
        >
          <div style={{ fontSize: 34, marginBottom: 10 }}>⚠️</div>
          <h1 style={{ fontSize: 16, marginBottom: 8, letterSpacing: "0.04em", textTransform: "uppercase" }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 12, opacity: 0.65, marginBottom: 20, lineHeight: 1.6 }}>
            {this.state.message || "The app hit an unexpected error and had to stop rendering."}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: "linear-gradient(150deg, #7c5cff, #22d3ee)",
              color: "#0b0c0e",
              border: "none",
              borderRadius: 8,
              padding: "10px 22px",
              fontSize: 12,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              cursor: "pointer",
            }}
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
