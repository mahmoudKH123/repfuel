/** One row of live steps: a spinner while doing, a tick when done. Shared by the photo, search and macro-ideas screens. */
export function Steps({ steps, done }: { steps: [string, string][]; done: number }) {
  return (
    <ol className="add-steps">
      {steps.map(([doing, did], i) => {
        const state = i < done ? 'did' : i === done ? 'doing' : 'todo'
        return (
          <li key={i} className={state}>
            <span className="add-step-dot" aria-hidden="true">
              {state === 'did' && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
            </span>
            <span key={state === 'did' ? did : doing} className="add-step-text">{state === 'did' ? did : doing}</span>
          </li>
        )
      })}
    </ol>
  )
}
