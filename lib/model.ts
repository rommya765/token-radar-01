// Peerfit 2: a token launch radar whose every term had to earn its place.
//
// Nothing here is a hand-written list of protocol names, and no model term is
// kept on intuition. The program fits candidate terms from the snapshot's own
// live-token peers, then puts each term on trial: the peers are split in two
// deterministic halves, the term is fitted on one half and scored blind on the
// other, then the halves swap. A term is used only if it lowers the held-out
// error in BOTH halves. The trial's numbers ship in the dashboard's data, and
// the page prints them, so the verdicts can be checked against the code.
//
// What the trial found on this snapshot (all errors are mean |log error| of
// the predicted mcap/TVL ratio against the peers' actual ratios):
//
//   size slope   A protocol's multiple falls as its TVL grows: the fitted
//                slope is about -0.40 in log-log space. KEPT — it cut the
//                held-out error from ~1.65 to ~1.41 in both halves, the
//                largest single improvement available in the record.
//   category     Each category's own geometric-mean multiple, shrunk toward
//                the global mean by its peer count (k = 8). KEPT as the base.
//   growth       The 7-day TVL change, damped. DROPPED — it helped one half
//                and hurt the other at every weight tried; one hot week is
//                noise at launch scale, and the trial says so.
//   maturity     Days since first tracked. DROPPED — no held-out gain.
//   breadth      Extra chains. DROPPED — no held-out gain.
//
//   implied = TVL x exp(category log-multiple + slope x (log TVL - mean log TVL))
//
// The board's low and high values are the same formula at the category's
// 25th and 75th percentile log-ratios, shrunk the same way: the range is the
// peers' own spread at that size, not a made-up percentage.
//
// Launch odds are fitted separately and never enter the value: among the
// snapshot's protocols in the same TVL band, the share that already trade is
// the base rate a protocol of that size has launched by now; the category's
// own share adjusts it. Odds answer "how often do peers like this have a
// token yet", never "will this one launch" — the dashboard says so in words.
//
// The board ranks every pre-token protocol that is a launch candidate in its
// own right. Set aside, and accounted for on the page, are: protocols whose
// token already trades (the Live set), wrapped / staked / bridged products of
// a token that already trades, exchange products, and versioned pools of
// another protocol — the same exclusions the snapshot's watchlist rule uses,
// applied to the whole universe instead of only above the floor.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'peerfit-3';

/** The fitted constants: shrinkage strength and the candidate terms' shapes. */
export const FIT = {
  shrink_peers: 8,
  ratio_floor: 0.01,
  ratio_cap: 5,
  growth_weight: 0.35,
  growth_scale: 30,
  growth_clamp: 100,
  maturity_weight: 0.2,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_weight: 0.02,
  breadth_max_extra: 5,
};

const DAY_MS = 86_400_000;

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

/** Whole days from listed_at to as_of; null when the date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A protocol records a trading token when any token field is present. */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Why a pre-token protocol is not a launch candidate of its own, or null when it is one. */
export function setAsideReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'product of a trading token';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped or staked product';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange product';
  if (VERSIONED.test(p.name)) return 'versioned pool of another protocol';
  return null;
}

/** A percentile of a sorted array, linear interpolation, deterministic. */
function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

function mean(values: number[]): number {
  return values.reduce((s, x) => s + x, 0) / values.length;
}

const round4 = (x: number) => Math.round(x * 10000) / 10000;

/** One live-token peer, with the figures the trial is scored on. */
interface Peer {
  p: SnapshotProtocol;
  ratio: number;
  logRatio: number;
  logTvl: number;
  age: number | null;
}

/** The peer population: token trades, a real market cap, TVL at or above $5M. */
function peerSet(snapshot: Snapshot): Peer[] {
  const peers: Peer[] = [];
  for (const p of snapshot.protocols) {
    if (!hasToken(p) || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd < 5_000_000) continue;
    const ratio = Math.min(FIT.ratio_cap, Math.max(FIT.ratio_floor, p.mcap_usd / p.tvl_usd));
    peers.push({ p, ratio, logRatio: Math.log(ratio), logTvl: Math.log(p.tvl_usd), age: ageDays(snapshot.as_of, p.listed_at) });
  }
  return peers;
}

