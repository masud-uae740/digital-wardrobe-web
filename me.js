'use strict';
/* ───── 现在的我：一张真实的头颈照垫在上衣下面，手腕单独放小窗里看 ─────
   存在数据库的 me 里，跟衣服分开：
   kind=head  头颈照，status 是 now（现在用）或 old（以前的），T 是在 520×880 画面里的大小和位置
   kind=wrist 手腕照   kind=opt 两个开关：搭配里带不带上我、遮不遮脸 */
const HEADW = 94, NECKY = 66, UP = 140;
const Me = { list: [], opt: { id: 'opt', kind: 'opt', show: true, hide: false } };
const nowMe = kind => Me.list.filter(m => m.kind === kind && m.status === 'now').pop() || null;
/* 戴着发型或配饰，自己又没拍头颈照：用假人头 */
const headOn = o => o && o.me || (Me.opt.show ? nowMe('head') || (lookOf(o || {}).length ? Plain.get() : null) : null);
const meRow = m => { const { id, kind, status, asset, w, h, T, an, skin, cutAt, at } = m; return kind === 'opt' ? { id, kind, show: m.show, hide: m.hide } : { id, kind, status, asset: asset || '', w, h, T: T || null, an: an || null, skin: skin || '', cutAt: cutAt || 0, name: m.name || '', colors: m.colors || [], tuck: !!m.tuck, at }; };
function saveMe(m, blob) { push(async () => { if (m.kind !== 'opt' && !Me.list.includes(m)) return; if (blob && !m.asset) { const a = await Store.assets.upload(blob); m.asset = a.id; } await Store.db.doc('me/' + m.id).set(meRow(m)); }, blob ? null : 'm' + m.id); }
function dropMe(m) { Me.list = Me.list.filter(x => x !== m); delete S.pic[m.id]; push(async () => { await Store.db.doc('me/' + m.id).delete(); if (m.asset) { try { await Store.assets.delete(m.asset); } catch (e) { /* 图已经不在了 */ } } }); }
function loadMe(docs) { docs.forEach(d => { const v = JSON.parse(JSON.stringify(d.data())); if (!v || !v.id) return; if (v.kind === 'opt') Object.assign(Me.opt, { show: v.show !== false, hide: !!v.hide }); else if (v.kind && !Me.list.some(x => x.id === v.id)) Me.list.push(v); }); Me.list.sort((a, b) => (a.at || 0) - (b.at || 0)); }

