import type { CSSProperties } from 'react'
import type { Food, Macros } from '../db/types'
import { askIdeas } from '../logic/ai'
import { FIT_KEYS, fitFoods, hasTarget, readTarget, scoreFit, targetKcal, toValues, type FitKey, type FitScore, type FitState, type FitTarget, type FoodFit } from '../logic/fit'
import { buildItems, itemMacros, type MealItem } from '../logic/meal'
import { fmtQty, servingNoun, unitName } from '../logic/units'
import { fmtAmount } from '../ui/format'
import { Steps } from '../ui/Steps'
import { IconAi } from '../ui/icons'

const askedKey = (t: FitTarget, craving: string) => `${FIT_KEYS.map((k) => t[k] ?? '-').join('/')}|${craving.trim().toLowerCase()}`

const NAME: Record<FitKey, string> = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' }
const LETTER: Record<FitKey, string> = { protein: 'P', carbs: 'C', fat: 'F' }
const g1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US')
const k = (v: number) => Math.round(v).toLocaleString('en-US')

/** Stripe beside each result: its calories split by macro, like the rows in Today's log. */
function mark(m: Macros): CSSProperties {
  const kp = m.protein * 4, kc = m.carbs * 4, kf = m.fat * 9
  const tot = kp + kc + kf || 1
  return { background: `linear-gradient(180deg, var(--protein) 0 ${(kp / tot) * 100}%, var(--carbs) 0 ${((kp + kc) / tot) * 100}%, var(--fat) 0)` }
}

interface Props {
  state: FitState
  set: (f: (s: FitState) => FitState) => void
  foods: Food[]
  onFood: (fit: FoodFit) => void
  onIdea: (item: MealItem) => void
}

