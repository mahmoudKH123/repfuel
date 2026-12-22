/**
 * Keyboard settings, one set per kind of field, so every keyboard in the app looks and behaves the same.
 * Spread first, then add the field's own props: `<input {...NUM} value=… />`. A prop written after the spread wins.
 *
 * NUM: any number. Always the number pad with a dot, a Done key, no AutoFill bar.
 * WORD: a name or a search. Letters keyboard with a Done key, no suggestions, no autocorrect, no AutoFill bar.
 * SENTENCE: something you write (a note, a meal described for AI). Suggestions and autocorrect on, no AutoFill bar.
 *   Multi-line boxes keep the Return key for new lines; one-line ones add their own Done/Send key.
 */
export const NUM = { inputMode: 'decimal', enterKeyHint: 'done', autoComplete: 'off' } as const
export const WORD = { enterKeyHint: 'done', autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'sentences', spellCheck: false } as const
export const SENTENCE = { autoComplete: 'off', autoCorrect: 'on', autoCapitalize: 'sentences', spellCheck: true } as const
/** WHOLE: a count (calories, gram targets, sets, reps). The same pad, but its dot key does nothing here. */
export const WHOLE = {
  ...NUM,
  onBeforeInput: (e: { nativeEvent: Event; preventDefault(): void }) => {
    const data = (e.nativeEvent as Event & { data?: string | null }).data
    if (data && /\D/.test(data)) e.preventDefault()
  },
} as const
