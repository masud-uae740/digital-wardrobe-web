/* 小票：按「这套行」，机器从按钮边上的出票口吐一张，盖上「行」字章，再收进票夹。
   手机上票夹是最右边那个键，键后面露出票头；电脑上右边有一排能看到的票。 */
'use strict';
const Ticket = (() => {
  const W = 168, H = 312; let live = null, count = -1;
  const color = i => i ? i.colors[0] : '#ccc', wide = () => innerWidth >= 860;
  const at = k => { for (const i of S.items) { const w = (Array.isArray(i.wore) ? i.wore : []).find(x => x.k === k); if (w) return w.at; } return 0; };
  /* 按记下的先后排，票号才对得上 */
  const list = () => kept().map(k => [k, at(k)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  const band = o => '<div class="hues"><i style="background:' + color(o.top) + '"></i><i style="background:' + color(o.bottom) + '"></i></div>';
  /* 票上的人，底是透明的，纸色透出来 */
  function figure(c, o, K) { const up = headOn(o) ? UP : 0; c.width = Math.round(BW * K); c.height = Math.round((CH + up) * K); const g = pen(c), sp = dressed(o, K); g.setTransform(K, 0, 0, K, -BX * K, -(CY - up) * K); if (sp) g.drawImage(sp.c, sp.x, sp.y, sp.w, sp.h); }
  function face(k, n, el, K) {
    const o = dress(unpack(k), k), t = tryItem(); el.classList.add('tk'); const d = at(k);
    el.innerHTML = '<span class="shop">翻翻书衣柜</span><span class="pic"><canvas></canvas><i class="ok">行</i></span>' + band(o) + '<span class="txt"><b>第<span class="num">' + n + '</span>套</b><span>' + KINDS.filter(q => o[q] && q !== (t && t.kind)).map(q => esc(o[q].name)).join('、') + (d ? '<br><em>' + day(d).replace(/ /g, '') + '定的</em>' : '') + '</span></span>';
    ready([o.top, o.bottom, o.shoe, ...withMe(o)]).then(() => figure(el.querySelector('canvas'), o, K || .8)); return el;
  }
  /* 从哪个口出来、往哪边走、最后收到哪里 */
  function route(btn) {
    const slot = btn.closest('.well').parentElement.querySelector('.slot').getBoundingClientRect(), spin = btn.id === 'keepB', dir = spin ? 'up' : wide() ? 'right' : 'down';
    const room = dir === 'up' ? slot.top - (wide() ? $('spinH').parentElement : $('bar')).getBoundingClientRect().bottom - 14 : dir === 'down' ? $('tabs').getBoundingClientRect().top - slot.bottom - 4 : innerHeight - 16, big = Math.min(1, room / H), s0 = dir === 'right' ? Math.min(big, slot.height / H) : Math.min(big, slot.width / W);
    return { slot, dir, big, s0 };
  }
  function print(btn, k) {
    if (live) live(); const n = kept().length, r = route(btn), q = r.slot, w = W * r.s0, h = H * r.s0, box = document.createElement('div'), el = document.createElement('button'); box.className = 'press'; box.setAttribute('role', 'status'); face(k, n, el, 1.1); el.setAttribute('aria-label', '看收好的票'); el.classList.add('wet');
    const x = r.dir === 'right' ? q.right - 1 : q.left + q.width / 2 - w / 2, y = r.dir === 'right' ? q.bottom - h : r.dir === 'up' ? q.top + 2 - h : q.bottom - 2; box.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
    el.style.cssText = 'width:' + W + 'px;height:' + H + 'px;transform-origin:0 0;transform:scale(' + r.s0 + ')'; box.append(el); document.body.append(box); const sc = 'scale(' + r.s0 + ')';
    const timers = [], wait = (f, ms) => timers.push(setTimeout(f, ms)); let over = false;
    const end = () => { if (over) return; over = true; timers.forEach(clearTimeout); box.remove(); if (live === end) live = null; count = kept().length; trays(true); };
    live = end; el.onclick = () => { end(); openCard(); };
    if (calm) { box.style.overflow = 'visible'; el.classList.remove('wet'); return wait(end, 1500); }
    const from = r.dir === 'right' ? 'translateX(-100%)' : r.dir === 'up' ? 'translateY(100%)' : 'translateY(-100%)', feed = el.animate([{ transform: sc + ' ' + from }, { transform: sc }], { duration: 460, easing: 'steps(11,end)' });
    for (let i = 1; i < 6; i++) wait(() => buzz(4), i * 80);
    feed.onfinish = () => {
      if (over) return; box.style.overflow = 'visible';
      /* 撕下来，拿近一点看 */
      const bw = W * r.big, bh = H * r.big, nx = r.dir === 'right' ? 10 : Math.max(8, Math.min(innerWidth - 8 - bw, x + w - bw)) - x, ny = r.dir === 'down' ? 5 : r.dir === 'up' ? h - bh - 5 : Math.min(h - bh, innerHeight - 12 - bh - y), near = 'translate(' + nx + 'px,' + ny + 'px) scale(' + r.big + ')';
      el.animate([{ transform: sc }, { transform: near }], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
      wait(() => { el.classList.remove('wet'); buzz(18); el.querySelector('.ok').animate([{ transform: 'rotate(-4deg) scale(1.9)', opacity: 0 }, { transform: 'rotate(-13deg) scale(.94)', opacity: 1, offset: .75 }, { transform: 'rotate(-13deg)', opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.5,0,.8,.4)' }); }, 230);
      wait(() => {
        const b = target().getBoundingClientRect(), me = el.getBoundingClientRect(), s = Math.min(1, b.width / me.width) * r.big, tile = b.height > 60, tx = b.left + b.width / 2 - W * s / 2 - x, ty = (tile ? b.top : b.top - 6) - y;
        el.animate([{ transform: near, opacity: 1 }, { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')', opacity: tile ? 1 : .2 }], { duration: 280, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).onfinish = end;
      }, 1450);
    };
  }
  const target = () => wide() && S.mode === 'all' ? $('tray').querySelector('.t') : $('tCard');
  /* 键后面露出的票头，和电脑上那一排票 */
  let sig = '';
  function trays(bump) {
    const v = list(), hide = live ? v.length - 1 : v.length, heads = v.slice(0, hide).slice(-5); const st = $('tCard').querySelector('.stubs');
    st.innerHTML = heads.map((k, i) => { const o = unpack(k); return '<i style="height:' + (8 + (i * 5 + 2) % 4) + 'px;background:linear-gradient(' + color(o.top) + ' 50%,' + color(o.bottom) + ' 50%)"></i>'; }).join('');
    if (bump && !calm && st.lastElementChild) st.lastElementChild.animate([{ transform: 'translateY(9px)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    const tr = $('tray'); if (!tr.offsetParent && !wide()) return; const now = v.join() + hide + S.trying + withMe().map(m => m.id); if (now === sig) return; sig = now;
    const show = v.slice().reverse(), blanks = Math.max(0, 4 - show.length); tr.lastElementChild.replaceChildren(...show.map((k, i) => { const b = document.createElement('button'), o = dress(unpack(k), k); b.className = 't' + (live && !i ? ' soon' : ''); b.title = KINDS.filter(q => o[q]).map(q => o[q].name).join('，'); b.setAttribute('aria-label', '看这套：' + b.title); b.innerHTML = '<canvas></canvas>' + band(o); ready([o.top, o.bottom, o.shoe, ...withMe(o)]).then(() => figure(b.firstElementChild, o, .34)); b.onclick = () => { KINDS.forEach(q => { if (o[q]) S.sel[q] = o[q].id; }); wearSet(k); render(); }; return b; }), ...Array.from({ length: blanks }, () => Object.assign(document.createElement('span'), { className: 't no' })));
    tr.firstElementChild.innerHTML = v.length ? '<b class="num">' + v.length + '</b>张票' : '按红键，<br>票收在这里';
  }
  return { print, face, trays, list };
})();
