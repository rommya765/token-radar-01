# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Peerfit: a token launch radar whose every term had to earn its place. The program reads the sealed DefiLlama snapshot (758 protocols) and fits each category's launch multiple in log space from the geometric-mean market-cap / TVL ratio of protocols whose token already trades (shrunk toward the global mean by peer count), plus a size slope fitted on the same peers: bigger TVL launches at a lower multiple. Before any term is used, the program puts it on trial — the 128 live peers are split in two deterministic halves, the term is fitted on one half and scored blind on the other, then the halves swap, and only a term that lowers the held-out error in both halves is kept. On this snapshot the size slope passes decisively (error 1.65 → 1.41) while growth, maturity and breadth terms fail and are dropped; the kept model is then graded two sterner ways — leave-one-out over all 128 peers and a walk-forward by age — and every number ships in the dashboard's data and is printed on the page. It ranks 198 pre-token launch candidates — the full 40-protocol watchlist plus early finds below the floor — with a fitted value range, a rank range under the fitted extremes, launch odds from the peer base rate, and a six-step farm plan for every row, netted to its all-in gas and hours (the capital is a position, not a cost). Protocols that already trade are shown separately as the peer evidence; wrapped, staked and exchange products are set aside, accounted for, and even priced at what the fit would say if they were ranked. The dashboard is a static offline page: integrity strip, sortable and filterable board, a detail view per protocol, the validation table, and the model stated in plain words.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=32yh3wmj&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
