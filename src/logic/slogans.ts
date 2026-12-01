/** One line under your name. A new one every time the app fully opens; no repeats until the whole list has been shown. */
export const SLOGANS = [
  'Earn the rest day.',
  'One more rep. Then one more.',
  'Fuel up. Show up.',
  'Strong is built, not bought.',
  'Today counts. Make it count.',
  'Small plates add up.',
  'Discipline beats motivation.',
  'Lift heavy. Eat smart.',
  'Progress, not perfection.',
  'The bar is waiting.',
  'Your only rival is yesterday.',
  'Sweat now, shine later.',
  'Hit your protein. Hit your lifts.',
  'Consistency is the cheat code.',
  'Show up even when it’s hard.',
  'Every rep is a vote for you.',
  'Built one day at a time.',
  'Train like you mean it.',
  'Eat for the body you want.',
  'No shortcuts. Just reps.',
  'Stronger than last week.',
  'Make the weight feel light.',
  'Quiet work, loud results.',
  'The hard part is starting.',
  'Fuel is half the work.',
  'Win the morning, win the day.',
  'Chase strength, not likes.',
  'Rest hard. Train harder.',
  'You don’t find time. You make it.',
  'Bad day? Still show up.',
  'Plates don’t lift themselves.',
  'Your future self is watching.',
  'Grind today, glow tomorrow.',
  'Hungry for progress.',
  'Pain fades. Strength stays.',
  'Calories in, gains out.',
  'Respect the warm-up.',
  'Keep the streak alive.',
  'Nothing changes if nothing changes.',
  'Be the one who finishes.',
  'Water first. Then weights.',
  'Better form, bigger lifts.',
  'Slow progress is still progress.',
  'Do it for the last rep.',
  'Prove yourself right.',
  'Strong mind, strong body.',
  'Earn every bite.',
  'Go again.',
  'Build the engine. Fuel the engine.',
  'Excuses don’t burn calories.',
  'The weight remembers who trained.',
  'Less talk. More reps.',
  'Every meal is a choice.',
  'Lock in.',
  'Heavy day? Good.',
  'You’ve done harder things.',
  'Stack the days.',
  'Recovery is part of the plan.',
  'Make it a habit, not a hobby.',
  'Outwork your doubts.',
  'Steady wins.',
  'Feed the muscle.',
  'Start where you are.',
  'The rep you skip is the one you need.',
  'Hydrate. Lift. Repeat.',
  'Champions are made on rest days too.',
  'Push past the easy part.',
  'Today’s effort, tomorrow’s strength.',
  'Own the session.',
  'Strength looks good on you.',
  'Sore today, strong tomorrow.',
  'Fuel the grind.',
  'Your body hears everything you do.',
  'Make your warm-up someone’s max.',
  'Clock in. Lift. Clock out.',
  'Results love routine.',
  'Stay hungry, eat clean.',
  'One session closer.',
  'Strength is a daily decision.',
  'Trust the process. Log the meal.',
  'Protein is not optional.',
  'Get comfortable being uncomfortable.',
  'Every set tells a story.',
  'Beat the version in the mirror.',
  'Load the bar. Silence the doubt.',
  'Good habits, great gains.',
  'It’s leg day somewhere.',
  'Do the boring stuff well.',
  'Lift with purpose.',
  'Today is a good day to PR.',
  'Your pace. Your progress.',
  'Earn your plate, then fill it.',
  'Focus. Breathe. Lift.',
  'Turn effort into results.',
  'Make the hard things normal.',
  'Keep the fire lit.',
  'Discipline is self-respect.',
  'Finish what you started.',
  'Chalk up. Step up.',
  'Built different, by choice.',
]

const KEY = 'repfuel-slogans'

/** Next line from a shuffled deck kept in localStorage. Call once per app launch. */
export function nextSlogan(list: string[] = SLOGANS, store: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage, rnd = Math.random): string {
  let deck: number[] = []
  try { deck = JSON.parse(store?.getItem(KEY) ?? '[]') } catch { deck = [] }
  deck = deck.filter((i) => Number.isInteger(i) && i >= 0 && i < list.length)
  if (!deck.length) {
    // New shuffled round. Don't start it with the line that ended the last one.
    const last = Number(store?.getItem(KEY + '-last') ?? -1)
    deck = list.map((_, i) => i)
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
    if (deck.length > 1 && deck[0] === last) deck.push(deck.shift()!)
  }
  const pick = deck.shift()!
  try { store?.setItem(KEY, JSON.stringify(deck)); store?.setItem(KEY + '-last', String(pick)) } catch { /* private mode: still shows a line */ }
  return list[pick]
}

/** Picked once when the app's code loads, i.e. once per full open. Switching tabs keeps it. */
export const LAUNCH_SLOGAN = nextSlogan()