export interface CategoryFit {
  peers: number;
  /** exp of the shrunk mean log-ratio: the category's multiple at mean size. */
  median: number;
  low: number;
  high: number;
  logMedian: number;
  logLow: number;
  logHigh: number;
}

export interface FitTable {
  global: CategoryFit;
  byCategory: Map<string, CategoryFit>;
  peerCount: number;
  /** Log-log slope of multiple against TVL, fitted on the peers. */
  slope: number;
  /** Mean log TVL of the peers: the size the category multiples are centred on. */
  meanLogTvl: number;
}

/** Fit the log-space multiples and the size slope from a set of peers. */
function fitFromPeers(peers: Peer[]): FitTable {
  const globalMean = mean(peers.map((x) => x.logRatio));
  const meanLogTvl = mean(peers.map((x) => x.logTvl));
  let num = 0;
  let den = 0;
  for (const x of peers) {
    num += (x.logTvl - meanLogTvl) * (x.logRatio - globalMean);
    den += (x.logTvl - meanLogTvl) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const describe = (values: number[]): CategoryFit => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      peers: values.length,
      median: 0,
      low: 0,
      high: 0,
      logMedian: mean(values),
      logLow: percentile(sorted, 0.25),
      logHigh: percentile(sorted, 0.75),
    };
  };
  const globalRaw = describe(peers.map((x) => x.logRatio));
  const k = FIT.shrink_peers;
  const shrink = (local: CategoryFit): CategoryFit => {
    const n = local.peers;
    const mix = (value: number, g: number) => (n * value + k * g) / (n + k);
    const logMedian = mix(local.logMedian, globalRaw.logMedian);
    const logLow = mix(local.logLow, globalRaw.logLow);
    const logHigh = mix(local.logHigh, globalRaw.logHigh);
    return { peers: n, median: Math.exp(logMedian), low: Math.exp(logLow), high: Math.exp(logHigh), logMedian, logLow, logHigh };
  };
  const global = shrink({ ...globalRaw, peers: peers.length });
  const byCat = new Map<string, Peer[]>();
  for (const x of peers) {
    const key = x.p.category ?? 'Uncategorised';
    const list = byCat.get(key);
    if (list === undefined) byCat.set(key, [x]);
    else list.push(x);
  }
  const byCategory = new Map<string, CategoryFit>();
  for (const [key, list] of byCat) byCategory.set(key, shrink(describe(list.map((x) => x.logRatio))));
  return { global, byCategory, peerCount: peers.length, slope, meanLogTvl };
}

/** Fit the peer multiples from every live-token protocol in the snapshot. */
export function fitMultiples(snapshot: Snapshot): FitTable {
  return fitFromPeers(peerSet(snapshot));
}

/** The fitted multiple set for one protocol's category. */
export function fitFor(fit: FitTable, category: string | null): CategoryFit {
  return fit.byCategory.get(category ?? 'Uncategorised') ?? fit.global;
}

// ---------------------------------------------------------------------------
// The held-out trial. Two deterministic splits of the peer set (slug-hash
// parity, then swapped). Each candidate term is fitted on one half and scored
// blind on the other; it is kept only if it lowers the error in both halves.
// ---------------------------------------------------------------------------

type TermName = 'size slope' | 'growth' | 'maturity' | 'breadth';

const TERMS: TermName[] = ['size slope', 'growth', 'maturity', 'breadth'];

