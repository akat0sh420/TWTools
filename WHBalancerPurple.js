/*
  Warehouse Balancer, purple edition (Tribal Wars)

  - Works on any Tribal Wars domain (tribalwars.com.pt, .net, .com.br ...)
  - Reads the Production overview, so it needs a Premium Account
  - Quickbar link:
      javascript:$.getScript("https://YOUR-HOST/WHBalancerPurple.js");
  - Settings are remembered per world. Colours live in the first CSS rule below.
*/
(function ($) {
  'use strict';
  if (typeof game_data === 'undefined' || !$) { alert('Open a Tribal Wars village page first.'); return; }

  /* ---- things you may want to tweak ---- */
  const DEFAULTS = { mode: 'balance', donor: 10000, recv: 8000, keep: 0, fill: 100 };
  const CARRY = 1000;     // resources one merchant carries
  const DELAY = 350;      // ms between two sends
  const MIN_ORDER = 500;  // orders smaller than this are skipped

  const ID = 'wbp-root', KEY = 'wbp_cfg_' + game_data.world;
  const RES = [['wood', 'Wood'], ['stone', 'Clay'], ['iron', 'Iron']];
  const cfg = Object.assign({}, DEFAULTS);
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* ignore */ }
  let V = [], plan = { rows: [], nD: 0, nR: 0, flow: {} };

  /* ---- helpers ---- */
  const SEP = /^(pt|es|de|it|nl|tr|ro)/i.test(game_data.locale || '') ? '.' : ',';
  const num = s => parseInt(String(s).replace(/\D/g, ''), 10);
  const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, SEP);
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n));
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ } };

  /* the game's own icon sprites; emoji only if the sprites can't render here */
  const ICO = {}, EMO = { wood: '🪵', stone: '🧱', iron: '⛏️', trader: '🚚' };
  ['wood', 'stone', 'iron', 'trader'].forEach(r => {
    const e = $('<span class="icon header ' + r + '">').appendTo('body');
    ICO[r] = e.css('background-image') !== 'none'; e.remove();
  });
  const ic = r => ICO[r] ? '<span class="icon header ' + r + '"></span>' : '<span class="ei">' + EMO[r] + '</span>';

  /* ---- styles ---- */
  const CSS = `
#wbp-root{--void:#05020a;--ink:#0b0614;--surf:#120a20;--ln:rgba(139,92,246,.22);--pu:#8b5cf6;--pd:#5b21b6;--tx:#efe9ff;--mu:#9d8fc7;--ok:#4ade80;--er:#fb7185;
position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:10px;
background:radial-gradient(800px 420px at 50% -8%,rgba(124,58,237,.34),transparent 70%),rgba(2,1,6,.94);
font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--tx);-webkit-text-size-adjust:100%}
#wbp-root *{box-sizing:border-box;text-shadow:none}
#wbp-root .c{position:relative;width:min(920px,100%);max-height:100%;display:flex;flex-direction:column;overflow:hidden;background:var(--ink);border:1px solid var(--ln);border-radius:18px;box-shadow:0 0 0 1px #000,0 24px 80px rgba(91,33,182,.45)}
#wbp-root .h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid var(--ln)}
#wbp-root .h .t{flex:1;min-width:0}
#wbp-root .h b{display:block;font:700 20px/1.15 "Palatino Linotype",Palatino,"Book Antiqua","Noto Serif",serif}
#wbp-root .h small{display:block;margin-top:2px;color:var(--mu);font-size:12px}
#wbp-root button{font-family:inherit;margin:0;cursor:pointer;-webkit-appearance:none;appearance:none;-webkit-tap-highlight-color:transparent;text-transform:none;letter-spacing:normal}
#wbp-root button:focus-visible,#wbp-root input:focus-visible{outline:2px solid #a78bfa;outline-offset:2px}
#wbp-root .ib{width:42px;height:42px;padding:0;border-radius:12px;border:1px solid var(--ln);background:transparent;color:var(--tx);font-size:18px;line-height:1}
#wbp-root .ib:hover{background:rgba(139,92,246,.2)}
#wbp-root .b{flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:14px 16px 22px;display:flex;flex-direction:column;gap:14px}
#wbp-root .tot{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#wbp-root .tl{position:relative;padding:12px 12px 15px;border-radius:14px;background:var(--surf);border:1px solid var(--ln);overflow:hidden}
#wbp-root .tl .top{display:flex;align-items:center;gap:6px;color:var(--mu);font-size:12.5px}
#wbp-root .tl .n{margin-top:6px;font:700 clamp(16px,4.6vw,27px)/1.15 "Palatino Linotype",Palatino,"Book Antiqua","Noto Serif",serif;font-variant-numeric:lining-nums tabular-nums}
#wbp-root .tl .s{margin-top:2px;color:var(--mu);font-size:11.5px}
#wbp-root .tl .bar{position:absolute;left:0;bottom:0;display:block;height:3px;width:0;background:linear-gradient(90deg,var(--pd),var(--pu));box-shadow:0 0 12px var(--pu);transition:width .8s ease}
#wbp-root .sh{display:none}
#wbp-root .set{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
#wbp-root .seg{grid-column:1/-1;display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--void);border:1px solid var(--ln)}
#wbp-root .seg button{flex:1;min-height:50px;padding:6px 10px;border:0;border-radius:10px;background:transparent;color:var(--mu);font-size:15px;font-weight:700}
#wbp-root .seg button small{display:block;margin-top:1px;font-size:11.5px;font-weight:400}
#wbp-root .seg button.on{background:var(--pd);color:#fff;box-shadow:0 0 0 1px var(--pu),0 6px 20px rgba(124,58,237,.45)}
#wbp-root .f label{display:block;margin-bottom:4px;color:var(--mu);font-size:12px}
#wbp-root .f input{width:100%;height:44px;padding:0 12px;border-radius:11px;border:1px solid var(--ln);background:var(--void);color:var(--tx);font-size:16px;-moz-appearance:textfield}
#wbp-root .f input::-webkit-inner-spin-button{-webkit-appearance:none}
#wbp-root .sum{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;min-height:20px;color:var(--mu);font-size:13px}
#wbp-root .chip{display:inline-flex;align-items:center;gap:4px;color:var(--tx);font-weight:600;font-variant-numeric:tabular-nums}
#wbp-root .v{border:1px solid var(--ln);border-radius:14px;background:var(--surf)}
#wbp-root .v.fl{border-left:3px solid var(--pu)}
#wbp-root .v+.v{margin-top:8px}
#wbp-root .vh{display:grid;grid-template-columns:1fr auto;gap:8px 12px;align-items:center;padding:12px;cursor:pointer}
#wbp-root .vn{min-width:0}
#wbp-root .vn b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px}
#wbp-root .vn small{display:flex;flex-wrap:wrap;align-items:center;gap:2px 12px;margin-top:2px;color:var(--mu);font-size:12px}
#wbp-root .fb{display:inline-block;margin-right:8px;padding:1px 7px;border-radius:6px;background:var(--pd);color:#fff;font-size:11px;font-weight:700;vertical-align:1px}
#wbp-root .am{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 14px}
#wbp-root .go{min-width:96px;height:44px;padding:0 18px;border:0;border-radius:12px;color:#fff;font-size:15px;font-weight:700;background:linear-gradient(135deg,#8b5cf6,#5b21b6);box-shadow:0 6px 20px rgba(124,58,237,.45)}
#wbp-root .go:disabled{opacity:.6;cursor:default;box-shadow:none}
#wbp-root .go.ok{background:#14532d}
#wbp-root .vd{display:none;padding:2px 12px 8px;border-top:1px solid var(--ln)}
#wbp-root .v.open .vd{display:block}
#wbp-root .o{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:9px 0}
#wbp-root .o+.o{border-top:1px solid rgba(139,92,246,.12)}
#wbp-root .o .st{width:20px;color:var(--mu);font-size:12px;font-weight:700}
#wbp-root .o .st.ok{color:var(--ok);font-size:15px}
#wbp-root .o .st.er{color:var(--er);font-size:15px}
#wbp-root .o .to{flex:1 1 170px;min-width:0}
#wbp-root .o .to small{margin-left:6px;color:var(--mu)}
#wbp-root .em{padding:22px 14px;text-align:center;color:var(--mu);border:1px dashed var(--ln);border-radius:14px}
#wbp-root .em.er{color:var(--er)}
#wbp-root .sp{display:inline-block;width:13px;height:13px;margin-right:8px;border:2px solid rgba(167,139,250,.3);border-top-color:var(--pu);border-radius:50%;vertical-align:-2px;animation:wbps .7s linear infinite}
#wbp-root .sk{color:transparent!important;border-radius:6px;background:linear-gradient(90deg,#1b0f33,#2f1860,#1b0f33);background-size:200% 100%;animation:wbpk 1.2s linear infinite}
#wbp-root .tt{display:none;position:absolute;left:50%;bottom:16px;transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);padding:11px 16px;border-radius:12px;background:var(--void);border:1px solid var(--pu);box-shadow:0 10px 40px rgba(0,0,0,.7),0 0 24px rgba(139,92,246,.35);font-weight:600;text-align:center}
#wbp-root .tt.er{border-color:var(--er)}
#wbp-root .icon{display:inline-block;float:none;vertical-align:middle;flex:none}
#wbp-root .ei{font-size:16px;line-height:1}
@keyframes wbps{to{transform:rotate(360deg)}}
@keyframes wbpk{to{background-position:-200% 0}}
@media(max-width:640px){
#wbp-root{padding:0}
#wbp-root .c{width:100%;height:100%;border:0;border-radius:0}
#wbp-root .h{padding-top:max(14px,env(safe-area-inset-top))}
#wbp-root .b{padding-bottom:max(22px,env(safe-area-inset-bottom))}
#wbp-root .set{grid-template-columns:1fr 1fr}
#wbp-root .full{display:none}
#wbp-root .sh{display:inline}
}
@media(prefers-reduced-motion:reduce){#wbp-root *{animation:none!important;transition:none!important}}`;

  /* ---- read the Production overview ---- */
  function parse($d) {
    const out = [];
    $d.find('#production_table tr').each(function () {
      const $r = $(this), $vn = $r.find('.quickedit-vn').first(), $td = $r.children('td');
      if (!$vn.length) return;
      const label = $.trim($vn.find('.quickedit-label').first().text() || $vn.text());
      const c = label.match(/\((\d+)\|(\d+)\)/);
      const id = +$vn.data('id') || +(($r.find('a[href*="village="]').attr('href') || '').match(/village=(\d+)/) || [])[1];
      const v = { id, name: label.replace(/\s*\(\d+\|\d+\).*$/, ''), x: c ? +c[1] : 0, y: c ? +c[2] : 0, pts: 0, cap: 0, m: 0, mt: 0, inb: { wood: 0, stone: 0, iron: 0 } };
      const ix = [];
      RES.forEach(([r]) => { const $e = $r.find('.' + r).first(); v[r] = num($e.text()); ix.push($td.index($e.closest('td'))); });
      const a = Math.min.apply(null, ix), z = Math.max.apply(null, ix);
      if (!id || a < 0 || RES.some(([r]) => isNaN(v[r]))) return;
      for (let i = a - 1; i >= 0; i--) { const t = $.trim($td.eq(i).text()); if (/^[\d.,\s]+$/.test(t)) { v.pts = num(t); break; } }
      const sl = []; let mk = false;
      $td.slice(z + 1).each(function () {
        const t = $.trim($(this).text()), m = t.match(/^(\d+)\s*\/\s*(\d+)$/);
        if (m) { if ($(this).find('a[href*="market"]').length) { v.m = +m[1]; v.mt = +m[2]; mk = true; } else sl.push(m); }
        else if (!v.cap && /^[\d.,\s]+$/.test(t) && num(t) >= 1000) v.cap = num(t);
      });
      if (!mk && sl[0]) { v.m = +sl[0][1]; v.mt = +sl[0][2]; }
      if (v.cap) out.push(v);
    });
    return out;
  }

  /* PLANNER-START */
  function makePlan(V, cfg) {
    const D = V.filter(v => v.pts >= cfg.donor);
    const Rc = V.filter(v => v.pts < cfg.recv && v.pts < cfg.donor);
    const empty = cfg.mode === 'empty', keep = Math.max(0, +cfg.keep || 0);
    const fill = Math.min(100, Math.max(1, +cfg.fill || 100)) / 100;
    const pool = D.concat(Rc), capSum = pool.reduce((a, v) => a + v.cap, 0) || 1;
    const rho = {}, flow = { wood: 0, stone: 0, iron: 0 };
    RES.forEach(([r]) => { rho[r] = pool.reduce((a, v) => a + v[r] + v.inb[r], 0) / capSum; });

    // what every donor is willing to give, capped by its free merchants
    const rows = D.map(d => {
      const p = { d, orders: [], tot: { wood: 0, stone: 0, iron: 0 }, need: 0, sup: {}, full: RES.some(([r]) => d[r] >= d.cap * 0.95) };
      let s = 0;
      RES.forEach(([r]) => { p.sup[r] = Math.max(0, d[r] - Math.max(keep, empty ? 0 : Math.ceil(rho[r] * d.cap))); s += p.sup[r]; });
      const lim = d.m * CARRY;
      if (s > lim) RES.forEach(([r]) => { p.sup[r] = Math.floor(p.sup[r] * lim / s); });
      return p;
    });

    // match donors to receivers, one resource at a time (biggest first = fewest orders)
    RES.forEach(([r]) => {
      const A = rows.map(p => [p, p.sup[r]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      const B = Rc.map(v => [v, Math.max(0, Math.floor(v.cap * (empty ? fill : Math.min(fill, rho[r]))) - v[r] - v.inb[r])]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      const sA = A.reduce((a, x) => a + x[1], 0), sB = B.reduce((a, x) => a + x[1], 0), F = Math.min(sA, sB);
      if (F <= 0) return;
      A.forEach(x => { x[1] = Math.floor(x[1] * F / sA); });
      B.forEach(x => { x[1] = Math.floor(x[1] * F / sB); });
      let i = 0, j = 0;
      while (i < A.length && j < B.length) {
        const q = Math.min(A[i][1], B[j][1]);
        if (q > 0) {
          const p = A[i][0], to = B[j][0];
          let o = p.orders.find(x => x.to === to);
          if (!o) { o = { to, wood: 0, stone: 0, iron: 0 }; p.orders.push(o); }
          o[r] += q;
        }
        A[i][1] -= q; B[j][1] -= q;
        if (A[i][1] <= 0) i++;
        if (B[j][1] <= 0) j++;
      }
    });

    // merge per target, respect merchants, drop crumbs
    rows.forEach(p => {
      p.orders.forEach(o => { o.n = o.wood + o.stone + o.iron; });
      p.orders = p.orders.filter(o => o.n >= MIN_ORDER).sort((a, b) => b.n - a.n);
      let left = p.d.m;
      p.orders.forEach(o => {
        if (Math.ceil(o.n / CARRY) > left) {
          const k = left * CARRY / o.n;
          RES.forEach(([r]) => { o[r] = Math.floor(o[r] * k); });
          o.n = o.wood + o.stone + o.iron;
        }
        o.need = Math.ceil(o.n / CARRY); left -= o.need;
      });
      p.orders = p.orders.filter(o => o.n >= MIN_ORDER);
      p.need = p.orders.reduce((a, o) => a + o.need, 0);
      p.orders.forEach(o => RES.forEach(([r]) => { p.tot[r] += o[r]; flow[r] += o[r]; }));
    });

    const total = p => p.tot.wood + p.tot.stone + p.tot.iron;
    return { rows: rows.filter(p => p.orders.length).sort((a, b) => (b.full - a.full) || (total(b) - total(a))), nD: D.length, nR: Rc.length, flow };
  }
  /* PLANNER-END */

  /* ---- interface ---- */
  $('#' + ID + ',#wbp-css').remove(); $(document).off('.wbp');
  const prevOverflow = document.body.style.overflow;
  $('<style id="wbp-css">').text(CSS).appendTo('head');

  const field = (k, l) => '<div class="f"><label>' + l + '</label><input data-k="' + k + '" type="number" inputmode="numeric" min="0" value="' + (+cfg[k] || 0) + '"></div>';
  const tile = a => '<div class="tl"><div class="top">' + ic(a[0]) + a[1] + '</div><div class="n sk" id="wbp-t-' + a[0] + '">&nbsp;</div><div class="s sk" id="wbp-s-' + a[0] + '">&nbsp;</div><i class="bar" id="wbp-b-' + a[0] + '"></i></div>';
  const $root = $('<div id="' + ID + '">').html(
    '<div class="c"><div class="h"><div class="t"><b>Warehouse Balancer</b><small id="wbp-sub"><span class="sp"></span>Counting your resources…</small></div>' +
    '<button class="ib" data-a="refresh" title="Refresh">↻</button><button class="ib" data-a="close" title="Close">✕</button></div>' +
    '<div class="b"><div class="tot">' + RES.map(tile).join('') + '</div>' +
    '<div class="set"><div class="seg"><button data-a="mode" data-m="balance">Balance<small>Send only the surplus</small></button><button data-a="mode" data-m="empty">Empty<small>Send everything</small></button></div>' +
    field('donor', 'Donors from (points)') + field('recv', 'Receivers below (points)') + field('keep', 'Keep in donors') + field('fill', 'Fill receivers to (%)') + '</div>' +
    '<div class="sum" id="wbp-sum"></div><div id="wbp-list"><div class="em"><span class="sp"></span>Reading all your villages…</div></div></div>' +
    '<div class="tt" id="wbp-tt"></div></div>').appendTo('body');
  document.body.style.overflow = 'hidden';

  const chips = o => RES.map(([r]) => o[r] ? '<span class="chip">' + ic(r) + short(o[r]) + '</span>' : '').join('');
  const orderHTML = o => '<div class="o"><span class="st ' + (o.st || '') + '" title="' + esc(o.err || '') + '">' + (o.st === 'ok' ? '✓' : o.st === 'er' ? '✕' : 'to') + '</span>' +
    '<div class="to"><b>' + esc(o.to.name) + '</b><small>(' + o.to.x + '|' + o.to.y + ')</small><small>' + fmt(o.to.pts) + ' pts</small></div><div class="am">' + chips(o) + '</div></div>';
  const cardHTML = p => {
    const d = p.d, n = p.orders.length, label = p.busy ? 'Sending…' : p.done ? 'Sent' : p.fail ? 'Retry' : 'Send';
    return '<div class="v' + (p.open ? ' open' : '') + (p.full ? ' fl' : '') + '" data-id="' + d.id + '"><div class="vh" data-a="toggle"><div class="vn"><b>' + (p.full ? '<span class="fb">Full</span>' : '') + esc(d.name) +
      '</b><small><span>(' + d.x + '|' + d.y + ')</span><span>' + fmt(d.pts) + ' pts</span><span>' + n + (n > 1 ? ' targets' : ' target') + '</span><span class="chip">' + ic('trader') + p.need + '</span></small></div>' +
      '<button class="go' + (p.done ? ' ok' : '') + '" data-a="send"' + (p.busy || p.done ? ' disabled' : '') + '>' + label + '</button><div class="am">' + chips(p.tot) + '</div></div>' +
      '<div class="vd">' + p.orders.map(orderHTML).join('') + '</div></div>';
  };
  const card = p => $root.find('.v[data-id="' + p.d.id + '"]').replaceWith(cardHTML(p));

  function renderTotals() {
    const cap = V.reduce((a, v) => a + v.cap, 0), mf = V.reduce((a, v) => a + v.m, 0), mt = V.reduce((a, v) => a + v.mt, 0);
    RES.forEach(([r]) => {
      const t = V.reduce((a, v) => a + v[r], 0), p = cap ? t / cap * 100 : 0;
      $('#wbp-t-' + r).removeClass('sk').html('<span class="full">' + fmt(t) + '</span><span class="sh">' + short(t) + '</span>');
      $('#wbp-s-' + r).removeClass('sk').text(p.toFixed(1) + '% of ' + short(cap));
      $('#wbp-b-' + r).css('width', Math.min(100, p) + '%');
    });
    $('#wbp-sub').text(V.length + ' villages, ' + mf + '/' + mt + ' merchants free');
  }

  function renderPlan() {
    plan = makePlan(V, cfg);
    const n = plan.rows.length;
    $('#wbp-sum').html('<span><b class="chip">' + plan.nD + '</b> donors</span><span><b class="chip">' + plan.nR + '</b> receivers</span>' +
      (n ? '<span>To send</span>' + chips(plan.flow) + '<span class="chip">' + ic('trader') + plan.rows.reduce((a, p) => a + p.need, 0) + '</span>' : ''));
    $('#wbp-list').html(n ? plan.rows.map(cardHTML).join('') : '<div class="em">' +
      (!plan.nD ? 'No village has ' + fmt(cfg.donor) + ' points or more. Lower “Donors from”.' :
        !plan.nR ? 'No village is below ' + fmt(cfg.recv) + ' points. Raise “Receivers below”.' :
          'Nothing to send. Receivers are full or at target, donors have nothing spare, or no merchants are free. Try Empty mode or a higher fill %.') + '</div>');
  }

  function fail(m) { $('#wbp-sub').text('Could not load your villages'); $('#wbp-list').html('<div class="em er">' + m + '</div>'); }

  function load() {
    $('#wbp-sub').html('<span class="sp"></span>Counting your resources…');
    RES.forEach(([r]) => { $('#wbp-t-' + r + ',#wbp-s-' + r).addClass('sk').html('&nbsp;'); $('#wbp-b-' + r).css('width', 0); });
    $('#wbp-sum').empty();
    $('#wbp-list').html('<div class="em"><span class="sp"></span>Reading all your villages…</div>');
    $.get('/game.php?village=' + game_data.village.id + '&screen=overview_villages&mode=prod&page=-1&group=0')
      .done(h => {
        V = parse($(new DOMParser().parseFromString(h, 'text/html')));
        if (!V.length) return fail('The Production overview could not be read. It needs a Premium Account, and the page must not be showing a bot check.');
        renderTotals(); renderPlan();
      })
      .fail(() => fail('The game did not answer. Tap ↻ to try again.'));
  }

  /* ---- sending ---- */
  const post = (from, o) => new Promise(res => {
    let fin = false;
    const done = (ok, msg) => { if (!fin) { fin = true; res({ ok, msg }); } };
    setTimeout(() => done(false, 'No answer from the game'), 9000);
    try {
      TribalWars.post('market', { ajaxaction: 'map_send', village: from }, { target_id: o.to.id, wood: o.wood, stone: o.stone, iron: o.iron },
        r => done(true, r && r.message), e => done(false, typeof e === 'string' ? e : 'Rejected by the game'));
    } catch (e) { done(false, String(e)); }
  });

  let tt;
  function toast(m, bad) {
    $('#wbp-tt').stop(true, true).text(m).toggleClass('er', !!bad).fadeIn(150);
    clearTimeout(tt); tt = setTimeout(() => $('#wbp-tt').fadeOut(300), 4500);
  }

  async function send(p) {
    if (p.busy) return;
    p.busy = true; p.fail = false; card(p);
    let ok = 0, bad = 0, err = '';
    for (const o of p.orders) {
      if (o.st === 'ok') continue;
      const r = await post(p.d.id, o);
      if (r.ok) {
        o.st = 'ok'; o.err = ''; ok++;
        RES.forEach(([k]) => { p.d[k] -= o[k]; o.to.inb[k] += o[k]; });
        p.d.m -= o.need;
      } else { o.st = 'er'; o.err = r.msg || 'Failed'; err = err || o.err; bad++; }
      card(p);
      await new Promise(z => setTimeout(z, DELAY));
    }
    p.busy = false; p.fail = bad > 0; p.done = !bad; card(p);
    toast(p.d.name + ': ' + (bad ? ok + ' sent, ' + bad + ' failed. ' + err : 'all ' + ok + ' orders sent'), bad > 0);
  }

  /* ---- wiring ---- */
  function close() { $root.remove(); $('#wbp-css').remove(); $(document).off('.wbp'); document.body.style.overflow = prevOverflow; }
  const setMode = () => $root.find('.seg button').each(function () { $(this).toggleClass('on', $(this).data('m') === cfg.mode); });

  $root.on('click', e => {
    if (e.target === $root[0]) return close();
    const $t = $(e.target).closest('[data-a]'); if (!$t.length) return;
    const a = $t.data('a'), $v = $t.closest('.v'), p = $v.length ? plan.rows.find(x => x.d.id === +$v.data('id')) : null;
    if (a === 'close') close();
    else if (a === 'refresh') load();
    else if (a === 'mode') { cfg.mode = $t.data('m'); setMode(); save(); renderPlan(); }
    else if (a === 'toggle' && p) { p.open = !p.open; $v.toggleClass('open', p.open); }
    else if (a === 'send' && p) send(p);
  });
  let deb;
  $root.on('input', '.f input', function () {
    cfg[$(this).data('k')] = Math.max(0, +this.value || 0);
    clearTimeout(deb); deb = setTimeout(() => { save(); if (V.length) renderPlan(); }, 250);
  });
  $(document).on('keydown.wbp', e => { if (e.key === 'Escape') close(); });

  setMode();
  load();
})(window.jQuery);
