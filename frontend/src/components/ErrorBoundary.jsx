import { Component } from "react";

/** Shows a readable message instead of a blank page if a page crashes. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="alert alert-error">
        <strong>Something went wrong on this page.</strong>
        <div className="mono small">{String(this.state.error.message || this.state.error)}</div>
        <button className="btn btn-ghost btn-sm" style={{ marginTop: "0.5rem" }} onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
