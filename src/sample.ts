import { autopost, emptyState, shift, uid, type State } from './engine.ts'

export const SAMPLE_TODAY = '2027-06-17'

/** A made-up half year, for exploring. Never written to storage. */
export function sampleState(currency: string): State {
  let seed = 7
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const s = emptyState(currency, '2027-01-01')
  s.opening = 184000
  const lim: Record<string, number> = { housing: 98000, utilities: 16500, groceries: 32000, eating: 16000, transport: 12000, shopping: 11000, health: 5000, fun: 7000, subs: 4000, gifts: 3000, other: 5000 }
  for (const c of s.cats) if (lim[c.id]) c.limits = Array(12).fill(lim[c.id])
  const cat = (id: string) => s.cats.find(c => c.id === id)!
  cat('travel').limits = [0, 0, 18000, 0, 0, 0, 90000, 45000, 0, 0, 0, 12000]
  cat('gifts').limits[11] = 32000
  cat('gifts').rollover = true
  const rec = (name: string, amount: number, c: string, start: string, freq: State['recs'][0]['freq'] = 'monthly') =>
    s.recs.push({ id: uid(), name, amount, cat: c, freq, start, through: '2026-12-31' })
  rec('Salary', 312000, 'salary', '2027-01-01'); rec('Rent', 98000, 'housing', '2027-01-02')
  rec('Octopus Energy', 9400, 'utilities', '2027-01-12'); rec('Hyperoptic', 3200, 'utilities', '2027-01-19'); rec('giffgaff', 1500, 'utilities', '2027-01-24')
  rec('PureGym', 2900, 'health', '2027-01-21'); rec('Spotify', 1199, 'subs', '2027-01-08'); rec('Netflix', 1099, 'subs', '2027-01-26')
  rec('Travel insurance', 6400, 'travel', '2027-07-03', 'yearly')
  const day: [string, string, number, number, number][] = [
    ['Tesco,Lidl,Sainsbury’s', 'groceries', .3, 1400, 4600], ['Pret,Costa,Gail’s', 'eating', .3, 280, 460], ['Greggs,itsu,Wasabi', 'eating', .16, 750, 1400], ['Nando’s,Dishoom,Wagamama', 'eating', .07, 2200, 5200],
    ['TfL,TfL,Trainline', 'transport', .3, 420, 1500], ['Uniqlo,Zara', 'shopping', .05, 2400, 8200], ['Picturehouse,Odeon', 'fun', .06, 1100, 1900], ['Waterstones', 'fun', .04, 899, 2200],
    ['Boots,Superdrug', 'health', .04, 420, 1500], ['Amazon,IKEA', 'other', .06, 500, 2400], ['Birthday gift', 'gifts', .025, 1500, 3800],
  ]
  for (let i = 0; i <= 167; i++) for (const [note, c, p, lo, hi] of day)
    if (rnd() < p) s.tx.push({ id: uid(), date: shift('2027-01-01', i), amount: Math.round(lo + rnd() * (hi - lo)), cat: c, note: note.split(',')[i % note.split(',').length] })
  s.tx.push({ id: uid(), date: '2027-03-19', amount: 16850, cat: 'travel', note: 'Weekend away' }, { id: uid(), date: '2027-04-09', amount: 24000, cat: 'otherinc', note: 'Freelance job' })
  const saves = (n: number, a: number) => Array.from({ length: n }, (_, m) => ({ id: uid(), date: `2027-0${m + 1}-27`, amount: a }))
  s.goals = [
    { id: uid(), name: 'Emergency fund', target: 300000, initial: 90000, start: '2027-01-01', due: '2027-12-31', saves: saves(5, 17500) },
    { id: uid(), name: 'New laptop', target: 120000, initial: 0, start: '2027-01-01', due: '2027-10-31', saves: saves(4, 9000) },
  ]
  return autopost(s, SAMPLE_TODAY)
}