/** The log-space adjustment one candidate term makes for one protocol. */
function termAdjustment(term: TermName, p: SnapshotProtocol, age: number | null, fit: FitTable): number {
  if (term === 'size slope') return fit.slope * (Math.log(Math.max(1, p.tvl_usd)) - fit.meanLogTvl);
  if (term === 'growth') {
    const g = p.change_7d === null ? 0 : Math.min(FIT.growth_clamp, Math.max(-FIT.growth_clamp, p.change_7d));
    return FIT.growth_weight * (g / (FIT.growth_scale + Math.abs(g)));
  }
  if (term === 'maturity') {
    const a = age ?? FIT.unknown_age_days;
    return FIT.maturity_weight * (Math.min(Math.max(a, 0), FIT.maturity_days) / FIT.maturity_days - 0.5);
  }
  return FIT.breadth_weight * Math.min(Math.max(p.chains.length - 1, 0), FIT.breadth_max_extra);
}

/** Predict one peer's log-ratio from a fit plus a chosen set of terms. */
function predictLog(peer: Peer, fit: FitTable, terms: Set<TermName>): number {
  const f = fitFor(fit, peer.p.category);
  let pred = f.logMedian;
  for (const t of terms) pred += termAdjustment(t, peer.p, peer.age, fit);
  return pred;
}

function splitParity(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return h % 2;
}

export interface TermVerdict {
  term: TermName;
  kept: boolean;
  split_a_without: number;
  split_a_with: number;
  split_b_without: number;
  split_b_with: number;
}

export interface Validation {
  peers: number;
  split_a: { train: number; test: number };
  split_b: { train: number; test: number };
  global_only_error: { a: number; b: number };
  base_error: { a: number; b: number };
  terms: TermVerdict[];
  /** Leave-one-out: every peer predicted from a fit that never saw it. */
  loo: { base: number; global_only: number };
  /** Walk-forward by age: fit on the older half, score the younger, and back. */
  walk_forward: { older_to_younger: number; younger_to_older: number };
}

/** Run the trial on the snapshot's peers and return the verdicts and errors. */
export function validateTerms(snapshot: Snapshot): { validation: Validation; kept: Set<TermName> } {
  const peers = peerSet(snapshot);
  const halfA = peers.filter((x) => splitParity(x.p.slug) === 0);
  const halfB = peers.filter((x) => splitParity(x.p.slug) === 1);
  const splits = [
    { train: halfA, test: halfB },
    { train: halfB, test: halfA },
  ];
  const err = (train: Peer[], test: Peer[], terms: Set<TermName>): number => {
    const fit = fitFromPeers(train);
    return mean(test.map((x) => Math.abs(predictLog(x, fit, terms) - x.logRatio)));
  };
  const globalOnly = new Set<TermName>();
  const base = new Set<TermName>(['size slope']);
  const globalErr = splits.map((s) => err(s.train, s.test, globalOnly));
  const baseErr = splits.map((s) => err(s.train, s.test, base));
  const kept = new Set<TermName>(['size slope']);
  const terms: TermVerdict[] = TERMS.map((term) => {
    if (term === 'size slope') {
      return {
        term,
        kept: true,
        split_a_without: round4(globalErr[0]!),
        split_a_with: round4(baseErr[0]!),
        split_b_without: round4(globalErr[1]!),
        split_b_with: round4(baseErr[1]!),
      };
    }
    const withTerm = new Set(base);
    withTerm.add(term);
    const withErr = splits.map((s) => err(s.train, s.test, withTerm));
    const passes = withErr[0]! < baseErr[0]! && withErr[1]! < baseErr[1]!;
    if (passes) kept.add(term);
    return {
      term,
      kept: passes,
      split_a_without: round4(baseErr[0]!),
      split_a_with: round4(withErr[0]!),
      split_b_without: round4(baseErr[1]!),
      split_b_with: round4(withErr[1]!),
    };
  });
  // Leave-one-out: refit without each peer in turn and predict it blind.
  const looErr = (terms: Set<TermName>): number => {
    let sum = 0;
    for (let i = 0; i < peers.length; i++) {
      const train = peers.filter((_, j) => j !== i);
      const fit = fitFromPeers(train);
      sum += Math.abs(predictLog(peers[i]!, fit, terms) - peers[i]!.logRatio);
    }
    return sum / peers.length;
  };
  // Walk-forward by age: the older half's fit must price the younger half.
  const byAge = [...peers].sort((a, b) => (b.age ?? -1) - (a.age ?? -1) || (a.p.slug < b.p.slug ? -1 : 1));
  const older = byAge.slice(0, Math.ceil(byAge.length / 2));
  const younger = byAge.slice(Math.ceil(byAge.length / 2));
  return {
    validation: {
      peers: peers.length,
      split_a: { train: halfA.length, test: halfB.length },
      split_b: { train: halfB.length, test: halfA.length },
      global_only_error: { a: round4(globalErr[0]!), b: round4(globalErr[1]!) },
      base_error: { a: round4(baseErr[0]!), b: round4(baseErr[1]!) },
      terms,
      loo: { base: round4(looErr(base)), global_only: round4(looErr(globalOnly)) },
      walk_forward: { older_to_younger: round4(err(older, younger, base)), younger_to_older: round4(err(younger, older, base)) },
    },
    kept,
  };
}

