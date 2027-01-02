/** What one step of a drag on the water line is worth. */
export const STEP_ML = 100

/** How far a finger goes for one step: as the line is drawn, but never so short that a step is hard to hit. */
export const stepWidth = (line: number, goal: number): number => Math.max(6, goal > 0 ? (line * STEP_ML) / goal : 0)

/** A finger has moved the water `px` along the line: where that leaves it exactly, and the step it counts as. */
export function dragWater(from: number, px: number, step: number): { exact: number; ml: number } {
  const exact = Math.max(0, from + (px / step) * STEP_ML)
  // Less than half a step is no change, even from an amount between two steps.
  const ml = Math.abs(exact - from) < STEP_ML / 2 ? from : Math.round(exact / STEP_ML) * STEP_ML
  return { exact, ml }
}
