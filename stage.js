'use strict';
/* ───── 站着的一身衣服：大图、影子、换上去的动作 ─────
   衣服是主角。底色是很浅的灰绿，深浅是量出来的：加上影子，最深的裤子和最白的鞋，边都看得清 */
const PAPER = '#e7eae4', PAPER_RGB = '231,234,228', FLOOR = 852;
/* 人像最上面到哪：没戴头的时候从领口量起，衣服能再大一点 */
const crown = () => headOn() ? BY : 50;
/* 弹簧：从 1 到 0，会过头一点再回来。w 是快慢，z 越小晃得越久 */
const spring = (t, w, z) => { if (t <= 0) return 1; const d = w * Math.sqrt(1 - z * z); return Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t)); };
const soft = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

/* 预先画好的一层层：动的时候只搬图，慢的手机也跟得上。sp = {c 图, x, y, w, h}，边都落在整像素上 */
const layers = new Map(), tk = i => i ? [i.id, i.T.s.toFixed(4), i.T.x.toFixed(1), i.T.y.toFixed(1)].join() : '';
function layer(name, k, [x, y, w, h], paint) {
  const key = k.toFixed(3) + name, old = layers.get(key); if (old) { layers.delete(key); layers.set(key, old); return old; }
  const X = Math.floor(x * k), Y = Math.floor(y * k), c = Seg.canvas(Math.ceil(w * k), Math.ceil(h * k)), g = pen(c); g.setTransform(k, 0, 0, k, -X, -Y); if (paint(g) === false) return null;
  const sp = { c, x: X / k, y: Y / k, w: c.width / k, h: c.height / k }; layers.set(key, sp);
  /* 最多留大约 1400 万个像素，旧的先丢，免得手机内存吃紧 */
  let sum = 0; layers.forEach(v => { sum += v.c.width * v.c.height; }); for (const [n, v] of layers) { if (sum < 14e6 || layers.size < 8) break; sum -= v.c.width * v.c.height; layers.delete(n); } return sp;
}
/* 落在身后墙上的影子：一层远而淡，一层贴着边。用四分之一大小画，省力 */
const CAST = [[30, 9, 18, .2], [5, 1, 3, .24]];
function cast(g, c, x, y, w, h, k, m = k) { const far = 9000; for (const [blur, ox, oy, a] of CAST) { g.shadowColor = 'rgba(0,0,0,' + a + ')'; g.shadowBlur = blur * k; g.shadowOffsetX = far + ox * k; g.shadowOffsetY = oy * k; g.drawImage(c, x - far / m, y, w, h); } g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0; }
const shade = (sp, k) => sp.shade || (sp.shade = (() => { const q = k / 4, m = 48, c = Seg.canvas(Math.ceil((sp.w + m * 2) * q), Math.ceil((sp.h + m * 2) * q)), g = pen(c); g.setTransform(q, 0, 0, q, 0, 0); cast(g, sp.c, m, m, sp.w, sp.h, q); return { c, soft: true, x: sp.x - m, y: sp.y - m, w: c.width / q, h: c.height / q }; })());
/* 鞋底在哪：量一次记住，人就按它站到地上 */
const lows = new Map();
function low(o) {
  if (!o.bottom && !o.shoe) return FLOOR; const key = [tk(o.top), tk(o.bottom), tk(o.shoe)].join('|'); if (lows.has(key)) return lows.get(key); if ([o.bottom, o.shoe].some(i => i && !source(i))) return FLOOR;
  const c = Seg.canvas(52, 104), g = c.getContext('2d', { willReadFrequently: true }); g.scale(.1, .1); drawLegs(g, o.bottom, o.shoe, lift(o.top, o.bottom), true); const d = g.getImageData(0, 0, 52, 104).data; let y = 103;
  const on = r => { for (let x = 0; x < 52; x++) if (d[(r * 52 + x) * 4 + 3] > 90) return true; return false; }; while (y > 0 && !on(y)) y--; const v = y ? y * 10 + 6 : FLOOR; lows.set(key, v); return v;
}
const LAYER = {
  top(o, k) { const t = o.top; return layer('t' + tk(t), k, [t.T.x - 20, t.T.y - 14, t.w * t.T.s + 40, t.h * t.T.s + 44], g => source(t) ? drawTop(g, t, k) : false); },
  bottom(o, k) { const b = o.bottom, up = lift(o.top, b); return layer('b' + tk(b) + tk(o.top), k, [b.T.x - 4, b.T.y + up - 4, b.w * b.T.s + 8, b.h * b.T.s + 8], g => { const im = source(b); if (!im) return false; if (o.top) waist(g, o.top); g.drawImage(im, b.T.x, b.T.y + up, b.w * b.T.s, b.h * b.T.s); }); },
  shoe(o, k) { return layer('s' + tk(o.shoe) + tk(o.bottom) + tk(o.top), k, [0, 560, 520, 340], g => source(o.shoe) ? drawShoe(g, o.shoe, o.bottom, lift(o.top, o.bottom)) : false); },
  head(o, k) { const m = headOn(); return m && layer('h' + tk(m) + (Me.opt.hide ? 1 : 0) + (o.top ? 1 : 0) + m.skin, k, [110, -190, 300, 400], g => source(m) ? drawHead(g, { top: o.top }, k, CX) : false); },
  look(o, k) { const l = looksOn(); return l.length ? layer('l' + l.map(tk).join('+'), k, [60, -190, 400, 760], g => l.every(m => source(m)) ? drawLook(g, { look: l }, k, CX) : false) : null; }
};
const RANGE = { top: o => [100, hemY(o.top)], bottom: o => [o.top ? hemY(o.top) - 20 : 330, 820], shoe: () => [770, 860] };
const floorShade = (g, a) => { const r = 128; g.save(); g.globalAlpha = a; g.translate(CX, FLOOR - 3); g.scale(1, .1); const s = g.createRadialGradient(0, 0, 0, 0, 0, r); s.addColorStop(0, 'rgba(0,0,0,.34)'); s.addColorStop(.55, 'rgba(0,0,0,.13)'); s.addColorStop(1, 'transparent'); g.fillStyle = s; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); };
/* 一条一条画：每条左右偏一点，布就会荡。n 从 0（肩、腰）到 1（下摆、裤脚） */
function cloth(g, sp, k, y0, y1, dx) {
  const px = Math.max(4, Math.round(8 * k)), N = v => Math.max(0, Math.min(1, (v - y0) / (y1 - y0)));
  if (Math.abs(dx(1)) < .3 && Math.abs(dx(0)) < .3) return g.drawImage(sp.c, sp.x, sp.y, sp.w, sp.h);
  for (let sy = 0; sy < sp.c.height; sy += px) {
    const sh = Math.min(px, sp.c.height - sy), y = sp.y + sy / k, h = sh / k, a = dx(N(y)), b = dx(N(y + h));
    g.save(); if (a || b) g.transform(1, 0, (b - a) / h, 1, a - (b - a) / h * y, 0); g.drawImage(sp.c, 0, sy, sp.c.width, sh, sp.x, y, sp.w, h); g.restore();
  }
}
/* 整身合成一张，带影子。对半比、冷静卡、退开只看衣服时用 */
function dressed(o, k) {
  const l = [o.top, o.bottom, o.shoe, ...withMe()].filter(Boolean); if (l.some(i => !source(i))) return null; const nx = o.nx == null ? '' : o.nx.toFixed(1);
  return layer('d' + [tk(o.top), tk(o.bottom), tk(o.shoe), nx, withMe().map(tk).join('+'), headOn() ? headOn().id : '', Me.opt.hide].join('|'), k, [0, -200, 520, 1120], g => { const c = Seg.canvas(g.canvas.width, g.canvas.height), q = pen(c); q.setTransform(g.getTransform()); drawOutfit(q, o, k); const h = shade({ c, x: 0, y: -200, w: c.width / k, h: c.height / k }, k); g.imageSmoothingQuality = 'low'; g.drawImage(h.c, h.x, h.y, h.w, h.h); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); });
}