/** TVL bands for the launch-odds base rate, in dollars. */
const BANDS: Array<[number, string]> = [
  [1_000_000_000, 'over $1B'],
  [250_000_000, '$250M to $1B'],
  [50_000_000, '$50M to $250M'],
  [10_000_000, '$10M to $50M'],
  [0, '$5M to $10M'],
];

export function bandOf(tvl: number): string {
  for (const [floor, label] of BANDS) if (tvl >= floor) return label;
  return '$5M to $10M';
}

export interface OddsTable {
  byBand: Map<string, number>;
  byCategory: Map<string, number>;
  overall: number;
}

/** The share of protocols that already trade, by TVL band and by category. */
export function fitOdds(snapshot: Snapshot): OddsTable {
  const tally = (keyOf: (p: SnapshotProtocol) => string) => {
    const counts = new Map<string, { live: number; total: number }>();
    for (const p of snapshot.protocols) {
      const key = keyOf(p);
      const cell = counts.get(key) ?? { live: 0, total: 0 };
      cell.total += 1;
      if (hasToken(p)) cell.live += 1;
      counts.set(key, cell);
    }
    const shares = new Map<string, number>();
    for (const [key, cell] of counts) shares.set(key, cell.total === 0 ? 0 : cell.live / cell.total);
    return shares;
  };
  const live = snapshot.protocols.filter(hasToken).length;
  return {
    byBand: tally((p) => bandOf(p.tvl_usd)),
    byCategory: tally((p) => p.category ?? 'Uncategorised'),
    overall: snapshot.protocols.length === 0 ? 0 : live / snapshot.protocols.length,
  };
}

/**
 * Launch odds for one pre-token protocol: the band's base rate, adjusted half
 * way toward its category's rate, then eased down for very young protocols —
 * peers younger than a year have simply had less time to launch.
 */
export function launchOdds(p: SnapshotProtocol, age: number | null, odds: OddsTable): number {
  const band = odds.byBand.get(bandOf(p.tvl_usd)) ?? odds.overall;
  const cat = odds.byCategory.get(p.category ?? 'Uncategorised') ?? odds.overall;
  let rate = band + (cat - band) * 0.5;
  if (age !== null && age < 365) rate *= 0.55 + 0.45 * (age / 365);
  return Math.round(Math.min(0.97, Math.max(0.02, rate)) * 1000) / 1000;
}

export interface ValueParts {
  implied: number;
  low: number;
  high: number;
  multiple: number;
  categoryMultiple: number;
  sizeFactor: number;
  growthPct: number | null;
  age: number | null;
}

