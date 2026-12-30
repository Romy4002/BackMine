import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: "32px",
            fontFamily: "system-ui, sans-serif",
            background: "#FAF8FE",
            color: "#1A1B1F",
            height: "100vh",
            boxSizing: "border-box",
          }}
        >
          <h1 style={{ fontSize: "20px", fontWeight: 600, marginBottom: "8px" }}>
            BackMine hit a UI error
          </h1>
          <pre
            style={{
              background: "#FFDAD6",
              color: "#93000A",
              padding: "12px 16px",
              borderRadius: "8px",
              fontSize: "12px",
              whiteSpace: "pre-wrap",
              overflow: "auto",
            }}
          >
            {this.state.error.message}
            {"\n"}
            {this.state.error.stack}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: "16px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: "none",
              background: "#005232",
              color: "#FFFFFF",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