/* 一块能换衣服的地方。tap(哪件, 方向) 换一件；locked(哪件) 时只晃一下不换 */
const WEAR = .26;
function Booth(canvas, { head = 44, foot = 20, alive, tap, locked }) {
  const box = canvas.parentElement; let cur = null, slots = {}, raf = 0, held = null, want = null, V = { s: 1, ox: 0, oy: 0 }, zoom = null;
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); }, clean = o => ({ top: o.top || null, bottom: o.bottom || null, shoe: o.shoe || null });
  function show(o) {
    const miss = KINDS.map(k => o[k]).filter(i => i && !source(i)); if (miss.some(i => { const p = pic(i); return p && !p.bad && !p.ok; })) { want = o; ready(miss).then(() => { if (want === o) show(o); }); if (cur) return; } else want = null;
    const from = cur, now = performance.now(), diff = KINDS.filter(k => o[k] !== (from || {})[k]); cur = clean(o); if (calm || !from) { slots = {}; held = null; return kick(); }
    /* 上下一起换：先提裤子，上衣稍晚一点落下来 */
    diff.reverse().forEach((k, i) => { const h = held && held.k === k ? held : null; slots[k] = { from: from[k], was: from, t0: now + i * 70, dir: h ? Math.sign(h.x) || 1 : 1, x0: h ? h.x : 0 }; if (h) held = null; }); kick();
  }
  const sway = (k, x) => { if (!calm) { slots[k] = { rest: true, t0: performance.now(), x0: x || 0, dir: Math.random() < .5 ? 1 : -1 }; kick(); } };
  /* 穿上：上衣从肩上落下来，裤子从下面提上去，鞋踩进来。整件都看得见，停下以后下摆轻轻荡一下 */
  const FROM = { top: -64, bottom: 40, shoe: -26 };
  function wear(k, s, t, out) {
    if (out) { const a = 1 - soft(t / .09); return { y: 0, al: a, sh: a, far: 0, f: () => s.x0 || 0 }; }
    const u = Math.max(0, t - .12), w = k === 'shoe' ? 0 : s.dir * 7 * Math.exp(-u / .17) * Math.sin(u * 15), a = Math.min(1, .78 + t / .07);
    return { y: FROM[k] * spring(t, 21, .76), al: a, sh: Math.min(1, t / WEAR), far: Math.max(0, 1 - t / WEAR), f: n => (s.x0 || 0) * .25 * spring(t, 20, .7) + w * Math.pow(n, 1.6) };
  }
  function draw(now) {
    raf = 0; if (!cur || !alive()) { slots = {}; held = zoom = null; return; } const d = dpr(), w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; const W = Math.round(w * d), H = Math.round(h * d); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const g = pen(canvas), s = Math.min((h - (head.call ? head() : head) - foot) / (FLOOR - crown()), w / BW), k = s * d, ox = Math.round(W / 2 - CX * k), oy = Math.round((h - foot) * d - FLOOR * k); V = { s, w, h, ox: ox / d, oy: oy / d }; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    const T = {}; let busy = !!held; for (const q of KINDS) if (slots[q]) { T[q] = (now - slots[q].t0) / 1000; if (T[q] > .8) delete slots[q]; else busy = true; }
    /* 按住放大：放大到照片本来有的细节为止 */
    let z = 1, K = k; if (zoom) { const p = soft((now - zoom.t0) / 220), v = zoom.on ? p : 1 - p; z = 1 + (zoom.z - 1) * v; if (v < 1 || zoom.move) busy = true; if (zoom.on && p >= 1) K = k * zoom.z; if (!zoom.on && p >= 1) { zoom = null; z = 1; } }
    const base = (dy, i) => { const f = z * k / K; g.setTransform(1, 0, 0, 1, 0, 0); if (z !== 1) { g.translate(zoom.x * d, zoom.y * d); g.scale(z, z); g.translate(-zoom.x * d, -zoom.y * d); } g.transform(k, 0, 0, k, ox, oy); g.translate(0, Math.round(dy * k) / k); return f; }, down = o => FLOOR - low(o);
    const st = slots.top && !slots.top.rest && slots.top.was.top ? slots.top : null, e = st ? 1 - soft(T.top / WEAR) : 0, nx = neckX(cur.top) * (1 - e) + (st ? neckX(st.was.top) : 0) * e - CX, hy = down(cur) + (st ? (down(st.was) - down(cur)) * e : 0);
    const items = []; for (const q of ['shoe', 'bottom', 'top']) { const s = slots[q], t = T[q]; if (s && !s.rest && s.from) items.push({ q, o: s.was, m: wear(q, s, Math.max(0, t), true), s }); if (cur[q]) items.push({ q, o: cur, m: !s ? null : s.rest ? { y: 0, f: n => s.x0 * spring(t - n * n * .05, 19, .5) + (s.x0 ? 0 : s.dir * 9 * Math.pow(n, 1.6) * Math.exp(-t / .22) * Math.sin(t * 15)), al: 1, sh: 1, far: 0 } : wear(q, s, Math.max(0, t), false), s }); }
    const lift1 = i => { i.sp = LAYER[i.q](i.o, K); i.hold = held && held.k === i.q && i.o === cur && !i.m; return i.sp; }, live = items.filter(lift1), hs = headOn() ? LAYER.head(cur, K) : null, ls = LAYER.look(cur, K), blit = (sp, dy, dx) => { base(dy); g.imageSmoothingQuality = sp.soft ? 'low' : 'high'; g.drawImage(sp.c, sp.x + (dx || 0), sp.y, sp.w, sp.h); };
    if (live.some(i => i.q !== 'top')) { base(0); floorShade(g, 1); } if (hs) blit(shade(hs, K), hy, nx); if (ls) blit(shade(ls, K), hy, nx);
    g.imageSmoothingQuality = 'low'; live.forEach(({ sp, o, m, hold }) => { base(down(o) + (m ? m.y : 0)); g.globalAlpha = m ? m.sh : 1; const c = shade(sp, K), x = hold ? held.x : m ? m.f(.4) : 0; const v = m ? m.far : 0; g.drawImage(c.c, c.x + x + 8 * v, c.y + 20 * v, c.w, c.h); g.globalAlpha = 1; });
    g.imageSmoothingQuality = 'high'; ['bottom', 'top'].forEach(q => { if (!cur[q]) { base(0); ghost(g, q, s); } });
    const one = ({ q, sp, o, m, hold }) => { base(down(o) + (m ? m.y : 0)); if (hold) return cloth(g, sp, K, ...RANGE[q](o), n => held.x + (held.lag - held.x) * Math.pow(n, 1.4)); if (!m) return g.drawImage(sp.c, sp.x, sp.y, sp.w, sp.h); if (m.al <= .004) return; g.globalAlpha = m.al; cloth(g, sp, K, ...RANGE[q](o), m.f); g.globalAlpha = 1; };
    live.filter(i => i.q !== 'top').forEach(one); if (hs) blit(hs, hy, nx); live.filter(i => i.q === 'top').forEach(one); if (ls) blit(ls, hy, nx);
    if (held) held.lag += (held.x - held.lag) * .22; if (busy) kick(); else rest();
  }
  /* 停下来以后，趁空把“这套行”要用的大图先备好，点的时候马上就有 */
  let restT = 0; const rest = () => { clearTimeout(restT); const o = cur; if (canvas.id === 'allFig') restT = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (cur === o && alive() && !held && !raf) dressed(o, soloS(innerWidth, innerHeight) * dpr()); }), 380); };
  /* 手指直接碰衣服：点一下换下一件，左右拨也行，按住不动看细节 */
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const where = e => { const y = (at(e)[1] - V.oy) / V.s - (FLOOR - low(cur)); return cur.bottom && y > (cur.top ? hemY(cur.top) - 14 : 320) ? cur.shoe && y > 752 + lift(cur.top, cur.bottom) ? 'shoe' : 'bottom' : cur.top ? 'top' : 'bottom'; };
  const unzoom = () => { if (zoom && zoom.on) { zoom.on = false; zoom.move = false; zoom.t0 = performance.now(); box.classList.remove('near'); kick(); return true; } return false; };
  let holdT = 0;
  box.addEventListener('pointerdown', e => {
    if (!cur || e.button || e.target.closest('button,a')) return; const k = where(e); if (!cur[k]) return; held = { k, x: 0, lag: 0, sx: e.clientX, sy: e.clientY, v: 0, lx: e.clientX, lt: e.timeStamp, id: e.pointerId }; if (slots[k] && !slots[k].rest) slots[k].t0 -= 1e4; else delete slots[k]; try { box.setPointerCapture(e.pointerId); } catch (x) { /* 模拟的手指抓不住 */ } kick();
    const [x, y] = at(e); clearTimeout(holdT); holdT = setTimeout(() => { if (!held || Math.abs(held.x) * V.s > 8) return; const it = cur[held.k]; held = null; zoom = { on: true, x, y, z: Math.max(1.8, Math.min(3.2, 1.15 / it.T.s / (V.s * dpr()))), t0: performance.now(), id: e.pointerId }; box.classList.add('near'); kick(); }, 360);
  });
  box.addEventListener('pointermove', e => {
    if (zoom && zoom.on && zoom.id === e.pointerId) { [zoom.x, zoom.y] = at(e); return kick(); }
    if (!held || held.id !== e.pointerId) return; held.x = (e.clientX - held.sx) / V.s * (locked(held.k) ? .2 : .6); held.v = held.v * .5 + (e.clientX - held.lx) / Math.max(1, e.timeStamp - held.lt) * .5; held.lx = e.clientX; held.lt = e.timeStamp;
  });
  const up = e => {
    clearTimeout(holdT); if (unzoom()) return; if (!held || held.id !== e.pointerId) return; const h = held, px = e.clientX - h.sx, still = Math.abs(px) < 8, go = e.type === 'pointerup' && (still ? 1 : Math.abs(px) > 44 || Math.abs(h.v) > .35 ? (px < 0 ? 1 : -1) : 0);
    if (!go || locked(h.k)) { held = null; sway(h.k, h.x); if (go) tap(h.k, 0); return; }
    const was = cur; tap(h.k, go); if (cur === was && !want) { held = null; sway(h.k, h.x); }
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('contextmenu', e => e.preventDefault());
  return { show, sway, kick, view: () => V, clear() { layers.clear(); lows.clear(); kick(); }, reset() { cur = null; slots = {}; held = zoom = null; } };
}

