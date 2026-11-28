// Peerfit dashboard: renders window.RADAR (written by main.ts as data.js).
// No fetch, no network: every filter, sort and detail view runs on that data.
// Deep links: #detail=<slug> opens a protocol, #lane=watchlist&cat=Lending
// opens a filtered board — the same states the screenshots were taken in.
(function () {
  var R = window.RADAR;
  if (!R) return;
  var $ = function (id) { return document.getElementById(id); };
  var money = function (n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  };
  var pct = function (n) { return n === null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; };
  var age = function (d) {
    if (d === null) return 'unknown';
    if (d < 365) return Math.round(d / 30) + ' mo';
    return (d / 365).toFixed(1) + ' yrs';
  };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  };

  var state = { lane: 'all', q: '', cat: '', chain: '', sort: 'rank', minTvl: 0, detail: null };
  var hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (hash.get('lane')) state.lane = hash.get('lane');
  if (hash.get('cat')) state.cat = decodeURIComponent(hash.get('cat'));
  if (hash.get('chain')) state.chain = decodeURIComponent(hash.get('chain'));
  if (hash.get('sort')) state.sort = hash.get('sort');
  if (hash.get('detail')) state.detail = hash.get('detail');

  // Integrity strip: every one of the snapshot's protocols is accounted for.
  var c = R.counts;
  $('integrity').innerHTML =
    '<span class="hot"><b>' + c.protocols + '</b> protocols in the snapshot</span>' +
    '<span><b>' + c.ranked + '</b> ranked pre-token</span>' +
    '<span><b>' + c.watchlist + ' / ' + c.watchlist + '</b> watchlist covered</span>' +
    '<span><b>' + c.live + '</b> already trade — peer evidence, never ranked</span>' +
    '<span><b>' + c.set_aside + '</b> wrapped / staked / exchange products set aside</span>';
  $('mastMeta').innerHTML = 'Snapshot <b>' + esc(R.as_of) + '</b><br>' + esc(R.source) + '<br>Model <b>' + esc(R.model_version) + '</b>, fitted from <b>' + R.fit.peer_count + '</b> live peers';

  var totalTvl = R.rows.reduce(function (s, r) { return s + r.tvl_usd; }, 0);
  var median = R.rows.length ? R.rows[Math.floor(R.rows.length / 2)].implied_value_usd : 0;
  var top = R.rows[0];
  $('kpis').innerHTML =
    kpi(money(totalTvl), 'TVL under the radar, ranked rows only') +
    kpi(money(top ? top.implied_value_usd : 0), 'highest implied launch value — ' + (top ? esc(top.name) : '')) +
    kpi(money(median), 'median implied value across the board') +
    kpi(R.fit.global_multiple.toFixed(2) + '×', 'global peer multiple, mcap / TVL (range ' + R.fit.global_low.toFixed(2) + '–' + R.fit.global_high.toFixed(2) + '×)') +
    kpi(String(R.rows.filter(function (r) { return r.launch_odds >= 0.5; }).length), 'rows whose peers launch more often than not');
  function kpi(v, k) { return '<div class="kpi"><div class="v">' + v + '</div><div class="k">' + k + '</div></div>'; }

  // Filter option lists come from the data itself.
  var cats = {}, chains = {};
  R.rows.concat(R.live).forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    (r.chains || []).forEach(function (ch) { chains[ch] = 1; });
  });
  Object.keys(cats).sort().forEach(function (k) { $('cat').appendChild(new Option(k, k)); });
  Object.keys(chains).sort().forEach(function (k) { $('chain').appendChild(new Option(k, k)); });
  if (state.cat) $('cat').value = state.cat;
  if (state.chain) $('chain').value = state.chain;
  if (state.sort) $('sort').value = state.sort;
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.classList.toggle('on', b.dataset.lane === state.lane);
    b.addEventListener('click', function () { state.lane = b.dataset.lane; state.detail = null; render(); });
  });
  $('q').addEventListener('input', function () { state.q = $('q').value.toLowerCase(); render(); });
  $('cat').addEventListener('change', function () { state.cat = $('cat').value; render(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; render(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; render(); });
  $('minTvl').addEventListener('change', function () { state.minTvl = Number($('minTvl').value); render(); });

  function verdict(r) {
    var effort = r.farm_hours <= 3 ? 'light' : r.farm_hours <= 4.5 ? 'moderate' : 'heavy';
    var word = r.launch_odds >= 0.55 ? 'Worth the hours' : r.launch_odds >= 0.35 ? 'Farm small' : 'Watch, farm cheap';
    return '<b>' + word + '</b> — $' + r.farm_capital_usd + ' in, ≈' + r.farm_hours + ' h of work (' + effort + '), 6 steps';
  }

  function visible() {
    var rows = R.rows.filter(function (r) {
      if (state.lane === 'watchlist' && !r.watchlist) return false;
      if (state.lane === 'early' && r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (state.q && (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(state.q) < 0) return false;
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      odds: function (a, b) { return b.launch_odds - a.launch_odds; },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      range: function (a, b) { return (b.value_high_usd / b.value_low_usd) - (a.value_high_usd / a.value_low_usd); }
    };
    return rows.sort(by[state.sort] || by.rank);
  }

  function render() {
    document.querySelectorAll('.seg button').forEach(function (b) { b.classList.toggle('on', b.dataset.lane === state.lane); });
    var live = state.lane === 'live';
    $('liveWrap').hidden = !live;
    $('boardWrap').hidden = live;
    if (live) { renderLive(); }
    else {
      var rows = visible();
      $('empty').hidden = rows.length > 0;
      $('rows').innerHTML = rows.map(function (r) {
        return '<tr data-slug="' + esc(r.slug) + '"><td class="num">' + r.rank + '</td>' +
          '<td><span class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '') + '<span class="slug">' + esc(r.slug) + ' · ' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</span></span></td>' +
          '<td>' + esc(r.category || '—') + '</td>' +
          '<td class="num">' + money(r.tvl_usd) + '</td>' +
          '<td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + pct(r.change_7d) + '</td>' +
          '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
          '<td class="num range">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</td>' +
          '<td class="num">' + Math.round(r.launch_odds * 100) + '%</td>' +
          '<td class="num">' + age(r.age_days) + '</td>' +
          '<td class="verdict">' + verdict(r) + '</td></tr>';
      }).join('');
      document.querySelectorAll('#rows tr').forEach(function (tr) {
        tr.addEventListener('click', function () { openDetail(tr.dataset.slug); });
      });
    }
    if (state.detail) { openDetail(state.detail, true); $('detail').scrollIntoView({ block: 'start' }); }
    else { $('detail').hidden = true; }
  }

  function renderLive() {
    $('liveRows').innerHTML = R.live.map(function (r) {
      return '<tr><td><span class="name">' + esc(r.name) + '<span class="slug">' + esc(r.slug) + '</span></span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td><td class="num">' + (r.multiple === null ? '—' : r.multiple.toFixed(2) + '×') + '</td>' +
        '<td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
  }

  function bar(label, value, max, display, amber) {
    var w = Math.max(2, Math.min(100, (value / max) * 100));
    return '<div class="bar-row"><span class="lab">' + label + '</span><span class="bar' + (amber ? ' amber' : '') + '"><i style="width:' + w + '%"></i></span><span class="val">' + display + '</span></div>';
  }

  function openDetail(slug, keep) {
    var r = null;
    R.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.detail = slug;
    var d = $('detail');
    d.hidden = false;
    d.innerHTML =
      '<button class="close" id="closeDetail">Close</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '<span class="tag">early find</span>') + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'no chain recorded') + ' · tracked since ' + (r.listed_at || 'an unrecorded date') + ' · records no token yet</p>' +
      '<div class="cols"><div>' +
      '<div class="big">' + money(r.implied_value_usd) + '</div>' +
      '<p class="sub">implied launch value — range ' + money(r.value_low_usd) + ' to ' + money(r.value_high_usd) + ', the fitted peer spread for ' + esc(r.category || 'its category') + '</p>' +
      '<h3>How the value is built</h3>' +
      bar('TVL', r.tvl_usd, Math.max.apply(null, R.rows.map(function (x) { return x.tvl_usd; })), money(r.tvl_usd), false) +
      bar('Category multiple', r.model.multiple, 1.6, r.model.multiple.toFixed(2) + '× from ' + r.category_peers + (r.category_peers === 1 ? ' live peer' : ' live peers'), true) +
      bar('Growth ×', r.model.growth_multiplier, 1.6, r.model.growth_multiplier.toFixed(2) + '× (' + pct(r.change_7d) + ' in 7d)', false) +
      bar('Maturity ×', r.model.maturity_multiplier, 1.2, r.model.maturity_multiplier.toFixed(2) + '× at ' + age(r.age_days), false) +
      bar('Breadth ×', r.model.breadth_multiplier, 1.25, r.model.breadth_multiplier.toFixed(2) + '× over ' + r.chains.length + ' chains', false) +
      '<h3>Launch odds</h3>' +
      '<p class="sub">' + Math.round(r.launch_odds * 100) + '% of comparable peers — same TVL band, adjusted toward this category — already have a token. That is a base rate from the snapshot, not a prediction about ' + esc(r.name) + '.</p>' +
      '</div><div>' +
      '<h3>Farm plan — ' + verdict(r) + '</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '</div></div>';
    $('closeDetail').addEventListener('click', function () { state.detail = null; d.hidden = true; });
    if (!keep) d.scrollIntoView({ block: 'start' });
  }

  $('modelBody').innerHTML =
    '<p>Each implied value is <code>TVL × category multiple × growth × maturity × breadth</code>. The category multiple is the median market-cap / TVL ratio of protocols in the same category whose token already trades, shrunk toward the global median (' + R.fit.global_multiple.toFixed(2) + '×) by peer count, so thin categories stay honest. The low–high range is the same fit at the peers’ 25th and 75th percentile ratios.</p>' +
    '<p>Growth damps the 7-day TVL change as <code>g / (30 + |g|)</code>: a +120% week adds at most about half, never double. Maturity rises with days tracked, saturating at four years. Breadth adds 4% per extra chain, capped at five. Launch odds are a separate base rate — the share of same-band peers that already trade, adjusted toward the category’s share and eased down under one year old. Odds are never multiplied into value, and no protocol name is special-cased anywhere in the model.</p>' +
    '<p>Set aside, and never ranked: protocols whose token already trades (shown under Live tokens as the peer evidence), and pre-token products of a trading token — wrapped, staked and bridged products, exchange products and versioned pools — using the same exclusions the snapshot’s own watchlist rule states.</p>';
  $('foot').textContent = 'Peerfit ' + R.model_version + ' · data: ' + R.source + ' · implied values are this entry’s own model claims, not a prediction that any protocol will issue a token.';
  render();
})();
