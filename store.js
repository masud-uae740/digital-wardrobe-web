/* 不在 Claude 里打开时：衣柜存在这台设备的浏览器里（IndexedDB），不上传到任何地方。
   接口和 Claude 网页自带的数据库、图片库一样，app.js 两边通用。 */
'use strict';
const Local = !window.indexedDB ? null : (() => {
  const urls = new Map(); let dbp;
  const open = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('wardrobe-closet', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('assets'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
  /* 事务做完才算存好 */
  const run = async (name, mode, fn) => {
    const d = await open();
    return new Promise((ok, no) => { const t = d.transaction(name, mode); let q; try { q = fn(t.objectStore(name)); } catch (e) { return no(e); } t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); });
  };
  const rid = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const db = {
    collection: name => ({ get: async () => { const v = await run('docs', 'readonly', s => s.getAll(IDBKeyRange.bound(name + '/', name + '/\uffff'))); return { docs: v.map(x => ({ data: () => x })) }; } }),
    doc: path => ({ set: v => run('docs', 'readwrite', s => s.put(JSON.parse(JSON.stringify(v)), path)), delete: () => run('docs', 'readwrite', s => s.delete(path)) })
  };
  const assets = {
    upload: async blob => { const id = rid(); await run('assets', 'readwrite', s => s.put(blob, id)); urls.set(id, URL.createObjectURL(blob)); return { id }; },
    delete: async id => { await run('assets', 'readwrite', s => s.delete(id)); const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }
  };
  return {
    db, assets, urls,
    url: id => urls.get(id) || '',
    /* 打开时把所有图读出来，之后画面里直接用 */
    async open() {
      const d = await open();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      await new Promise((ok, no) => {
        const s = d.transaction('assets').objectStore('assets'), q = s.openCursor();
        q.onsuccess = () => { const c = q.result; if (!c) return ok(); if (!urls.has(c.key)) urls.set(c.key, URL.createObjectURL(c.value)); c.continue(); };
        q.onerror = () => no(q.error);
      });
      return [db, assets];
    },
    blob: id => run('assets', 'readonly', s => s.get(id)),
    /* 导入备份：同名的覆盖，其余保留 */
    async put(docs, files) {
      for (const id in files) await run('assets', 'readwrite', s => s.put(files[id], id));
      for (const p in docs) await run('docs', 'readwrite', s => s.put(docs[p], p));
    }
  };
})();

/* ───── 备份：一个 .json 文件，里面有所有衣服数据和图片 ───── */
const Backup = {
  toDataURL: b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); }),
  async make(Store) {
    const docs = {}, ids = new Set();
    for (const c of ['items', 'me']) {
      let got = null; try { got = await Store.db.collection(c).get(); } catch (e) { if (c === 'items') throw e; }
      if (got) got.docs.forEach(d => { const v = JSON.parse(JSON.stringify(d.data())); if (!v || !v.id) return; docs[c + '/' + v.id] = v; ['asset', 'src'].forEach(k => { if (typeof v[k] === 'string' && v[k]) ids.add(v[k]); }); });
    }
    const assets = {};
    for (const id of ids) {
      try { const b = Store.local ? await Local.blob(id) : await (await fetch('/_blob/' + id)).blob(); if (b) assets[id] = await Backup.toDataURL(b); } catch (e) { /* 缺的图跳过 */ }
    }
    return new Blob([JSON.stringify({ app: 'digital-wardrobe', v: 1, at: new Date().toISOString(), docs, assets })], { type: 'application/json' });
  },
  save(blob) {
    const d = new Date(), p = n => String(n).padStart(2, '0'), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '衣柜备份-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.json';
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  async read(file) { return Backup.parse(await file.text()); },
  async parse(text) {
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error('不是衣柜备份'); }
    if (!j || j.app !== 'digital-wardrobe' || !j.docs) throw new Error('不是衣柜备份');
    const files = {}; for (const id in j.assets || {}) files[id] = await (await fetch(j.assets[id])).blob();
    return { docs: j.docs, files, n: Object.keys(j.docs).filter(k => k.startsWith('items/')).length };
  }
};
