/*!
 * Equilibrador de Armazéns RGB  v1.1.0  (script da barra rápida do Tribal Wars, PT-PT)
 *
 * Linha da barra rápida (depois de alojares este ficheiro):
 *   javascript:$.getScript("https://O-TEU-HOST/WHBalancerRGB.js");
 *
 *  - Equilibrar: nivela os recursos pelas tuas aldeias. Cada transporte tem o
 *    tamanho que os mercadores livres dessa aldeia conseguem levar.
 *  - Vazar:      passa recursos das aldeias com mais de N pontos para as aldeias
 *    com menos de M pontos (predefinição 10 000 / 8 000).
 *  - 1 toque = 1 transporte. O transporte enviado sai da lista, por isso podes
 *    tocar sempre no mesmo sítio para enviar o seguinte.
 *  - Opcional (nas Definições): "Enviar tudo" envia todos os transportes de
 *    seguida com um só toque. Vem DESLIGADO: os scripts só devem fazer 1 ação
 *    por clique e isto pode ser visto como automatização. Por tua conta e risco.
 *  - Lê a visão geral da Produção (computador e telemóvel/app). Se essa página
 *    não puder ser lida, lê a página de mercado de cada aldeia.
 *  - Só comunica com o teu próprio mundo de jogo. Sem servidores externos.
 */