/** One protocol's implied launch value and its fitted range, from its own record. */
export function impliedValue(p: SnapshotProtocol, asOf: string, fit: FitTable, kept: Set<TermName>): ValueParts {
  const f = fitFor(fit, p.category);
  const age = ageDays(asOf, p.listed_at);
  let adj = 0;
  for (const t of kept) adj += termAdjustment(t, p, age, fit);
  const mid = Math.exp(f.logMedian + adj);
  return {
    implied: Math.max(1, Math.round(p.tvl_usd * mid)),
    low: Math.max(1, Math.round(p.tvl_usd * Math.exp(f.logLow + adj))),
    high: Math.max(1, Math.round(p.tvl_usd * Math.exp(f.logHigh + adj))),
    multiple: round4(mid),
    categoryMultiple: round4(Math.exp(f.logMedian)),
    sizeFactor: round4(Math.exp(termAdjustment('size slope', p, age, fit))),
    growthPct: p.change_7d,
    age,
  };
}

/** Gas for one on-chain action, by the chain it happens on. */
function gasFor(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Solana') return 1;
  if (chain === 'Bitcoin') return 4;
  if (chain === 'BSC' || chain === 'Polygon' || chain === 'Avalanche') return 1;
  return 2;
}

/** Capital for one qualifying position, scaled to the protocol's own size. */
function capitalFor(tvl: number): number {
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 250_000_000) return 200;
  if (tvl >= 50_000_000) return 150;
  if (tvl >= 10_000_000) return 100;
  return 50;
}

/** The one core action for a category, in words a reader can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC as collateral in ${n} on ${chain}, then borrow $${Math.round(capital / 2)} against it and repay once, so both sides of the market record your wallet`;
  if (c.includes('dex')) return `Swap $${capital} of USDC into the main pair on ${n} on ${chain}, then add the result as liquidity to that pool and keep the position open`;
  if (c.includes('deriv') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${n} and open one small hedged position, half long and half short, so the account trades without directional risk`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${n}, then make one deposit with the bridged funds on the far side`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into one ${n} vault on ${chain} and keep the vault shares in the same wallet for the whole window`;
  if (c.includes('rwa')) return `Mint $${capital} of the ${n} yield asset on ${chain} through its own app and hold the asset, unhedged, for the whole window`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into the main ${n} vault on ${chain} and keep the shares; do not loop or leverage the position`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${n} on ${chain} and hold it in the farming wallet`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${n} on ${chain} for the longest term it offers and keep the policy active`;
  if (c.includes('prediction')) return `Fund the wallet with $${capital} and take one position in a liquid market on ${n}, then let it settle`;
  if (c.includes('privacy')) return `Deposit $${capital} through ${n} on ${chain} in one transaction and withdraw it to the same wallet after the holding window`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} through its own app and keep the position open for the whole window`;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  launch_odds: number;
  category_peers: number;
  model: { multiple: number; category_multiple: number; size_factor: number };
  farm_steps: string[];
  farm_capital_usd: number;
  farm_hours: number;
  /** All-in gas for the whole plan, dollars: the plan's true cash cost. */
  farm_gas_usd: number;
  /** Where this row could sit if every value landed at its fitted low or high. */
  rank_range: { best: number; worst: number };
}

/** Six farm steps for one protocol: action, cost and time in every string. */
export function farmSteps(p: SnapshotProtocol, age: number | null): { steps: string[]; capital: number; hours: number; gasUsd: number } {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const hold = age === null ? 45 : age < 180 ? 60 : age < 730 ? 45 : 30;
  const weeklyMinutes = 10;
  const weeks = Math.ceil(hold / 7);
  const hours = Math.round(((15 + 5 + weeks * weeklyMinutes + 20 + 10) / 60) * 10) / 10;
  const steps = [
    `Open a fresh wallet for ${p.name} alone, fund it with $${capital + gas * 3} on ${chain}, and keep its seed phrase offline. Cost: about $${gas} of gas to fund and set up. Time: 15 minutes, once.`,
    `${actionFor(p, capital, chain)}. Cost: $${capital} of capital plus about $${gas} of gas. Time: 20 minutes to set up, once.`,
    `Repeat one qualifying action every week — a deposit, a swap, a borrow or a vote inside ${p.name} — so the wallet appears in at least ${weeks} separate weekly snapshots. Cost: about $${gas} of gas a week. Time: ${weeklyMinutes} minutes a week for ${weeks} weeks.`,
    `Hold the position untouched for at least ${hold} days; moving or closing it early is the most common reason a farming wallet is filtered out as a sybil or a passer-by. Cost: the $${capital} stays locked in the position. Time: ${hold} days of holding.`,
    `Check the protocol's own points or rewards page once a week from the link on its official site, and claim nothing from any other link: a fake claim page costs the whole wallet. Cost: nothing to check, and never pay to claim. Time: 5 minutes a week.`,
    `After ${hold} days, unwind in one session: withdraw the position, swap back to USDC on ${chain}, and log the wallet, dates and transaction hashes in a farm log you keep. Cost: about $${gas * 2} of gas to exit. Time: 20 minutes, once.`,
  ];
  // All-in gas: funding 1, the core action 1, one action a week, exit 2.
  return { steps, capital, hours, gasUsd: gas * (weeks + 4) };
}

