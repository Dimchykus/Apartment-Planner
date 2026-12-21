import { Component, type ErrorInfo, type ReactNode } from 'react'

declare global {
  // both live in index.html, next to the loading screen
  interface Window { __appReady?: () => void; __appFail?: (title?: string | null, text?: string | null, detail?: string) => void }
}

/** A crash anywhere in the app shows the error screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
    window.__appFail?.(null, null, error.message)
  }
  render() { return this.state.failed ? null : this.props.children }
}