/* ───── 画 ───── */
/* 每件上衣的领口中间在哪：身子稍微侧着拍时，领口不在正中 */
function neckX(t) {
  if (!t) return CX; const p = pic(t); if (!p || !p.ok) return CX;
  if (p.neck == null) { try {
    const k = Math.min(1, 200 / t.w), W = Math.round(t.w * k), H = Math.round(Math.min(t.h, t.w) * k), c = Seg.canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(p.im, 0, 0, t.w * k, t.h * k); const d = g.getImageData(0, 0, W, H).data, top = [];
    for (let x = 0; x < W; x++) { let y = 0; while (y < H && d[(y * W + x) * 4 + 3] < 128) y++; top.push(y); }
    const mid = Math.round((CX - t.T.x) / t.T.s * k), r = Math.round(SHW / t.T.s * k * .2); let lo = -1; for (let x = Math.max(1, mid - r); x < Math.min(W - 1, mid + r); x++) if (lo < 0 || top[x] > top[lo]) lo = x;
    let a = lo, b = lo; while (a > Math.max(0, lo - r * 1.2) && top[a - 1] <= top[a] + 1) a--; while (b < Math.min(W - 1, lo + r * 1.2) && top[b + 1] <= top[b] + 1) b++;
    const deep = top[lo] - Math.max(top[a], top[b]); p.neck = lo >= 0 && deep > W * .015 && b > a ? (a + b) / 2 / k : -1;
  } catch (e) { p.neck = -1; } }
  return p.neck < 0 ? CX : Math.max(CX - 24, Math.min(CX + 24, t.T.x + p.neck * t.T.s));
}
/* 遮住脸：只糊掉五官那一块，头发、轮廓和脖子不动 */
function veil(m, im) {
  const p = S.pic[m.id]; if (p && p.veil) return p.veil; const a = m.an, c = Seg.canvas(m.w, m.h), g = c.getContext('2d'); g.drawImage(im, 0, 0, m.w, m.h);
  const x = a.x - a.w * .5, y = a.top + a.w * .42, w = a.w, h = a.w * 1.1, s = Seg.canvas(5, 6), q = Seg.canvas(w, h), r = q.getContext('2d'); s.getContext('2d').imageSmoothingQuality = 'high'; s.getContext('2d').drawImage(c, x + w * .12, y + h * .08, w * .76, h * .84, 0, 0, 5, 6);
  r.imageSmoothingQuality = 'high'; r.drawImage(s, 0, 0, w, h); r.globalCompositeOperation = 'destination-in'; r.translate(w / 2, h / 2); r.scale(1, h / w); const f = r.createRadialGradient(0, 0, w * .3, 0, 0, w * .45); f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent'); r.fillStyle = f; r.fillRect(-w, -w, w * 2, w * 2);
  g.globalCompositeOperation = 'source-atop'; g.drawImage(q, x, y); if (p) p.veil = c; return c;
}
/* 脖子往下的轮廓，单位是脖子的半宽 n：照片里的碎边按它修，低领露出来的那块也按它补 */
const neckHalf = (m, s) => Math.min(62, Math.max(44, m.an.neck * s)) / 2;
function yoke(g, X, Y, n, u, deep, a) { g.beginPath(); g.moveTo(X - n * a, Y - 16 * u); g.lineTo(X + n * a, Y - 16 * u); g.quadraticCurveTo(X + n * (a + .04), Y + 6 * u, X + n * 1.42, Y + 20 * u); g.lineTo(X + n * .7, Y + deep * u); g.lineTo(X - n * .7, Y + deep * u); g.lineTo(X - n * 1.42, Y + 20 * u); g.quadraticCurveTo(X - n * (a + .04), Y + 6 * u, X - n * a, Y - 16 * u); g.closePath(); }
/* 头颈垫在上衣下面。没拍到的锁骨那一小块用脖子的肤色补上，低领才不会露出一个洞。o.turn 是换上衣转到哪了，转的时候补的那块先收起来 */
function drawHead(g, o, k, nx) {
  const m = headOn(o); if (!m) return; const im = source(m); if (!im) return; const { s, x, y } = m.T, hide = o.hide == null ? Me.opt.hide : o.hide;
  g.save(); g.translate((nx == null ? neckX(o.top) : nx) - CX, 0); g.fillStyle = m.skin || '#c9a58c'; yoke(g, m.T.x + m.an.x * s, m.T.y + m.an.y * s, neckHalf(m, s), 1, o.top ? 96 - 148 * Math.min(.5, o.turn || 0) : 22, .95); g.fill();
  g.drawImage(hide ? veil(m, im) : im, x, y, m.w * s, m.h * s); lookOf(o).filter(tucked).forEach(l => putLook(g, l, k)); g.restore();
}
/* 领口、手腕小窗。wide = 小窗里装下多少画面单位 */
function drawNeck(c, o, wide, mid) {
  const w = c.clientWidth, h = c.clientHeight, d = dpr(); if (!w) return; c.width = w * d; c.height = h * d; const g = pen(c), k = w * d / wide; g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, -neckX(o.top) * k + c.width / 2, c.height / 2 - (mid == null ? 72 : mid) * k); drawHead(g, o, k); if (o.top) drawTop(g, o.top, k); drawLook(g, o, k);
}
/* 有单独录的手表就画表，没有就放手腕照 */
function drawWrist(c, o) { if (nowMe('watch') || !nowMe('wrist')) { c.style.borderColor = o.top ? o.top.colors[0] : ''; return drawWatch(c, o); } const w = c.clientWidth, d = dpr(), m = nowMe('wrist'), im = m && source(m); if (!w) return; c.width = w * d; c.height = c.clientHeight * d; if (im) pen(c).drawImage(im, 0, 0, c.width, c.height); c.style.borderColor = o.top ? o.top.colors[0] : ''; }
function lenses(id, o) {
  const el = $(id), h = headOn(), w = wristOn(); el.hidden = !(h || w); if (el.hidden) return; const [a, b] = el.children; a.hidden = !h; b.hidden = !w;
  if (h) drawNeck(a.firstElementChild, o, 104); if (w) drawWrist(b.firstElementChild, o); later([w, o.top, ...withMe()]);
}
/* 顶上的小头像 */
function badge() {
  const m = nowMe('head'), b = $('bMe'), im = m && source(m); b.classList.toggle('has', !!m); const c = b.querySelector('canvas'); c.hidden = !m; b.querySelector('svg').style.display = m ? 'none' : ''; if (!m) return; if (!im) return later([m]);
  const s = Math.round(38 * dpr()), a = m.an, z = s / (a.w * 1.42); c.width = c.height = s; const g = pen(c); g.fillStyle = PAPER; g.fillRect(0, 0, s, s); g.drawImage(Me.opt.hide ? veil(m, im) : im, s / 2 - a.x * z, s * .06 - a.top * z, m.w * z, m.h * z);
}

