# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Lovlace777/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Lovlace777/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar is an offline, deterministic pre-token DeFi launch valuation and farming playbook terminal built on Node.js 22.

## Methodology

- **Universe & Filtering**: Reads `/input/snapshot.json`, preserves 100% of the 40-protocol watchlist (`Watchlist Core`) while surfacing 158 additional pre-token protocols (`Off-Watchlist Large ($50M+)` and `Early Radar (<$50M)`), and cleanly separates live-token protocols and wrapped/staked/bridged/CEX derivatives.
- **Empirical Peer-Calibrated Valuation Model**: Computes Bayesian-shrunk sector MCap/TVL medians directly from tokenized peers in the snapshot, combined with concave TVL scale elasticity ($\alpha = 0.85$ anchored at \$100M TVL), winsorized 7-day TVL momentum, Lindy operating maturity, multi-chain breadth, and an analytical 80% log-normal valuation interval ($\pm 1.28155\,\sigma$).
- **Actionable Farming Playbooks**: Generates protocol-specific 5-step farming checklists with concrete capital ranges, gas/fee budgets, holding durations, and anti-sybil discipline tailored to category and chain class.
- **Offline Interactive Terminal**: Zero external network calls; supports search, tier/category/chain/7d-growth filters, multi-column sorting, a slide-over factor decomposition & playbook drawer, a valuation model calibration tab, and an excluded-protocol audit tab.

## Run it

```sh
node main.ts --input /input/snapshot.json --output /output
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=k4692gv8&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
