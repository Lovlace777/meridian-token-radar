(function () {
  const data = window.RADAR_DATA;
  if (!data || !Array.isArray(data.rows)) return;

  const state = {
    tab: 'radar',
    search: '',
    tier: 'all',
    category: 'all',
    chain: 'all',
    pos7dOnly: false,
    sortKey: 'implied_value_usd',
    sortDir: 'desc',
    selectedSlug: null,
  };

  function fmtUsd(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    return `$${Math.round(n).toLocaleString('en-US')}`;
  }

  function fmtPct(v) {
    if (v === null || v === undefined) return '<span style="color:#768494">n/a</span>';
    const cls = v >= 0 ? 'pos' : 'neg';
    const sign = v > 0 ? '+' : '';
    return `<span class="${cls}">${sign}${v.toFixed(1)}%</span>`;
  }

  function esc(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function initControls() {
    document.getElementById('meta-subtitle').textContent =
      `Snapshot ${data.as_of} · ${data.counts.board_rows} Pre-Token Protocols Ranked (${data.counts.watchlist} Watchlist + ${data.counts.early_below_floor} Early Radar)`;

    const cats = [...new Set(data.rows.map((r) => r.category))].sort();
    const catSel = document.getElementById('filter-category');
    cats.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      catSel.appendChild(opt);
    });

    const chains = [...new Set(data.rows.flatMap((r) => r.chains))].sort();
    const chainSel = document.getElementById('filter-chain');
    chains.forEach((ch) => {
      const opt = document.createElement('option');
      opt.value = ch;
      opt.textContent = ch;
      chainSel.appendChild(opt);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('tier')) state.tier = params.get('tier');
    if (params.get('cat')) state.category = params.get('cat');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('pos7d') === '1') state.pos7dOnly = true;
    if (params.get('slug')) state.selectedSlug = params.get('slug');
    if (params.get('tab')) state.tab = params.get('tab');

    document.getElementById('filter-tier').value = state.tier;
    catSel.value = state.category;
    chainSel.value = state.chain;
    document.getElementById('filter-pos7d').checked = state.pos7dOnly;

    document.getElementById('filter-search').addEventListener('input', (e) => {
      state.search = e.target.value.trim().toLowerCase();
      renderTable();
    });
    document.getElementById('filter-tier').addEventListener('change', (e) => {
      state.tier = e.target.value;
      renderTable();
    });
    catSel.addEventListener('change', (e) => {
      state.category = e.target.value;
      renderTable();
    });
    chainSel.addEventListener('change', (e) => {
      state.chain = e.target.value;
      renderTable();
    });
    document.getElementById('filter-pos7d').addEventListener('change', (e) => {
      state.pos7dOnly = e.target.checked;
      renderTable();
    });
    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      state.search = '';
      state.tier = 'all';
      state.category = 'all';
      state.chain = 'all';
      state.pos7dOnly = false;
      document.getElementById('filter-search').value = '';
      document.getElementById('filter-tier').value = 'all';
      catSel.value = 'all';
      chainSel.value = 'all';
      document.getElementById('filter-pos7d').checked = false;
      renderTable();
    });

    document.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
        } else {
          state.sortKey = key;
          state.sortDir = key === 'rank' || key === 'name' ? 'asc' : 'desc';
        }
        renderTable();
      });
    });

    ['radar', 'model', 'excluded'].forEach((t) => {
      document.getElementById(`tab-${t}`).addEventListener('click', () => {
        state.tab = t;
        renderTabs();
      });
    });
  }

  function renderKpis() {
    const totalTvl = data.rows.reduce((s, r) => s + r.tvl_usd, 0);
    const totalFdv = data.rows.reduce((s, r) => s + r.implied_value_usd, 0);
    const top1 = data.rows[0];
    document.getElementById('kpi-strip').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Ranked Pre-Token Board</div>
        <div class="kpi-val">${data.counts.board_rows} Protocols</div>
        <div class="kpi-sub">${data.counts.watchlist} Watchlist (100%) · ${data.counts.early_below_floor} Early Radar</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Aggregate Implied Launch FDV</div>
        <div class="kpi-val">${fmtUsd(totalFdv)}</div>
        <div class="kpi-sub">Empirical peer-calibrated (α = ${data.model_summary.alpha})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pre-Token TVL Tracked</div>
        <div class="kpi-val">${fmtUsd(totalTvl)}</div>
        <div class="kpi-sub">Avg Implied FDV/TVL: ${(totalFdv / Math.max(1, totalTvl)).toFixed(2)}x</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">#1 Ranked Launch Target</div>
        <div class="kpi-val">${esc(top1.name)}</div>
        <div class="kpi-sub">Implied ${fmtUsd(top1.implied_value_usd)} · TVL ${fmtUsd(top1.tvl_usd)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Filtered Out (Token / Deriv)</div>
        <div class="kpi-val">${data.counts.live_token_excluded + data.counts.derivative_excluded}</div>
        <div class="kpi-sub">${data.counts.live_token_excluded} Live Tokens · ${data.counts.derivative_excluded} Wrapped/CEX/Bridge</div>
      </div>`;
  }

  function getFilteredRows() {
    const rows = data.rows.filter((r) => {
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !r.chains.includes(state.chain)) return false;
      if (state.pos7dOnly && (r.change_7d === null || r.change_7d <= 0)) return false;
      if (state.search) {
        const hay = `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase();
        if (!hay.includes(state.search)) return false;
      }
      return true;
    });

    const dir = state.sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const av = a[state.sortKey];
      const bv = b[state.sortKey];
      if (typeof av === 'string') return av.localeCompare(bv) * dir;
      const na = av === null || av === undefined ? -1e15 : av;
      const nb = bv === null || bv === undefined ? -1e15 : bv;
      return (na - nb) * dir;
    });
    return rows;
  }

  function tierBadge(row) {
    const cls = row.on_watchlist ? 'badge-wl' : row.tier === 'Off-Watchlist Large ($50M+)' ? 'badge-mid' : 'badge-early';
    return `<span class="badge ${cls}">${esc(row.tier)}</span><span class="badge badge-cat">${esc(row.category)}</span>`;
  }

  function renderTable() {
    const rows = getFilteredRows();
    document.getElementById('filter-count').textContent = `Showing ${rows.length} of ${data.rows.length} pre-token protocols`;

    const tbody = document.getElementById('radar-tbody');
    tbody.innerHTML = rows
      .map((r) => {
        const chainsShort = r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ` +${r.chains.length - 3}` : '');
        const sel = r.slug === state.selectedSlug ? 'selected' : '';
        return `
          <tr class="${sel}" data-slug="${esc(r.slug)}">
            <td class="num rank-num">#${r.rank}</td>
            <td>
              <div class="proto-name">${esc(r.name)}</div>
              <div class="proto-chains">${esc(chainsShort)}</div>
            </td>
            <td>${tierBadge(r)}</td>
            <td class="num val-fdv">${fmtUsd(r.implied_value_usd)}</td>
            <td class="num val-band">${fmtUsd(r.low_value_usd)} – ${fmtUsd(r.high_value_usd)}</td>
            <td class="num">${fmtUsd(r.tvl_usd)}</td>
            <td class="num">${r.efficiency_ratio.toFixed(2)}x</td>
            <td class="num">${fmtPct(r.change_7d)}</td>
            <td class="num">${r.age_days}d</td>
          </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        state.selectedSlug = tr.dataset.slug;
        renderTable();
        renderDetail();
      });
    });

    renderDetail();
  }

  function renderDetail() {
    const drawer = document.getElementById('detail-drawer');
    if (!state.selectedSlug) {
      drawer.classList.add('hidden');
      return;
    }
    const r = data.rows.find((row) => row.slug === state.selectedSlug);
    if (!r) {
      drawer.classList.add('hidden');
      return;
    }
    drawer.classList.remove('hidden');

    const barPct = (mult) => Math.min(100, Math.max(12, Math.round((mult / 1.6) * 100)));
    const stepsHtml = r.farm_steps
      .map((s, i) => `<li class="farm-step"><span class="step-idx">${i + 1}</span><span>${esc(s)}</span></li>`)
      .join('');

    document.getElementById('detail-content').innerHTML = `
      <div class="drawer-head">
        <div>
          <div style="margin-bottom:5px">${tierBadge(r)}</div>
          <h2 class="drawer-title">#${r.rank} ${esc(r.name)}</h2>
          <div style="font-size:11.5px;color:#4e5d6c;margin-top:2px">Slug: <code>${esc(r.slug)}</code> · Chains: ${esc(r.chains.join(', '))}</div>
        </div>
        <button id="btn-close-detail" class="close-btn" type="button">✕</button>
      </div>

      <div class="metric-grid">
        <div class="metric-box"><div class="lbl">Implied Launch FDV</div><div class="val" style="color:#163a5f">${fmtUsd(r.implied_value_usd)}</div></div>
        <div class="metric-box"><div class="lbl">80% Valuation Band</div><div class="val">${fmtUsd(r.low_value_usd)} – ${fmtUsd(r.high_value_usd)}</div></div>
        <div class="metric-box"><div class="lbl">Current TVL / 7d</div><div class="val">${fmtUsd(r.tvl_usd)} (${r.change_7d === null ? 'n/a' : `${r.change_7d > 0 ? '+' : ''}${r.change_7d}%`})</div></div>
        <div class="metric-box"><div class="lbl">FDV/TVL Efficiency</div><div class="val">${r.efficiency_ratio.toFixed(2)}x · σ=${r.uncertainty_sigma}</div></div>
      </div>

      <div class="factor-section">
        <div class="section-heading">Econometric Factor Decomposition</div>
        <div class="factor-row"><span>Sector Multiple (b_s)</span><div class="factor-bar-track"><div class="factor-bar-fill" style="width:${barPct(r.sector_multiple)}%"></div></div><span class="num">${r.sector_multiple.toFixed(2)}x</span></div>
        <div class="factor-row"><span>7d TVL Momentum</span><div class="factor-bar-track"><div class="factor-bar-fill" style="width:${barPct(r.factors.momentum_mult)}%"></div></div><span class="num">${r.factors.momentum_mult.toFixed(2)}x</span></div>
        <div class="factor-row"><span>Lindy Maturity (${r.age_days}d)</span><div class="factor-bar-track"><div class="factor-bar-fill" style="width:${barPct(r.factors.maturity_mult)}%"></div></div><span class="num">${r.factors.maturity_mult.toFixed(2)}x</span></div>
        <div class="factor-row"><span>Multi-Chain Breadth</span><div class="factor-bar-track"><div class="factor-bar-fill" style="width:${barPct(r.factors.chain_mult)}%"></div></div><span class="num">${r.factors.chain_mult.toFixed(2)}x</span></div>
      </div>

      <div>
        <div class="section-heading">Actionable Farming Playbook (Cost &amp; Duration)</div>
        <ol class="farm-list">${stepsHtml}</ol>
      </div>`;

    document.getElementById('btn-close-detail').addEventListener('click', () => {
      state.selectedSlug = null;
      renderTable();
    });
  }

  function renderModelPanel() {
    const rows = Object.entries(data.model_summary.sector_multiples)
      .filter(([, v]) => v.peer_count > 0)
      .sort((a, b) => b[1].blended - a[1].blended);
    const trHtml = rows
      .map(
        ([cat, v]) => `<tr><td>${esc(cat)}</td><td class="num">${v.peer_count}</td><td class="num">${v.empirical === null ? '—' : `${v.empirical.toFixed(2)}x`}</td><td class="num">${v.prior.toFixed(2)}x</td><td class="num val-fdv">${v.blended.toFixed(2)}x</td></tr>`,
      )
      .join('');
    document.getElementById('panel-model').innerHTML = `
      <div class="model-box">
        <h2 class="drawer-title">Empirical Cross-Sectional Valuation Model</h2>
        <p style="margin-top:6px;color:#4e5d6c">Every pre-token valuation is computed deterministically from the sealed snapshot's tokenized peers using Bayesian-shrunk sector MCap/TVL medians, concave scale elasticity (α = ${data.model_summary.alpha}), winsorized 7d TVL momentum, operating maturity, and multi-chain breadth.</p>
        <div class="formula-banner">${esc(data.model_summary.formula)}</div>
        <table class="radar-table">
          <thead><tr><th>Sector</th><th class="num">Tokenized Peers</th><th class="num">Empirical Median</th><th class="num">Structural Prior</th><th class="num">Blended Multiple</th></tr></thead>
          <tbody>${trHtml}</tbody>
        </table>
      </div>`;
  }

  function renderExcludedPanel() {
    const trHtml = data.excluded_sample
      .map(
        (x) => `<tr><td><strong>${esc(x.name)}</strong></td><td>${esc(x.category)}</td><td class="num">${fmtUsd(x.tvl_usd)}</td><td class="num">${x.symbol ? esc(x.symbol) : '—'}</td><td>${esc(x.reason)}</td></tr>`,
      )
      .join('');
    document.getElementById('panel-excluded').innerHTML = `
      <div class="model-box">
        <h2 class="drawer-title">Separated Live-Token &amp; Derivative Protocols (Top 40 by TVL)</h2>
        <p style="margin:6px 0 12px;color:#4e5d6c">Protocols that already record a live token (${data.counts.live_token_excluded}) or represent wrapped, staked, bridged, or CEX receipt products (${data.counts.derivative_excluded}) are excluded from the pre-token radar.</p>
        <table class="radar-table">
          <thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Symbol</th><th>Exclusion Reason</th></tr></thead>
          <tbody>${trHtml}</tbody>
        </table>
      </div>`;
  }

  function renderTabs() {
    ['radar', 'model', 'excluded'].forEach((t) => {
      document.getElementById(`tab-${t}`).classList.toggle('active', state.tab === t);
      document.getElementById(`panel-${t}`).classList.toggle('hidden', state.tab !== t);
    });
  }

  initControls();
  renderKpis();
  renderModelPanel();
  renderExcludedPanel();
  renderTabs();
  renderTable();
})();