/* ───── 选定：别的都退开，只剩这一身，看清楚了再回来。点一下马上回来 ───── */
let soloT = 0, soloEnd = null; const soloS = (w, h) => Math.min((h - 118) / (FLOOR - crown()), w / BW);
function solo(fig, V, o, line) {
  const el = $('solo'), c = el.firstElementChild, d = dpr(); clearTimeout(soloT); if (soloEnd) soloEnd(); el.hidden = false; $('soloT').textContent = line; const w = el.clientWidth, h = el.clientHeight, s = soloS(w, h), k = s * d; c.width = Math.round(w * d); c.height = Math.round(h * d);
  const g = pen(c), sp = dressed(o, k), foot = h - 78, dy = FLOOR - low(o); if (sp) { g.setTransform(k, 0, 0, k, Math.round(w * d / 2 - CX * k), Math.round(foot * d - FLOOR * k)); floorShade(g, 1); g.drawImage(sp.c, sp.x, sp.y + dy, sp.w, sp.h); }
  /* 从原来的位置、原来的大小走近；看完再走回去 */
  const src = fig.querySelector('canvas'), r = fig.getBoundingClientRect(), q = V.s / s, near = 'translate(' + (r.left + V.ox + CX * V.s - w / 2) + 'px,' + (r.top + V.oy + FLOOR * V.s - foot) + 'px) scale(' + q + ')', clear = 'rgba(' + PAPER_RGB + ',0)', full = 'rgba(' + PAPER_RGB + ',1)';
  c.style.transformOrigin = '50% ' + foot + 'px'; src.style.visibility = 'hidden'; el.style.pointerEvents = ''; soloEnd = () => { src.style.visibility = ''; el.hidden = true; soloEnd = null; el.getAnimations({ subtree: true }).forEach(a => a.cancel()); };
  const shut = quick => {
    clearTimeout(soloT); if (el.style.pointerEvents) return; el.style.pointerEvents = 'none'; if (calm) return soloEnd(); const o = { duration: quick ? 170 : 300, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' };
    el.animate([{ backgroundColor: full }, { backgroundColor: clear }], o); $('soloT').animate([{ opacity: 1 }, { opacity: 0 }], Object.assign({}, o, { duration: 90 })); const end = soloEnd; c.animate([{ transform: 'none' }, { transform: near }], o).onfinish = () => { if (soloEnd === end) end(); };
  };
  el.onpointerdown = e => { e.preventDefault(); shut(true); }; soloT = setTimeout(shut, calm ? 900 : 1500); if (calm) return;
  el.animate([{ backgroundColor: clear }, { backgroundColor: full }], { duration: 200, easing: 'ease-out' }); c.animate([{ transform: near }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,.8,.25,1)' }); $('soloT').animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: 520 });
}