/* ───── 「现在的我」页面 ───── */
const DAY = 864e5, day = t => { const d = new Date(t); return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + ' 年 ') + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; };
const weeks = (cut, at) => Math.max(0, Math.floor((at - cut) / DAY / 7)), since = m => { if (!m.cutAt) return ''; const w = weeks(m.cutAt, m.at); return w < 1 ? '刚剪完' : w >= 8 ? '剪后 8 周以上' : '剪后约 ' + w + ' 周'; };
const shotOf = m => day(m.at) + '拍' + (since(m) ? '，' + since(m) : '');
function openMe() { endFit(); $('me').hidden = false; mePage(); }
/* 上面是戴着的样子，往下一种一行，点哪件就换哪件；自己的照片放在最后 */
function mePage() {
  const m = nowMe('head'), w = nowMe('wrist'), old = Me.list.filter(x => x.kind === 'head' && x.status !== 'now').reverse(), any = GEAR.some(k => gearOf(k).length), opt = (k, t) => '<label class="chk"><input type="checkbox" data-opt="' + k + '"' + (Me.opt[k] ? ' checked' : '') + '>' + t + '</label>';
  $('mBody').innerHTML = '<div class="dress"><div class="mv"><canvas id="mPic"></canvas><canvas id="mWrist" hidden></canvas></div><div class="side"><p class="dim">' + (any ? '点一下戴上，再点一下摘掉。每套搭配都会带着。' : '一件件录进来，配衣服的时候单独换。') + '</p>' + rowsPart() + (any || m ? opt('show', '搭配里带上这些') : '') + '</div></div>' +
    '<h3>换成你自己的头</h3>' + (m ? '<div class="mine wr"><div class="mv"><canvas id="hPic"></canvas></div><div><p class="dim">' + shotOf(m) + '</p>' + opt('hide', '遮住脸，只留发型') + '<div class="row"><button class="btn" data-go="me">重拍</button><button class="btn" data-go="tune">调位置</button><button class="link" data-del="' + m.id + '">删掉</button></div></div></div><p class="dim">换了发型就重拍一张。眼镜、项链先摘下来，单独录，才能单独换。</p>'
    : '<p class="dim">拍一张胸口以上的照片，就不用假人头了。头发照平时那样，眼镜、项链先摘下来，单独录，才能单独换。</p><div class="row"><button class="btn" data-go="me">拍头颈照</button></div>') +
    '<h3>手腕照</h3>' + (w ? '<div class="mine wr"><div class="mv"><canvas id="wPic"></canvas></div><div><p class="dim">' + day(w.at) + '拍。' + (nowMe('watch') ? '现在戴着录进来的手表，摘掉它就换回这张。' : '小窗的边框是当前上衣的颜色。') + '</p><div class="row"><button class="btn" data-go="wrist">重拍</button><button class="link" data-del="' + w.id + '">删掉</button></div></div></div>' : '<p class="dim">手表不想摘下来，也可以戴着直接拍手腕，放在小窗里看。</p><div class="row"><button class="btn" data-go="wrist">拍手腕</button></div>') +
    (old.length ? '<h3>以前的 ' + old.length + '</h3><p class="dim">点一张，就换回那时候的样子。</p><div class="grid">' + old.map(x => '<div class="it"><button class="th" data-use="' + x.id + '" aria-label="换回' + shotOf(x) + '的样子"><canvas data-old="' + x.id + '"></canvas></button>' + shotOf(x) + '<button class="del" data-del="' + x.id + '">删掉</button></div>').join('') + '</div>' : '');
  meDraw();
}
function meDraw() {
  dressDraw(); const each = (q, id) => $('mBody').querySelectorAll(q).forEach(c => { const x = id(c); if (x) ready([x]).then(() => bust(c, { top: null, me: x, look: [] })); }); each('#hPic', () => nowMe('head')); each('[data-old]', c => Me.list.find(i => i.id === c.dataset.old));
  const w = $('wPic'), p = nowMe('wrist'); if (w) ready([p]).then(() => { const im = source(p), s = w.clientWidth * dpr(); if (!im || !s) return; w.width = w.height = s; pen(w).drawImage(im, 0, 0, s, s); });
}
/* 胸口以上 */
function bust(c, o) { const w = c.clientWidth, h = c.clientHeight, d = dpr(); if (!w || !o.me) return; c.width = w * d; c.height = h * d; const g = pen(c), k = Math.min(w / 300, h / 320) * d; g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, c.width / 2 - CX * k, (c.height - 320 * k) / 2 + 110 * k); drawHead(g, o, k); if (o.top) drawTop(g, o.top, k); if (o.look) drawLook(g, o, k); }
function usePrev(m) { const n = nowMe('head'); if (n) { n.status = 'old'; saveMe(n); } m.status = 'now'; saveMe(m); wallSig = ''; }

