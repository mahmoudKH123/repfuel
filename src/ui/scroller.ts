/**
 * The app's one scrolling area (.scroller in App.tsx). The page itself never scrolls, like a native iOS app: the frame,
 * tab bar and background stay still and only this area moves. Use these instead of window.scrollTo.
 */
export const scroller = (): HTMLElement | null => document.querySelector<HTMLElement>('.scroller')

/** Back to the top of the current screen; smooth unless the user asked for less motion. */
export function scrollToTop(smooth = false): void {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scroller()?.scrollTo({ top: 0, behavior: smooth && !reduce ? 'smooth' : 'auto' })
}
