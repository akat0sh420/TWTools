/*!
 * Balanceador de Armazéns • Deep Purple  v1.0.0  (script para a barra de acesso rápido do Tribal Wars)
 *
 * Linha da barra de acesso rápido (depois de alojar este ficheiro):
 *   javascript:$.getScript("https://YOUR-HOST/WHBalancerRGB.js");
 *
 *  - Equilibrar: distribui os recursos pelas tuas aldeias. Cada transporte é calculado
 *    de acordo com a capacidade dos mercadores livres da aldeia.
 *  - Esvaziar: retira recursos das aldeias acima de N pontos e envia-os para aldeias
 *    abaixo de M pontos (predefinição: 10 000 / 8 000).
 *  - Cada botão Enviar envia um transporte; Enviar tudo envia os transportes calculados, sequencialmente, após confirmação.
 *  - Lê a visão geral da Produção (computador e telemóvel). Se não conseguir
 *    ler essa página, consulta a página do mercado de cada aldeia.
 *  - Comunica apenas com o teu mundo de jogo. Não utiliza servidores externos.
 */
(function () {
  'use strict';

  if (typeof game_data === 'undefined' || !document.body) {
    try { alert('Abre primeiro uma aldeia do Tribal Wars e depois executa o script.'); } catch (e) { /* ignore */ }
    return;
  }

  var VERSION = '1.0.0';
  var ROOT_ID = 'rgbwh-root';
  var STYLE_ID = 'rgbwh-style';
  var KEYS = ['wood', 'stone', 'iron'];
  var LABEL = { wood: 'Madeira', stone: 'Argila', iron: 'Ferro' };
  var TEST = window.__RGBWH_TEST__ || null;

  /* close an older copy that is still open */
  var oldRoot = document.getElementById(ROOT_ID);
  if (oldRoot) { if (typeof oldRoot.__close === 'function') { oldRoot.__close(); } else if (oldRoot.parentNode) { oldRoot.parentNode.removeChild(oldRoot); } }
  var oldStyle = document.getElementById(STYLE_ID);
  if (oldStyle && oldStyle.parentNode) { oldStyle.parentNode.removeChild(oldStyle); }

  /* ====================================================================== */
  /* small helpers                                                          */
  /* ====================================================================== */
  var LOG = [];
  function log(m) {
    LOG.push(String(m));
    if (LOG.length > 250) { LOG.shift(); }
    try { console.log('[WH-PURPLE] ' + m); } catch (e) { /* ignore */ }
  }
  function num(s) {
    var n = parseInt(String(s == null ? '' : s).replace(/[^\d]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) { t += a[i]; } return t; }
  function qsa(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fmt(n) {
    n = Math.round(n);
    try { return n.toLocaleString(); } catch (e) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  }
  function short(n) {
    n = Math.round(n);
    if (n >= 1e6) { return (n / 1e6).toFixed(2) + 'M'; }
    if (n >= 1e4) { return Math.round(n / 1e3) + 'k'; }
    if (n >= 1e3) { return (n / 1e3).toFixed(1) + 'k'; }
    return String(n);
  }
  function idFromHref(h) { var m = /[?&]id=(\d+)/.exec(h || ''); return m ? +m[1] : 0; }

  /* ====================================================================== */
  /* settings (remembered per world)                                        */
  /* ====================================================================== */
  var STORE_KEY = 'rgbwh.v1.' + (game_data.world || 'world');
  var DEFAULTS = {
    tab: 'balance',
    balanceBy: 'equal',   /* equal | percent */
    fillMax: 95,          /* never fill a receiving warehouse above this % */
    minSend: 1000,        /* smallest transport worth sending */
    capacity: 1000,       /* resources one merchant carries */
    matchBy: 'amount',    /* amount | distance */
    srcPoints: 10000,     /* Empty: sources have MORE points than this */
    tgtPoints: 8000,      /* Empty: targets have FEWER points than this */
    keep: 0,              /* Empty: leave this much of each resource behind */
    countIncoming: true,
    anim: true,
    coinWood: 34,
    coinStone: 36,
    coinIron: 30,
    excluded: []
  };
  var LIMITS = {
    fillMax: [1, 100], minSend: [0, 100000], capacity: [100, 100000],
    srcPoints: [0, 99999], tgtPoints: [0, 99999], keep: [0, 10000000]
  };
  function clampSetting(key, v) {
    var lim = LIMITS[key];
    if (!lim) { return v; }
    return Math.min(lim[1], Math.max(lim[0], v));
  }
  function loadSettings() {
    var s = {}, k;
    for (k in DEFAULTS) { if (DEFAULTS.hasOwnProperty(k)) { s[k] = DEFAULTS[k]; } }
    s.excluded = [];
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        for (k in DEFAULTS) {
          if (DEFAULTS.hasOwnProperty(k) && p && typeof p[k] === typeof DEFAULTS[k]) { s[k] = p[k]; }
        }
      }
    } catch (e) { /* ignore */ }
    if (!(s.excluded instanceof Array)) { s.excluded = []; }
    for (k in LIMITS) { if (LIMITS.hasOwnProperty(k)) { s[k] = clampSetting(k, +s[k] || 0); } }
    if (s.tab !== 'balance' && s.tab !== 'empty' && s.tab !== 'villages' && s.tab !== 'coin') { s.tab = 'balance'; }
    if (s.balanceBy !== 'equal' && s.balanceBy !== 'percent') { s.balanceBy = 'equal'; }
    if (s.matchBy !== 'amount' && s.matchBy !== 'distance') { s.matchBy = 'amount'; }
    return s;
  }
  var S = loadSettings();
  function saveSettings() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
  function opts() {
    return {
      capacity: S.capacity, fillMax: S.fillMax, minSend: S.minSend, matchBy: S.matchBy,
      balanceBy: S.balanceBy, srcPoints: S.srcPoints, tgtPoints: S.tgtPoints, keep: S.keep
    };
  }

  /* ====================================================================== */
  /* talking to the game                                                    */
  /* ====================================================================== */
  function gameUrl(screen, params, villageId) {
    var q = new URLSearchParams();
    q.set('village', villageId || (game_data.village && game_data.village.id) || '');
    q.set('screen', screen);
    var t = new URLSearchParams(location.search).get('t');
    if (!t && game_data.player && +game_data.player.sitter > 0) { t = game_data.player.id; }
    if (t) { q.set('t', t); }
    for (var k in params) { if (params.hasOwnProperty(k)) { q.set(k, params[k]); } }
    return location.origin + '/game.php?' + q.toString();
  }
  function fetchText(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) { throw new Error('HTTP ' + r.status + ' ' + url.replace(location.origin, '')); }
      return r.text();
    });
  }
  function parseHtml(html) { return new DOMParser().parseFromString(html, 'text/html'); }
  function botSuspected(doc, html) {
    return !!doc.querySelector('#bot_check, .bot-protection-row') || /id=["']bot_check["']|botcheck/i.test(html || '');
  }
  function botError() { var e = new Error('bot check'); e.bot = true; return e; }

  /* ====================================================================== */
  /* reading the Production overview (desktop table AND phone/app layout)   */
  /* ====================================================================== */
  var SEL_RES = {
    wood: '.res.wood, .warn_90.wood, .warn.wood',
    stone: '.res.stone, .warn_90.stone, .warn.stone',
    iron: '.res.iron, .warn_90.iron, .warn.iron'
  };
  var SEL_MRES = {
    wood: '.res.mwood, .warn_90.mwood, .warn.mwood',
    stone: '.res.mstone, .warn_90.mstone, .warn.mstone',
    iron: '.res.miron, .warn_90.miron, .warn.miron'
  };

  function firstWithDigits(root, sel) {
    var els = root.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) { if (/\d/.test(els[i].textContent)) { return els[i]; } }
    return null;
  }
  function resEl(root, key) {
    var el = firstWithDigits(root, SEL_RES[key]);
    if (el) { return { el: el, mobile: false }; }
    el = firstWithDigits(root, SEL_MRES[key]);
    return el ? { el: el, mobile: true } : null;
  }
  /* the smallest element around a village name that also holds its resources */
  function findRow(vn) {
    var el = vn.parentElement, guard = 0;
    var any = SEL_RES.wood + ', ' + SEL_MRES.wood;
    while (el && el.tagName !== 'BODY' && guard++ < 14) {
      if (el.querySelectorAll('.quickedit-vn').length > 1) { return null; }
      if (el.querySelector(any)) { return el; }
      el = el.parentElement;
    }
    return null;
  }
  function collectRecords(doc) {
    var vns = qsa(doc, '.quickedit-vn');
    var recs = [], bad = 0;
    vns.forEach(function (vn) {
      var row = findRow(vn);
      if (!row) { bad++; return; }
      var w = resEl(row, 'wood'), s = resEl(row, 'stone'), i = resEl(row, 'iron');
      if (!w || !s || !i) { bad++; return; }
      recs.push({ vn: vn, row: row, w: w.el, s: s.el, i: i.el, mobile: w.mobile });
    });
    if (vns.length && recs.length === vns.length) { return { recs: recs, how: 'rows', total: vns.length }; }

    /* fall back to matching by document order (works whatever the nesting is) */
    var mobile = false;
    var W = qsa(doc, SEL_RES.wood), St = qsa(doc, SEL_RES.stone), I = qsa(doc, SEL_RES.iron);
    if (W.length !== vns.length) {
      W = qsa(doc, SEL_MRES.wood); St = qsa(doc, SEL_MRES.stone); I = qsa(doc, SEL_MRES.iron); mobile = true;
    }
    if (vns.length && W.length === vns.length && St.length === vns.length && I.length === vns.length) {
      var capI = qsa(doc, '.mheader.ressources'), merI = qsa(doc, '.trader_img'), ptsI = qsa(doc, '.points-header');
      return {
        how: 'zip', total: vns.length,
        recs: vns.map(function (vn, k) {
          return {
            vn: vn, row: null, w: W[k], s: St[k], i: I[k], mobile: mobile,
            capIcon: capI.length === vns.length ? capI[k] : null,
            merchIcon: merI.length === vns.length ? merI[k] : null,
            ptsEl: ptsI.length === vns.length ? ptsI[k] : null
          };
        })
      };
    }
    return { recs: recs, how: 'rows-partial', total: vns.length, bad: bad };
  }
  function readDesktop(rec, v) {
    var firstTd = rec.w.closest('td, th'), lastTd = rec.i.closest('td, th');
    if (!firstTd || !lastTd) { return; }
    var p = firstTd.previousElementSibling, hops = 0, t;
    while (p && hops++ < 3) {
      t = clean(p.textContent);
      if (/^[\d.,\s]+$/.test(t)) { v.points = num(t); break; }
      p = p.previousElementSibling;
    }
    var n = lastTd.nextElementSibling, seenMarket = false, firstFrac = null, m;
    while (n) {
      t = clean(n.textContent);
      m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
      if (m) {
        if (n.querySelector('a[href*="market"]')) { v.merch = +m[1]; v.merchTotal = +m[2]; seenMarket = true; }
        else if (!firstFrac) { firstFrac = m; }
      } else if (!v.cap && /^[\d.,\s]+$/.test(t) && num(t) >= 1000) {
        v.cap = num(t);
      }
      n = n.nextElementSibling;
    }
    if (!seenMarket && firstFrac) { v.merch = +firstFrac[1]; v.merchTotal = +firstFrac[2]; }
  }
  function readMobile(rec, v) {
    var row = rec.row;
    var capIcon = rec.capIcon || (row && row.querySelector('.mheader.ressources'));
    if (capIcon && capIcon.parentElement) { v.cap = num(capIcon.parentElement.textContent); }
    var merIcon = rec.merchIcon || (row && row.querySelector('.trader_img'));
    if (merIcon && merIcon.parentElement) {
      var t = clean(merIcon.parentElement.textContent), m = /(\d+)\s*\/\s*(\d+)/.exec(t);
      if (m) { v.merch = +m[1]; v.merchTotal = +m[2]; } else { v.merch = num(t); }
    }
    var ph = rec.ptsEl || (row && row.querySelector('.points-header'));
    if (ph) {
      var kids = ph.children;
      v.points = num((kids.length ? kids[kids.length - 1] : ph).textContent);
    }
  }
  function readRecord(rec) {
    var vn = rec.vn;
    var a = vn.querySelector('a[href*="village="]') || vn.querySelector('a');
    var id = parseInt(vn.getAttribute('data-id'), 10) || 0;
    if (!id && a) { var hm = /[?&]village=(\d+)/.exec(a.getAttribute('href') || ''); if (hm) { id = +hm[1]; } }
    var labelEl = vn.querySelector('.quickedit-label') || a || vn;
    var label = clean(labelEl.textContent);
    var c = /\((\d{1,3})\|(\d{1,3})\)/.exec(label);
    var v = {
      id: id, name: clean(label.replace(/\s*\(\d+\|\d+\).*$/, '')) || ('Village ' + id),
      x: c ? +c[1] : 0, y: c ? +c[2] : 0, points: null, cap: 0, merch: null, merchTotal: null,
      res: { wood: num(rec.w.textContent), stone: num(rec.s.textContent), iron: num(rec.i.textContent) },
      inc: { wood: 0, stone: 0, iron: 0 }, via: 'overview'
    };
    if (rec.mobile) { readMobile(rec, v); } else { readDesktop(rec, v); }
    return v;
  }
  function parseOverview(doc) {
    var col = collectRecords(doc), out = [], seen = {}, mobile = 0;
    col.recs.forEach(function (rec) {
      var v = readRecord(rec);
      if (!v.id || seen[v.id]) { return; }
      seen[v.id] = 1;
      if (rec.mobile) { mobile++; }
      out.push(v);
    });
    return { villages: out, layout: mobile ? 'phone/app' : 'desktop', how: col.how, rows: col.total };
  }
  /* what is still missing or looks wrong for a village? */
  function issuesOf(v) {
    var bad = [];
    if (!v.id) { bad.push('id'); }
    var mx = Math.max(v.res.wood, v.res.stone, v.res.iron);
    if (!(v.cap >= 1000 && v.cap <= 5000000) || v.cap < mx * 0.999) { bad.push('storage'); }
    if (v.merch == null || isNaN(v.merch) || v.merch < 0 || v.merch > 99999) { bad.push('merchants'); }
    else if (v.merchTotal != null && v.merchTotal < v.merch) { bad.push('merchants'); }
    if (v.points != null && (v.points < 0 || v.points > 60000)) { v.points = null; }
    return bad;
  }

  /* ====================================================================== */
  /* other pages: incoming transports, village list, market page            */
  /* ====================================================================== */
  function typeOfIcon(el) {
    var cls = (el.getAttribute('class') || '').split(/\s+/);
    for (var i = cls.length - 1; i >= 0; i--) {
      if (cls[i] === 'wood' || cls[i] === 'stone' || cls[i] === 'iron') { return cls[i]; }
    }
    return null;
  }
  function destinationId(tr, ownIds, mobile) {
    var cand = 0, cells = tr.children;
    try {
      if (!mobile && cells[4]) {
        var a = cells[4].querySelector('a[href*="id="]');
        cand = a ? idFromHref(a.getAttribute('href')) : 0;
      } else if (mobile && cells[3] && cells[3].children[2] && cells[3].children[2].tagName === 'A') {
        cand = idFromHref(cells[3].children[2].getAttribute('href'));
      }
    } catch (e) { cand = 0; }
    if (cand && ownIds[cand]) { return cand; }
    var mine = [];
    qsa(tr, 'a[href*="info_village"]').forEach(function (l) {
      var id = idFromHref(l.getAttribute('href'));
      if (id && ownIds[id]) { mine.push(id); }
    });
    return mine.length ? mine[mine.length - 1] : 0;
  }
  function parseIncoming(doc, ownIds, mobile) {
    var map = {}, used = 0;
    qsa(doc, '#trades_table tr').forEach(function (tr) {
      if (tr.querySelector('th')) { return; }
      var amt = { wood: 0, stone: 0, iron: 0 }, any = false;
      qsa(tr, '.icon.header, .icon.mheader').forEach(function (ic) {
        var k = typeOfIcon(ic), p = ic.parentElement;
        if (!k || !p) { return; }
        var many = p.querySelectorAll('.icon.header, .icon.mheader').length > 1;
        var n = num(many ? (ic.nextSibling ? ic.nextSibling.textContent : '') : p.textContent);
        if (n > 0) { amt[k] += n; any = true; }
      });
      if (!any) { return; }
      var dest = destinationId(tr, ownIds, mobile);
      if (!dest) { return; }
      var o = map[dest] || (map[dest] = { wood: 0, stone: 0, iron: 0 });
      KEYS.forEach(function (k) { o[k] += amt[k]; });
      used++;
    });
    return { map: map, rows: used };
  }
  function parseVillageList(doc) {
    var out = [], seen = {};
    qsa(doc, 'a[href*="screen=info_village"]').forEach(function (a) {
      var id = idFromHref(a.getAttribute('href'));
      if (!id || seen[id]) { return; }
      var tr = a.closest('tr');
      if (!tr) { return; }
      var cells = qsa(tr, 'td');
      var ci = -1;
      for (var k = 0; k < cells.length; k++) { if (/^\s*\d{1,3}\|\d{1,3}\s*$/.test(cells[k].textContent)) { ci = k; break; } }
      if (ci < 0) { return; }
      var cm = /(\d{1,3})\|(\d{1,3})/.exec(cells[ci].textContent);
      var pts = null, pc = cells[ci + 1] ? clean(cells[ci + 1].textContent) : '';
      if (/^[\d.,\s]+$/.test(pc)) { pts = num(pc); }
      seen[id] = 1;
      out.push({ id: id, name: clean(a.textContent).replace(/\s*\(\d+\|\d+\).*$/, ''), x: +cm[1], y: +cm[2], points: pts });
    });
    return out;
  }
  function parseVillageTxt(text, playerId) {
    var out = [];
    text.split('\n').forEach(function (line) {
      var p = line.split(',');
      if (p.length < 6 || +p[4] !== +playerId) { return; }
      var nm = p[1];
      try { nm = decodeURIComponent(p[1].replace(/\+/g, ' ')); } catch (e) { /* keep raw */ }
      out.push({ id: +p[0], name: nm, x: +p[2], y: +p[3], points: +p[5] });
    });
    return out;
  }
  function readMarketDoc(doc, html) {
    var out = {};
    function txt(id) { var el = doc.getElementById(id); return el ? el.textContent : null; }
    var w = txt('wood'), s = txt('stone'), i = txt('iron'), st = txt('storage');
    if (w != null && s != null && i != null) { out.res = { wood: num(w), stone: num(s), iron: num(i) }; }
    if (st != null) { out.cap = num(st); }
    var a = txt('market_merchant_available_count'), t = txt('market_merchant_total_count');
    if (a != null) { out.merch = num(a); }
    if (t != null) { out.merchTotal = num(t); }
    if ((!out.res || !out.cap) && html) {
      var at = html.indexOf('"village":{');
      var seg = at >= 0 ? html.substr(at, 2500) : html;
      var mw = /"wood":(\d+)/.exec(seg), ms = /"stone":(\d+)/.exec(seg), mi = /"iron":(\d+)/.exec(seg), mc = /"storage_max":(\d+)/.exec(seg);
      if (!out.res && mw && ms && mi) { out.res = { wood: +mw[1], stone: +ms[1], iron: +mi[1] }; }
      if (!out.cap && mc) { out.cap = +mc[1]; }
    }
    return out;
  }

  /* ====================================================================== */
  /* planning (pure functions, no page access)                              */
  /* ====================================================================== */
  function levelOf(v, k) { return v.res[k] + v.inc[k]; }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }

  /* give everybody the same amount, but never more than their cap */
  function waterFill(total, caps) {
    var n = caps.length, order = [], k, i;
    for (i = 0; i < n; i++) { order.push(i); }
    order.sort(function (a, b) { return caps[a] - caps[b]; });
    var out = new Array(n), remaining = total, left = n;
    for (k = 0; k < n; k++) {
      i = order[k];
      var level = remaining / left;
      if (caps[i] <= level) { out[i] = caps[i]; remaining -= caps[i]; left--; }
      else { for (var j = k; j < n; j++) { out[order[j]] = level; } break; }
    }
    for (i = 0; i < n; i++) { out[i] = Math.floor(out[i] || 0); }
    return out;
  }
  /* split a budget as evenly as possible across 3 resources with per-resource limits */
  function fairFill(budget, caps) {
    var out = [0, 0, 0], active = [], rem = budget, i;
    for (i = 0; i < 3; i++) { if (caps[i] > 0) { active.push(i); } }
    while (rem > 0 && active.length) {
      var share = Math.max(1, Math.floor(rem / active.length)), next = [];
      for (var k = 0; k < active.length; k++) {
        i = active[k];
        var give = Math.min(share, caps[i] - out[i], rem);
        out[i] += give; rem -= give;
        if (out[i] < caps[i]) { next.push(i); }
      }
      active = next;
    }
    return out;
  }
  /* make sure every merchant leaves full (only the last one may be partly empty if the total is tiny) */
  function trimToFull(amt, C) {
    var total = sum(amt);
    if (total <= C) { return; }
    var rem = total % C;
    while (rem > 0) {
      var big = 0;
      for (var i = 1; i < 3; i++) { if (amt[i] > amt[big]) { big = i; } }
      var cut = Math.min(rem, amt[big]);
      amt[big] -= cut; rem -= cut;
    }
  }
  function finalize(plan, vs, pairs, o) {
    var C = o.capacity, id = 0;
    Object.keys(pairs).forEach(function (key) {
      var p = pairs[key];
      if (p.total <= 0) { return; }
      trimToFull(p.amt, C);
      var total = sum(p.amt);
      if (total <= 0 || total < o.minSend) { return; }
      var from = vs[p.i], to = vs[p.j];
      plan.transfers.push({
        id: 't' + (++id), from: from, to: to,
        amt: { wood: p.amt[0], stone: p.amt[1], iron: p.amt[2] },
        total: total, merchants: Math.ceil(total / C), dist: dist(from, to), status: 'ready', msg: ''
      });
    });
    plan.transfers.sort(function (a, b) { return b.total - a.total; });
    return plan;
  }

  function planBalance(vs, o) {
    var C = o.capacity, n = vs.length;
    var plan = { kind: 'balance', transfers: [], unmet: { wood: 0, stone: 0, iron: 0 }, info: { villages: n } };
    if (n < 2) { return plan; }
    var caps = vs.map(function (v) { return Math.max(0, Math.floor(v.cap * o.fillMax / 100)); });
    var capSum = sum(vs.map(function (v) { return v.cap; })) || 1;
    var surplus = vs.map(function () { return [0, 0, 0]; });
    var deficit = vs.map(function () { return [0, 0, 0]; });
    KEYS.forEach(function (k, r) {
      var lvl = vs.map(function (v) { return levelOf(v, k); });
      var total = sum(lvl), targets;
      if (o.balanceBy === 'percent') {
        targets = vs.map(function (v, i) { return Math.min(caps[i], Math.floor(total * v.cap / capSum)); });
      } else {
        targets = waterFill(total, caps);
      }
      for (var i = 0; i < n; i++) {
        var d = targets[i] - lvl[i];
        if (d > 0) { deficit[i][r] = d; }
        else if (d < 0) { surplus[i][r] = Math.min(vs[i].res[k], -d); }
      }
    });
    var left = vs.map(function (v) { return Math.max(0, v.merch | 0); });
    var pairs = {};
    function room(i, p) { return (left[i] + (p ? p.m : 0)) * C - (p ? p.total : 0); }
    var needs = [], j, r;
    for (j = 0; j < n; j++) { for (r = 0; r < 3; r++) { if (deficit[j][r] > 0) { needs.push({ j: j, r: r, d: deficit[j][r] }); } } }
    needs.sort(function (a, b) { return b.d - a.d; });
    needs.forEach(function (nd) {
      var rem = nd.d, cands = [], s;
      for (s = 0; s < n; s++) {
        if (s === nd.j || surplus[s][nd.r] <= 0) { continue; }
        if (room(s, pairs[s + '>' + nd.j]) > 0) { cands.push(s); }
      }
      cands.sort(function (a, b) {
        if (o.matchBy === 'distance') {
          var da = dist(vs[a], vs[nd.j]), db = dist(vs[b], vs[nd.j]);
          if (da !== db) { return da - db; }
        }
        return surplus[b][nd.r] - surplus[a][nd.r];
      });
      for (var c = 0; c < cands.length && rem > 0; c++) {
        s = cands[c];
        var key = s + '>' + nd.j, p = pairs[key];
        var x = Math.min(rem, surplus[s][nd.r], room(s, p));
        if (x <= 0) { continue; }
        if (!p) { p = pairs[key] = { i: s, j: nd.j, amt: [0, 0, 0], total: 0, m: 0 }; }
        p.amt[nd.r] += x; p.total += x;
        var nm = Math.ceil(p.total / C);
        left[s] -= nm - p.m; p.m = nm;
        surplus[s][nd.r] -= x; rem -= x;
      }
      plan.unmet[KEYS[nd.r]] += rem;
    });
    return finalize(plan, vs, pairs, o);
  }

  function planEmpty(vs, o) {
    var C = o.capacity;
    var plan = { kind: 'empty', transfers: [], unmet: { wood: 0, stone: 0, iron: 0 }, info: { sources: 0, targets: 0, noPoints: 0 } };
    var src = [], tgt = [];
    vs.forEach(function (v, i) {
      if (v.points == null) { plan.info.noPoints++; return; }
      if (v.points > o.srcPoints) { src.push(i); }
      else if (v.points < o.tgtPoints) { tgt.push(i); }
    });
    plan.info.sources = src.length; plan.info.targets = tgt.length;
    if (!src.length || !tgt.length) { return plan; }
    var free = vs.map(function (v) {
      return KEYS.map(function (k) { return Math.max(0, Math.floor(v.cap * o.fillMax / 100) - levelOf(v, k)); });
    });
    function stockOf(v) { return KEYS.map(function (k) { return Math.max(0, v.res[k] - o.keep); }); }
    src.sort(function (a, b) { return sum(stockOf(vs[b])) - sum(stockOf(vs[a])); });
    var pairs = {};
    src.forEach(function (i) {
      var v = vs[i], stock = stockOf(v), left = Math.max(0, v.merch | 0), banned = {}, guard = 0;
      while (left > 0 && sum(stock) > 0 && guard++ < 1000) {
        var best = -1, bestScore = 0;
        tgt.forEach(function (j) {
          if (banned[j]) { return; }
          var usable = 0;
          for (var r = 0; r < 3; r++) { usable += Math.min(free[j][r], stock[r]); }
          if (usable <= 0 || usable < o.minSend) { return; }
          var score = o.matchBy === 'distance' ? -dist(v, vs[j]) : usable;
          if (best < 0 || score > bestScore) { best = j; bestScore = score; }
        });
        if (best < 0) { break; }
        var caps = [0, 1, 2].map(function (r) { return Math.min(stock[r], free[best][r]); });
        var alloc = fairFill(left * C, caps);
        trimToFull(alloc, C);
        var total = sum(alloc);
        if (total <= 0 || total < o.minSend) { banned[best] = true; continue; }
        var key = i + '>' + best, p = pairs[key];
        if (!p) { p = pairs[key] = { i: i, j: best, amt: [0, 0, 0], total: 0, m: 0 }; }
        for (var r2 = 0; r2 < 3; r2++) { p.amt[r2] += alloc[r2]; stock[r2] -= alloc[r2]; free[best][r2] -= alloc[r2]; }
        p.total += total;
        left -= Math.ceil(total / C);
      }
      KEYS.forEach(function (k, r) { plan.unmet[k] += stock[r]; });
    });
    return finalize(plan, vs, pairs, o);
  }

  /* ====================================================================== */
  /* coin minting: academy targets + merchant-weighted resource dispatch   */
  /* ====================================================================== */
  function academyLevel(doc) {
    var row = doc.querySelector('#main_buildrow_academy, [id*="buildrow_academy"]');
    if (!row) { return 0; }
    var raw = row.getAttribute('data-level') || '';
    var levelEl = row.querySelector('.level, .buildinglevel, [data-level]');
    if (levelEl) { raw = levelEl.getAttribute('data-level') || levelEl.textContent || raw; }
    var m = /(\d+)/.exec(raw);
    if (m) { return +m[1]; }
    var cells = qsa(row, 'td');
    for (var i = cells.length - 1; i >= 0; i--) {
      var txt = clean(cells[i].textContent);
      if (/^\d+$/.test(txt)) { return +txt; }
    }
    return 0;
  }
  async function scanAcademies() {
    if (state.academyLoading || state.academyScanned || !state.villages.length) { renderCoinPane(); return; }
    state.academyLoading = true; state.academies = []; renderCoinPane();
    var found = [];
    try {
      for (var i = 0; i < state.villages.length; i++) {
        if (state.closed) { throw new Error('closed'); }
        var v = state.villages[i];
        setStatus('busy', 'A verificar Academias: ' + (i + 1) + '/' + state.villages.length, Math.round((i + 1) / state.villages.length * 100));
        var html = await fetchText(gameUrl('main', {}, v.id));
        var doc = parseHtml(html);
        if (botSuspected(doc, html)) { throw botError(); }
        var level = academyLevel(doc);
        if (level > 0) { found.push({ id: v.id, name: v.name, x: v.x, y: v.y, level: level }); }
        await sleep(180);
      }
      state.academies = found;
      state.academyScanned = true;
      if (!state.coinTargetId && found.length) { state.coinTargetId = found[0].id; }
      log('Academies found: ' + found.length + '/' + state.villages.length);
      setStatus(null);
    } catch (e) {
      setStatus(null);
      if (e.message !== 'closed') { log('Academy scan failed: ' + e.message); toast('Não foi possível verificar as Academias: ' + e.message, true); }
    }
    state.academyLoading = false;
    renderPane(); replan();
  }
  function parseCoords(s) {
    var m = /(\d{1,3})\s*[|,; ]\s*(\d{1,3})/.exec(String(s || ''));
    return m ? { x: +m[1], y: +m[2] } : null;
  }
  function coinTarget() {
    var c = parseCoords(state.coinCoords);
    var id = +state.coinTargetId || 0;
    var academy = c
      ? state.academies.filter(function (a) { return a.x === c.x && a.y === c.y; })[0]
      : state.academies.filter(function (a) { return a.id === id; })[0];
    if (!academy) { return null; }
    var village = state.villages.filter(function (v) { return v.id === academy.id; })[0];
    if (village) { village.academyLevel = academy.level; return village; }
    return null;
  }
  function weightedMerchants(total, stocks, weights) {
    var caps = stocks.map(function (n) { return Math.max(0, Math.floor(n / S.capacity)); });
    var usable = Math.min(total, sum(caps));
    var out = [0, 0, 0], wsum = sum(weights.map(function (x) { return Math.max(0, x); }));
    if (!usable) { return out; }
    if (!wsum) { weights = [1, 1, 1]; wsum = 3; }
    for (var n = 0; n < usable; n++) {
      var best = -1, score = -Infinity;
      for (var k = 0; k < 3; k++) {
        if (out[k] >= caps[k] || weights[k] <= 0) { continue; }
        var wanted = (n + 1) * weights[k] / wsum;
        var deficit = wanted - out[k];
        if (deficit > score) { score = deficit; best = k; }
      }
      if (best < 0) {
        for (var j = 0; j < 3; j++) { if (out[j] < caps[j] && (best < 0 || caps[j] - out[j] > caps[best] - out[best])) { best = j; } }
      }
      if (best >= 0) { out[best]++; }
    }
    return out;
  }
  function planCoin(vs) {
    var target = coinTarget();
    var plan = { kind: 'coin', transfers: [], unmet: { wood: 0, stone: 0, iron: 0 }, info: { target: target, merchants: 0 } };
    if (!target) { return plan; }
    var weights = [Math.max(0, +S.coinWood || 0), Math.max(0, +S.coinStone || 0), Math.max(0, +S.coinIron || 0)];
    vs.filter(function (v) { return v.id !== target.id && v.merch > 0; }).forEach(function (v) {
      var alloc = weightedMerchants(v.merch, [v.res.wood, v.res.stone, v.res.iron], weights);
      var totalMerch = sum(alloc), amt = { wood: alloc[0] * S.capacity, stone: alloc[1] * S.capacity, iron: alloc[2] * S.capacity };
      if (totalMerch > 0 && sum(KEYS.map(function (k) { return amt[k]; })) >= S.minSend) {
        var t = { id: 'coin-' + v.id + '-' + target.id, from: v, to: target, amt: amt, merchants: totalMerch, dist: dist(v, target), status: 'ready', msg: '' };
        plan.transfers.push(t); plan.info.merchants += totalMerch;
      }
    });
    plan.transfers.sort(function (a, b) { return b.merchants - a.merchants; });
    return plan;
  }
  function coinPaneHTML() {
    var target = coinTarget();
    var coordText = state.coinCoords || (target ? target.x + '|' + target.y : '');
    var h = '<p class="rw-help">Escolhe a aldeia com Academia onde vais cunhar. O cálculo usa os mercadores livres de cada aldeia e distribui a carga pelos pesos definidos nas Configurações.</p>';
    h += '<div class="rw-card"><div class="rw-f"><label>Coordenadas da aldeia de destino</label><input id="rw-coin-coords" type="text" inputmode="numeric" placeholder="Ex.: 500|500" value="' + esc(coordText) + '"></div>';
      h += '<div class="rw-row"><button class="rw-btn" data-act="academylist">' + (state.academyListOpen ? 'Fechar lista de Academias' : 'Escolher aldeia com Academia') + '</button>' +
        '<button class="rw-btn" data-act="coinapply">Aplicar coordenadas</button></div>';
      if (state.academyListOpen) {
        h += '<div class="rw-list">' + (state.academyLoading ? '<p class="rw-help">A verificar aldeias...</p>' : (state.academies.length ? state.academies.map(function (a) {
          return '<button class="rw-btn" style="text-align:left;width:100%" data-act="chooseacademy" data-vid="' + a.id + '">' + esc(a.name) + ' (' + a.x + '|' + a.y + ') · Academia nível ' + a.level + '</button>';
        }).join('') : '<p class="rw-help">Não foram encontradas aldeias com Academia construída.</p>')) + '</div>';
      }
      h += '<div class="rw-help">' + (target ? '<b>Destino:</b> ' + esc(target.name) + ' (' + target.x + '|' + target.y + ') · Academia nível ' + target.level : 'Ainda não foi selecionada uma aldeia válida com Academia.') + '</div></div>';
    return h;
  }
  function renderCoinPane() {
    var el = q('#rw-coin-placeholder');
    if (!el) { return; }
    el.innerHTML = coinPaneHTML();
  }

  /* ====================================================================== */
  /* state                                                                  */
  /* ====================================================================== */
  var state = {
    villages: [], plan: null, loading: false, status: null, errorHtml: '',
    via: '', layout: '', pointsStatus: '', own: null, sendingId: null, lastSend: 0,
    closed: false, settingsOpen: false, incomingNote: '', sent: 0, sample: null,
    sendingAll: false, sendAllIndex: 0, sendAllTotal: 0,
    academies: [], academyLoading: false, academyScanned: false, academyListOpen: false, coinTargetId: 0, coinCoords: '', coinPlan: null
  };
  function isExcluded(id) { return S.excluded.indexOf(id) >= 0; }
  function activeVillages() {
    return state.villages.filter(function (v) { return !isExcluded(v.id) && issuesOf(v).length === 0; });
  }

  /* ====================================================================== */
  /* loading all data                                                       */
  /* ====================================================================== */
  function premiumOff() {
    var f = game_data.features;
    return !!(f && f.Premium && f.Premium.active === false);
  }
  function groupParam() {
    var g = new URLSearchParams(location.search).get('group');
    return g != null && g !== '' ? g : '0';
  }
  function toVillage(o) {
    return {
      id: o.id, name: o.name, x: o.x, y: o.y, points: o.points == null ? null : o.points, cap: 0, merch: null, merchTotal: null,
      res: { wood: 0, stone: 0, iron: 0 }, inc: { wood: 0, stone: 0, iron: 0 }, via: 'market'
    };
  }
  async function loadOwnVillages() {
    if (state.own) { return state.own; }
    var pid = game_data.player && game_data.player.id, list = [], via = '';
    try {
      var html = await fetchText(gameUrl('info_player', { id: pid }));
      list = parseVillageList(parseHtml(html));
      if (list.length) { via = 'profile page'; }
    } catch (e) { log('Profile page failed: ' + e.message); }
    if (!list.length) {
      try {
        var txt = await fetchText(location.origin + '/map/village.txt');
        list = parseVillageTxt(txt, pid);
        if (list.length) { via = 'world data'; }
      } catch (e2) { log('World data failed: ' + e2.message); }
    }
    state.own = { list: list, via: via };
    return state.own;
  }
  async function repairVillages(list) {
    var fixed = 0;
    for (var k = 0; k < list.length; k++) {
      if (state.closed) { throw new Error('closed'); }
      var v = list[k];
      setStatus('busy', 'A ler a aldeia ' + (k + 1) + ' de ' + list.length + '\u2026', Math.round(k / list.length * 100));
      var html = await fetchText(gameUrl('market', { mode: 'send' }, v.id));
      var doc = parseHtml(html), d = readMarketDoc(doc, html);
      if (!d.res && !d.cap && botSuspected(doc, html)) { throw botError(); }
      if (d.res) { v.res = d.res; }
      if (d.cap) { v.cap = d.cap; }
      if (d.merch != null) { v.merch = d.merch; }
      if (d.merchTotal != null) { v.merchTotal = d.merchTotal; }
      if (issuesOf(v).length === 0) { fixed++; }
      await sleep(180);
    }
    return fixed;
  }
  async function loadAll() {
    if (state.loading) { return; }
    state.loading = true; state.errorHtml = ''; state.plan = null;
    renderAll();
    setStatus('busy', 'A ler as tuas aldeias\u2026');
    var villages = [], via = '', layout = '', notes = [];
    try {
      if (!premiumOff()) {
        try {
          var html = await fetchText(gameUrl('overview_villages', { mode: 'prod', page: -1, group: groupParam() }));
          var doc = parseHtml(html), pr = parseOverview(doc);
          log('Overview: ' + pr.rows + ' village rows, parsed ' + pr.villages.length + ' (' + pr.layout + ', matched by ' + pr.how + ')');
          if (pr.villages.length) { villages = pr.villages; layout = pr.layout; via = 'Production overview'; }
          else if (botSuspected(doc, html)) { throw botError(); }
          else { notes.push('The Production overview had no readable rows.'); }
        } catch (e) {
          if (e.bot) { throw e; }
          log('Overview failed: ' + e.message);
          notes.push('Production overview: ' + e.message);
        }
      } else {
        notes.push('Premium Account not active, using each village\u2019s market page.');
      }

      if (!villages.length) {
        setStatus('busy', 'A procurar as tuas aldeias\u2026');
        var own = await loadOwnVillages();
        villages = own.list.map(toVillage);
        via = 'Market pages (' + (own.via || 'no village list') + ')';
        layout = layout || 'n/a';
      }
      if (!villages.length) { throw new Error('Não foram encontradas aldeias. ' + notes.join(' ')); }

      var broken = villages.filter(function (v) { return issuesOf(v).length > 0; });
      if (broken.length) {
        log(broken.length + ' village(s) need their market page read (e.g. ' + broken[0].name + ': ' + issuesOf(broken[0]).join(', ') + ')');
        var fixed = await repairVillages(broken);
        log('Repaired ' + fixed + ' of ' + broken.length + ' via market pages');
        if (via === 'Production overview') { via += ' + ' + fixed + ' market page(s)'; }
      }

      state.incomingNote = '';
      if (S.countIncoming && !premiumOff()) {
        try {
          setStatus('busy', 'A verificar os transportes a caminho\u2026');
          var ih = await fetchText(gameUrl('overview_villages', { mode: 'trader', type: 'inc', page: -1 }));
          var own2 = {};
          villages.forEach(function (v) { own2[v.id] = true; });
          var inc = parseIncoming(parseHtml(ih), own2, layout === 'phone/app');
          villages.forEach(function (v) { if (inc.map[v.id]) { v.inc = inc.map[v.id]; } });
          state.incomingNote = inc.rows + ' transporte(s) a caminho contabilizados';
          log('Incoming: ' + inc.rows + ' rows -> ' + Object.keys(inc.map).length + ' villages');
        } catch (e3) {
          state.incomingNote = 'Não foi possível ler os transportes a caminho';
          log('Incoming failed: ' + e3.message);
        }
      }

      state.villages = villages; state.via = via; state.layout = layout;
      state.sample = villages[0] || null;
      state.pointsStatus = villages.some(function (v) { return v.points != null; }) ? 'overview' : '';
      state.loading = false;
      setStatus(null);
      renderAll();
      replan();
      if (S.tab === 'empty') { ensurePoints(); }
      if (S.tab === 'coin') { scanAcademies(); }
    } catch (e) {
      state.loading = false;
      if (e && e.message === 'closed') { return; }
      log('Load failed: ' + (e && e.message));
      state.villages = []; state.plan = null;
      setStatus(null);
      if (e && e.bot) {
        state.errorHtml = '<b>O jogo está a apresentar uma verificação anti-bot.</b><p>Conclui primeiro a verificação no jogo e depois carrega em Tentar novamente.</p>';
      } else {
        state.errorHtml = '<b>Não foi possível ler as tuas aldeias.</b><p>' + esc((e && e.message) || 'Problema desconhecido') +
          '</p><p>Carrega em Tentar novamente. Se continuar a falhar, copia a informação de diagnóstico e envia-a ao criador do script.</p>';
      }
      renderAll();
    }
  }
  async function ensurePoints() {
    if (state.pointsStatus === 'ok' || state.pointsStatus === 'loading' || !state.villages.length) { return; }
    var prev = state.pointsStatus;
    state.pointsStatus = 'loading'; renderPane();
    try {
      var own = await loadOwnVillages(), map = {}, hit = 0;
      own.list.forEach(function (o) { map[o.id] = o; });
      state.villages.forEach(function (v) {
        var o = map[v.id];
        if (o && o.points != null) { v.points = o.points; hit++; }
      });
      log('Points via ' + (own.via || 'none') + ': matched ' + hit + ' of ' + state.villages.length);
      state.pointsStatus = hit ? 'ok' : (prev === 'overview' ? 'overview' : 'none');
    } catch (e) {
      state.pointsStatus = prev === 'overview' ? 'overview' : 'none';
      log('Points failed: ' + e.message);
    }
    if (state.closed) { return; }
    renderPane(); replan();
  }

  /* ====================================================================== */
  /* sending (one tap = one transport)                                      */
  /* ====================================================================== */
  function sendTransfer(t, onDone) {
    if (state.sendingId || t.status === 'sending' || t.status === 'sent') {
      if (onDone) { onDone(false); }
      return;
    }
    var now = Date.now();
    if (now - state.lastSend < 250) { if (onDone) { setTimeout(function () { sendTransfer(t, onDone); }, 260); } return; }
    state.sendingId = t.id; t.status = 'sending'; t.msg = '';
    updateCard(t);
    var captured = null, origErr = null, done = false, timer = null, poll = null;
    function restore() {
      if (origErr) { try { UI.ErrorMessage = origErr; } catch (e) { /* ignore */ } origErr = null; }
    }
    function finish(ok, msg) {
      if (done) { return; }
      done = true; clearTimeout(timer); clearInterval(poll); restore();
      state.sendingId = null; state.lastSend = Date.now();
      if (ok) {
        t.status = 'sent'; t.msg = '';
        KEYS.forEach(function (k) { t.from.res[k] -= t.amt[k]; t.to.inc[k] += t.amt[k]; });
        t.from.merch = Math.max(0, t.from.merch - t.merchants);
        state.sent++;
        toast(clean(msg) || 'Recursos enviados', false);
        try { if (typeof UI !== 'undefined' && UI.SuccessMessage) { UI.SuccessMessage(msg || 'Recursos enviados'); } } catch (e) { /* ignore */ }
      } else {
        t.status = 'error'; t.msg = clean(msg) || 'O jogo não confirmou o transporte.';
        toast(t.msg, true);
      }
      log('Send ' + t.from.id + ' -> ' + t.to.id + ' ' + (ok ? 'ok' : 'failed: ' + t.msg));
      updateCard(t); renderTiles(); renderHeadSub(); renderPlanArea(); renderDebug();
      if (onDone) { onDone(ok); }
    }
    try {
      if (typeof UI !== 'undefined' && typeof UI.ErrorMessage === 'function') {
        origErr = UI.ErrorMessage;
        UI.ErrorMessage = function (m) { captured = clean(m); return origErr.apply(UI, arguments); };
      }
    } catch (e) { origErr = null; }
    poll = setInterval(function () { if (captured) { finish(false, captured); } }, 120);
    timer = setTimeout(function () {
      finish(false, captured || 'O jogo não confirmou o envio. Verifica o mercado antes de tentares novamente.');
    }, 10000);
    try {
      TribalWars.post('market', { ajaxaction: 'map_send', village: t.from.id },
        { target_id: t.to.id, wood: t.amt.wood, stone: t.amt.stone, iron: t.amt.iron },
        function (r) { finish(true, r && (r.message || r.success)); }, false);
    } catch (e2) { finish(false, (e2 && e2.message) || String(e2)); }
  }

  async function sendAllTransfers() {
    if (state.sendingAll || state.sendingId || !state.plan) { return; }
    var queue = state.plan.transfers.filter(function (t) { return t.status === 'ready'; });
    if (!queue.length) { return; }
    if (!window.confirm('Vais enviar ' + queue.length + ' transportes, um de cada vez, usando todos os recursos calculados. Continuar?')) { return; }
    state.sendingAll = true;
    state.sendAllIndex = 0;
    state.sendAllTotal = queue.length;
    renderPlanArea();
    var ok = 0, failed = 0;
    for (var i = 0; i < queue.length; i++) {
      if (state.closed) { break; }
      state.sendAllIndex = i + 1;
      renderPlanArea();
      var sent = await new Promise(function (resolve) {
        sendTransfer(queue[i], resolve);
      });
      if (sent) { ok++; } else { failed++; }
      if (i < queue.length - 1) { await sleep(500); }
    }
    state.sendingAll = false;
    state.sendAllIndex = 0;
    state.sendAllTotal = 0;
    renderPlanArea();
    renderHeadSub();
    toast('Envio em lote terminado: ' + ok + ' enviados, ' + failed + ' falhados.', failed > 0);
  }

  /* ====================================================================== */
  /* interface                                                              */
  /* ====================================================================== */
  var CSS = '' +
    '#rgbwh-root{--bg:#080511;--p1:#100a1c;--p2:#171027;--p3:#211638;--ln:rgba(166,112,255,.28);--tx:#f1eaff;--mu:#a99ac5;--r:#a855f7;--g:#8b5cf6;--b:#c084fc;--ok:#a78bfa;--er:#ff789b;' +
    'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:flex;justify-content:center;align-items:stretch;background:rgba(3,4,8,.93);' +
    'font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--tx);-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;text-align:left}' +
    '#rgbwh-root *,#rgbwh-root *:before,#rgbwh-root *:after{box-sizing:border-box}' +
    '#rgbwh-root button,#rgbwh-root input,#rgbwh-root textarea,#rgbwh-root summary{font:inherit;color:inherit;margin:0;letter-spacing:normal;text-transform:none;text-shadow:none}' +
    '#rgbwh-root button{cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation}' +
    '#rgbwh-root .rw-panel{position:relative;display:flex;flex-direction:column;width:100%;max-width:960px;min-height:0;background:var(--p1);overflow:hidden}' +
    '@media(min-width:780px){#rgbwh-root{padding:22px}#rgbwh-root .rw-panel{border:1px solid var(--ln);border-radius:20px;box-shadow:0 28px 90px rgba(0,0,0,.65)}}' +
    '#rgbwh-root .rw-rgb{flex:none;height:3px;background:linear-gradient(90deg,#4c1d95,#8b5cf6,#c084fc,#4c1d95);box-shadow:0 0 12px rgba(139,92,246,.7)}' +
    '@keyframes rwslide{to{background-position:200% 0}}' +
    '#rgbwh-root .rw-head{flex:none;display:flex;align-items:center;gap:8px;padding:12px 14px 10px;padding-top:max(12px,env(safe-area-inset-top))}' +
    '#rgbwh-root .rw-ttl{flex:1;min-width:0}' +
    '#rgbwh-root .rw-title{display:inline-block;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;font-size:20px;letter-spacing:-.45px;line-height:1.2;font-weight:800;color:#d8b4fe;text-shadow:0 0 16px rgba(168,85,247,.22)}' +
    '#rgbwh-root .rw-sub{display:block;margin-top:1px;color:var(--mu);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-ib{flex:none;width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:12px;border:1px solid var(--ln);background:var(--p2);color:var(--tx)}' +
    '#rgbwh-root .rw-ib svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '#rgbwh-root .rw-tabs{flex:none;display:flex;gap:6px;padding:0 14px 10px}' +
    '#rgbwh-root .rw-tab{flex:1;min-height:44px;border:1px solid var(--ln);border-radius:12px;background:var(--p2);color:var(--mu);font-weight:700}' +
    '#rgbwh-root .rw-tab.on{color:var(--tx);border:1px solid transparent;background:linear-gradient(var(--p3),var(--p3)) padding-box,linear-gradient(90deg,#6d28d9,#a855f7,#c084fc) border-box}' +
    '#rgbwh-root .rw-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px 22px;padding-bottom:calc(22px + env(safe-area-inset-bottom,0px))}' +
    '#rgbwh-root .c-wood{--c:#c084fc}#rgbwh-root .c-stone{--c:#a78bfa}#rgbwh-root .c-iron{--c:#7c3aed}' +
    '#rgbwh-root .rw-dot{display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 9px var(--c)}' +
    '#rgbwh-root .rw-resource-icon{display:inline-block;flex:none;width:18px;height:18px;vertical-align:middle;filter:drop-shadow(0 0 2px var(--c)) drop-shadow(0 0 3px var(--c))}' +
    '#rgbwh-root .rw-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 10px}' +
    '#rgbwh-root .rw-tile{position:relative;min-width:0;padding:10px 10px 13px;border-radius:14px;background:var(--p2);border:1px solid var(--ln);overflow:hidden}' +
    '#rgbwh-root .rw-tile .l{display:flex;align-items:center;gap:6px;color:var(--mu);font-size:12px}' +
    '#rgbwh-root .rw-tile .n{margin-top:4px;font-size:clamp(15px,4.6vw,24px);line-height:1.15;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-tile .s{margin-top:2px;color:var(--mu);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-tile .bar{position:absolute;left:0;bottom:0;height:3px;background:var(--c);box-shadow:0 0 10px var(--c)}' +
    '#rgbwh-root .rw-meta{display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 10px;color:var(--mu);font-size:13px}' +
    '#rgbwh-root .rw-meta b{color:var(--tx);font-variant-numeric:tabular-nums}' +
    '#rgbwh-root .rw-help{margin:0 0 12px;color:var(--mu);font-size:13px}' +
    '#rgbwh-root .rw-note{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:6px 0 10px;padding:12px 14px;border-radius:14px;background:var(--p2);border:1px solid var(--ln);color:var(--tx)}' +
    '#rgbwh-root .rw-note.er{border-color:#6b2434;background:#1d1017}' +
    '#rgbwh-root .rw-note p{margin:6px 0 0;color:var(--mu);width:100%}' +
    '#rgbwh-root .rw-note.er b{color:var(--er)}' +
    '#rgbwh-root .rw-prog{width:100%;height:4px;border-radius:2px;background:var(--bg);overflow:hidden}' +
    '#rgbwh-root .rw-prog i{display:block;height:100%;background:linear-gradient(90deg,#6d28d9,#a855f7,#c084fc)}' +
    '#rgbwh-root .rw-spin{flex:none;width:16px;height:16px;border-radius:50%;border:2px solid var(--ln);border-top-color:var(--g);animation:rwspin .8s linear infinite}' +
    '@keyframes rwspin{to{transform:rotate(360deg)}}' +
    '#rgbwh-root .rw-row{display:flex;flex-wrap:wrap;gap:8px;width:100%;margin-top:8px}' +
    '#rgbwh-root .rw-btn{min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--ln);background:var(--p3);font-weight:700}' +
    '#rgbwh-root .rw-set{margin:0 0 12px;border:1px solid var(--ln);border-radius:14px;background:var(--p2)}' +
    '#rgbwh-root .rw-set>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;min-height:48px;padding:0 14px;font-weight:700}' +
    '#rgbwh-root .rw-set>summary::-webkit-details-marker{display:none}' +
    '#rgbwh-root .rw-set>summary:after{content:"+";color:var(--mu);font-size:22px;line-height:1}' +
    '#rgbwh-root .rw-set[open]>summary:after{content:"\\2212"}' +
    '#rgbwh-root .rw-set .in{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:2px 14px 14px}' +
    '#rgbwh-root .rw-f{display:flex;flex-direction:column;gap:4px;min-width:0}' +
    '#rgbwh-root .rw-f label{color:var(--mu);font-size:12px}' +
    '#rgbwh-root .rw-f input{width:100%;height:44px;padding:0 12px;border-radius:11px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);font-size:16px}' +
    '#rgbwh-root .rw-seg{grid-column:1/-1;display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--bg);border:1px solid var(--ln)}' +
    '#rgbwh-root .rw-seg button{flex:1;min-height:42px;padding:4px 8px;border:0;border-radius:9px;background:transparent;color:var(--mu);font-weight:700}' +
    '#rgbwh-root .rw-seg button.on{background:var(--p3);color:var(--tx);box-shadow:inset 0 0 0 1px var(--ln)}' +
    '#rgbwh-root .rw-tg{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px}' +
    '#rgbwh-root .rw-sw{position:relative;display:inline-block;flex:none;width:46px;height:28px}' +
    '#rgbwh-root .rw-sw input{position:absolute;top:0;left:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;z-index:1}' +
    '#rgbwh-root .rw-sw span{position:absolute;top:0;left:0;right:0;bottom:0;border-radius:14px;background:var(--bg);border:1px solid var(--ln)}' +
    '#rgbwh-root .rw-sw span:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:var(--mu);transition:transform .15s,background .15s}' +
    '#rgbwh-root .rw-sw input:checked+span{background:#10301f;border-color:#1f6b45}' +
    '#rgbwh-root .rw-sw input:checked+span:after{transform:translateX(18px);background:var(--g)}' +
    '#rgbwh-root .rw-list{display:flex;flex-direction:column;gap:8px}' +
    '#rgbwh-root .rw-card{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;background:var(--p2);border:1px solid var(--ln)}' +
    '#rgbwh-root .rw-route{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center}' +
    '#rgbwh-root .rw-vn{min-width:0}' +
    '#rgbwh-root .rw-vn b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-vn small{display:block;color:var(--mu);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-arrow{color:var(--mu);font-size:18px}' +
    '#rgbwh-root .rw-amts{display:flex;flex-wrap:wrap;gap:6px 16px}' +
    '#rgbwh-root .rw-a{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-variant-numeric:tabular-nums}' +
    '#rgbwh-root .rw-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}' +
    '#rgbwh-root .rw-info{min-width:0;color:var(--mu);font-size:12px}' +
    '#rgbwh-root .rw-go{flex:none;min-width:116px;min-height:46px;padding:0 22px;border-radius:12px;border:2px solid transparent;color:#fff;font-weight:800;background:linear-gradient(var(--p3),var(--p3)) padding-box,linear-gradient(90deg,#6d28d9,#a855f7,#c084fc) border-box}' +
    '#rgbwh-root .rw-go:active{transform:scale(.97)}' +
    '#rgbwh-root .rw-go:disabled{opacity:.6;cursor:default}' +
    '#rgbwh-root .rw-card.sent{opacity:.6}' +
    '#rgbwh-root .rw-card.sent .rw-go{background:#0f2a1c;border-color:#1f6b45;color:var(--ok);opacity:1}' +
    '#rgbwh-root .rw-card.err .rw-info{color:var(--er)}' +
    '@media(max-width:560px){#rgbwh-root .rw-foot{flex-direction:column;align-items:stretch}#rgbwh-root .rw-go{width:100%}}' +
    '#rgbwh-root .rw-v{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 12px;align-items:center;padding:11px 12px;border-radius:14px;background:var(--p2);border:1px solid var(--ln)}' +
    '#rgbwh-root .rw-v.off{opacity:.5}' +
    '#rgbwh-root .rw-v .bars{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}' +
    '#rgbwh-root .rw-bar{position:relative;height:22px;border-radius:7px;background:var(--bg);border:1px solid var(--ln);overflow:hidden}' +
    '#rgbwh-root .rw-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--c);opacity:.35}' +
    '#rgbwh-root .rw-bar em{position:absolute;left:7px;right:4px;top:0;line-height:20px;font-style:normal;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-vm{color:var(--mu);font-size:12px;text-align:right;white-space:nowrap}' +
    '#rgbwh-root .rw-dbg{margin-top:16px;color:var(--mu);font-size:12.5px}' +
    '#rgbwh-root .rw-dbg summary{cursor:pointer;min-height:40px;display:flex;align-items:center}' +
    '#rgbwh-root .rw-dbg textarea{width:100%;height:170px;padding:10px;border-radius:10px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);font:12px/1.4 ui-monospace,Menlo,Consolas,monospace}' +
    '#rgbwh-root .rw-toast{position:absolute;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));display:none;padding:12px 14px;border-radius:12px;background:#0b0d14;border:1px solid var(--g);box-shadow:0 10px 40px rgba(0,0,0,.7);text-align:center;font-weight:600;z-index:3}' +
    '#rgbwh-root .rw-toast.er{border-color:var(--er)}' +
    '#rgbwh-root.still *{animation:none!important}' +
    '@media(prefers-reduced-motion:reduce){#rgbwh-root *{animation:none!important}}';

  var ICON_REFRESH = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  var styleEl = document.createElement('style');
  styleEl.id = STYLE_ID;
  styleEl.appendChild(document.createTextNode(CSS));
  document.head.appendChild(styleEl);

  var root = document.createElement('div');
  root.id = ROOT_ID;
  if (!S.anim) { root.className = 'still'; }
  root.innerHTML =
    '<div class="rw-panel" role="dialog" aria-label="Balanceador de Armazéns">' +
      '<div class="rw-rgb"></div>' +
      '<div class="rw-head"><div class="rw-ttl"><b class="rw-title">Balanceador de Armazéns</b><span class="rw-sub" id="rw-sub"></span></div>' +
        '<button class="rw-ib" data-act="refresh" aria-label="Atualizar">' + ICON_REFRESH + '</button>' +
        '<button class="rw-ib" data-act="close" aria-label="Fechar">' + ICON_CLOSE + '</button></div>' +
      '<div class="rw-tabs" id="rw-tabs"></div>' +
      '<div class="rw-body" id="rw-body"><div id="rw-status"></div><div id="rw-tiles"></div><div id="rw-pane"></div>' +
        '<details class="rw-dbg" id="rw-dbg"><summary>Informação de diagnóstico</summary><textarea id="rw-dbg-text" readonly></textarea>' +
        '<div class="rw-row"><button class="rw-btn" data-act="copydbg">Copiar informação de diagnóstico</button></div></details></div>' +
      '<div class="rw-toast" id="rw-toast"></div>' +
    '</div>';
  document.body.appendChild(root);
  var prevOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';

  function q(sel) { return root.querySelector(sel); }

  function setStatus(kind, text, pct) {
    state.status = kind ? { kind: kind, text: text, pct: pct } : null;
    renderStatus();
  }
  function renderStatus() {
    var el = q('#rw-status');
    if (!el) { return; }
    var s = state.status, h = '';
    if (s) {
      h = '<div class="rw-note ' + s.kind + '">' + (s.kind === 'busy' ? '<i class="rw-spin"></i>' : '') +
        '<span>' + esc(s.text) + '</span>' + (s.pct != null ? '<div class="rw-prog"><i style="width:' + s.pct + '%"></i></div>' : '') + '</div>';
    } else if (state.errorHtml) {
      h = '<div class="rw-note er">' + state.errorHtml + '<div class="rw-row"><button class="rw-btn" data-act="refresh">Tentar novamente</button>' +
        '<button class="rw-btn" data-act="copydbg">Copiar informação de diagnóstico</button></div></div>';
    }
    el.innerHTML = h;
  }
  var toastTimer = null;
  function toast(msg, bad) {
    var el = q('#rw-toast');
    if (!el) { return; }
    el.textContent = msg; el.className = 'rw-toast' + (bad ? ' er' : ''); el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, bad ? 6000 : 3000);
  }
  function resourceIcon(k) {
    return '<span class="icon header ' + k + ' rw-resource-icon c-' + k + '" aria-hidden="true"></span>';
  }
  function chip(k, n) { return '<span class="rw-a c-' + k + '">' + resourceIcon(k) + fmt(n) + '</span>'; }

  function renderHeadSub() {
    var el = q('#rw-sub');
    if (!el) { return; }
    var vs = activeVillages();
    if (!vs.length) { el.textContent = state.loading ? 'A carregar\u2026' : 'Nenhuma aldeia carregada'; return; }
    var m = sum(vs.map(function (v) { return v.merch; }));
    el.textContent = vs.length + ' aldeias, ' + fmt(m) + ' mercadores disponíveis';
  }
  function renderTabs() {
    var tabs = [['balance', 'Equilibrar'], ['empty', 'Esvaziar'], ['coin', 'Cunhar'], ['villages', 'Aldeias']];
    q('#rw-tabs').innerHTML = tabs.map(function (t) {
      return '<button class="rw-tab' + (S.tab === t[0] ? ' on' : '') + '" data-act="tab" data-tab="' + t[0] + '"' + (state.sendingAll ? ' disabled' : '') + '>' + t[1] + '</button>';
    }).join('');
  }
  function renderTiles() {
    var el = q('#rw-tiles');
    if (!el) { return; }
    var vs = activeVillages();
    if (!vs.length) { el.innerHTML = ''; return; }
    var n = vs.length, capSum = sum(vs.map(function (v) { return v.cap; }));
    var h = '<div class="rw-tiles">';
    KEYS.forEach(function (k) {
      var tot = sum(vs.map(function (v) { return v.res[k]; }));
      var inc = sum(vs.map(function (v) { return v.inc[k]; }));
      var pct = capSum ? Math.min(100, tot / capSum * 100) : 0;
      h += '<div class="rw-tile c-' + k + '"><div class="l">' + resourceIcon(k) + LABEL[k] + '</div>' +
        '<div class="n">' + fmt(tot) + '</div><div class="s">média ' + short(tot / n) + (inc ? ', +' + short(inc) + ' a caminho' : '') + '</div>' +
        '<i class="bar" style="width:' + pct.toFixed(1) + '%"></i></div>';
    });
    h += '</div>';
    var m = sum(vs.map(function (v) { return v.merch; }));
    h += '<div class="rw-meta"><span><b>' + n + '</b> aldeias</span><span><b>' + fmt(m) + '</b> mercadores disponíveis</span>' +
      '<span>capacidade <b>' + fmt(m * S.capacity) + '</b></span></div>';
    el.innerHTML = h;
  }
  function numField(key, label) {
    return '<div class="rw-f"><label>' + label + '</label><input type="number" inputmode="numeric" min="0" data-num="' + key + '" value="' + (+S[key] || 0) + '"></div>';
  }
  function segField(key, a, b) {
    return '<div class="rw-seg">' + [a, b].map(function (o) {
      return '<button data-act="set" data-key="' + key + '" data-val="' + o[0] + '" class="' + (S[key] === o[0] ? 'on' : '') + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function boolField(key, label) {
    return '<div class="rw-tg"><span>' + label + '</span><label class="rw-sw"><input type="checkbox" data-bool="' + key + '"' + (S[key] ? ' checked' : '') + '><span></span></label></div>';
  }
  function settingsHTML() {
    var h = '<details class="rw-set" id="rw-set"' + (state.settingsOpen ? ' open' : '') + '><summary>' + (S.tab === 'empty' ? 'Definições de esvaziamento' : (S.tab === 'coin' ? 'Definições de cunhagem' : 'Definições de equilíbrio')) + '</summary><div class="in">';
    if (S.tab === 'coin') {
      h += '<p class="rw-help" style="grid-column:1/-1">Pesos relativos do custo de cunhagem no teu mundo. O script normaliza-os automaticamente.</p>' +
        numField('coinWood', 'Peso da Madeira (%)') + numField('coinStone', 'Peso da Argila (%)') + numField('coinIron', 'Peso do Ferro (%)') +
        numField('capacity', 'Recursos por mercador') + numField('minSend', 'Transporte mínimo (recursos)') +
        '<div class="rw-tg"><span>Repor predefinições</span><button class="rw-btn" data-act="reset">Repor</button></div>';
      return h + '</div></details>';
    } else if (S.tab === 'empty') {
      h += numField('srcPoints', 'Esvaziar aldeias acima de (pontos)') + numField('tgtPoints', 'Encher aldeias abaixo de (pontos)') +
        numField('keep', 'Manter em cada aldeia esvaziada') + numField('fillMax', 'Encher armazéns até (%)') +
        segField('matchBy', ['amount', 'Mais espaço livre primeiro'], ['distance', 'Mais próximas primeiro']);
    } else {
      h += segField('balanceBy', ['equal', 'Quantidade igual'], ['percent', 'Percentagem igual da capacidade']) +
        numField('fillMax', 'Encher armazéns até (%)') + numField('minSend', 'Transporte mínimo') +
        segField('matchBy', ['amount', 'Maiores excedentes primeiro'], ['distance', 'Mais próximas primeiro']);
    }
    if (S.tab === 'empty') { h += numField('minSend', 'Transporte mínimo'); }
    h += numField('capacity', 'Recursos por mercador') + boolField('countIncoming', 'Contar transportes já a caminho') +
      boolField('anim', 'Efeitos neon') +
      '<div class="rw-tg"><span>Repor predefinições</span><button class="rw-btn" data-act="reset">Repor</button></div>';
    return h + '</div></details>';
  }
  function cardHTML(t) {
    var f = t.from, to = t.to;
    var pts = function (v) { return v.points != null ? ', ' + short(v.points) + ' pontos' : ''; };
    var amts = KEYS.filter(function (k) { return t.amt[k] > 0; }).map(function (k) { return chip(k, t.amt[k]); }).join('');
    var info = t.status === 'error' ? esc(t.msg) : t.merchants + ' mercadores, ' + t.dist.toFixed(1) + ' campos';
    var label = t.status === 'sent' ? 'Enviado' : t.status === 'sending' ? 'A enviar\u2026' : t.status === 'error' ? 'Tentar novamente' : 'Enviar';
    return '<div class="rw-card ' + (t.status === 'sent' ? 'sent' : t.status === 'error' ? 'err' : '') + '" data-card="' + t.id + '">' +
      '<div class="rw-route"><div class="rw-vn"><b>' + esc(f.name) + '</b><small>(' + f.x + '|' + f.y + ')' + pts(f) + '</small></div>' +
      '<span class="rw-arrow">&rarr;</span>' +
      '<div class="rw-vn"><b>' + esc(to.name) + '</b><small>(' + to.x + '|' + to.y + ')' + pts(to) + '</small></div></div>' +
      '<div class="rw-amts">' + amts + '</div>' +
      '<div class="rw-foot"><div class="rw-info">' + info + '</div>' +
      '<button class="rw-go" data-act="send" data-tid="' + t.id + '"' + (t.status === 'sent' || t.status === 'sending' || state.sendingAll ? ' disabled' : '') + '>' + label + '</button></div></div>';
  }
  function updateCard(t) {
    var el = q('[data-card="' + t.id + '"]');
    if (!el) { return; }
    if (t.status === 'sent') {
      if (el.parentNode) { el.parentNode.removeChild(el); }
      return;
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = cardHTML(t);
    el.parentNode.replaceChild(tmp.firstChild, el);
  }
  function planSummary(p) {
    var tot = { wood: 0, stone: 0, iron: 0 }, mer = 0;
    p.transfers.forEach(function (t) { KEYS.forEach(function (k) { tot[k] += t.amt[k]; }); mer += t.merchants; });
    return '<div class="rw-meta"><span><b>' + p.transfers.length + '</b> transportes</span><span><b>' + fmt(tot.wood + tot.stone + tot.iron) +
      '</b> recursos</span><span><b>' + fmt(mer) + '</b> mercadores</span></div>';
  }
  function emptyMessage(p) {
    if (state.loading) { return ''; }
    if (p.kind === 'coin') {
      if (!p.info.target) { return 'Escolhe uma aldeia tua com Academia construída para definir o destino.'; }
      return 'Nenhuma aldeia tem recursos e mercadores disponíveis para enviar neste momento.';
    }
    if (p.kind === 'empty') {
      if (state.pointsStatus === 'loading') { return 'A ler os pontos das aldeias\u2026'; }
      if (state.pointsStatus === 'none') { return 'Não foi possível ler os pontos das aldeias. O modo Esvaziar não consegue distinguir aldeias grandes de pequenas. Carrega em Atualizar para tentar novamente.'; }
      if (!p.info.sources) { return 'Nenhuma aldeia tem mais de ' + fmt(S.srcPoints) + ' pontos. Reduz o limite «Esvaziar aldeias acima de».'; }
      if (!p.info.targets) { return 'Nenhuma aldeia tem menos de ' + fmt(S.tgtPoints) + ' pontos. Aumenta o limite «Encher aldeias abaixo de».'; }
      return 'Não há recursos para enviar neste momento. As aldeias grandes podem não ter mercadores livres ou recursos excedentários, ou as pequenas já podem estar cheias.';
    }
    if (p.info.villages < 2) { return 'Precisas de pelo menos duas aldeias para equilibrar os recursos.'; }
    return 'As aldeias já estão equilibradas ou não há mercadores livres neste momento.';
  }
  function renderPlanArea() {
    var el = q('#rw-plan');
    if (!el) { return; }
    var p = state.plan;
    if (!p) { el.innerHTML = ''; return; }
    var h = '';
    if (p.kind === 'coin') {
      var dest = p.info.target;
      h += '<p class="rw-help">' + (dest ? 'Destino: ' + esc(dest.name) + ' (' + dest.x + '|' + dest.y + '). ' + p.info.merchants + ' mercadores serão utilizados.' : 'Seleciona uma aldeia com Academia para calcular os envios.') + '</p>';
    }
    if (p.kind === 'empty') {
      h += '<p class="rw-help">' + p.info.sources + ' aldeias acima de ' + fmt(S.srcPoints) + ' pontos, ' + p.info.targets + ' abaixo de ' + fmt(S.tgtPoints) +
        (p.info.noPoints ? ', ' + p.info.noPoints + ' sem pontos conhecidos' : '') + '.</p>';
    }
    var pending = p.transfers.filter(function (t) { return t.status !== 'sent'; });
    var readyCount = pending.filter(function (t) { return t.status === 'ready'; }).length;
    if (pending.length) {
      var pendingPlan = { transfers: pending };
      h += planSummary(pendingPlan);
      if (readyCount > 0) {
        var allLabel = state.sendingAll
          ? 'A enviar ' + state.sendAllIndex + '/' + state.sendAllTotal + '\u2026'
          : 'Enviar tudo (' + readyCount + ')';
        h += '<div class="rw-row"><button class="rw-btn rw-send-all" data-act="sendall"' +
          (state.sendingAll ? ' disabled' : '') + '>' + allLabel + '</button></div>';
      }
      var left = p.unmet.wood + p.unmet.stone + p.unmet.iron;
      if (p.kind === 'balance' && left >= S.minSend) {
        h += '<p class="rw-help">Ainda falta depois desta ronda (acabaram os mercadores ou os excedentes): ' +
          KEYS.filter(function (k) { return p.unmet[k] > 0; }).map(function (k) { return short(p.unmet[k]) + ' ' + LABEL[k].toLowerCase(); }).join(', ') + '. Carrega em Atualizar quando os mercadores regressarem.</p>';
      }
      h += '<div class="rw-list">' + pending.map(cardHTML).join('') + '</div>';
    } else {
      var allSent = p.transfers.length && p.transfers.every(function (t) { return t.status === 'sent'; });
      h += '<div class="rw-note"><span>' + (allSent ? 'Todos os transportes calculados foram enviados.' : esc(emptyMessage(p))) + '</span></div>';
    }
    el.innerHTML = h;
  }
  function villagesHTML() {
    var vs = state.villages.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0) || (a.name < b.name ? -1 : 1); });
    if (!vs.length) { return '<div class="rw-note"><span>Ainda não há aldeias carregadas.</span></div>'; }
    return '<p class="rw-help">Desativa uma aldeia para a excluir de todos os planos.</p><div class="rw-list">' + vs.map(function (v) {
      var bad = issuesOf(v), off = isExcluded(v.id) || bad.length > 0;
      var bars = KEYS.map(function (k) {
        var pct = v.cap ? Math.min(100, v.res[k] / v.cap * 100) : 0;
        return '<div class="rw-bar c-' + k + '"><i style="width:' + pct.toFixed(1) + '%"></i><em>' + resourceIcon(k) + ' ' + fmt(v.res[k]) + '</em></div>';
      }).join('');
      var meta = '(' + v.x + '|' + v.y + ')' + (v.points != null ? ', ' + fmt(v.points) + ' pontos' : '') + (bad.length ? ', dados em falta: ' + bad.join(', ') : '');
      return '<div class="rw-v' + (off ? ' off' : '') + '"><label class="rw-sw"><input type="checkbox" data-vid="' + v.id + '"' + (isExcluded(v.id) || bad.length ? '' : ' checked') + (bad.length ? ' disabled' : '') + '><span></span></label>' +
        '<div class="rw-vn"><b>' + esc(v.name) + '</b><small>' + meta + '</small></div>' +
        '<div class="rw-vm">' + (v.merch == null ? '?' : v.merch) + (v.merchTotal != null ? '/' + v.merchTotal : '') + ' mercadores<br>armazém ' + short(v.cap) + '</div>' +
        '<div class="bars">' + bars + '</div></div>';
    }).join('') + '</div>';
  }
  var HELP = {
    balance: 'Equilibra os recursos para que todas as aldeias tenham uma quantidade semelhante. Cada envio utiliza a capacidade disponível dos mercadores da aldeia de origem.',
    empty: 'Transfere recursos das aldeias grandes para as pequenas, até ao limite dos mercadores livres e do espaço disponível nos armazéns.',
    coin: 'Envia recursos para a aldeia escolhida para cunhar moedas.'
  };
  function renderPane() {
    var el = q('#rw-pane');
    if (!el) { return; }
    if (state.loading || state.errorHtml) { el.innerHTML = ''; return; }
    if (S.tab === 'villages') { el.innerHTML = villagesHTML(); return; }
    if (S.tab === 'coin') { el.innerHTML = '<div id="rw-coin-placeholder"></div>' + settingsHTML() + '<div id="rw-plan"></div>'; renderCoinPane(); renderPlanArea(); return; }
    el.innerHTML = '<p class="rw-help">' + HELP[S.tab] + '</p>' + settingsHTML() + '<div id="rw-plan"></div>';
    renderPlanArea();
  }
  function debugText() {
    var v = state.sample, lines = [];
    lines.push('Balanceador de Armazéns • Deep Purple v' + VERSION);
    lines.push('Mundo ' + game_data.world + ', idioma ' + game_data.locale + ', dispositivo ' + (game_data.device || '?'));
    lines.push('Navegador: ' + navigator.userAgent);
    lines.push('Leitura através de: ' + (state.via || '-') + ', apresentação: ' + (state.layout || '-') + ', aldeias: ' + state.villages.length +
      ', utilizáveis: ' + activeVillages().length + ', pontos: ' + (state.pointsStatus || '-'));
    if (state.incomingNote) { lines.push('Transportes recebidos: ' + state.incomingNote); }
    if (v) { lines.push('Primeira aldeia: ' + JSON.stringify({ id: v.id, name: v.name, x: v.x, y: v.y, points: v.points, cap: v.cap, merch: v.merch, merchTotal: v.merchTotal, res: v.res, inc: v.inc })); }
    lines.push('--- registo');
    return lines.concat(LOG).join('\n');
  }
  function renderDebug() { var el = q('#rw-dbg-text'); if (el) { el.value = debugText(); } }
  function renderAll() {
    renderTabs(); renderHeadSub(); renderStatus(); renderTiles(); renderPane(); renderDebug();
  }
  function replan() {
    if (state.loading || !state.villages.length) { return; }
    var vs = activeVillages();
    state.plan = S.tab === 'empty' ? planEmpty(vs, opts()) : (S.tab === 'balance' ? planBalance(vs, opts()) : (S.tab === 'coin' ? planCoin(vs) : null));
    renderTiles(); renderHeadSub(); renderPlanArea(); renderDebug();
  }

  function closeUI() {
    state.closed = true;
    if (root.parentNode) { root.parentNode.removeChild(root); }
    if (styleEl.parentNode) { styleEl.parentNode.removeChild(styleEl); }
    document.documentElement.style.overflow = prevOverflow;
    document.removeEventListener('keydown', onKey, true);
  }
  root.__close = closeUI;
  function onKey(e) { if (e.key === 'Escape') { closeUI(); } }
  document.addEventListener('keydown', onKey, true);

  root.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t || !root.contains(t)) { if (e.target === root) { closeUI(); } return; }
    var act = t.getAttribute('data-act');
    if (state.sendingAll && act !== 'close') { return; }
    if (act === 'close') { closeUI(); }
    else if (act === 'refresh') { state.academyScanned = false; state.academies = []; state.pointsStatus = state.pointsStatus === 'ok' ? '' : state.pointsStatus; state.own = null; loadAll(); }
    else if (act === 'tab') {
      S.tab = t.getAttribute('data-tab'); saveSettings(); renderTabs(); renderPane();
      if (S.tab !== 'villages') { replan(); }
      if (S.tab === 'empty') { ensurePoints(); }
      if (S.tab === 'coin') { scanAcademies(); }
    }
    else if (act === 'set') { S[t.getAttribute('data-key')] = t.getAttribute('data-val'); saveSettings(); renderPane(); replan(); }
    else if (act === 'reset') {
      var keep = { tab: S.tab, excluded: S.excluded };
      S = loadDefaults(); S.tab = keep.tab; S.excluded = keep.excluded; saveSettings();
      root.className = S.anim ? '' : 'still'; renderPane(); replan();
    }
    else if (act === 'send') {
      var id = t.getAttribute('data-tid'), tr = null;
      if (state.plan) { state.plan.transfers.forEach(function (x) { if (x.id === id) { tr = x; } }); }
      if (tr) { sendTransfer(tr); }
    }
    else if (act === 'sendall') { sendAllTransfers(); }
    else if (act === 'academylist') { state.academyListOpen = !state.academyListOpen; if (state.academyListOpen) { scanAcademies(); } renderPane(); }
    else if (act === 'chooseacademy') { state.coinTargetId = +t.getAttribute('data-vid'); state.coinCoords = ''; state.academyListOpen = false; replan(); renderPane(); }
    else if (act === 'coinapply') { var cc = parseCoords(q('#rw-coin-coords') ? q('#rw-coin-coords').value : ''); if (!cc) { toast('Introduz coordenadas no formato 500|500.', true); } else { state.coinCoords = cc.x + '|' + cc.y; var applyCoords = function () { var match = state.academies.filter(function (a) { return a.x === cc.x && a.y === cc.y; })[0]; if (match) { state.coinTargetId = match.id; replan(); renderPane(); } else { state.coinCoords = ''; renderPane(); toast('Essa coordenada não corresponde a uma aldeia tua com Academia construída.', true); } }; if (!state.academyScanned) { if (state.academyLoading) { toast('A verificação das Academias ainda está a decorrer.', false); } else { toast('A verificar as aldeias com Academia…', false); scanAcademies().then(applyCoords); } } else { applyCoords(); } } }
    else if (act === 'copydbg') {
      var ta = q('#rw-dbg-text'), det = q('#rw-dbg');
      renderDebug();
      if (det) { det.open = true; }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(ta.value).then(function () { toast('Informação de diagnóstico copiada', false); }, function () { ta.select(); }); }
        else { ta.select(); document.execCommand('copy'); toast('Informação de diagnóstico copiada', false); }
      } catch (err) { try { ta.select(); } catch (e2) { /* ignore */ } }
    }
  });
  function loadDefaults() {
    var s = {}, k;
    for (k in DEFAULTS) { if (DEFAULTS.hasOwnProperty(k)) { s[k] = DEFAULTS[k]; } }
    s.excluded = [];
    return s;
  }
  var inputTimer = null;
  root.addEventListener('input', function (e) {
    if (state.sendingAll) { return; }
    var el = e.target;
    if (el.id === 'rw-coin-coords') { state.coinCoords = el.value; return; }
    var key = el.getAttribute && el.getAttribute('data-num');
    if (!key) { return; }
    var v = key.indexOf('coin') === 0 ? parseFloat(el.value) : parseInt(el.value, 10);
    S[key] = clampSetting(key, isNaN(v) ? 0 : v);
    saveSettings();
    clearTimeout(inputTimer);
    inputTimer = setTimeout(replan, 300);
  });
  root.addEventListener('change', function (e) {
    if (state.sendingAll) { return; }
    var el = e.target, b = el.getAttribute && el.getAttribute('data-bool'), vid = el.getAttribute && el.getAttribute('data-vid');
    if (b) {
      S[b] = !!el.checked; saveSettings();
      if (b === 'anim') { root.className = S.anim ? '' : 'still'; }
      if (b === 'countIncoming') { renderPane(); }
    } else if (vid) {
      var id = +vid, at = S.excluded.indexOf(id);
      if (el.checked && at >= 0) { S.excluded.splice(at, 1); }
      if (!el.checked && at < 0) { S.excluded.push(id); }
      saveSettings(); renderPane(); renderTiles(); renderHeadSub();
    }
  });
  root.addEventListener('toggle', function (e) {
    if (e.target && e.target.id === 'rw-set') { state.settingsOpen = !!e.target.open; }
  }, true);

  /* hooks for automated testing only (nothing happens unless a test page sets this up) */
  if (TEST) {
    TEST.api = {
      planBalance: planBalance, planEmpty: planEmpty, waterFill: waterFill, fairFill: fairFill, parseOverview: parseOverview,
      parseIncoming: parseIncoming, parseVillageList: parseVillageList, parseVillageTxt: parseVillageTxt,
      readMarketDoc: readMarketDoc, issuesOf: issuesOf, state: state, settings: function () { return S; }
    };
  }

  renderAll();
  loadAll();
})();