/* ───── 拍头颈、拍手腕，都借用录衣服那个页面 ───── */
function askMe() {
  if (A.mode === 'look') return askLook(); if (A.mode === 'acc') return askAcc(); const wr = A.mode === 'wrist'; $('aTitle').textContent = wr ? '拍手腕' : '拍头颈照'; $('aFoot').hidden = true;
  $('aBody').innerHTML = wr ? '<p class="big">戴着表拍一张手腕</p><p class="dim">下一步可以拖动，让表落在圈里。</p>' + Tips.card('wrist') + SHOOT
    : '<p class="big">胸口以上，拍一张</p><p class="dim">头发照平时那样。眼镜、项链先摘下来，单独录。</p>' + Tips.card('head') + SHOOT + '<p class="dim">抠图在你的手机上完成，照片只存进你自己的衣柜。</p>';
}
const SHOOT = '<div style="display:flex;gap:10px;margin:18px 0 12px"><button class="btn ink" style="flex:1" data-f="fCam">拍照</button><button class="btn" style="flex:1" data-f="fPick">从相册选</button></div>';
async function gotMe(url) {
  const me = A; if (me.mode === 'look') return gotLook(url); if (me.mode === 'acc') return gotAcc(url); if (me.mode === 'wrist') { me.z = 1; me.x = me.src.width / 2; me.y = me.src.height / 2; return wristPage(); }
  $('aFoot').hidden = true; $('aBody').innerHTML = '<div class="shot"><img alt="刚拍的照片" src="' + url + '"></div><div class="busy" role="status"><div id="bt">正在认头发和脖子，大约十几秒</div><progress id="bp"></progress></div>';
  try {
    const r = await Seg.head(me.src, { tell: (n, p) => { if (A !== me || !$('bt')) return; if (p < 1) { $('bt').textContent = '第一次要下载抠图的工具（' + (n === 'cloth' ? '第 1 个，60' : '第 2 个，35') + ' MB），以后就不用了'; $('bp').max = 1; $('bp').value = p; } else { $('bt').textContent = '正在认头发和脖子，大约十几秒'; $('bp').removeAttribute('value'); } } });
    if (A !== me) return; if (!r) return noneMe('没认出头和脖子', '换一张正对镜头、亮一点的，胸口以上都拍进来。');
    me.cuts = { me: r.cut }; me.an = r.an; me.flat = r.flat; const b = nowMe('head'); me.cutAt = b ? b.cutAt : 0; me.kept = !!me.cutAt; me.hide = Me.opt.hide; fitMe(); tunePage();
  } catch (e) { if (A === me) noneMe('这次没抠成功', '可能是网络断了，再试一次。'); }
}
function noneMe(t, d) { $('aFoot').hidden = true; $('aBody').innerHTML = '<p class="big">' + t + '</p><p>' + d + '</p><div class="shot"><img alt="刚拍的照片" src="' + A.src.toDataURL('image/jpeg', .8) + '"></div><div class="row" style="margin-top:16px"><button class="btn ink" data-again>重来</button></div>'; }
/* 裁到刚好，量肤色，按头宽定大小，脖子对到领口 */
function fitMe() {
  const cut = A.cuts.me, M = mask(cut), b = bbox(M), x0 = Math.max(0, Math.floor(b.x0 / M.k) - 4), y0 = Math.max(0, Math.floor(b.y0 / M.k) - 4), w = Math.min(cut.width, Math.ceil(b.x1 / M.k) + 4) - x0, h = Math.min(cut.height, Math.ceil(b.y1 / M.k) + 4) - y0, c = Seg.canvas(w, h); c.getContext('2d').drawImage(cut, -x0, -y0);
  const a = A.an, an = { x: a.x - x0, y: a.y - y0, w: a.w, neck: a.neck, top: a.top - y0 }, s = HEADW / a.w, old = A.m;
  /* 肤色取脖子正中下半截的中间值，避开下巴的阴影和链子 */
  const bw = Math.max(2, Math.round(a.neck * .5)), bh = Math.max(2, Math.round(a.w * .4)), d = c.getContext('2d').getImageData(Math.round(an.x - bw / 2), Math.max(0, Math.round(an.y - bh * .8)), bw, bh).data, px = []; for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 240) px.push([d[i], d[i + 1], d[i + 2]]); px.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]);
  A.m = { id: old ? old.id : uid() + 'h', kind: 'head', status: 'now', w, h, an, skin: px.length > 20 ? hex(px[Math.floor(px.length * .55)]) : '', T: { s, x: CX - an.x * s, y: NECKY - an.y * s }, at: Date.now() };
  trimNeck(c, A.m); S.pic[A.m.id] = { im: c, ok: true, ready: Promise.resolve(), url: '' };
}
/* 脖子以下只留轮廓里的皮肤和头发：拍照时那件衣服留下的碎边去掉，皮肤的下沿慢慢淡出，接到补的那块上。长头发照原样留着 */
function trimNeck(c, m) {
  const a = m.an, s = m.T.s, w = c.width, h = c.height, g = c.getContext('2d', { willReadFrequently: true }), y0 = Math.max(0, Math.round(a.y - a.w * .22)); if (h - y0 < 4) return;
  const q = Seg.canvas(w, h), t = q.getContext('2d', { willReadFrequently: true }); yoke(t, a.x, a.y, neckHalf(m, s) / s, 1 / s, 130, 1.1); t.fill(); t.fillRect(0, 0, w, Math.max(0, a.y - 15 / s)); const O = t.getImageData(0, y0, w, h - y0).data, I = g.getImageData(0, y0, w, h - y0), d = I.data;
  const top = g.getImageData(Math.max(0, Math.round(a.x - a.w * .2)), Math.round(a.top + a.w * .06), Math.max(2, Math.round(a.w * .4)), Math.max(2, Math.round(a.w * .12))).data, px = []; for (let i = 0; i < top.length; i += 16) if (top[i + 3] > 230) px.push([top[i], top[i + 1], top[i + 2]]); px.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]);
  const hair = px[px.length >> 1], sk = m.skin ? [1, 3, 5].map(i => parseInt(m.skin.slice(i, i + 2), 16)) : null, far = (i, v) => Math.hypot(d[i] - v[0], d[i + 1] - v[1], d[i + 2] - v[2]), r0 = a.w * .018, r1 = a.w * .06;
  for (let x = 0; x < w; x++) { let run = 0; for (let y = h - y0 - 1; y >= 0; y--) { const i = (y * w + x) * 4; if (d[i + 3] < 128) run = 0; else run++; if (!d[i + 3] || hair && sk && far(i, hair) < 80 && far(i, hair) < far(i, sk) && Math.abs(x - a.x) > a.neck * .42) continue; const f = Math.max(0, Math.min(1, (run - r0) / r1)); d[i + 3] = d[i + 3] * f * O[i + 3] / 255; } }
  g.putImageData(I, 0, y0);
}
function tunePage() {
  const m = A.m, tops = ring('top'); if (!tops.includes(A.top)) A.top = cur('top'); $('aTitle').textContent = '放上去看看'; $('aFoot').hidden = false; $('aRe').hidden = !!A.edit; $('aNext').textContent = A.edit ? '好了' : '用这张';
  const w = A.cutAt ? weeks(A.cutAt, m.at) : 0, chip = (v, t, on) => '<button data-cut="' + v + '" aria-pressed="' + on + '">' + t + '</button>', pick = A.kept ? 'keep' : A.cutPick || '';
  $('aBody').innerHTML = '<div id="tune" tabindex="0" aria-label="拖动挪位置，两指或加减号改大小"><canvas></canvas></div><div class="row tl"><button class="btn" data-z="-1" aria-label="头小一点">−</button><button class="btn" data-z="1" aria-label="头大一点">＋</button>' + (tops.length > 1 ? '<button class="btn" data-top>换件上衣看看</button>' : '') + (A.edit ? '' : '<button class="link" data-fix="me">修一下</button>') + '</div><p class="dim">拖动可以挪位置。脖子接进领口，看着自然就行。</p>' +
    (A.flat ? '<p class="warn">头顶没拍全，头发会是平的。最好往后退一步重拍。</p>' : '') + '<label class="chk"><input type="checkbox" data-hide' + (A.hide ? ' checked' : '') + '>遮住脸，只留发型</label>' +
    (A.edit ? '' : '<h3>上次剪头发是什么时候</h3><div class="cal">' + (A.prevCut || A.kept ? chip('keep', '没再剪，约 ' + weeks(A.prevCut || A.cutAt, m.at) + ' 周了', pick === 'keep') : '') + chip('', '不记了', !A.kept && !A.cutPick) + [['0', '刚剪完'], ['2', '2 周前'], ['4', '4 周前'], ['8', '更早']].map(([v, t]) => chip(v, t, pick === v)).join('') + '</div>');
  if (A.kept && !A.prevCut) A.prevCut = A.cutAt; tuneDraw();
  const t = $('tune'), P = new Map(); let pin = 0; const unit = () => 1 / Math.min(t.clientWidth / 300, t.clientHeight / 320), zoom = z => { const T = m.T, cx = T.x + m.an.x * T.s, cy = T.y + m.an.y * T.s; z = Math.max(HEADW * .6, Math.min(HEADW * 1.6, m.an.w * T.s * z)) / (m.an.w * T.s); T.x = cx + (T.x - cx) * z; T.y = cy + (T.y - cy) * z; T.s *= z; tuneDraw(); }; A.zoom = zoom;
  t.onpointerdown = e => { t.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
  t.onpointermove = e => { if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId), n = P.size; m.T.x += (e.clientX - p[0]) * unit() / n; m.T.y += (e.clientY - p[1]) * unit() / n; P.set(e.pointerId, [e.clientX, e.clientY]); if (n === 2) { const [a, b] = [...P.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(q / Math.max(1, pin)); pin = q; } tuneDraw(); };
  t.onpointerup = t.onpointercancel = e => { P.delete(e.pointerId); };
  t.onkeydown = e => { const v = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]; if (v) { e.preventDefault(); m.T.x += v[0]; m.T.y += v[1]; tuneDraw(); } };
}
function tuneDraw() { const c = $('tune') && $('tune').firstElementChild; if (!c || !A || !A.m) return; bust(c, { top: A.top, me: A.m, hide: A.hide }); if (A.top && !source(A.top)) ready([A.top]).then(() => { if (A && A.m) bust(c, { top: A.top, me: A.m, hide: A.hide }); }); }
function wristPage() {
  $('aTitle').textContent = '让表落在圈里'; $('aFoot').hidden = false; $('aRe').hidden = false; $('aNext').textContent = '存下'; $('aBody').innerHTML = '<div id="tune" class="round" tabindex="0" aria-label="拖动挪位置，两指或加减号放大"><canvas></canvas></div><div class="row tl"><button class="btn" data-z="-1" aria-label="缩小">−</button><button class="btn" data-z="1" aria-label="放大">＋</button></div><p class="dim">拖动照片，两指可以放大。</p>';
  const t = $('tune'), P = new Map(); let pin = 0; const side = () => Math.min(A.src.width, A.src.height) / A.z, lim = () => { const h = side() / 2; A.x = Math.max(h, Math.min(A.src.width - h, A.x)); A.y = Math.max(h, Math.min(A.src.height - h, A.y)); wristDraw(t.firstElementChild); }, zoom = z => { A.z = Math.max(1, Math.min(8, A.z * z)); lim(); }; A.zoom = zoom; lim();
  t.onpointerdown = e => { t.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
  t.onpointermove = e => { if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId), u = side() / t.clientWidth / P.size; A.x -= (e.clientX - p[0]) * u; A.y -= (e.clientY - p[1]) * u; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(q / Math.max(1, pin)); pin = q; } lim(); };
  t.onpointerup = t.onpointercancel = e => { P.delete(e.pointerId); };
  t.onkeydown = e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (v) { e.preventDefault(); A.x += v[0] * side() * .03; A.y += v[1] * side() * .03; lim(); } };
}
function wristDraw(c, px) { const s = px || Math.round(c.clientWidth * dpr()), h = Math.min(A.src.width, A.src.height) / A.z; if (!s) return; c.width = c.height = s; pen(c).drawImage(A.src, A.x - h / 2, A.y - h / 2, h, h, 0, 0, s, s); }
const blobOf = c => { const u = c.toDataURL('image/webp', .92), b = atob(u.split(',')[1]); return [u, new Blob([Uint8Array.from(b, x => x.charCodeAt(0))], { type: u.slice(5, u.indexOf(';')) })]; };
function saveShot() {
  if (A.mode === 'look') return saveLook(); if (A.mode === 'acc') return saveAcc();
  if (A.mode === 'wrist') { const c = Seg.canvas(560, 560); wristDraw(c, 560); const [u, blob] = blobOf(c), was = nowMe('wrist'), m = { id: uid() + 'w', kind: 'wrist', status: 'now', w: 560, h: 560, at: Date.now() }; if (was) dropMe(was); S.pic[m.id] = { im: c, ok: true, ready: Promise.resolve(), url: u }; Me.list.push(m); saveMe(m, blob); }
  else {
    const m = A.m; if (Me.opt.hide !== !!A.hide) { Me.opt.hide = !!A.hide; saveMe(Me.opt); }
    if (A.edit) saveMe(m); else { m.cutAt = A.kept ? A.prevCut : A.cutPick ? m.at - A.cutPick * 7 * DAY : 0; const was = nowMe('head'); if (was) { was.status = 'old'; saveMe(was); } const [, blob] = blobOf(S.pic[m.id].im); Me.list.push(m); saveMe(m, blob); if (!Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); } }
  }
  const first = A.mode === 'me' && !A.edit; A.saved = true; closeShot(); toast(!first ? '存好了' : S.items.length ? '好了，每套搭配都带上你了' : '存好了，录进衣服就会带上你');
}
function closeShot() { const a = A; if (a.edit && !a.saved) { Object.assign((a.m || a.got[0]).T, a.was); if (a.undo) { a.undo(); fresh(); } } if (a.m && !a.saved && !a.edit) delete S.pic[a.m.id]; if (a.got && !a.edit) a.got.forEach(m => { if (!a.saved || !a.kept.includes(m)) delete S.pic[m.id]; }); A = null; $('aRe').hidden = false; $('aRe').textContent = '重拍'; $('add').hidden = true; wallSig = ''; render(); if (a.from && (a.mode !== 'me' || !a.saved || a.edit || !S.items.length)) back2(a.from); }
/* 录衣服页面里的按钮先问这里 */
function meHit(b) {
  if (!forMe()) return false; const d = b.dataset; if (d.f) return false; if (A.mode === 'look') return lookHit(d, b); if (A.mode === 'acc') return accHit(d, b);
  if ('again' in d) askMe(); else if (d.fix) openFix('me'); else if (d.z) A.zoom(d.z > 0 ? 1.05 : 1 / 1.05); else if ('top' in d) { const l = ring('top'); A.top = l[(l.indexOf(A.top) + 1) % l.length]; tuneDraw(); }
  else if ('cut' in d) { A.kept = d.cut === 'keep'; A.cutPick = A.kept ? '' : d.cut; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); } else return false; return true;
}

