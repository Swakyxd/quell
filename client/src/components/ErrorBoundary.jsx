import { Component } from 'react';

/** Catches render crashes so one broken component doesn't blank the whole app. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-24 max-w-md rounded-lg border border-red-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold">Something broke on this page</h1>
        <p className="mt-2 text-sm text-slate-600">{this.state.error.message}</p>
        <button
          onClick={() => (window.location.href = '/')}
          className="mt-4 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
        >
          Back to dashboard
        </button>
      </div>
    );
  }
}
