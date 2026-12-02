# BUILD-NOTES — stocks-race-24h-20261202-0400

## Strategy

Mean reversion on 1-minute bars of NVDAX / QQQX / SPYX / TSLAX, long only,
starting from $1,000 USDC. The dev window showed that 1-minute trend signals
(EMA cross, momentum rotation, breakouts) churn against the ~42 bps round-trip
cost (10 bps fee + 5 bps slippage + price impact each way) and lose $8–$64,
while buy-and-hold makes only +$1.96 with 4 trades. What survives the cost is
buying a real dip and letting it revert:

- EMA(120) of closes per symbol, seeded at the first close.
- Entry in three tiers of 1/6 of equity each (max 50% of equity per symbol):
  0.7%, 1.0% and 1.4% below the EMA.
- Exit in two steps: 1/3 of the position at 0.3% above the EMA, half of the
  remainder at 0.6% above it; the rest rides a 1.0% trailing stop from the
  position's peak value, with a 2.0% hard stop against cost.
- No new entries in the last 60 bars (no time to revert before the forced
  flatten). Every order caps slippage at 200 bps past the deciding close.
- No clock, environment or randomness reads; the window end is derived from
  `hello.first_close_ms`. Deterministic float64 EMA math.

## What the dev window actually did

- All four assets ended the 24 h up slightly (NVDAX +0.15%, QQQX +0.51%,
  SPYX +0.22%, TSLAX +1.33%), but NVDAX swung −1.2% overnight, rallied
  +3.7% into the US premarket, then chopped ±1% and faded into the close.
- Only NVDAX ever dipped 0.7% below its EMA(120) (max dip 1.50%; TSLAX max
  0.55%, QQQX 0.36%, SPYX 0.25%), so all 21 dev trades are NVDAX. The rule
  is uniform across symbols; on a more volatile race day the others can
  trigger too. Volatility-scaled dip thresholds for TSLAX/QQQX were tested
  and rejected: they add one losing trade (−$0.75) on the dev window.
- Split-half: first 12 h +$6.55 (10 trades), second 12 h −$1.42 (11 trades)
  — the edge is the overnight dip plus the morning rally; the bot is roughly
  breakeven in chop, with max drawdown 0.56%.

## Verification (kit's own grader)

`node cli/makefun.mjs grade-local --kit . --bot <entry> --driver process`
(Docker is not available in this VM, so the process driver was used; the
server grades in its docker sandbox with Node 22.23.4, so result_sha256 will
differ — the score is what matters):

- status finished, net PnL **+5.115710 USDC** (return +0.51%)
- 21 trades, win rate 71.4%, max drawdown 0.005566, exposure 0.059
- fees 3.354823 USDC; at 2x fees net PnL +1.756569 USDC
- 0 rejected orders; guardrails met (trades ok, symbols ok, drawdown ok)
- L1 regrade reproduced byte for byte (deterministic)
- action_log_sha256 d9c1f1c10c5cf736755ccc8d1d28ee6df1e5f9dc26c904fdb6a6b7f5dad103dc
- result_sha256 991427d124b93168b1bcd69190f0fbce3276a81d2f561941764f16d9c0b07427
  (process driver, Node v24.22.1 — not the server's value)

Dev gate: net PnL > 0, so the entry races. Guardrails (≥20 trades,
max drawdown ≤25%) met on the dev window.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, standard library only).
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's SDK shim.
- `LICENSE` — MIT. `README.md` — with the three live make.fun badges.
- `.makefun/owner.json` — wallet DURhXYdcsiZrmRTq6ewLGUdBQayLmWgeS91SD4DvepE4.