/* ───── 近看：点小窗打开，可以换着上衣看领口 ───── */
let Z = null;
const NEARV = { face: ['脸', -42, 196], neck: ['领口', 72, 170], wrist: ['手腕'] };
function openNear(what) { Z = { what, top: cur('top') }; $('near').hidden = false; near(); }
function near() {
  const l = ring('top'), o = outfit({ top: Z.top }), v = Object.keys(NEARV).filter(k => k === 'wrist' ? wristOn() || gearOf('watch').length : headOn() || GEAR.some(q => q !== 'watch' && gearOf(q).length)); if (!v.includes(Z.what)) Z.what = v[0]; if (!v.length) { $('near').hidden = true; return render(); }
  $('zSeg').hidden = v.length < 2; $('zSeg').innerHTML = v.map(k => '<button data-v="' + k + '" aria-pressed="' + (k === Z.what) + '">' + NEARV[k][0] + '</button>').join(''); gearStrip($('zGear'), null, ({ face: ['hat', 'glass', 'hair'], neck: ['neck', 'scarf', 'hair'], wrist: ['watch'] })[Z.what]);
  $('zPrev').hidden = $('zNext').hidden = l.length < 2; $('zName').textContent = Z.top ? Z.top.name : ''; const c = $('zPic'); c.className = Z.what; const paint = () => { if ($('near').hidden) return; Z.what === 'wrist' ? drawWrist(c, o) : drawNeck(c, o, NEARV[Z.what][2], NEARV[Z.what][1]); }; paint(); ready([wristOn(), Z.top, ...withMe()]).then(paint);
}