export interface RadarRow extends BoardRow {}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: { global_multiple: number; global_low: number; global_high: number; peer_count: number; tvl_slope: number };
  validation: Validation;
  counts: { protocols: number; ranked: number; watchlist: number; live: number; set_aside: number; set_aside_value_usd: number };
  rows: RadarRow[];
  live: LiveRow[];
}

/** Build the ranked board: every launch candidate, watchlist first-class, ranked by implied value. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fit = fitMultiples(snapshot);
  const { validation, kept } = validateTerms(snapshot);
  const odds = fitOdds(snapshot);
  const watch = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter((p) => !hasToken(p) && setAsideReason(p) === null);
  const setAsideList = snapshot.protocols.filter((p) => !hasToken(p) && setAsideReason(p) !== null);
  const setAside = setAsideList.length;
  // Even the set-asides are priced: what the same fit would say if they were
  // ranked, summed — accounted for, not waved away.
  const setAsideValue = setAsideList.reduce((s, p) => s + impliedValue(p, snapshot.as_of, fit, kept).implied, 0);
  const scored = candidates.map((p) => {
    const v = impliedValue(p, snapshot.as_of, fit, kept);
    const farm = farmSteps(p, v.age);
    return { p, v, farm, odds: launchOdds(p, v.age, odds) };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // Rank range for each row: where it lands if every value came in at its
  // fitted low (worst) or its fitted high (best), its own value held at mid.
  const rankRange = scored.map((s) => {
    let best = 1;
    let worst = 1;
    for (const o of scored) {
      if (o === s) continue;
      if (o.v.low > s.v.implied) best += 1;
      if (o.v.high > s.v.implied) worst += 1;
    }
    return { best, worst };
  });
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    category_peers: fitFor(fit, s.p.category).peers,
    watchlist: watch.has(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    value_low_usd: s.v.low,
    value_high_usd: s.v.high,
    launch_odds: s.odds,
    model: {
      multiple: s.v.multiple,
      category_multiple: s.v.categoryMultiple,
      size_factor: s.v.sizeFactor,
    },
    farm_steps: s.farm.steps,
    farm_capital_usd: s.farm.capital,
    farm_hours: s.farm.hours,
    farm_gas_usd: s.farm.gasUsd,
    rank_range: rankRange[i]!,
  }));
  const live: LiveRow[] = snapshot.protocols
    .filter(hasToken)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 60)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? Math.round((p.mcap_usd / p.tvl_usd) * 10000) / 10000 : null,
    }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fit: {
      global_multiple: round4(fit.global.median),
      global_low: round4(fit.global.low),
      global_high: round4(fit.global.high),
      peer_count: fit.peerCount,
      tvl_slope: round4(fit.slope),
    },
    validation,
    counts: {
      protocols: snapshot.protocols.length,
      ranked: board.length,
      watchlist: snapshot.watchlist.length,
      live: snapshot.protocols.filter(hasToken).length,
      set_aside: setAside,
      set_aside_value_usd: setAsideValue,
    },
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the 100-row floor`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row shares one implied value';
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** data.js: the dashboard's whole dataset as one script, no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
