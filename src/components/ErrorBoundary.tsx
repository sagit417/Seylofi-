import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  failed: boolean
}

/** Keeps one rendering error from blanking the whole app. Funds are never touched by this screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Seylofi render error', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto mt-24 max-w-md px-4 text-center">
        <h1 className="display text-3xl font-semibold">Something went wrong</h1>
        <p className="mt-3 text-sm" style={{ color: 'var(--muted)' }}>
          Seylofi hit an unexpected error. Your funds and wallet are not affected. Reload the page to continue.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-primary mt-6 inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-semibold"
        >
          Reload
        </button>
      </div>
    )
  }
}
