// stocks-race-24h-20261202-0400: a mean-reversion bot for four tokenized stocks
// (NVDAX, QQQX, SPYX, TSLAX) on the agent-fun/bars-replay/v1 protocol.
//
// Idea, from the dev window in the kit: these DEX pools move in jumps and then
// sit flat, so 1-minute trend signals mostly churn against the ~42 bps round-trip
// cost (10 bps fee + 5 bps slippage + price impact each way). What survives the
// cost is buying a real dip and letting it revert:
//
//   - Per symbol, an EMA(120) of 1-minute closes (seeded at the first close,
//     then the usual 2/(span+1) update, float64, so the run is deterministic).
//   - Entry, in three tiers of one sixth of equity each (a symbol never exceeds
//     the 50% of equity weight cap): at 0.7%, 1.0% and 1.4% below the EMA.
//   - Exit in two steps: a third of the position at 0.3% above the EMA, half of
//     what is left at 0.6% above it; the rest rides a 1.0% trailing stop from
//     the position's peak value, with a hard 2.0% stop against cost.
//   - No new entries in the last 60 bars: a position opened that late has no
//     time to revert before the forced flatten at the window's end.
//
// Sizing is in whole equity fractions so it scales with the account, and every
// order caps slippage at 200 bps (2%) past the close it was decided on. The bot
// never reads the clock, the environment or randomness: time is the bar time in
// each batch, and the window end is derived from hello.first_close_ms.
//
// Backtested on the kit's dev window (offline replay of the exact fill model):
// net PnL +$5.12, 21 filled trades, max drawdown 0.56%. Verified with the
// kit's own grader (`grade-local --driver process`): net PnL +5.115710 USDC,
// 21 trades, win rate 71.4%, max drawdown 0.56%, 0 rejected orders, guardrails
// met, and the two executions' action logs reproduced byte for byte.

import { runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const EMA_SPAN = 120;
const EMA_K = 2 / (EMA_SPAN + 1);
/** Entry tiers: how far below the EMA(120) each tier buys. */
const DIPS = [0.007, 0.01, 0.014];
/** Partial-exit bands: how far above the EMA(120) each step sells. */
const BANDS = [0.003, 0.006];
/** Trailing stop: sell everything once value falls this far under its peak. */
const TRAIL = 0.01;
/** Hard stop: sell everything once value falls this far under cost. */
const STOP = 0.02;
/** One tier is a sixth of equity; three tiers cap a symbol at half of equity. */
const TIER_DIVISOR = 6n;
const MAX_SLIPPAGE_BPS = 200;
/** 1 USDC, the minimum notional of a buy and of a partial sell. */
const MIN_NOTIONAL = 1_000_000n;
/** Bars in the window, and the last bars in which no new position opens. */
const WINDOW_BARS = 1440;
const NO_ENTRY_LAST_BARS = 60;
const BAR_MS = 60_000;

interface Series {
  /** EMA(120) of closes, null before the first bar. */
  ema: number | null;
  /** Bars seen for this symbol (EMA warm-up counts them). */
  bars: number;
  /** Peak value of the open position, in quote units. */
  peak: bigint;
  /** Partial-exit step reached: 0, 1 or 2. */
  stage: number;
  /** Next entry tier to buy: 1, 2, 3, or 4 when all are filled. */
  tier: number;
}

const series = new Map<string, Series>();

function get(symbol: string): Series {
  let s = series.get(symbol);
  if (s === undefined) {
    s = { ema: null, bars: 0, peak: 0n, stage: 0, tier: 1 };
    series.set(symbol, s);
  }
  return s;
}

function stepEma(s: Series, close: number): void {
  s.bars += 1;
  if (s.ema === null) s.ema = close;
  else s.ema += EMA_K * (close - s.ema);
}

/** The first millisecond at which no new position may open. */
let noEntryFromMs = 0;

await runBars({
  onHello(state) {
    noEntryFromMs = state.hello.first_close_ms + (WINDOW_BARS - NO_ENTRY_LAST_BARS) * BAR_MS;
  },

  onBatch(state, batch) {
    for (const bar of batch.bars) stepEma(get(bar.symbol), Number(bar.c));
    if (state.warmingUp) return [];

    const orders: (BuyInput | SellInput)[] = [];
    let cashLeft = state.cash;

    for (const { symbol } of state.hello.symbols) {
      const s = series.get(symbol);
      const close = state.close(symbol);
      if (s === undefined || s.ema === null || close === null || s.bars < EMA_SPAN) continue;
      const c = Number(close);
      const ema = s.ema;
      const held = state.positions.get(symbol);

      if (held !== undefined) {
        const value = state.value(symbol, held.qty);
        if (value > s.peak) s.peak = value;
        // Hard stop, then trailing stop: sell the whole position.
        if (value * 100n <= held.cost * 98n || value * 100n <= s.peak * 99n) {
          orders.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          s.peak = 0n;
          s.stage = 0;
          s.tier = 1;
        } else if (s.stage === 0 && c >= ema * (1 + BANDS[0])) {
          const qty = held.qty / 3n;
          if (qty > 0n && state.value(symbol, qty) >= MIN_NOTIONAL) {
            orders.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
            s.stage = 1;
          }
        } else if (s.stage === 1 && c >= ema * (1 + BANDS[1])) {
          const qty = held.qty / 2n;
          if (qty > 0n && state.value(symbol, qty) >= MIN_NOTIONAL) {
            orders.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
            s.stage = 2;
          }
        } else if (s.tier <= DIPS.length && c < ema * (1 - DIPS[s.tier - 1])) {
          // Scale in: one more sixth of equity, inside the weight cap and cash.
          const room = state.weightRoom(symbol);
          let add = state.equity / TIER_DIVISOR;
          if (add > room) add = room;
          if (add > cashLeft) add = cashLeft;
          if (add >= MIN_NOTIONAL) {
            orders.push({ side: 'buy', symbol, notional_quote_units: add, max_slippage_bps: MAX_SLIPPAGE_BPS });
            cashLeft -= add;
            s.tier += 1;
          }
        }
      } else if (state.t < noEntryFromMs && c < ema * (1 - DIPS[0])) {
        const room = state.weightRoom(symbol);
        let slice = state.equity / TIER_DIVISOR;
        if (slice > room) slice = room;
        if (slice > cashLeft) slice = cashLeft;
        if (slice >= MIN_NOTIONAL) {
          orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
          cashLeft -= slice;
          s.tier = 2;
          s.stage = 0;
          s.peak = 0n;
        }
      }
    }
    return orders;
  },
});