export function FitFinder({ state, set, foods, onFood, onIdea }: Props) {
  const target = readTarget(state.values)
  const any = hasTarget(target)
  const kcal = targetKcal(target)
  const atLeft = FIT_KEYS.every((key) => target[key] === state.left[key])
  const mine = fitFoods(foods, target)

  const setValue = (key: FitKey, v: string) => set((s) => ({ ...s, values: { ...s.values, [key]: v.replace(/[^\d.]/g, '').slice(0, 5) } }))
  const tabIndex = state.tab === 'mine' ? 0 : 1

  const asked = askedKey(target, state.craving)
  const stale = !!state.ideas && state.ideas.asked !== asked
  const ideas = (state.ideas?.items ?? [])
    .map((item) => ({ item, macros: itemMacros(item), fit: scoreFit(itemMacros(item), target) }))
    // Same rule as your foods: a little over is shown (and marked), more than that is left out.
    .filter((x): x is typeof x & { fit: FitScore } => x.fit !== null)
    .sort((a, b) => b.fit.score - a.fit.score)

  const getIdeas = async () => {
    if (!any || state.busy) return
    // "More ideas" for the same numbers: the AI is told what's already shown, and new ones join the list.
    const keep = state.ideas && !stale ? state.ideas.items : []
    const ask = { target, craving: state.craving, key: asked }
    set((s) => ({ ...s, busy: true, error: '' }))
    try {
      const meal = await askIdeas(ask.target, ask.craving, keep.map((i) => i.name))
      const seen = new Set(keep.map((i) => i.name.toLowerCase()))
      const fresh = buildItems(meal, []).map(byWeight).filter((i) => !seen.has(i.name.toLowerCase()))
        .map((i, n) => ({ ...i, key: `${keep.length + n}-idea` }))
      set((s) => ({ ...s, busy: false, ideas: { items: [...keep, ...fresh], asked: ask.key } }))
    } catch (e) {
      set((s) => ({ ...s, busy: false, error: e instanceof Error ? e.message : 'Something went wrong.' }))
    }
  }

  return (
    <div className="fit">
      <div className="fit-head">
        <h2>Find by macros</h2>
        <p>{atLeft ? 'Starts from what you have left. Change any number, or clear one for no limit.' : 'Clear a number for no limit.'}</p>
      </div>

      <div className="fit-macros">
        {FIT_KEYS.map((key, i) => (
          <label key={key} className={`fit-macro ${key}${state.values[key] === '' ? ' free' : ''}`} style={{ animationDelay: `${0.04 * i}s` }}>
            <span className="fit-macro-name"><i aria-hidden="true" />{NAME[key]}</span>
            <span className="fit-macro-num">
              <input
                type="text" inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="Any"
                value={state.values[key]} onChange={(e) => setValue(key, e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`${NAME[key]} in grams, empty for no limit`}
              />
              {state.values[key] !== '' && <em>g</em>}
            </span>
            {state.values[key] !== '' && (
              <button type="button" className="fit-clear" onClick={(e) => { e.preventDefault(); setValue(key, '') }} aria-label={`No limit on ${NAME[key].toLowerCase()}`}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            )}
          </label>
        ))}
      </div>
      <div className="fit-sum">
        <span>{any ? <>About <b>{k(kcal)} kcal</b></> : 'Add at least one number'}</span>
        {!atLeft && <button type="button" className="link" onClick={() => set((s) => ({ ...s, values: toValues(s.left) }))}>Reset to what's left</button>}
      </div>

      <div className="unit-seg fit-seg" role="tablist" aria-label="Where to look" style={{ '--n': 2, '--i': tabIndex } as CSSProperties}>
        <span className="unit-thumb" aria-hidden="true" />
        <button type="button" role="tab" aria-selected={state.tab === 'mine'} aria-checked={state.tab === 'mine'} onClick={() => set((s) => ({ ...s, tab: 'mine' }))}>
          My foods{any && <span className="fit-count">{mine.length}</span>}
        </button>
        <button type="button" role="tab" aria-selected={state.tab === 'ai'} aria-checked={state.tab === 'ai'} onClick={() => set((s) => ({ ...s, tab: 'ai' }))}>
          AI ideas
        </button>
      </div>

      {state.tab === 'mine' && (
        <div key="mine" className="fit-pane">
          {!any ? null : mine.length ? (
            <ul className="add-list fit-list">
              {mine.map((fit, i) => (
                <FitRow
                  key={fit.food.id} index={i} name={fit.food.name} estimate={fit.food.estimate}
                  amount={amountText(fit)} macros={fit.macros} fit={fit} onOpen={() => onFood(fit)}
                />
              ))}
            </ul>
          ) : (
            <div className="fit-empty">
              <p>Nothing in your foods fits these numbers.</p>
              <button type="button" className="link" onClick={() => set((s) => ({ ...s, tab: 'ai' }))}>Ask AI for ideas</button>
            </div>
          )}
        </div>
      )}

      {state.tab === 'ai' && (
        <div key="ai" className="fit-pane">
          <form className="fit-ask" onSubmit={(e) => { e.preventDefault(); void getIdeas() }}>
            <input
              type="text" enterKeyHint="go" autoComplete="off" placeholder="Feel like anything? e.g. something sweet"
              value={state.craving} onChange={(e) => set((s) => ({ ...s, craving: e.target.value.slice(0, 120) }))}
              aria-label="What you feel like eating (optional)" disabled={state.busy}
            />
            <button type="submit" className="primary fit-go" disabled={!any || state.busy}>
              <IconAi size={20} />{state.ideas && !stale ? 'More ideas' : stale ? 'Refresh ideas' : 'Get ideas'}
            </button>
          </form>
          {state.error && <p className="warn fit-error">{state.error}</p>}
          {state.busy ? (
            <div className="fit-busy" aria-live="polite">
              <Steps steps={[['Sending your numbers', 'Sent'], ['Finding foods that fit', 'Found']]} done={1} />
            </div>
          ) : state.ideas ? (
            <>
              {stale && <p className="fit-stale">These ideas were for different numbers.</p>}
              {!ideas.length && <p className="fit-hint">None of these ideas fit your numbers. Tap More ideas to try again.</p>}
              <ul className={`add-list fit-list${stale ? ' stale' : ''}`} hidden={!ideas.length}>
                {ideas.map(({ item, macros, fit }, i) => (
                  <FitRow
                    key={item.key + state.ideas!.asked} index={i} name={item.name}
                    amount={ideaAmount(item)} macros={macros} fit={fit} note={item.note} onOpen={() => onIdea(item)}
                  />
                ))}
              </ul>
              <p className="fit-foot">AI estimates. Check the numbers before you add.</p>
            </>
          ) : (
            <p className="fit-hint">AI suggests foods you can get in Egypt, each at the portion that fits. Uses your AI credits.</p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * An idea counted in pieces only when it is a clean count (2 eggs, 1½ cups). Otherwise by weight, so 300 ml milk
 * stays 300 ml instead of being rounded to "1¼ glasses".
 */
function byWeight(i: MealItem): MealItem {
  if (i.unit !== 'serving' || !i.gramsPerServing || i.baseUnit === 'serving') return i
  const pieces = i.baseAmount / i.gramsPerServing
  if (Math.abs(pieces * 2 - Math.round(pieces * 2)) < 0.05) return { ...i, amount: Math.round(pieces * 2) / 2 }
  return { ...i, unit: i.baseUnit, amount: i.baseAmount }
}

/** "2.5 servings", "150 g": the portion that fits, in the food's own unit. */
function amountText(fit: FoodFit): string {
  const f = fit.food
  if (f.unit === 'serving') {
    const noun = servingNoun(f.servingLabel ?? '')
    return `${fmtQty(fit.amount, 'serving')} ${unitName('serving', noun, false, fit.amount)}`
  }
  return fmtAmount(fit.amount, f.unit)
}

function ideaAmount(i: MealItem): string {
  if (i.unit === 'serving') {
    const noun = servingNoun(i.servingLabel)
    const w = i.gramsPerServing ? ` · ${Math.round(i.amount * i.gramsPerServing)} ${i.liquid ? 'ml' : 'g'}` : ''
    return `${fmtQty(i.amount, 'serving')} ${unitName('serving', noun, false, i.amount)}${w}`
  }
  return `${Math.round(i.amount)} ${i.unit === 'l' ? 'L' : i.unit}`
}

function FitRow({ index, name, estimate, amount, macros, fit, note, onOpen }: {
  index: number; name: string; estimate?: boolean; amount: string; macros: Macros; fit: FitScore; note?: string; onOpen: () => void
}) {
  const pct = Math.round(fit.score * 100)
  return (
    <li className="add-card fit-row" style={{ animationDelay: `${0.03 * Math.min(index, 10)}s` }}>
      <button className="add-open" onClick={onOpen}>
        <span className="td-mark" style={mark(macros)} aria-hidden="true" />
        <span className="td-text">
          <strong>{name}{estimate && <span className="tag">est</span>}</strong>
          <span className="fit-amt">{amount}</span>
          <span className="fit-mac">
            {FIT_KEYS.map((key) => {
              const over = fit.over.find((o) => o.key === key)
              return <b key={key} className={`${key}${over ? ' over' : ''}`}>{g1(macros[key])}{LETTER[key]}{over && <small> +{over.by}</small>}</b>
            })}
          </span>
          {note && <span className="fit-note">{note}</span>}
        </span>
        <span className="fit-right">
          <span className={`fit-pct${pct >= 85 ? ' great' : pct >= 65 ? ' good' : ''}`}>{pct}%</span>
          <small>{k(macros.kcal)} kcal</small>
        </span>
      </button>
    </li>
  )
}
