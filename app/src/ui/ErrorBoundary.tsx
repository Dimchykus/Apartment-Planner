import { Component, type ErrorInfo, type ReactNode } from 'react'

declare global {
  // both live in index.html, next to the loading screen
  interface Window { __appReady?: () => void; __feedbackUrl?: string; __appFail?: (title?: string | null, text?: string | null, detail?: string) => void }
}

/** A part of the app that is loaded on demand is gone from the server: the site was updated while this tab was open (or the connection dropped). */
const missingPart = (e: Error) => /dynamically imported module|module script failed|preload CSS/i.test(e.message)

/** A crash anywhere in the app shows the error screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
    if (missingPart(error)) window.__appFail?.('Reload to continue', 'A part of the app could not be loaded. Either the site was updated while this tab was open, or the connection was lost. Your flats are saved in this browser.')
    else window.__appFail?.(null, null, error.message)
  }
  render() { return this.state.failed ? null : this.props.children }
}
