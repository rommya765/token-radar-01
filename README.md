# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rommya765/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Peerfit: a token launch radar whose every term had to earn its place. The program reads the sealed DefiLlama snapshot (758 protocols) and fits each category's launch multiple in log space from the geometric-mean market-cap / TVL ratio of protocols whose token already trades (shrunk toward the global mean by peer count), plus a size slope fitted on the same peers: bigger TVL launches at a lower multiple. Before any term is used, the program puts it on trial — the 128 live peers are split in two deterministic halves, the term is fitted on one half and scored blind on the other, then the halves swap, and only a term that lowers the held-out error in both halves is kept. On this snapshot the size slope passes decisively (error 1.65 → 1.41) while growth, maturity and breadth terms fail and are dropped; the kept model is then graded two sterner ways — leave-one-out over all 128 peers (typical miss ×3.47, against ×4.87 for a flat multiple) and a walk-forward by age (×4.11) — and the printed range is put on trial too: leave-one-out, 53% of real caps land inside the printed P25–P75 (stated 50%) and 82% inside P10–P90 (stated 80%). Launch odds are a logistic model over the whole snapshot, graded out of sample by Brier score (0.195 ten-fold, 0.236 walk-forward, against the base rate's 0.249 / 0.319) with the features added one at a time so the reader can see which one earns its place — the category's token share does most of the work — and the headline fit carries bootstrap standard errors from 200 seeded refits (size slope −0.40 ± 0.06). The board is ranked by expected value — launch value × odds. It ranks 198 pre-token launch candidates — the full 40-protocol watchlist plus early finds below the floor — each with a fitted value range, a rank range, and a six-step farm plan whose verdict is netted in dollars: expected drop at the plan size (0.025% of TVL, clamped $1K–$20K) minus gas and a capital charge, per hour of work. The dashboard's cover answers the sceptic's questions with these numbers, accounts for all 758 protocols in named groups, and recomputes its own checks against board.json in the browser. Protocols that already trade are shown separately as the peer evidence; wrapped, staked and exchange products are set aside, accounted for, and even priced at what the fit would say if they were ranked. The dashboard is a static offline page: integrity strip, sortable and filterable board, a detail view per protocol, the validation table, and the model stated in plain words.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=32yh3wmj&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
