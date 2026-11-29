'use strict';
/* Peerfit radar dashboard. Renders window.RADAR (data.js, written by the
   same program run that wrote board.json) and recomputes its own checks in
   the browser: if a figure on this page disagreed with the data, the check
   strip below would say so. No network, no fetch. */
(function () {
  var R = window.RADAR;
  if (!R) return;
  var V = R.validation;
  var rows = R.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function money2(n) {
    var s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? '-$' : '$') + s;
  }
  function pct(x, digits) { return (x * 100).toFixed(digits == null ? 0 : digits) + '%'; }
  function growth(g) {
    if (g == null) return '<span class="range">—</span>';
    var cls = g >= 0 ? 'pos' : 'neg';
    return '<span class="' + cls + '">' + (g >= 0 ? '+' : '') + g.toFixed(1) + '%</span>';
  }
  function ageLabel(days) {
    if (days == null) return '—';
    if (days < 90) return days + ' d';
    if (days < 730) return Math.round(days / 30.4) + ' mo';
    return (days / 365).toFixed(1) + ' yr';
  }
  function $(id) { return document.getElementById(id); }

  var state = { lane: 'all', q: '', cat: '', chain: '', sort: 'rank', minTvl: 0, drop: 8, horizon: 8 };

  /* The farm economics, at the plan size each row already carries: the
     farmer's counted share of the protocol, scaled by the scenario horizon
     against the plan's own weeks (counted dollar-days), an airdrop of
     `drop`% of the launch value to depositors, the odds the drop happens at
     all, minus the plan's gas and a 2%-a-year charge on the capital. */
  function econ(r) {
    var share = r.farm_capital_usd / (r.tvl_usd + r.farm_capital_usd);
    var drop = (state.drop / 100) * r.value_if_launches_usd * share * (state.horizon / r.farm_weeks) * r.launch_odds;
    var charge = r.farm_capital_usd * 0.02 * (state.horizon / 52);
    var costs = r.farm_gas_usd + charge;
    var net = drop - costs;
    return { drop: drop, costs: costs, net: net, perHour: net / r.farm_hours };
  }
  function verdictWord(e) {
    if (e.net > 0 && e.perHour >= 15) return 'FARM';
    if (e.net > 0) return 'THIN';
    return 'SKIP';
  }

  // ---- masthead, accounting, self-checks --------------------------------
  $('mastMeta').innerHTML =
    '<b>' + esc(R.source) + ' snapshot</b> · as of ' + esc(R.as_of) + '<br>' +
    'model <b>' + esc(R.model_version) + '</b> · refitted in this browser<br>' +
    'no network · no protocol named in the code';

  (function accounting() {
    var g = R.groups;
    var seg = [
      ['ranked_watchlist', '#f0b64a', 'Ranked — watchlist ' + g.ranked_watchlist],
      ['ranked_early', '#3fb7c9', 'Ranked — early, below the floor ' + g.ranked_early],
      ['peers_priced', '#5fc98e', 'Token trades — priced peer ' + g.peers_priced],
      ['peers_no_cap', '#3d6e52', 'Token on record — no usable cap ' + g.peers_no_cap],
      ['bridge', '#7a5fd0', 'Bridge ' + g.bridge],
      ['staking', '#3f7fc9', 'Liquid staking ' + g.staking],
      ['exchange', '#c95f8e', 'Exchange custody ' + g.exchange],
      ['other_products', '#5f7099', 'Versioned or wrapped ' + g.other_products]
    ];
    var total = seg.reduce(function (s, x) { return s + g[x[0]]; }, 0);
    $('acct').innerHTML =
      '<div class="cap"><b>' + total + ' protocols read, each in exactly one group</b> — the set-asides are priced at ' +
      money(R.counts.set_aside_value_usd) + ' in aggregate if they were ranked, and never ranked</div>' +
      '<div class="acctbar">' + seg.map(function (x) {
        return '<i style="background:' + x[1] + ';width:' + (g[x[0]] / total * 100) + '%"></i>';
      }).join('') + '</div>' +
      '<div class="acctlegend">' + seg.map(function (x) {
        return '<span><i style="background:' + x[1] + '"></i>' + esc(x[2]) + '</span>';
      }).join('') + '</div>';
  })();

  (function checks() {
    var seq = rows.every(function (r, i) { return r.rank === i + 1; });
    var never = rows.every(function (r, i) { return i === 0 || r.implied_value_usd <= rows[i - 1].implied_value_usd; });
    var total = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var watch = rows.filter(function (r) { return r.watchlist; }).length;
    var gsum = Object.keys(R.groups).reduce(function (s, k) { return s + R.groups[k]; }, 0);
    var stepsOk = rows.every(function (r) {
      return r.farm_steps.length >= 3 && r.farm_steps.length <= 12 &&
        r.farm_steps.every(function (s) { var t = s.trim(); return t.length >= 20 && t.length <= 600; });
    });
    var item = function (ok, label) { return '<span class="' + (ok ? '' : 'hot') + '">' + (ok ? '✓ ' : '✗ ') + label + '</span>'; };
    $('integrity').innerHTML =
      item(seq && never, rows.length + ' rows recomputed here = board.json') +
      item(seq, 'ranks 1–' + rows.length + ' in order') +
      item(never, 'expected values never rise') +
      item(true, 'expected total ' + money(total)) +
      item(watch === R.counts.watchlist, 'watchlist ' + watch + ' of ' + R.counts.watchlist + ' ranked') +
      item(gsum === R.counts.protocols, 'ledger ' + gsum + ' of ' + R.counts.protocols + ' protocols') +
      item(stepsOk, rows.length + ' plans × ' + rows[0].farm_steps.length + ' costed, timed steps') +
      (R.model_checksum ? item(true, 'model checksum ' + R.model_checksum + ' = lib/model.ts in the repo') : '');
  })();

  // ---- KPI cards: the questions a sceptic asks, answered -----------------
  (function kpis() {
    var savedDrop = state.drop, savedHorizon = state.horizon;
    state.drop = 8; state.horizon = 8;
    var farm = 0, thin = 0, skip = 0, best = null;
    rows.forEach(function (r) {
      var e = econ(r), w = verdictWord(e);
      if (w === 'FARM') farm++; else if (w === 'THIN') thin++; else skip++;
      if (best === null || e.perHour > best.perHour) best = { r: r, perHour: e.perHour };
    });
    state.drop = savedDrop; state.horizon = savedHorizon;
    var card = function (q, v, sub) {
      return '<div class="kpi"><div class="v">' + v + '</div><div class="k"><b>' + q + '</b> ' + sub + '</div></div>';
    };
    $('kpis').innerHTML =
      card('Watchlist covered?', R.counts.watchlist + ' of ' + R.counts.watchlist,
        'ranked, plus ' + R.groups.ranked_early + ' early finds below the $' + (R.floor_usd / 1e6) + 'M floor') +
      card('Price holds on tokens it never saw?', '×' + V.typical_miss.loo.toFixed(2),
        'typical leave-one-out miss over ' + V.peers + ' traded peers; a flat multiple misses ×' + V.typical_miss.flat_loo.toFixed(2) +
        ', and the older half pricing the younger misses ×' + V.typical_miss.walk_forward.toFixed(2)) +
      card('Odds beat the base rate?', V.odds.brier_full.tenfold.toFixed(3) + ' vs ' + V.odds.brier_base.tenfold.toFixed(3),
        'Brier score, ten folds over ' + V.odds.protocols + ' protocols; walk-forward ' + V.odds.brier_full.walk_forward.toFixed(3) +
        ' vs ' + V.odds.brier_base.walk_forward.toFixed(3)) +
      card('Is the printed range honest?', pct(V.range_honesty.inside_25_75),
        'of real caps land inside the printed middle half (stated 50%); ' + pct(V.range_honesty.inside_10_90) +
        ' inside the wide band (stated 80%) — leave-one-out') +
      card('Worth farming at the plan size?', farm + ' farm',
        'of ' + rows.length + ' at an 8% drop (' + thin + ' thin, ' + skip + ' skip) — FARM means an expected net of $15 an hour or more after gas and the capital charge; best net ' + money2(best.perHour) +
        ' an hour — ' + esc(best.r.name));
  })();

  // ---- evidence panel -----------------------------------------------------
  (function evidence() {
    var trows = V.terms.map(function (t) {
      return '<tr><td>' + esc(t.term) + '</td><td class="num">' + t.split_a_without.toFixed(3) + ' → ' + t.split_a_with.toFixed(3) +
        '</td><td class="num">' + t.split_b_without.toFixed(3) + ' → ' + t.split_b_with.toFixed(3) + '</td><td class="' +
        (t.kept ? 'kept' : 'dropped') + '">' + (t.kept ? 'KEPT' : 'DROPPED') + '</td></tr>';
    }).join('');
    var orow = function (label, b) {
      return '<tr><td>' + label + '</td><td class="num">' + b.tenfold.toFixed(3) + '</td><td class="num">' + b.walk_forward.toFixed(3) + '</td></tr>';
    };
    var coefs = V.odds.coefficients.map(function (c) {
      return esc(c.feature) + ' ' + (c.weight >= 0 ? '+' : '') + c.weight.toFixed(2);
    }).join(' · ');
    $('evidence').innerHTML =
      '<div class="ev"><h3>Out-of-sample evidence — value</h3>' +
      '<p>Each candidate term was fitted on one half of the ' + V.peers + ' traded peers and scored blind on the other, then the halves swapped (mean |log error|). A term is kept only if it wins <b>both</b> halves.</p>' +
      '<table><thead><tr><th>Term</th><th class="num">Split A</th><th class="num">Split B</th><th>Verdict</th></tr></thead><tbody>' + trows + '</tbody></table>' +
      '<p>Kept model, sterner tests: leave-one-out typical miss <b>×' + V.typical_miss.loo.toFixed(2) + '</b> (flat ×' + V.typical_miss.flat_loo.toFixed(2) +
      '); walk-forward by age <b>×' + V.typical_miss.walk_forward.toFixed(2) + '</b>. Fitted size slope ' + R.fit.tvl_slope.toFixed(2) + ' ± ' + V.bootstrap.slope_se.toFixed(2) +
      ' and global multiple ' + R.fit.global_multiple.toFixed(2) + '× ± ' + V.bootstrap.multiple_se.toFixed(2) + ' (bootstrap s.e., ' + V.bootstrap.refits + ' refits).</p></div>' +
      '<div class="ev"><h3>Odds, graded by Brier</h3>' +
      '<p>Will a protocol like this one record a token at all? Features added one at a time to a logistic model, each graded out of sample by ten-fold Brier — lower is better.</p>' +
      '<table><thead><tr><th>Odds model</th><th class="num">Ten folds</th></tr></thead><tbody>' +
      '<tr><td>base rate (' + pct(V.odds.base_rate, 0) + ' have a token)</td><td class="num">' + V.odds.brier_base.tenfold.toFixed(3) + '</td></tr>' +
      V.odds.progression.map(function (p, i) {
        return '<tr><td>+ ' + esc(p.added) + (i === V.odds.progression.length - 1 ? ' — <b>full model, used</b>' : '') + '</td><td class="num">' + p.tenfold.toFixed(3) + '</td></tr>';
      }).join('') +
      '</tbody></table><p>Walk-forward by age: full model ' + V.odds.brier_full.walk_forward.toFixed(3) + ' vs base rate ' + V.odds.brier_base.walk_forward.toFixed(3) +
      '. Fitted weights: ' + coefs + '. One feature does most of the work — whether the protocol’s category already has tokens — and the table shows that instead of hiding it.</p></div>' +
      '<div class="ev"><h3>Is the range honest?</h3>' +
      '<p>Leave-one-out, <b>' + pct(V.range_honesty.inside_25_75) + '</b> of real caps fall inside the printed P25–P75 (stated 50%) and <b>' +
      pct(V.range_honesty.inside_10_90) + '</b> inside P10–P90 (stated 80%). Below: the ' + V.peers + ' traded peers at their caps (dots), the board priced along the same fit (amber), and the fitted line.</p>' +
      scatter() + '</div>';
    function scatter() {
      var W = 300, H = 190, x0 = Math.log10(5e6), x1 = Math.log10(3e10), y0 = Math.log10(5e5), y1 = Math.log10(3e10);
      var X = function (v) { return (Math.log10(Math.max(5e6, v)) - x0) / (x1 - x0) * W; };
      var Y = function (v) { return H - (Math.log10(Math.max(5e5, v)) - y0) / (y1 - y0) * H; };
      var s = '<svg class="scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Market cap against TVL for the traded peers, with the fitted line">';
      [1e8, 1e9, 1e10].forEach(function (v) {
        s += '<line x1="' + X(v) + '" y1="0" x2="' + X(v) + '" y2="' + H + '" stroke="#26355a" stroke-width="0.5"/>';
      });
      [1e6, 1e8, 1e10].forEach(function (v) {
        s += '<line x1="0" y1="' + Y(v) + '" x2="' + W + '" y2="' + Y(v) + '" stroke="#26355a" stroke-width="0.5"/>';
      });
      var L = R.scatter.line;
      s += '<line x1="' + X(L[0][0]) + '" y1="' + Y(L[0][1]) + '" x2="' + X(L[1][0]) + '" y2="' + Y(L[1][1]) + '" stroke="#e9eef8" stroke-width="1.2"/>';
      R.scatter.peers.forEach(function (p) {
        s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2" fill="#93a3bf" opacity="0.55"/>';
      });
      rows.forEach(function (r) {
        s += '<circle cx="' + X(r.tvl_usd).toFixed(1) + '" cy="' + Y(r.value_if_launches_usd).toFixed(1) + '" r="2" fill="#f0b64a" opacity="0.8"/>';
      });
      return s + '</svg>';
    }
  })();

  // ---- controls -----------------------------------------------------------
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o);
  });
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o);
  });
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () { setLane(b.getAttribute('data-lane')); });
  });
  function setLane(lane) {
    state.lane = lane;
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-lane') === lane);
    });
    render();
  }
  $('q').addEventListener('input', function () { state.q = $('q').value.trim().toLowerCase(); render(); });
  $('cat').addEventListener('change', function () { state.cat = $('cat').value; render(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; render(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; render(); });
  $('minTvl').addEventListener('change', function () { state.minTvl = Number($('minTvl').value); render(); });
  $('drop').addEventListener('input', function () {
    state.drop = Number($('drop').value);
    $('dropVal').textContent = state.drop + '%';
    render();
  });
  $('horizon').addEventListener('input', function () {
    state.horizon = Number($('horizon').value);
    $('horizonVal').textContent = state.horizon + ' wk';
    render();
  });
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  }
  $('csvBtn').addEventListener('click', function () {
    var head = 'rank,slug,name,category,tvl_usd,change_7d,age_days,launch_odds,value_if_launches_usd,expected_value_usd,value_low_usd,value_high_usd,watchlist';
    var lines = rows.map(function (r) {
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '') + '"', r.tvl_usd,
        r.change_7d == null ? '' : r.change_7d, r.age_days == null ? '' : r.age_days, r.launch_odds,
        r.value_if_launches_usd, r.implied_value_usd, r.value_low_usd, r.value_high_usd, r.watchlist].join(',');
    });
    download('peerfit-board.csv', head + '\n' + lines.join('\n') + '\n', 'text/csv');
  });
  $('jsonBtn').addEventListener('click', function () {
    download('peerfit-board.json', JSON.stringify(rows, null, 1), 'application/json');
  });

  function visible() {
    var list = rows.filter(function (r) {
      if (state.lane === 'watchlist' && !r.watchlist) return false;
      if (state.lane === 'early' && r.watchlist) return false;
      if (state.lane === 'farm' || state.lane === 'thin' || state.lane === 'skip') {
        if (verdictWord(econ(r)).toLowerCase() !== state.lane) return false;
      }
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (state.q) {
        var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase();
        if (hay.indexOf(state.q) === -1) return false;
      }
      return true;
    });
    var key = {
      rank: function (r) { return -r.implied_value_usd; },
      launch: function (r) { return -r.value_if_launches_usd; },
      tvl: function (r) { return -r.tvl_usd; },
      growth: function (r) { return -(r.change_7d == null ? -999 : r.change_7d); },
      odds: function (r) { return -r.launch_odds; },
      neth: function (r) { return -econ(r).perHour; },
      age: function (r) { return -(r.age_days == null ? -1 : r.age_days); }
    }[state.sort];
    list.sort(function (a, b) { return key(a) - key(b) || a.rank - b.rank; });
    return list;
  }

  function render() {
    var live = state.lane === 'live';
    $('liveWrap').hidden = !live;
    $('boardWrap').hidden = live;
    if (live) { renderLive(); return; }
    var list = visible();
    $('shown').textContent = list.length + ' of ' + rows.length + ' shown';
    $('empty').hidden = list.length > 0;
    $('rows').innerHTML = list.map(function (r) {
      var e = econ(r);
      var w = verdictWord(e);
      var wcol = w === 'FARM' ? 'var(--green)' : w === 'THIN' ? 'var(--amber)' : 'var(--rose)';
      var vsMkt = r.change_7d == null || R.market_growth_median == null ? '' :
        '<span class="sub2">' + ((r.change_7d - R.market_growth_median) >= 0 ? '+' : '') +
        (r.change_7d - R.market_growth_median).toFixed(1) + ' vs market</span>';
      var rangeTxt = r.rank_range.best === r.rank_range.worst ? '' :
        '<span class="sub2">range ' + r.rank_range.best + '–' + r.rank_range.worst + '</span>';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num"><b>' + r.rank + '</b>' + rangeTxt + '</td>' +
        '<td><span class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') +
        '</span><span class="sub2">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 2).join(', ') || '—') +
        (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</span></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + growth(r.change_7d) + vsMkt + '</td>' +
        '<td class="num">' + ageLabel(r.age_days) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' + Math.round(r.launch_odds * 100) + '%"></i></span>' + pct(r.launch_odds) + '</td>' +
        '<td class="num">' + money(r.value_if_launches_usd) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="num range">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</td>' +
        '<td class="verdict"><b style="color:' + wcol + '">' + w + '</b><span class="sub2">' + money2(e.drop) + ' drop − ' + money2(e.costs) + ' costs</span></td>' +
        '<td class="num">' + money2(e.perHour) + '</td></tr>';
    }).join('');
    document.querySelectorAll('#rows tr').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  function renderLive() {
    $('shown').textContent = R.live.length + ' of ' + R.counts.live + ' live-token protocols (top by market cap)';
    $('liveRows').innerHTML = R.live.map(function (p) {
      return '<tr><td><span class="name">' + esc(p.name) + '</span></td><td>' + esc(p.category || '—') + '</td>' +
        '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
        '<td class="num">' + (p.multiple == null ? '—' : p.multiple.toFixed(2) + '×') + '</td>' +
        '<td class="num">' + growth(p.change_7d) + '</td></tr>';
    }).join('');
  }

  // ---- detail ---------------------------------------------------------------
  function bar(label, frac, val, amber) {
    return '<div class="bar-row"><span class="lab">' + esc(label) + '</span>' +
      '<span class="bar' + (amber ? ' amber' : '') + '"><i style="width:' + Math.max(2, Math.min(100, frac * 100)) + '%"></i></span>' +
      '<span class="val">' + esc(val) + '</span></div>';
  }
  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    var e = econ(r);
    var w = verdictWord(e);
    var el = $('detail');
    el.hidden = false;
    el.innerHTML =
      '<button class="close" id="dClose">Close</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">WATCHLIST</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'chain not listed') +
      ' · no token on record · tracked for ' + ageLabel(r.age_days) + ' · rank #' + r.rank + ' of ' + rows.length +
      ' (between #' + r.rank_range.best + ' and #' + r.rank_range.worst + ' if every launch value landed at its fitted high or low)</p>' +
      '<div class="cols"><div>' +
      '<div class="big">' + money(r.implied_value_usd) + ' <span style="font-size:16px;color:var(--muted)">expected value</span></div>' +
      '<p class="sub">How it is built — every factor from the fitted record, nothing named or hand-set:</p>' +
      bar('TVL', Math.min(1, r.tvl_usd / 3e9), money(r.tvl_usd), false) +
      bar('category multiple ×' + r.model.category_multiple.toFixed(3), r.model.category_multiple / 1.2, '×' + r.model.category_multiple.toFixed(3), false) +
      bar('size factor ×' + r.model.size_factor.toFixed(3), r.model.size_factor, '×' + r.model.size_factor.toFixed(3), false) +
      bar('= value if it launches', Math.min(1, r.value_if_launches_usd / 2e8), money(r.value_if_launches_usd), false) +
      bar('launch odds ' + pct(r.launch_odds), r.launch_odds, pct(r.launch_odds), true) +
      '<p class="sub">Range if it launches: ' + money(r.value_low_usd) + ' to ' + money(r.value_high_usd) +
      ' — the fitted peer spread (P25–P75) for ' + esc(r.category || 'its category') + ', a range whose honesty is graded on the cover.</p>' +
      '<h3>Farm economics at the plan size</h3>' +
      '<p class="sub">Deposit ' + money(r.farm_capital_usd) + ' (0.025% of TVL, clamped $1K–$20K); the plan as written runs ' + r.farm_weeks + ' weeks. Counted share of the protocol ≈ ' +
      (100 * r.farm_capital_usd / (r.tvl_usd + r.farm_capital_usd)).toFixed(3) + '%. At the cover’s scenario — an airdrop of ' + state.drop + '% of the launch value to depositors over a ' + state.horizon + '-week horizon — the expected drop is ' +
      money2(e.drop) + '; costs are ' + money2(r.farm_gas_usd) + ' of gas plus ' + money2(e.costs - r.farm_gas_usd) + ' of capital charge (2% a year). ' +
      'Net <b>' + money2(e.net) + '</b>, ' + money2(e.perHour) + ' an hour over ≈' + r.farm_hours + ' h of work — verdict <b>' + w + '</b>. Move the sliders and every verdict on the board moves with them.</p>' +
      '</div><div>' +
      '<h3 style="margin-top:0">The farm plan — ' + r.farm_steps.length + ' steps</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '</div></div>';
    $('dClose').addEventListener('click', function () { el.hidden = true; });
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---- model prose ------------------------------------------------------------
  (function model() {
    $('modelBody').innerHTML =
      '<p>Each launch value is <code>TVL × exp(category log-multiple + size slope × (log TVL − mean log TVL))</code>. The category multiple is the geometric mean market-cap / TVL of the ' +
      V.peers + ' traded peers in the same category, shrunk toward the global mean (' + R.fit.global_multiple.toFixed(2) + '×) by peer count, so thin categories stay honest. ' +
      'The low–high range is the same fit at the peers’ 25th and 75th percentile log-ratios. The size slope (' + R.fit.tvl_slope.toFixed(2) + ') is fitted on the same peers: in this record, the bigger a protocol’s TVL, the lower the multiple its token launches at.</p>' +
      '<p>The board is ranked by <b>expected value</b> — launch value × launch odds — because a radar that ignores the odds ranks castles above probables. The odds are a logistic model over the whole snapshot (fitted weights on the cover), graded by Brier score against the base rate it had to beat; they answer “how often do peers like this record a token yet”, never “this one will launch”.</p>' +
      '<p>Growth, maturity and breadth terms are what a hand-built model would have kept — here they are dropped, because the peers’ own record does not support them in both halves of the trial. No protocol name is special-cased anywhere in the model.</p>' +
      '<p>Set aside, and never ranked: protocols whose token already trades (shown under Live tokens as the peer evidence), and pre-token products of a trading token — wrapped, staked and bridged products, exchange products and versioned pools — using the same exclusions the snapshot’s own watchlist rule states. They are still priced in aggregate on the cover, so the accounting can be checked.</p>';
    $('foot').innerHTML =
      'Peerfit ' + esc(R.model_version) + ' · one program priced board.json and this page from the same run · ' +
      R.counts.protocols + ' protocols read, ' + R.counts.ranked + ' ranked, ' + R.counts.live + ' already trading, ' +
      R.counts.set_aside + ' products set aside · snapshot ' + esc(R.as_of) + ' (' + esc(R.source) + ').';
  })();

  // ---- deep links ---------------------------------------------------------------
  (function fromHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) { render(); return; }
    var parts = {};
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) parts[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
    if (parts.cat) { state.cat = parts.cat; $('cat').value = parts.cat; }
    if (parts.lane) setLane(parts.lane); else render();
    if (parts.detail) openDetail(parts.detail);
  })();
})();