/* 按钮都在这里接上，app.js 打开前叫一次 */
function meInit() {
  $('bMe').onclick = openMe; $('allLens').onclick = $('spinLens').onclick = e => { const b = e.target.closest('button'); if (b) openNear(b.dataset.v); };
  $('mBody').addEventListener('change', e => { const k = e.target.dataset.opt; if (!k) return; Me.opt[k] = e.target.checked; saveMe(Me.opt); meDraw(); });
  hit('mBody', b => {
    const d = b.dataset; if (d.del) return arm(b, '再点一次删掉', () => { const m = Me.list.find(x => x.id === d.del); if (m) dropMe(m); mePage(); }); if (d.use) { const m = Me.list.find(x => x.id === d.use); if (m) { usePrev(m); mePage(); toast('换回' + shotOf(m) + '的样子'); } return; }
    if (rowHit(d)) return;
    if (!d.go) return; $('me').hidden = true; if (d.go !== 'tune') { openAdd(d.go); A.from = 'me'; return; } const m = nowMe('head'); A = { mode: 'me', edit: true, from: 'me', m, was: Object.assign({}, m.T), hide: Me.opt.hide }; $('add').hidden = false; tunePage();
  });
  $('aBody').addEventListener('change', e => { if ('hide' in e.target.dataset && A) { A.hide = e.target.checked; tuneDraw(); } if ('tuck' in e.target.dataset && A && A.got) { A.got[0].tuck = e.target.checked; accDraw(); } if (e.target.dataset.lk && A && A.mode === 'look') { A.on[e.target.dataset.lk] = e.target.checked; lookDraw(); } });
  $('zSeg').onclick = e => { const b = e.target.closest('button'); if (b) { Z.what = b.dataset.v; near(); } }; const flip = n => { const l = ring('top'); Z.top = l[(l.indexOf(Z.top) + n + l.length) % l.length]; near(); }; $('zPrev').onclick = () => flip(-1); $('zNext').onclick = () => flip(1);
  $('zUse').onclick = () => { if (Z.top) S.sel.top = Z.top.id; $('near').hidden = true; render(); };
}