(function () {
  'use strict';

  if (typeof game_data === 'undefined' || !document.body) {
    try { alert('Abre primeiro a p\u00e1gina de uma aldeia e depois executa o script.'); } catch (e) { /* ignore */ }
    return;
  }

  var VERSION = '1.1.0';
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
    try { console.log('[WH-RGB] ' + m); } catch (e) { /* ignore */ }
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
    try { return n.toLocaleString('pt-PT'); } catch (e) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
  }
  function short(n) {
    n = Math.round(n);
    if (n >= 1e6) { return (n / 1e6).toFixed(2).replace('.', ',') + 'M'; }
    if (n >= 1e4) { return Math.round(n / 1e3) + 'k'; }
    if (n >= 1e3) { return (n / 1e3).toFixed(1).replace('.', ',') + 'k'; }
    return String(n);
  }
  function plural(n, one, many) { return n === 1 ? one : many; }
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
    sendAll: false,       /* show the "Enviar tudo" button (several transports per tap) */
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
    if (s.tab !== 'balance' && s.tab !== 'empty' && s.tab !== 'villages') { s.tab = 'balance'; }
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
  var TID = 0; /* transport ids are unique for the whole session */
  function finalize(plan, vs, pairs, o) {
    var C = o.capacity;
    Object.keys(pairs).forEach(function (key) {
      var p = pairs[key];
      if (p.total <= 0) { return; }
      trimToFull(p.amt, C);
      var total = sum(p.amt);
      if (total <= 0 || total < o.minSend) { return; }
      var from = vs[p.i], to = vs[p.j];
      plan.transfers.push({
        id: 't' + (++TID), from: from, to: to,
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
  /* state                                                                  */
  /* ====================================================================== */
  var state = {
    villages: [], plan: null, loading: false, status: null, errorHtml: '',
    via: '', layout: '', pointsStatus: '', own: null, sendingId: null, lastSend: 0,
    closed: false, settingsOpen: false, incomingNote: '', sent: 0, sample: null,
    queue: [], pumpWait: null, run: null, lastTap: 0, confirmAll: 0, confirmAt: 0, confirmTimer: null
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
          else { notes.push('A vis\u00e3o geral da Produ\u00e7\u00e3o n\u00e3o tinha linhas leg\u00edveis.'); }
        } catch (e) {
          if (e.bot) { throw e; }
          log('Overview failed: ' + e.message);
          notes.push('Vis\u00e3o geral da Produ\u00e7\u00e3o: ' + e.message);
        }
      } else {
        notes.push('Conta Premium inativa: a usar a p\u00e1gina de mercado de cada aldeia.');
      }

      if (!villages.length) {
        setStatus('busy', 'A procurar as tuas aldeias\u2026');
        var own = await loadOwnVillages();
        villages = own.list.map(toVillage);
        via = 'Market pages (' + (own.via || 'no village list') + ')';
        layout = layout || 'n/a';
      }
      if (!villages.length) { throw new Error('N\u00e3o foram encontradas aldeias. ' + notes.join(' ')); }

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
          state.incomingNote = inc.rows + ' transport(s) on the way counted';
          log('Incoming: ' + inc.rows + ' rows -> ' + Object.keys(inc.map).length + ' villages');
        } catch (e3) {
          state.incomingNote = 'Could not read transports on the way';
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
    } catch (e) {
      state.loading = false;
      if (e && e.message === 'closed') { return; }
      log('Load failed: ' + (e && e.message));
      state.villages = []; state.plan = null;
      setStatus(null);
      if (e && e.bot) {
        state.errorHtml = '<b>O jogo est\u00e1 a mostrar uma verifica\u00e7\u00e3o anti-bot.</b><p>Resolve-a primeiro no jogo e depois carrega em Tentar novamente.</p>';
      } else {
        state.errorHtml = '<b>N\u00e3o foi poss\u00edvel ler as tuas aldeias.</b><p>' + esc((e && e.message) || 'Problema desconhecido') +
          '</p><p>Carrega em Tentar novamente. Se continuar a falhar, copia a info de depura\u00e7\u00e3o e envia-a a quem te fez este script.</p>';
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
  /* A tapped transport leaves the list straight away, so the next one slides under
     your finger. Transports reach the game one at a time, in the order they were
     tapped, with a short pause between them. If the game refuses one, it comes back
     into the list together with the reason. */
  var SEND_GAP = 300;   /* at least this many ms between two transports */
  var TAP_GAP = 250;    /* a second tap this fast is taken for an accidental double tap */

  function visibleTransfers(p) {
    return p ? p.transfers.filter(function (t) { return t.status === 'ready' || t.status === 'error'; }) : [];
  }
  function findTransfer(id) {
    var found = null;
    if (state.plan) { state.plan.transfers.forEach(function (x) { if (x.id === id) { found = x; } }); }
    return found;
  }
  function isBusy() { return !!(state.sendingId || state.queue.length || state.pumpWait); }
  /* book (+1) or give back (-1) what a transport moves, so every screen stays truthful while it is on its way */
  function applyTransfer(t, sign) {
    KEYS.forEach(function (k) { t.from.res[k] -= sign * t.amt[k]; t.to.inc[k] += sign * t.amt[k]; });
    if (sign > 0) { t.from.merch = Math.max(0, t.from.merch - t.merchants); } else { t.from.merch += t.merchants; }
  }
  function queueSend(t, inRun) {
    if (t.status !== 'ready' && t.status !== 'error') { return false; }
    applyTransfer(t, 1);
    t.status = 'queued'; t.msg = ''; t.inRun = !!inRun;
    state.queue.push(t);
    return true;
  }
  function cardBack(t) {
    if (state.closed) { return; }
    if (state.plan && state.plan.transfers.indexOf(t) >= 0) { renderPlanArea(); } else { replan(); }
  }
  /* hand transports that have not started yet back to the list */
  function releaseQueue(onlyRun) {
    var keep = [];
    state.queue.forEach(function (t) {
      if (onlyRun && !t.inRun) { keep.push(t); } else { applyTransfer(t, -1); t.status = 'ready'; t.inRun = false; }
    });
    state.queue = keep;
  }
  function stopRun(all) {
    if (state.run) { state.run.stopped = true; }
    releaseQueue(!all);
  }
  function startRun() {
    if (state.run) { return; }
    var list = visibleTransfers(state.plan);
    if (!list.length) { return; }
    state.run = { total: list.length, done: 0, failed: 0, stopped: false };
    list.forEach(function (t) { queueSend(t, true); });
    log('Send all: ' + list.length + ' transports');
    renderPlanArea(); renderTiles(); renderHeadSub();
    pump();
  }
  function endRun() {
    var r = state.run;
    if (!r) { return; }
    state.run = null;
    var ok = r.done - r.failed, msg;
    if (r.stopped) {
      var left = visibleTransfers(state.plan).length;
      msg = 'Envio interrompido: ' + ok + ' ' + plural(ok, 'enviado', 'enviados') + ', ' + left + ' por enviar.';
    } else {
      msg = 'Enviados ' + ok + ' de ' + r.total + (r.failed ? ' (' + r.failed + ' com erro)' : '') + '.';
    }
    log('Send all finished: ' + msg);
    toast(msg, r.stopped || r.failed > 0);
    renderPlanArea(); renderTiles(); renderHeadSub();
  }
  function pump() {
    if (state.closed || state.sendingId || state.pumpWait) { return; }
    if (!state.queue.length) { endRun(); return; }
    var wait = SEND_GAP - (Date.now() - state.lastSend);
    if (wait > 0) { state.pumpWait = setTimeout(function () { state.pumpWait = null; pump(); }, wait); return; }
    var t = state.queue.shift();
    postTransfer(t, function (ok, fatal) {
      if (t.inRun && state.run) { state.run.done++; if (!ok) { state.run.failed++; } }
      if (fatal) { stopRun(true); renderPlanArea(); renderTiles(); renderHeadSub(); }
      else if (!state.queue.length && !visibleTransfers(state.plan).length) { renderPlanArea(); }
      else { renderSummary(); }
      pump();
    });
  }
  function postTransfer(t, done) {
    state.sendingId = t.id; t.status = 'sending';
    var captured = null, origErr = null, finished = false, timer = null, poll = null;
    function restore() {
      if (origErr) { try { UI.ErrorMessage = origErr; } catch (e) { /* ignore */ } origErr = null; }
    }
    function finish(ok, msg, timedOut) {
      if (finished) { return; }
      finished = true; clearTimeout(timer); clearInterval(poll); restore();
      state.sendingId = null; state.lastSend = Date.now();
      if (ok) {
        t.status = 'sent'; t.msg = ''; state.sent++;
        if (!t.inRun) {
          toast(clean(msg) || 'Recursos enviados', false);
          try { if (typeof UI !== 'undefined' && UI.SuccessMessage) { UI.SuccessMessage(msg || 'Recursos enviados'); } } catch (e) { /* ignore */ }
        }
      } else {
        applyTransfer(t, -1);
        t.status = 'error'; t.msg = clean(msg) || 'O jogo n\u00e3o confirmou o transporte.';
        toast(t.msg, true);
      }
      log('Send ' + t.from.id + ' -> ' + t.to.id + ' ' + (ok ? 'ok' : 'failed: ' + t.msg));
      renderTiles(); renderHeadSub();
      if (!ok) { cardBack(t); }
      /* no answer at all, or a bot check on screen: do not push the rest of the queue into the same wall */
      done(ok, !ok && (!!timedOut || !!document.querySelector('#bot_check, .bot-protection-row')));
    }
    try {
      if (typeof UI !== 'undefined' && typeof UI.ErrorMessage === 'function') {
        origErr = UI.ErrorMessage;
        UI.ErrorMessage = function (m) { captured = clean(m); return origErr.apply(UI, arguments); };
      }
    } catch (e) { origErr = null; }
    poll = setInterval(function () { if (captured) { finish(false, captured); } }, 120);
    timer = setTimeout(function () {
      finish(false, captured || 'Sem confirma\u00e7\u00e3o do jogo. Verifica o mercado antes de tentares outra vez.', true);
    }, 10000);
    try {
      TribalWars.post('market', { ajaxaction: 'map_send', village: t.from.id },
        { target_id: t.to.id, wood: t.amt.wood, stone: t.amt.stone, iron: t.amt.iron },
        function (r) { finish(true, r && (r.message || r.success)); }, false);
    } catch (e2) { finish(false, (e2 && e2.message) || String(e2)); }
  }

  /* ====================================================================== */
  /* interface                                                              */
  /* ====================================================================== */
  var CSS = '' +
    '#rgbwh-root{--bg:#07080d;--p1:#0f111a;--p2:#161926;--p3:#1e2232;--ln:#272c40;--tx:#eceffa;--mu:#8e96b8;--r:#ff3d5a;--g:#2dff8c;--b:#3d8bff;--ok:#2dff8c;--er:#ff7088;' +
    'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:flex;justify-content:center;align-items:stretch;background:rgba(3,4,8,.93);' +
    'font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--tx);-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;text-align:left}' +
    '#rgbwh-root *,#rgbwh-root *:before,#rgbwh-root *:after{box-sizing:border-box}' +
    '#rgbwh-root button,#rgbwh-root input,#rgbwh-root textarea,#rgbwh-root summary{font:inherit;color:inherit;margin:0;letter-spacing:normal;text-transform:none;text-shadow:none}' +
    '#rgbwh-root button{cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation}' +
    '#rgbwh-root .rw-panel{position:relative;display:flex;flex-direction:column;width:100%;max-width:960px;min-height:0;background:var(--p1);overflow:hidden}' +
    '@media(min-width:780px){#rgbwh-root{padding:22px}#rgbwh-root .rw-panel{border:1px solid var(--ln);border-radius:20px;box-shadow:0 28px 90px rgba(0,0,0,.65)}}' +
    '#rgbwh-root .rw-rgb{flex:none;height:3px;background:linear-gradient(90deg,var(--r),var(--g),var(--b),var(--r));background-size:200% 100%;animation:rwslide 5s linear infinite}' +
    '@keyframes rwslide{to{background-position:200% 0}}' +
    '#rgbwh-root .rw-head{flex:none;display:flex;align-items:center;gap:8px;padding:12px 14px 10px;padding-top:max(12px,env(safe-area-inset-top))}' +
    '#rgbwh-root .rw-ttl{flex:1;min-width:0}' +
    '#rgbwh-root .rw-title{display:inline-block;font-size:20px;line-height:1.2;font-weight:800;background:linear-gradient(90deg,var(--r),var(--g),var(--b),var(--r));background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;animation:rwslide 5s linear infinite}' +
    '#rgbwh-root .rw-sub{display:block;margin-top:1px;color:var(--mu);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-ib{flex:none;width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:12px;border:1px solid var(--ln);background:var(--p2);color:var(--tx)}' +
    '#rgbwh-root .rw-ib svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '#rgbwh-root .rw-tabs{flex:none;display:flex;gap:6px;padding:0 14px 10px}' +
    '#rgbwh-root .rw-tab{flex:1;min-height:44px;border:1px solid var(--ln);border-radius:12px;background:var(--p2);color:var(--mu);font-weight:700}' +
    '#rgbwh-root .rw-tab.on{color:var(--tx);border:1px solid transparent;background:linear-gradient(var(--p3),var(--p3)) padding-box,linear-gradient(90deg,var(--r),var(--g),var(--b)) border-box}' +
    '#rgbwh-root .rw-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px 22px;padding-bottom:calc(22px + env(safe-area-inset-bottom,0px))}' +
    '#rgbwh-root .c-wood{--c:var(--g)}#rgbwh-root .c-stone{--c:var(--r)}#rgbwh-root .c-iron{--c:var(--b)}' +
    '#rgbwh-root .rw-ic{display:inline-block;flex:none;vertical-align:middle;' +
      '-webkit-filter:drop-shadow(1px 0 0 var(--c)) drop-shadow(-1px 0 0 var(--c)) drop-shadow(0 1px 0 var(--c)) drop-shadow(0 -1px 0 var(--c)) drop-shadow(0 0 3px var(--c));' +
      'filter:drop-shadow(1px 0 0 var(--c)) drop-shadow(-1px 0 0 var(--c)) drop-shadow(0 1px 0 var(--c)) drop-shadow(0 -1px 0 var(--c)) drop-shadow(0 0 3px var(--c))}' +
    '#rgbwh-root img.rw-ic{width:18px;height:18px;object-fit:contain}' +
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
    '#rgbwh-root .rw-prog i{display:block;height:100%;background:linear-gradient(90deg,var(--r),var(--g),var(--b))}' +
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
    '#rgbwh-root .rw-go{flex:none;min-width:116px;min-height:46px;padding:0 22px;border-radius:12px;border:2px solid transparent;color:#fff;font-weight:800;background:linear-gradient(var(--p3),var(--p3)) padding-box,linear-gradient(90deg,var(--r),var(--g),var(--b)) border-box}' +
    '#rgbwh-root .rw-go:active{transform:scale(.97)}' +
    '#rgbwh-root .rw-go:disabled{opacity:.6;cursor:default}' +
    '#rgbwh-root .rw-card.err .rw-info{color:var(--er)}' +
    '@media(max-width:560px){#rgbwh-root .rw-foot{flex-direction:column;align-items:stretch}#rgbwh-root .rw-go{width:100%}}' +
    '@media(max-width:560px){#rgbwh-root .rw-sumline{min-height:41px}}' +
    '#rgbwh-root .rw-v{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 12px;align-items:center;padding:11px 12px;border-radius:14px;background:var(--p2);border:1px solid var(--ln)}' +
    '#rgbwh-root .rw-v.off{opacity:.5}' +
    '#rgbwh-root .rw-v .bars{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}' +
    '#rgbwh-root .rw-bar{position:relative;height:26px;border-radius:7px;background:var(--bg);border:1px solid var(--ln);overflow:hidden}' +
    '#rgbwh-root .rw-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--c);opacity:.35}' +
    '#rgbwh-root .rw-bar em{position:absolute;left:5px;right:4px;top:0;bottom:0;display:flex;align-items:center;gap:5px;font-style:normal;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '#rgbwh-root .rw-bar em span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis}' +
    '#rgbwh-root .rw-vm{color:var(--mu);font-size:12px;text-align:right;white-space:nowrap}' +
    '#rgbwh-root .rw-dbg{margin-top:16px;color:var(--mu);font-size:12.5px}' +
    '#rgbwh-root .rw-dbg summary{cursor:pointer;min-height:40px;display:flex;align-items:center}' +
    '#rgbwh-root .rw-dbg textarea{width:100%;height:170px;padding:10px;border-radius:10px;border:1px solid var(--ln);background:var(--bg);color:var(--tx);font:12px/1.4 ui-monospace,Menlo,Consolas,monospace}' +
    '#rgbwh-root .rw-toast{position:absolute;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));display:none;padding:12px 14px;border-radius:12px;background:#0b0d14;border:1px solid var(--g);box-shadow:0 10px 40px rgba(0,0,0,.7);text-align:center;font-weight:600;z-index:3;pointer-events:none}' +
    '#rgbwh-root .rw-toast.er{border-color:var(--er)}' +
    '#rgbwh-root .rw-all{display:block;width:100%;min-height:48px;margin:0 0 12px;padding:0 16px;border-radius:12px;border:2px solid transparent;color:#fff;font-weight:800;background:linear-gradient(var(--p3),var(--p3)) padding-box,linear-gradient(90deg,var(--r),var(--g),var(--b)) border-box}' +
    '#rgbwh-root .rw-all:active{transform:scale(.98)}' +
    '#rgbwh-root .rw-all.ask{background:linear-gradient(#3b1a24,#3b1a24) padding-box,linear-gradient(90deg,var(--r),var(--g),var(--b)) border-box}' +
    '#rgbwh-root .rw-run{margin:0 0 12px}' +
    '#rgbwh-root .rw-run .rw-btn{margin-left:auto;min-height:38px}' +
    '#rgbwh-root .rw-warn{grid-column:1/-1;margin:-4px 0 0;color:var(--mu);font-size:12px}' +
    '#rgbwh-root.still *{animation:none!important}' +
    '@media(prefers-reduced-motion:reduce){#rgbwh-root *{animation:none!important}}';

  var ICON_REFRESH = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  /* ---- resource icons: the game's own icons, outlined in the resource's RGB colour ---- */
  var ICON_FILE = { wood: 'holz.png', stone: 'lehm.png', iron: 'eisen.png' };
  /* last-resort drawings, used only if neither the game's icon classes nor its image files can be found */
  var ICON_SVG = {
    wood: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><rect x="2" y="5" width="11" height="8" rx="2" fill="#8a5a2b"/><ellipse cx="13" cy="9" rx="3" ry="4" fill="#d9a05b" stroke="#6b4220" stroke-width="1"/><ellipse cx="13" cy="9" rx="1.2" ry="1.9" fill="none" stroke="#6b4220" stroke-width=".8"/></svg>',
    stone: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><rect x="1.5" y="3" width="9" height="5" rx="1" fill="#c0603f"/><rect x="11.5" y="3" width="5" height="5" rx="1" fill="#d27a58"/><rect x="1.5" y="9.5" width="5" height="5" rx="1" fill="#d27a58"/><rect x="7.5" y="9.5" width="9" height="5" rx="1" fill="#a94f33"/></svg>',
    iron: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><path d="M3 14l2-7h8l2 7z" fill="#9fb0c4" stroke="#5d6b7d" stroke-width="1" stroke-linejoin="round"/><path d="M5.2 7h7.6l-.8 2H6z" fill="#d6e0ec"/></svg>'
  };
  function svgUri(x) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(x); }
  function detectIcons() {
    try {
      var bases = ['icon header', 'icon mheader'];
      for (var b = 0; b < bases.length; b++) {
        var ok = true;
        for (var i = 0; i < KEYS.length && ok; i++) {
          var p = document.createElement('span');
          p.className = bases[b] + ' ' + KEYS[i];
          p.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
          document.body.appendChild(p);
          var bg = window.getComputedStyle(p).backgroundImage;
          ok = !!bg && bg !== 'none' && p.offsetWidth > 0 && p.offsetHeight > 0;
          document.body.removeChild(p);
        }
        if (ok) { return { mode: 'class', cls: bases[b] }; }
      }
      if (typeof image_base === 'string' && image_base) {
        return { mode: 'img', base: image_base.charAt(image_base.length - 1) === '/' ? image_base : image_base + '/' };
      }
    } catch (e) { /* fall through to the drawings */ }
    return { mode: 'svg' };
  }
  var ICON = detectIcons();
  function iconHTML(k) {
    if (ICON.mode === 'class') { return '<span class="rw-ic c-' + k + ' ' + ICON.cls + ' ' + k + '" title="' + LABEL[k] + '"></span>'; }
    var src = ICON.mode === 'img' ? ICON.base + ICON_FILE[k] : svgUri(ICON_SVG[k]);
    return '<img class="rw-ic c-' + k + '" src="' + esc(src) + '" data-ic="' + k + '" title="' + LABEL[k] + '" alt="" draggable="false">';
  }

  var styleEl = document.createElement('style');
  styleEl.id = STYLE_ID;
  styleEl.appendChild(document.createTextNode(CSS));
  document.head.appendChild(styleEl);

  var root = document.createElement('div');
  root.id = ROOT_ID;
  if (!S.anim) { root.className = 'still'; }
  root.innerHTML =
    '<div class="rw-panel" role="dialog" aria-label="Equilibrador de armaz\u00e9ns">' +
      '<div class="rw-rgb"></div>' +
      '<div class="rw-head"><div class="rw-ttl"><b class="rw-title">Equilibrador de armaz\u00e9ns</b><span class="rw-sub" id="rw-sub"></span></div>' +
        '<button class="rw-ib" data-act="refresh" aria-label="Atualizar">' + ICON_REFRESH + '</button>' +
        '<button class="rw-ib" data-act="close" aria-label="Fechar">' + ICON_CLOSE + '</button></div>' +
      '<div class="rw-tabs" id="rw-tabs"></div>' +
      '<div class="rw-body" id="rw-body"><div id="rw-status"></div><div id="rw-tiles"></div><div id="rw-pane"></div>' +
        '<details class="rw-dbg" id="rw-dbg"><summary>Info de depura\u00e7\u00e3o</summary><textarea id="rw-dbg-text" readonly></textarea>' +
        '<div class="rw-row"><button class="rw-btn" data-act="copydbg">Copiar info de depura\u00e7\u00e3o</button></div></details></div>' +
      '<div class="rw-toast" id="rw-toast"></div>' +
    '</div>';
  document.body.appendChild(root);
  /* if an icon image cannot be loaded, swap in the drawing instead */
  root.addEventListener('error', function (e) {
    var im = e.target;
    if (im && im.tagName === 'IMG' && im.getAttribute('data-ic') && !im.getAttribute('data-fb')) {
      im.setAttribute('data-fb', '1'); im.src = svgUri(ICON_SVG[im.getAttribute('data-ic')]);
    }
  }, true);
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
        '<button class="rw-btn" data-act="copydbg">Copiar info de depura\u00e7\u00e3o</button></div></div>';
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
  function chip(k, n) { return '<span class="rw-a c-' + k + '">' + iconHTML(k) + fmt(n) + '</span>'; }

  function renderHeadSub() {
    var el = q('#rw-sub');
    if (!el) { return; }
    var vs = activeVillages();
    if (!vs.length) { el.textContent = state.loading ? 'A carregar\u2026' : 'Nenhuma aldeia carregada'; return; }
    var m = sum(vs.map(function (v) { return v.merch; }));
    el.textContent = vs.length + ' ' + plural(vs.length, 'aldeia', 'aldeias') + ', ' + fmt(m) + ' ' + plural(m, 'mercador livre', 'mercadores livres');
  }
  function renderTabs() {
    var tabs = [['balance', 'Equilibrar'], ['empty', 'Vazar'], ['villages', 'Aldeias']];
    q('#rw-tabs').innerHTML = tabs.map(function (t) {
      return '<button class="rw-tab' + (S.tab === t[0] ? ' on' : '') + '" data-act="tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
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
      h += '<div class="rw-tile c-' + k + '"><div class="l">' + iconHTML(k) + LABEL[k] + '</div>' +
        '<div class="n">' + fmt(tot) + '</div><div class="s">m\u00e9dia ' + short(tot / n) + (inc ? ', +' + short(inc) + ' a caminho' : '') + '</div>' +
        '<i class="bar" style="width:' + pct.toFixed(1) + '%"></i></div>';
    });
    h += '</div>';
    var m = sum(vs.map(function (v) { return v.merch; }));
    h += '<div class="rw-meta rw-sumline"><span><b>' + n + '</b> ' + plural(n, 'aldeia', 'aldeias') + '</span><span><b>' + fmt(m) + '</b> ' + plural(m, 'mercador livre', 'mercadores livres') + '</span>' +
      '<span>podem transportar <b>' + fmt(m * S.capacity) + '</b></span></div>';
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
    var h = '<details class="rw-set" id="rw-set"' + (state.settingsOpen ? ' open' : '') + '><summary>' + (S.tab === 'empty' ? 'Defini\u00e7\u00f5es de Vazar' : 'Defini\u00e7\u00f5es de Equilibrar') + '</summary><div class="in">';
    if (S.tab === 'empty') {
      h += numField('srcPoints', 'Vazar aldeias acima de (pontos)') + numField('tgtPoints', 'Encher aldeias abaixo de (pontos)') +
        numField('keep', 'Manter em cada aldeia vazada') + numField('fillMax', 'Encher armaz\u00e9ns at\u00e9 (%)') +
        segField('matchBy', ['amount', 'Mais espa\u00e7o livre primeiro'], ['distance', 'Mais pr\u00f3ximas primeiro']);
    } else {
      h += segField('balanceBy', ['equal', 'Quantidade igual'], ['percent', '% igual do armaz\u00e9m']) +
        numField('fillMax', 'Encher armaz\u00e9ns at\u00e9 (%)') + numField('minSend', 'Transporte m\u00ednimo') +
        segField('matchBy', ['amount', 'Maiores primeiro'], ['distance', 'Mais pr\u00f3ximas primeiro']);
    }
    if (S.tab === 'empty') { h += numField('minSend', 'Transporte m\u00ednimo'); }
    h += numField('capacity', 'Recursos por mercador') + boolField('countIncoming', 'Contar transportes j\u00e1 a caminho') +
      boolField('anim', 'Anima\u00e7\u00e3o RGB') +
      boolField('sendAll', 'Ativar \u201cEnviar tudo\u201d') +
      '<p class="rw-warn">Envia todos os transportes de seguida com um s\u00f3 toque. Os scripts s\u00f3 devem fazer 1 a\u00e7\u00e3o por clique, por isso o jogo pode ver isto como automatiza\u00e7\u00e3o. Usa por tua conta e risco.</p>' +
      '<div class="rw-tg"><span>Repor valores predefinidos</span><button class="rw-btn" data-act="reset">Repor</button></div>';
    return h + '</div></details>';
  }
  function cardHTML(t) {
    var f = t.from, to = t.to;
    var pts = function (v) { return v.points != null ? ', ' + short(v.points) + ' pts' : ''; };
    var amts = KEYS.filter(function (k) { return t.amt[k] > 0; }).map(function (k) { return chip(k, t.amt[k]); }).join('');
    var info = t.status === 'error' ? esc(t.msg) : t.merchants + ' ' + plural(t.merchants, 'mercador', 'mercadores') + ', ' + t.dist.toFixed(1).replace('.', ',') + ' campos';
    var label = t.status === 'error' ? 'Repetir' : 'Enviar';
    return '<div class="rw-card ' + (t.status === 'error' ? 'err' : '') + '" data-card="' + t.id + '">' +
      '<div class="rw-route"><div class="rw-vn"><b>' + esc(f.name) + '</b><small>(' + f.x + '|' + f.y + ')' + pts(f) + '</small></div>' +
      '<span class="rw-arrow">&rarr;</span>' +
      '<div class="rw-vn"><b>' + esc(to.name) + '</b><small>(' + to.x + '|' + to.y + ')' + pts(to) + '</small></div></div>' +
      '<div class="rw-amts">' + amts + '</div>' +
      '<div class="rw-foot"><div class="rw-info">' + info + '</div>' +
      '<button class="rw-go" data-act="send" data-tid="' + t.id + '">' + label + '</button></div></div>';
  }
  /* a sent transport leaves the list: the next card slides into its place */
  function removeCard(t) {
    var el = q('[data-card="' + t.id + '"]');
    if (el && el.parentNode) { el.parentNode.removeChild(el); }
    var list = q('#rw-list');
    if (list && !list.children.length) { renderPlanArea(); } else { renderSummary(); }
  }
  function doneMessage() {
    var p = state.plan, pending = p ? p.transfers.filter(function (t) { return t.status === 'queued' || t.status === 'sending'; }).length : 0;
    return pending ? 'A enviar os \u00faltimos transportes\u2026' : 'Tudo enviado! Carrega em atualizar quando os mercadores voltarem para ver se h\u00e1 mais.';
  }
  function emptyMessage(p) {
    if (state.loading) { return ''; }
    if (p.kind === 'empty') {
      if (state.pointsStatus === 'loading') { return 'A ler os pontos das aldeias\u2026'; }
      if (state.pointsStatus === 'none') { return 'N\u00e3o foi poss\u00edvel ler os pontos das aldeias, por isso o modo Vazar n\u00e3o consegue distinguir aldeias grandes de pequenas. Carrega em atualizar para tentar de novo.'; }
      if (!p.info.sources) { return 'Nenhuma aldeia tem mais de ' + fmt(S.srcPoints) + ' pontos. Baixa o valor de \u201cVazar aldeias acima de\u201d.'; }
      if (!p.info.targets) { return 'Nenhuma aldeia tem menos de ' + fmt(S.tgtPoints) + ' pontos. Aumenta o valor de \u201cEncher aldeias abaixo de\u201d.'; }
      return 'Nada para enviar neste momento. As aldeias grandes podem n\u00e3o ter mercadores livres nem recursos, ou as pequenas j\u00e1 est\u00e3o cheias.';
    }
    if (p.info.villages < 2) { return 'Precisas de pelo menos duas aldeias para equilibrar.'; }
    return 'As tuas aldeias j\u00e1 est\u00e3o equilibradas ou nenhuma aldeia tem mercadores livres neste momento.';
  }
  function sendAllHTML(vis) {
    var r = state.run;
    if (r) {
      var pct = r.total ? Math.round(r.done / r.total * 100) : 0;
      return '<div class="rw-note rw-run"><i class="rw-spin"></i><span>' +
        (r.stopped ? 'A parar\u2026' : 'A enviar ' + Math.min(r.total, r.done + 1) + ' de ' + r.total + '\u2026') + '</span>' +
        (r.stopped ? '' : '<button class="rw-btn" data-act="stoprun">Parar</button>') +
        '<div class="rw-prog"><i style="width:' + pct + '%"></i></div></div>';
    }
    if (!vis.length) { return ''; }
    var ask = state.confirmAll === vis.length;
    return '<button class="rw-all' + (ask ? ' ask' : '') + '" data-act="sendall">' +
      (ask ? 'Toca outra vez para enviar ' + vis.length + ' ' + plural(vis.length, 'transporte', 'transportes') : 'Enviar tudo (' + vis.length + ')') + '</button>';
  }
  function renderSummary() {
    var el = q('#rw-sum');
    if (!el) { return; }
    var p = state.plan;
    if (!p || !p.transfers.length) { el.innerHTML = ''; return; }
    var vis = visibleTransfers(p), tot = 0, mer = 0, sentN = 0;
    p.transfers.forEach(function (t) { if (t.status === 'sent') { sentN++; } });
    vis.forEach(function (t) { tot += t.total; mer += t.merchants; });
    var h = '<div class="rw-meta rw-sumline"><span><b>' + vis.length + '</b> por enviar</span><span><b>' + fmt(tot) + '</b> recursos</span>' +
      '<span><b>' + fmt(mer) + '</b> ' + plural(mer, 'mercador', 'mercadores') + '</span>' +
      '<span><b>' + sentN + '</b> ' + plural(sentN, 'enviado', 'enviados') + '</span></div>';
    if (S.sendAll) { h += sendAllHTML(vis); }
    el.innerHTML = h;
  }
  function renderPlanArea() {
    var el = q('#rw-plan');
    if (!el) { return; }
    var p = state.plan;
    if (!p) { el.innerHTML = ''; return; }
    var h = '';
    if (p.kind === 'empty') {
      h += '<p class="rw-help">' + p.info.sources + ' ' + plural(p.info.sources, 'aldeia', 'aldeias') + ' acima de ' + fmt(S.srcPoints) + ' pontos, ' +
        p.info.targets + ' abaixo de ' + fmt(S.tgtPoints) +
        (p.info.noPoints ? ', ' + p.info.noPoints + ' com pontos desconhecidos' : '') + '.</p>';
    }
    if (p.transfers.length) {
      h += '<div id="rw-sum"></div>';
      var left = p.unmet.wood + p.unmet.stone + p.unmet.iron;
      if (p.kind === 'balance' && left >= S.minSend) {
        h += '<p class="rw-help">Ainda em falta depois desta ronda (acabaram os mercadores ou o excedente): ' +
          KEYS.filter(function (k) { return p.unmet[k] > 0; }).map(function (k) { return short(p.unmet[k]) + ' ' + LABEL[k].toLowerCase(); }).join(', ') + '. Carrega em atualizar quando os mercadores voltarem.</p>';
      }
      var vis = visibleTransfers(p);
      h += vis.length ? '<div class="rw-list" id="rw-list">' + vis.map(cardHTML).join('') + '</div>'
                      : '<div class="rw-note"><span>' + esc(doneMessage()) + '</span></div>';
    } else {
      h += '<div class="rw-note"><span>' + esc(emptyMessage(p)) + '</span></div>';
    }
    el.innerHTML = h;
    renderSummary();
  }
  var ISSUE = { id: 'id', storage: 'armaz\u00e9m', merchants: 'mercadores' };
  function villagesHTML() {
    var vs = state.villages.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0) || (a.name < b.name ? -1 : 1); });
    if (!vs.length) { return '<div class="rw-note"><span>Ainda n\u00e3o h\u00e1 aldeias carregadas.</span></div>'; }
    return '<p class="rw-help">Desativa uma aldeia para a deixar fora de todos os planos.</p><div class="rw-list">' + vs.map(function (v) {
      var bad = issuesOf(v), off = isExcluded(v.id) || bad.length > 0;
      var bars = KEYS.map(function (k) {
        var pct = v.cap ? Math.min(100, v.res[k] / v.cap * 100) : 0;
        return '<div class="rw-bar c-' + k + '"><i style="width:' + pct.toFixed(1) + '%"></i><em>' + iconHTML(k) + '<span>' + fmt(v.res[k]) + '</span></em></div>';
      }).join('');
      var meta = '(' + v.x + '|' + v.y + ')' + (v.points != null ? ', ' + fmt(v.points) + ' pts' : '') +
        (bad.length ? ', em falta: ' + bad.map(function (b) { return ISSUE[b] || b; }).join(', ') : '');
      return '<div class="rw-v' + (off ? ' off' : '') + '"><label class="rw-sw"><input type="checkbox" data-vid="' + v.id + '"' + (isExcluded(v.id) || bad.length ? '' : ' checked') + (bad.length ? ' disabled' : '') + '><span></span></label>' +
        '<div class="rw-vn"><b>' + esc(v.name) + '</b><small>' + meta + '</small></div>' +
        '<div class="rw-vm">' + (v.merch == null ? '?' : v.merch) + (v.merchTotal != null ? '/' + v.merchTotal : '') + ' mercadores<br>armaz\u00e9m ' + short(v.cap) + '</div>' +
        '<div class="bars">' + bars + '</div></div>';
    }).join('') + '</div>';
  }
  var HELP = {
    balance: 'Equilibra os teus recursos para que cada aldeia fique com uma parte justa. Cada Enviar move o que os mercadores livres dessa aldeia conseguem transportar. Os transportes enviados saem da lista.',
    empty: 'Passa recursos das tuas aldeias grandes para as pequenas, dentro do que os mercadores livres e o espa\u00e7o livre nos armaz\u00e9ns permitirem. Os transportes enviados saem da lista.'
  };
  function renderPane() {
    var el = q('#rw-pane');
    if (!el) { return; }
    if (state.loading || state.errorHtml) { el.innerHTML = ''; return; }
    if (S.tab === 'villages') { el.innerHTML = villagesHTML(); return; }
    el.innerHTML = '<p class="rw-help">' + HELP[S.tab] + '</p>' + settingsHTML() + '<div id="rw-plan"></div>';
    renderPlanArea();
  }
  function debugText() {
    var v = state.sample, lines = [];
    lines.push('Warehouse balancer RGB v' + VERSION);
    lines.push('World ' + game_data.world + ', locale ' + game_data.locale + ', device ' + (game_data.device || '?'));
    lines.push('Browser: ' + navigator.userAgent);
    lines.push('Read via: ' + (state.via || '-') + ', layout: ' + (state.layout || '-') + ', villages: ' + state.villages.length +
      ', usable: ' + activeVillages().length + ', points: ' + (state.pointsStatus || '-'));
    lines.push('Sent: ' + state.sent + ', queued: ' + state.queue.length + ', icons: ' + ICON.mode);
    if (state.incomingNote) { lines.push('Incoming: ' + state.incomingNote); }
    if (v) { lines.push('First village: ' + JSON.stringify({ id: v.id, name: v.name, x: v.x, y: v.y, points: v.points, cap: v.cap, merch: v.merch, merchTotal: v.merchTotal, res: v.res, inc: v.inc })); }
    lines.push('--- log');
    return lines.concat(LOG).join('\n');
  }
  function renderDebug() { var el = q('#rw-dbg-text'); if (el) { el.value = debugText(); } }
  function renderAll() {
    renderTabs(); renderHeadSub(); renderStatus(); renderTiles(); renderPane(); renderDebug();
  }
  function replan() {
    if (state.loading || !state.villages.length) { return; }
    state.confirmAll = 0;
    var vs = activeVillages();
    state.plan = S.tab === 'empty' ? planEmpty(vs, opts()) : (S.tab === 'balance' ? planBalance(vs, opts()) : null);
    renderTiles(); renderHeadSub(); renderPlanArea(); renderDebug();
  }

  function closeUI() {
    state.closed = true;
    clearTimeout(state.pumpWait); clearTimeout(state.confirmTimer);
    if (state.queue.length) {
      var pending = state.queue.length; state.queue = [];
      try { if (typeof UI !== 'undefined' && UI.InfoMessage) { UI.InfoMessage('Equilibrador: envio cancelado, ficaram ' + pending + ' ' + plural(pending, 'transporte', 'transportes') + ' por enviar.'); } } catch (e) { /* ignore */ }
    }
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
    if (!t || !root.contains(t)) { if (e.target === root && !isBusy()) { closeUI(); } return; }
    var act = t.getAttribute('data-act');
    if (act === 'close') { closeUI(); }
    else if (act === 'refresh') {
      if (isBusy()) { toast('Aguarda que os envios terminem.', true); return; }
      state.pointsStatus = state.pointsStatus === 'ok' ? '' : state.pointsStatus; state.own = null; loadAll();
    }
    else if (act === 'tab') {
      S.tab = t.getAttribute('data-tab'); saveSettings(); renderTabs(); renderPane();
      if (S.tab !== 'villages') { replan(); }
      if (S.tab === 'empty') { ensurePoints(); }
    }
    else if (act === 'set') { S[t.getAttribute('data-key')] = t.getAttribute('data-val'); saveSettings(); renderPane(); replan(); }
    else if (act === 'reset') {
      var keep = { tab: S.tab, excluded: S.excluded };
      S = loadDefaults(); S.tab = keep.tab; S.excluded = keep.excluded; saveSettings();
      root.className = S.anim ? '' : 'still'; renderPane(); replan();
    }
    else if (act === 'send') {
      var now = Date.now();
      if (now - state.lastTap < TAP_GAP) { return; }
      var tr = findTransfer(t.getAttribute('data-tid'));
      if (tr && queueSend(tr, false)) {
        state.lastTap = now;
        removeCard(tr); renderTiles(); renderHeadSub();
        pump();
      }
    }
    else if (act === 'sendall') {
      if (!S.sendAll || state.run) { return; }
      var vis = visibleTransfers(state.plan);
      if (!vis.length) { return; }
      var nowAll = Date.now();
      if (state.confirmAll === vis.length) {
        if (nowAll - state.confirmAt < 500) { return; } /* a double tap must not count as the confirmation */
        clearTimeout(state.confirmTimer); state.confirmAll = 0;
        startRun();
      } else {
        clearTimeout(state.confirmTimer);
        state.confirmAll = vis.length; state.confirmAt = nowAll;
        state.confirmTimer = setTimeout(function () { state.confirmAll = 0; renderSummary(); }, 5000);
        renderSummary();
      }
    }
    else if (act === 'stoprun') { stopRun(false); renderPlanArea(); }
    else if (act === 'copydbg') {
      var ta = q('#rw-dbg-text'), det = q('#rw-dbg');
      renderDebug();
      if (det) { det.open = true; }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(ta.value).then(function () { toast('Info de depura\u00e7\u00e3o copiada', false); }, function () { ta.select(); }); }
        else { ta.select(); document.execCommand('copy'); toast('Info de depura\u00e7\u00e3o copiada', false); }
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
    var el = e.target, key = el.getAttribute && el.getAttribute('data-num');
    if (!key) { return; }
    var v = parseInt(el.value, 10);
    S[key] = clampSetting(key, isNaN(v) ? 0 : v);
    saveSettings();
    clearTimeout(inputTimer);
    inputTimer = setTimeout(replan, 300);
  });
  root.addEventListener('change', function (e) {
    var el = e.target, b = el.getAttribute && el.getAttribute('data-bool'), vid = el.getAttribute && el.getAttribute('data-vid');
    if (b) {
      S[b] = !!el.checked; saveSettings();
      if (b === 'anim') { root.className = S.anim ? '' : 'still'; }
      if (b === 'countIncoming') { renderPane(); }
      if (b === 'sendAll') { state.confirmAll = 0; renderSummary(); }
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
