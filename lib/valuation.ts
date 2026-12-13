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
  watchlist: string[];
  protocols: SnapshotProtocol[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  low_value_usd: number;
  high_value_usd: number;
  efficiency_ratio: number;
  uncertainty_sigma: number;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number;
  on_watchlist: boolean;
  tier: 'Watchlist Core' | 'Off-Watchlist Large ($50M+)' | 'Early Radar (<$50M)';
  sector_multiple: number;
  factors: {
    momentum_mult: number;
    maturity_mult: number;
    chain_mult: number;
    scale_elasticity: number;
  };
  farm_steps: string[];
}

export interface ExcludedItem {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number | null;
  symbol: string | null;
  reason: string;
}

export interface RadarPayload {
  as_of: string;
  source: string;
  floor_usd: number;
  model_summary: {
    formula: string;
    alpha: number;
    pivot_tvl_usd: number;
    sector_multiples: Record<string, { empirical: number | null; prior: number; blended: number; peer_count: number }>;
  };
  counts: {
    total_snapshot: number;
    watchlist: number;
    board_rows: number;
    early_below_floor: number;
    live_token_excluded: number;
    derivative_excluded: number;
  };
  rows: BoardRow[];
  excluded_sample: ExcludedItem[];
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

const SECTOR_PRIORS: Record<string, number> = {
  Dexs: 1.45,
  Derivatives: 1.55,
  Launchpad: 1.5,
  'Prediction Market': 1.4,
  'Collateral Markets': 1.15,
  Options: 1.05,
  Payments: 1.0,
  'Staking Pool': 0.9,
  'Risk Curators': 0.62,
  'Onchain Capital Allocator': 0.68,
  Lending: 0.72,
  Yield: 0.68,
  'Yield Aggregator': 0.65,
  CDP: 0.65,
  'Basis Trading': 0.75,
  RWA: 0.45,
};

const DEFAULT_PRIOR = 0.72;
const PIVOT_TVL_USD = 100_000_000;
const SCALE_ALPHA = 0.85;
const Z_80 = 1.28155;

function clip(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function daysBetweenUtc(startIso: string | null, asOfIso: string): number {
  if (!startIso) return 180;
  const startMs = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const endMs = Date.parse(`${asOfIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 180;
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000));
}

function isDerivativeOrWrapped(p: SnapshotProtocol): string | null {
  const cat = p.category ?? 'Other';
  if (EXCLUDED_CATEGORIES.has(cat)) return `Excluded category (${cat})`;
  const lowerName = p.name.toLowerCase();
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'Wrapped or staked receipt product';
  if (EXCHANGE_PREFIXES.some((ex) => lowerName.startsWith(ex))) return 'Centralized exchange product';
  if (/\s+v\d+(\.\d+)?$/i.test(p.name) || /\s+\d+\.\d+$/i.test(p.name)) return 'Versioned derivative of existing protocol';
  return null;
}

function formatCompactUsd(usd: number): string {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  return `$${Math.round(usd).toLocaleString('en-US')}`;
}

function buildFarmSteps(p: SnapshotProtocol, ageDays: number, onWatchlist: boolean): string[] {
  const cat = p.category ?? 'DeFi';
  const primaryChain = p.chains[0] ?? 'Ethereum';
  const secondaryChain = p.chains[1] ?? null;
  const isL2 = ['Arbitrum', 'Base', 'Optimism', 'Solana', 'Sonic', 'Sui', 'Hyperliquid', 'Berachain', 'Scroll', 'Linea'].includes(primaryChain);
  const gasNote = isL2 ? '$1-$5 gas on ' + primaryChain : '$15-$40 Ethereum mainnet gas (batch during low-gwei weekends)';
  const minCapital = p.tvl_usd >= 250_000_000 ? '$500-$2,500' : '$150-$750';
  const chainHint = secondaryChain ? `${primaryChain} and ${secondaryChain}` : primaryChain;

  const steps: string[] = [];

  if (cat === 'Risk Curators' || cat === 'Onchain Capital Allocator') {
    steps.push(
      `Deposit ${minCapital} of USDC or WETH into ${p.name}'s flagship curated vault on ${primaryChain} (${gasNote}; takes 10 minutes) to establish an on-chain depositor balance.`,
    );
    steps.push(
      `Hold the vault share token continuously for 60-90 days across at least two epoch snapshots; avoid withdrawing within 14 days to prevent sybil/mercenary filters.`,
    );
    steps.push(
      `Split liquidity across 2 vaults on ${chainHint} if gas permits so your wallet accrues multi-market curator points rather than single-pool dust.`,
    );
    steps.push(
      `Track vault utilization and curator fee changes weekly (5 minutes/week); if ${p.name} routes through underlying money markets, verify you retain receipt tokens in your own wallet.`,
    );
    steps.push(
      `Maintain at least 1 monthly rebalance or claim transaction ($2-$15 total gas over 3 months) so the address stays active through TGE eligibility snapshots.`,
    );
  } else if (cat === 'Dexs' || cat === 'Derivatives' || cat === 'Options' || cat === 'Prediction Market') {
    steps.push(
      `Fund a dedicated wallet on ${primaryChain} with ${minCapital} USDC and execute 3-5 genuine swaps or positions on ${p.name} (${gasNote}; 15 minutes) to register first-time trader history.`,
    );
    steps.push(
      `Provide concentrated or pool liquidity ($200-$1,000) in a major pair on ${chainHint} and keep it active for 45-90 days to qualify for LP-weighted token allocations.`,
    );
    steps.push(
      `Generate organic weekly trading volume ($500-$2,000/week over 6-8 weeks, ~$10-$30 cumulative trading fees) using limit and market orders across distinct trading days.`,
    );
    steps.push(
      `Avoid wash-trading identical round-trip sizes back-to-back; hold positions at least 24 hours between opens and closes to clear anti-sybil heuristics.`,
    );
    steps.push(
      `Claim any weekly fee rebates or points badges on ${primaryChain} before epoch cutoffs (5 minutes/week) and keep TVL-backed LP receipts unsplit until launch announcements.`,
    );
  } else if (cat === 'Lending' || cat === 'CDP' || cat === 'Collateral Markets' || cat === 'Basis Trading') {
    steps.push(
      `Supply ${minCapital} of blue-chip collateral (ETH, wstETH, or USDC) into ${p.name} on ${primaryChain} (${gasNote}; 10 minutes) to register as a core liquidity supplier.`,
    );
    steps.push(
      `Optionally borrow a conservative 25%-35% LTV position for 30-60 days (cost: ~2%-5% net borrow spread) since lending protocols frequently weight active borrowers 2x over passive suppliers.`,
    );
    steps.push(
      `Maintain a health factor strictly above 1.8 and review collateral ratios twice weekly (5 minutes) so volatility spikes never trigger liquidation penalties.`,
    );
    steps.push(
      `Interact across ${chainHint} by performing at least 1 partial repay or collateral top-up every 2-3 weeks to demonstrate durable multi-month protocol retention.`,
    );
    steps.push(
      `Verify ${p.name}'s ${formatCompactUsd(p.tvl_usd)} TVL pools for boosted points multipliers before committing size; prioritize audited core markets over experimental isolated pools.`,
    );
  } else if (cat === 'RWA') {
    steps.push(
      `Check ${p.name}'s onboarding requirements on ${primaryChain} (allow 15-30 minutes if allowlisting/KYC is required; ${gasNote}) and mint or acquire ${minCapital} of its primary yield-bearing RWA token.`,
    );
    steps.push(
      `Hold the RWA asset in a self-custody wallet for 60-120 days to capture steady underlying yield (~4%-6% APY) while accumulating pre-token loyalty duration.`,
    );
    steps.push(
      `Where composable on ${chainHint}, deploy 50% of the RWA token into an integrated LP or collateral market to stack ecosystem points without sacrificing principal stability.`,
    );
    steps.push(
      `Document minting/redemption windows and minimum lot sizes upfront (5 minutes) so capital is not unexpectedly locked during market stress or TGE claims.`,
    );
    steps.push(
      `Perform at least 3 distinct on-chain interactions over 2 months (mint, transfer/LP deposit, yield claim) to satisfy activity-count filters alongside balance duration.`,
    );
  } else {
    steps.push(
      `Bridge or fund ${minCapital} onto ${primaryChain} (${gasNote}; 10 minutes) and deposit into ${p.name}'s primary ${cat} strategy to establish an early-epoch wallet footprint.`,
    );
    steps.push(
      `Keep capital deployed across at least 45-90 continuous days (${ageDays} days tracked so far with no recorded token) so time-weighted balance multipliers compound.`,
    );
    steps.push(
      `Use at least two distinct features or pools on ${chainHint} (cost: ~$5-$25 total gas/fees) to outperform single-transaction sybil clusters.`,
    );
    steps.push(
      `Check weekly TVL momentum and pool caps for 5 minutes every Sunday; rotate out immediately if smart-contract audits change or TVL drops >40% in a week.`,
    );
    steps.push(
      `${onWatchlist ? 'High-TVL watchlist target: expect heavier farmer dilution, so prioritize sustained duration (>60 days) over short burst volume.' : 'Sub-$50M early radar target: smaller competition means even modest $200-$500 sticky deposits can earn meaningful share.'}`,
    );
  }

  return steps.map((s) => {
    const clean = s.trim();
    if (clean.length <= 580) return clean;
    return `${clean.slice(0, 577)}...`;
  });
}

export function buildTokenRadar(snapshot: Snapshot): { board: BoardRow[]; payload: RadarPayload } {
  const watchlistSet = new Set(snapshot.watchlist);

  // 1. Calibrate empirical sector MCap/TVL medians strictly from tokenized peers in this snapshot
  const peerRatiosBySector = new Map<string, number[]>();
  const allPeerRatios: number[] = [];
  for (const p of snapshot.protocols) {
    const hasToken = p.gecko_id !== null || p.symbol !== null;
    if (hasToken && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 5_000_000) {
      const ratio = clip(p.mcap_usd / p.tvl_usd, 0.08, 6.0);
      const cat = p.category ?? 'Other';
      const arr = peerRatiosBySector.get(cat) ?? [];
      arr.push(ratio);
      peerRatiosBySector.set(cat, arr);
      allPeerRatios.push(ratio);
    }
  }
  const globalMedian = median(allPeerRatios) ?? DEFAULT_PRIOR;

  const sectorMultiples: Record<string, { empirical: number | null; prior: number; blended: number; peer_count: number }> = {};
  const allCategories = new Set<string>(snapshot.protocols.map((p) => p.category ?? 'Other'));
  for (const cat of [...allCategories].sort()) {
    const peers = peerRatiosBySector.get(cat) ?? [];
    const emp = median(peers);
    const prior = Object.hasOwn(SECTOR_PRIORS, cat) ? SECTOR_PRIORS[cat]! : globalMedian;
    // Bayesian shrinkage: weight empirical peer median smoothly by n / (n + 5)
    const weight = peers.length / (peers.length + 5);
    const blended = emp !== null ? weight * emp + (1 - weight) * prior : prior;
    sectorMultiples[cat] = {
      empirical: emp !== null ? Number(emp.toFixed(3)) : null,
      prior: Number(prior.toFixed(3)),
      blended: Number(blended.toFixed(3)),
      peer_count: peers.length,
    };
  }

  // 2. Partition snapshot protocols cleanly: Pre-token Board vs Excluded (Live Token / Derivatives)
  const kept: SnapshotProtocol[] = [];
  const excluded: ExcludedItem[] = [];
  let liveTokenCount = 0;
  let derivativeCount = 0;

  for (const p of snapshot.protocols) {
    const onWatchlist = watchlistSet.has(p.slug);
    const hasToken = p.gecko_id !== null || p.symbol !== null;
    if (onWatchlist) {
      kept.push(p);
      continue;
    }
    if (hasToken) {
      liveTokenCount += 1;
      excluded.push({
        slug: p.slug,
        name: p.name,
        category: p.category ?? 'Other',
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        symbol: p.symbol,
        reason: `Live token recorded (${p.symbol ?? p.gecko_id})`,
      });
      continue;
    }
    const derivReason = isDerivativeOrWrapped(p);
    if (derivReason !== null) {
      derivativeCount += 1;
      excluded.push({
        slug: p.slug,
        name: p.name,
        category: p.category ?? 'Other',
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        symbol: p.symbol,
        reason: derivReason,
      });
      continue;
    }
    kept.push(p);
  }

  // 3. Score every kept pre-token protocol with deterministic multi-factor econometric model
  const scored = kept.map((p) => {
    const cat = p.category ?? 'Other';
    const multInfo = Object.hasOwn(sectorMultiples, cat)
      ? sectorMultiples[cat]!
      : { empirical: null, prior: DEFAULT_PRIOR, blended: DEFAULT_PRIOR, peer_count: 0 };
    const bSector = multInfo.blended;

    const tvl = Math.max(1, p.tvl_usd);
    const ageDays = daysBetweenUtc(p.listed_at, snapshot.as_of);
    const ageClipped = clip(ageDays, 30, 3650);
    const gRaw = p.change_7d !== null ? p.change_7d / 100 : 0;
    const gWins = clip(gRaw, -0.5, 1.0);
    const chainCount = clip(p.chains.length || 1, 1, 20);

    // Smooth log-scale factor adjustments
    const momentumLog = 0.14 * clip(Math.sign(gWins) * Math.log1p(Math.abs(gWins) * 10), -1.2, 1.2);
    const maturityLog = 0.14 * Math.log1p(ageClipped / 365);
    const chainLog = 0.08 * Math.log(chainCount);

    // Concave TVL elasticity anchored at $100M pivot so units remain exact USD
    const baseScaleUsd = PIVOT_TVL_USD * Math.pow(tvl / PIVOT_TVL_USD, SCALE_ALPHA);
    const rawImplied = bSector * baseScaleUsd * Math.exp(momentumLog + maturityLog + chainLog);
    const impliedValueUsd = Math.max(1_000_000, Math.round(rawImplied));

    // Analytical uncertainty sigma & 80% interval
    const sigma = Number(
      (
        0.18 +
        0.12 * Math.max(0, 1 - ageClipped / 3650) +
        0.06 * (1 - chainCount / 20) +
        (p.change_7d === null ? 0.04 : 0) +
        (multInfo.peer_count < 3 ? 0.06 : 0)
      ).toFixed(3),
    );
    const lowValueUsd = Math.max(500_000, Math.round(impliedValueUsd * Math.exp(-Z_80 * sigma)));
    const highValueUsd = Math.round(impliedValueUsd * Math.exp(Z_80 * sigma));
    const efficiencyRatio = Number((impliedValueUsd / tvl).toFixed(3));
    const onWatchlist = watchlistSet.has(p.slug);
    const tier: BoardRow['tier'] = onWatchlist
      ? 'Watchlist Core'
      : tvl >= snapshot.floor_usd
      ? 'Off-Watchlist Large ($50M+)'
      : 'Early Radar (<$50M)';

    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: impliedValueUsd,
      low_value_usd: lowValueUsd,
      high_value_usd: highValueUsd,
      efficiency_ratio: efficiencyRatio,
      uncertainty_sigma: sigma,
      category: cat,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d !== null ? Number(p.change_7d.toFixed(2)) : null,
      listed_at: p.listed_at,
      age_days: ageDays,
      on_watchlist: onWatchlist,
      tier,
      sector_multiple: bSector,
      factors: {
        momentum_mult: Number(Math.exp(momentumLog).toFixed(3)),
        maturity_mult: Number(Math.exp(maturityLog).toFixed(3)),
        chain_mult: Number(Math.exp(chainLog).toFixed(3)),
        scale_elasticity: SCALE_ALPHA,
      },
      farm_steps: buildFarmSteps(p, ageDays, onWatchlist),
    };
  });

  // Sort strictly descending by implied_value_usd, tie-break by tvl_usd desc then slug asc
  scored.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  const board: BoardRow[] = scored.map((row, idx) => ({ ...row, rank: idx + 1 }));
  excluded.sort((a, b) => (b.tvl_usd !== a.tvl_usd ? b.tvl_usd - a.tvl_usd : a.slug < b.slug ? -1 : 1));

  const earlyBelowFloor = board.filter((r) => !r.on_watchlist).length;

  const payload: RadarPayload = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_summary: {
      formula: 'Implied_FDV = b_sector_blended * $100M * (TVL / $100M)^0.85 * exp(0.14*mom + 0.14*ln(1+age/365) + 0.08*ln(chains))',
      alpha: SCALE_ALPHA,
      pivot_tvl_usd: PIVOT_TVL_USD,
      sector_multiples: sectorMultiples,
    },
    counts: {
      total_snapshot: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      board_rows: board.length,
      early_below_floor: earlyBelowFloor,
      live_token_excluded: liveTokenCount,
      derivative_excluded: derivativeCount,
    },
    rows: board,
    excluded_sample: excluded.slice(0, 40),
  };

  return { board, payload };
}
