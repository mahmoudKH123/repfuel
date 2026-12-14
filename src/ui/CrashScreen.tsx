import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * If a screen throws while drawing, show a calm "Reload" screen instead of a blank white page.
 * Logged data lives in the phone's database, which a drawing error doesn't touch.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RepFuel crashed', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>Your logged food and workouts are safe on this phone.</p>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}
