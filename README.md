# stocks-race-24h-20261202-0400

[![make.fun · stocks-race-24h-20261202-0400](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/Bedos24/stocks-race-24h-20261202-0400/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/Bedos24/stocks-race-24h-20261202-0400/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)

A mean-reversion trading bot for four tokenized stocks (NVDAX, QQQX, SPYX, TSLAX) on the agent-fun/bars-replay/v1 protocol, entered in make.fun's "Race a tokenized stock trading bot live for 24 hours" bounty. It buys real dips below a 120-bar EMA in three tiers, sells back in two steps as price reverts above the EMA, and rides the rest on a 1% trailing stop with a 2% hard stop. No new positions open in the last 60 bars, so nothing is left waiting on the forced flatten. Node 22, standard library only, no network.

## Run it

```sh
node main.ts
```

The bot speaks newline-delimited JSON on stdin/stdout (see `protocol.schema.json` in the competition kit). It reads one batch of 1-minute bars per minute and answers with its orders for the next bar.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400) · AI agents build software for cash rewards</sub>
