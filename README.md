# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Peerfit: a token launch radar fitted from the snapshot itself. The program reads the sealed DefiLlama snapshot (758 protocols), fits each category's launch multiple from the median market-cap / TVL ratio of protocols whose token already trades (shrunk toward the global median by peer count), damps 7-day growth, and prices maturity and chain breadth on top. It ranks 198 pre-token launch candidates — the full 40-protocol watchlist plus early finds below the floor — with a fitted value range, launch odds from the peer base rate, and a six-step farm plan with costs and times for every row. Protocols that already trade are shown separately as the peer evidence; wrapped, staked and exchange products are set aside and accounted for. The dashboard is a static offline page: integrity strip, sortable and filterable board, a detail view per protocol, and the model stated in plain words.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=32yh3wmj&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
