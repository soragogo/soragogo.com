// 画面と指の操作。記録(髪の長さ)はこの端末の中だけに残す。通信は同じ場所の素材の読み込みだけ
import { Engine, V3 } from './engine.js';
const T = {
  ja: { name: 'きりごこち', loading: '髪をととのえています…', cut: '切る', comb: 'とかす', clip: 'バリカン', turn: 'まわす', front: '前', side: '横', back: 'うしろ', undo: 'ひとつ戻す', done: 'できた', len: '長さ', save: '写真を保存・送る', again: '最初の髪にもどす', more: 'つづける', app: 'iPhoneアプリ版はこちら', hold: '写真を長押ししても保存できます', t_cut: '髪の上を指でなぞると、はさみで切れます', t_comb: '髪をなぞると、とかして動かせます', t_clip: '頭をなぞると、えらんだ長さにそろいます', t_turn: '指ですべらせると、まわせます', bad: 'このブラウザでは動きませんでした。新しいブラウザでためしてください。', net: '読み込めませんでした。電波のよい所で、開きなおしてください。', adv: '広告', priv: 'プライバシーポリシー', names: { 0: 'ひより', 1: 'レナ', 3: 'マリー', 6: 'ユキ' } },
  en: { name: 'Kirigokochi', loading: 'Getting the hair ready…', cut: 'Cut', comb: 'Comb', clip: 'Clippers', turn: 'Turn', front: 'Front', side: 'Side', back: 'Back', undo: 'Undo', done: 'Done', len: 'Length', save: 'Save or share photo', again: 'Start over', more: 'Keep going', app: 'Get the iPhone app', hold: 'You can also press and hold the photo to save it', t_cut: 'Slide your finger across the hair to cut it', t_comb: 'Stroke the hair to comb and move it', t_clip: 'Stroke the head to trim to the length you chose', t_turn: 'Slide to turn', bad: 'This browser could not run the game. Please try a newer browser.', net: 'Could not load. Check your connection and reopen the page.', adv: 'Advertisements', priv: 'Privacy policy', names: { 0: 'Hiyori', 1: 'Rena', 3: 'Marie', 6: 'Yuki' } },
  tr: { name: 'Kirigokochi', loading: 'Saçlar hazırlanıyor…', cut: 'Kes', comb: 'Tara', clip: 'Makine', turn: 'Çevir', front: 'Ön', side: 'Yan', back: 'Arka', undo: 'Geri al', done: 'Bitti', len: 'Uzunluk', save: 'Fotoğrafı kaydet / paylaş', again: 'Baştan başla', more: 'Devam et', app: 'iPhone uygulaması', hold: 'Fotoğrafa basılı tutarak da kaydedebilirsin', t_cut: 'Kesmek için parmağını saçın üzerinde kaydır', t_comb: 'Taramak için saçın üzerinde gezdir', t_clip: 'Başın üzerinde gezdir, seçtiğin uzunlukta kısalır', t_turn: 'Çevirmek için kaydır', bad: 'Oyun bu tarayıcıda çalışmadı. Daha yeni bir tarayıcı dene.', net: 'Yüklenemedi. Bağlantını kontrol edip sayfayı yeniden aç.', adv: 'Reklamlar', priv: 'Gizlilik politikası', names: { 0: 'Hiyori', 1: 'Rena', 3: 'Marie', 6: 'Yuki' } } };
// 広告(AdSense)。client と slot を入れるまでは、何も読み込まず、何も出さない。例: client 'ca-pub-数字' slot '数字'
const AD = { client: '', slot: '' };
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], lang = (navigator.languages || [navigator.language]).map(l => l.slice(0, 2)).find(l => T[l]) || 'en', t = T[lang];
document.documentElement.lang = lang; for (const e of all('[data-t]')) e.textContent = t[e.dataset.t]; if (lang !== 'ja') document.title = 'Kirigokochi';
const store = { get(k) { try { return localStorage.getItem('kg_' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('kg_' + k, v); } catch { } }, del(k) { try { localStorage.removeItem('kg_' + k); } catch { } } };

// ---- 音(最初にさわったときに用意する)
let ac = null; const snd = {}; function audio() { if (ac) { if (ac.state === 'suspended') ac.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); ac.resume(); for (const f of ['snip_0', 'snip_1', 'snip_2', 'snip_3', 'comb_0', 'comb_1', 'comb_2', 'buzz_0']) fetch(`snd/${f}.m4a`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b, d => snd[f] = d, () => { })).catch(() => { }); }
function play(kind, n, vol = .6, loop = false) { const b = snd[`${kind}_${Math.random() * n | 0}`]; if (!ac || !b) return null; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = loop; s.playbackRate.value = loop ? 1 : .95 + Math.random() * .1; g.gain.value = vol; s.connect(g).connect(ac.destination); s.start(); return s; }

const cv = $('#c'); let e, id = 0, mode = 'cut', ready = false, dpr = 1, busy = false, yawTo = null, spin = 0, buzz = null, bladeOff = 0;
const fail = m => { $('#load').hidden = false; $('#bar').hidden = true; $('#msg').textContent = m; if (/iPhone|iPad/.test(navigator.userAgent)) $('#alt').hidden = false; };
const wake = () => { if (!raf && ready && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
let raf = 0, last = 0, slow = 0, count = 0, tier = 0; const TIER = [[1, 15, 2, 1], [.82, 15, 2, 1], [.7, 12, 3, .8], [.6, 10, 4, .6], [.5, 9, 6, .45]]; // 細かさ・毛の節・影を何コマごとに直すか・毛の本数
function setTier(n) { tier = n; count = 0; slow = 16; [dpr, e.seg0, e.every, e.frac] = TIER[n]; size(); }
function size() { const w = innerWidth, h = innerHeight, k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (w * h))) * dpr; cv.width = Math.round(w * k); cv.height = Math.round(h * k); const as = w / h; e.cam.dist = as < .56 ? 125 * Math.min(1.25, .56 / as) : 125; e.cam.target[1] = h > w * 1.2 ? -7.6 : -6; e.dirty = 3; wake(); }
function frame(now) {
  raf = 0; const t0 = performance.now(), gap = now - last, dt = Math.min(.04, gap / 1000); last = now; if (todo) { const p = todo; todo = null; moveTo(p); }
  if (yawTo !== null) { let d = yawTo - e.cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < .01) { e.cam.yaw = yawTo; yawTo = null; e.dirty = 3; } else { e.cam.yaw += d * Math.min(1, dt * 9); e.dirty = Math.max(e.dirty, 2); } }
  else if (Math.abs(spin) > .02 && !busy) { e.cam.yaw += spin * dt; spin *= Math.exp(-dt * 4); e.dirty = Math.max(e.dirty, 2); }
  if (e.blade && now > bladeOff) { e.blade = null; e.dirty = 1; } else if (e.blade) { e.blade.open = .1 + .32 * Math.abs(Math.sin(now / 75)); e.dirty = Math.max(1, e.dirty); }
  const mv = e.step(dt, busy && act && act.kind === 'comb'); if (e.dirty > 0) e.render();
  // 重い端末では、細かさ・毛の節・影の更新・毛の本数を1段ずつ下げる。下げた段は覚えておく
  if (gap < 400) { slow = slow * .92 + gap * .08; if (++count > 40 && slow > 34 && tier < TIER.length - 1) { setTier(Math.min(TIER.length - 1, tier + (slow > 70 ? 2 : 1))); store.set('tier', tier); } }
  js = Math.max(js * .9, performance.now() - t0); if (e.dirty > 0 || mv || yawTo !== null || Math.abs(spin) > .02 || e.blade) raf = requestAnimationFrame(frame);
}
let js = 0, st = 0; function save() { clearTimeout(st); st = setTimeout(saveNow, 400); }
// 記録は端末の中(IndexedDB)に置く。使えない設定のブラウザでは、残らないだけで遊べる
const db = new Promise(r => { try { const q = indexedDB.open('kirigokochi', 1); q.onupgradeneeded = () => q.result.createObjectStore('hair'); q.onsuccess = () => r(q.result); q.onerror = q.onblocked = () => r(null); } catch { r(null); } });
const table = async (m, f) => { const d = await db; if (!d) return null; return new Promise(r => { try { const x = d.transaction('hair', m), q = f(x.objectStore('hair')); x.oncomplete = () => r(q.result); x.onerror = x.onabort = () => r(null); } catch { r(null); } }); };
function saveNow() { clearTimeout(st); if (!ready || !e.edited) return; const s = e.state(), i = id; return table('readwrite', h => h.put(s, i)); }
const saved = i => table('readonly', h => h.get(i));
const undoBtn = () => { $('#un').disabled = !e.undoStack.length; };
async function pick(i) { if (ready) await saveNow(); ready = false; const cached = e.cache[i]; if (!cached) { $('#load').hidden = false; $('#msg').textContent = t.loading; } try { await e.load(i, await saved(i), () => $('#bar i').style.width = '92%'); } catch (x) { console.error(x); fail(t.net); return; } id = i; store.set('who', i); e.cam.yaw = .42; e.blade = e.tool = null; ready = true; $('#load').hidden = true; for (const b of $('#who').children) b.setAttribute('aria-pressed', +b.dataset.i === i); undoBtn(); wake(); }
function setMode(m) { mode = m; for (const b of all('[data-m]')) b.setAttribute('aria-pressed', b.dataset.m === m); $('#cmr').hidden = m !== 'clip'; tip(t['t_' + m]); }
let tt = 0; function tip(s) { $('#tip').textContent = s; $('#tip').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('#tip').hidden = true, 5000); }

// ---- 指
const pts = new Map(); let act = null, prev = null, sndT = 0;
const ndc = p => [p.x / innerWidth * 2 - 1, 1 - p.y / innerHeight * 2], px = p => ({ x: p.clientX, y: p.clientY });
function stop() { if (act && act.kind !== 'turn') { save(); undoBtn(); } if (buzz) { buzz.stop(); buzz = null; } act = null; busy = false; if (e.tool) { e.tool = null; e.dirty = 2; } wake(); }
function setBlade(q, d) { const p = e.surface(q); e.blade = { p, d, open: .3 }; bladeOff = performance.now() + 350; }
function snip(a, b) { const as = e.canvas.width / e.canvas.height, dx = (b[0] - a[0]) * as, dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-5) return 0; e.camera(); const d = V3.norm(V3.add(V3.add([0, 0, 0], e.r, dx / l), e.u, dy / l)); setBlade(b, d); if (!act.saved) { e.snapshot(false); act.saved = true; } const n = e.snip(a, b); act.cut += n; if (n && performance.now() - sndT > 150) { sndT = performance.now(); play('snip', 4, .7); } return n; }
cv.addEventListener('pointerdown', ev => { if (!ready) return; ev.preventDefault(); try { cv.setPointerCapture(ev.pointerId); } catch { } pts.set(ev.pointerId, px(ev)); yawTo = null; spin = 0; if (pts.size > 1) { if (act && act.kind === 'cut' && !act.moved) { /* まだ切っていない */ } stop(); act = { kind: 'turn' }; busy = true; prev = null; return; }
  const p = px(ev), q = ndc(p), h = mode === 'turn' ? null : mode === 'clip' ? (e.head(q) ? { p: e.head(q) } : e.pick(q, .05)) : e.pick(q, .07); act = { kind: h ? mode : 'turn', from: q, last: q, at: p, cut: 0, moved: false, wp: h && h.p }; busy = true;
  if (act.kind === 'comb') { e.snapshot(true); e.tool = { kind: 'comb', p: h.p, d: [0, -1, 0] }; e.dirty = 2; } if (act.kind === 'clip') { e.snapshot(false); buzz = play('buzz', 1, .35, true); clipAt(q); } wake(); });
const cmOf = () => +$('#cm').value;
function clipAt(q) { const p = e.head(q); if (!p) { act.wp = null; const h = e.pick(q, .04); if (h) { e.tool = { kind: 'clip', p: h.p, d: e.f }; e.clip(h.p, h.p, cmOf()); e.dirty = 3; } return; } e.clip(act.wp && V3.dot(V3.sub(p, act.wp), V3.sub(p, act.wp)) < 60 ? act.wp : p, p, cmOf()); act.wp = p; e.tool = { kind: 'clip', p, d: e.f }; e.dirty = 3; }
cv.addEventListener('pointermove', ev => { const o = pts.get(ev.pointerId); if (!o || !act || !ready) return; const p = px(ev); pts.set(ev.pointerId, p);
  if (act.kind === 'turn') { const dx = (p.x - o.x) / pts.size; e.cam.yaw -= dx * .0085; e.cam.pitch = Math.max(-.25, Math.min(.75, e.cam.pitch + (p.y - o.y) / pts.size * .004)); const now = performance.now(); spin = -dx * .0085 / Math.max(.008, (now - (act.t || now - 16)) / 1000); spin = Math.max(-6, Math.min(6, spin)); act.t = now; e.dirty = Math.max(e.dirty, 2); wake(); return; }
  todo = p; wake(); });
let todo = null;
/** 切る・とかす・刈る。指の動きは1コマに1回だけ計算する */
function moveTo(p) { if (!act || act.kind === 'turn' || !ready) return; const q = ndc(p);
  if (Math.hypot(p.x - act.at.x, p.y - act.at.y) > 6) act.moved = true;
  if (act.kind === 'cut') { const as = innerWidth / innerHeight, l = Math.hypot((q[0] - act.last[0]) * as, q[1] - act.last[1]); if (act.moved && l > .035) { snip(act.last, q); act.last = q; } }
  else if (act.kind === 'comb') { e.camera(); const z = V3.dot(V3.sub(act.wp, e.eye), e.f), kx = (q[0] - act.last[0]) * e.tan * e.as * z, ky = (q[1] - act.last[1]) * e.tan * z, mv = V3.add(V3.add([0, 0, 0], e.r, kx), e.u, ky), l = Math.hypot(kx, ky); if (l < .15) return; const h = (act.n = (act.n || 0) + 1) % 3 === 1 && e.pick(q, .05); let base = h ? h.p : V3.add(act.wp, mv); e.comb(V3.add(base, e.f, .6), l > 2.5 ? mv.map(v => v * 2.5 / l) : mv); act.wp = base; act.last = q; const d = V3.norm(mv); e.tool = { kind: 'comb', p: base, d }; if (performance.now() - sndT > 420) { sndT = performance.now(); play('comb', 3, .5); } }
  else if (act.kind === 'clip') { clipAt(q); } }
const end = ev => { if (!pts.delete(ev.pointerId) || !act) return; if (todo) { const p = todo; todo = null; moveTo(p); } if (ev.type === 'pointerup' && act.kind === 'cut') { const q = ndc(px(ev)), as = innerWidth / innerHeight; if (!act.moved) snip([q[0] - .06 / as, q[1]], [q[0] + .06 / as, q[1]]); else snip(act.last, q); if (!act.cut && act.saved) e.undoStack.pop(); } if (act.kind === 'turn' && performance.now() - (act.t || 0) > 80) spin = 0; if (pts.size) return; stop(); };
for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, audio, true); /* 音は、指をはなした時に初めて許される端末がある */ cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); addEventListener('contextmenu', ev => { if (ev.target === cv) ev.preventDefault(); });
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, ev => ev.preventDefault());

// ---- ボタン
for (const b of all('[data-m]')) b.onclick = () => setMode(b.dataset.m); for (const b of all('[data-v]')) b.onclick = () => { spin = 0; yawTo = +b.dataset.v; e.cam.pitch = .05; wake(); };
$('#un').onclick = () => { if (e.undo()) { e.edited = true; save(); undoBtn(); wake(); } };
const cmv = () => $('#cmv').textContent = cmOf().toFixed(1) + ' cm'; $('#cm').oninput = cmv; cmv();
/** できた画面の広告。1回だけ読み込み、勝手に入れかえない。興味に合わせた広告は頼まない */
let adOn = false; function showAd() { const test = location.hostname === 'localhost' && location.search === '?ad'; if (adOn || !test && !(AD.client && AD.slot)) return; adOn = true; $('#ad').hidden = false; if (test) { const d = document.createElement('div'); d.className = 'test'; d.textContent = '300 x 250'; $('#ad').append(d); return; }
  const q = window.adsbygoogle = window.adsbygoogle || []; q.requestNonPersonalizedAds = 1; const i = document.createElement('ins'); i.className = 'adsbygoogle'; i.dataset.adClient = AD.client; i.dataset.adSlot = AD.slot; $('#ad').append(i); const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'; s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + AD.client; s.onerror = () => { $('#ad').hidden = true; }; document.head.append(s); q.push({}); }
let file = null, url = null; $('#ok').onclick = () => { if (!ready) return; saveNow(); const w = 400, h = 600, o = document.createElement('canvas'); o.width = 1200; o.height = 690; const g = o.getContext('2d'); g.fillStyle = '#fffaf6'; g.fillRect(0, 0, 1200, 690); [.35, 1.45, Math.PI].forEach((y, i) => g.drawImage(e.photo(y, w, h), i * w, 0)); size(); g.fillStyle = '#3a2e2a'; g.font = '700 34px -apple-system,"Hiragino Sans","Noto Sans JP",Roboto,sans-serif'; g.textBaseline = 'middle'; g.fillText(t.name, 28, 646); g.font = '500 22px -apple-system,Roboto,sans-serif'; g.fillStyle = '#8a7a73'; g.textAlign = 'right'; g.fillText('soragogo.com', 1172, 646);
  o.toBlob(b => { file = new File([b], 'kirigokochi.jpg', { type: 'image/jpeg' }); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); $('#pic').src = url; $('#done').hidden = false; $('#done').scrollTop = 0; $('#share').focus({ preventScroll: true }); showAd(); }, 'image/jpeg', .92); };
$('#share').onclick = async () => { if (!file) return; if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (x) { if (x.name === 'AbortError') return; } } const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); };
const close = () => { $('#done').hidden = true; }; $('#close').onclick = close; addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
$('#again').onclick = async () => { close(); clearTimeout(st); e.edited = false; await table('readwrite', h => h.delete(id)); await pick(id); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveNow(); if (act) { pts.clear(); stop(); } } else if (ready) { e.dirty = 3; wake(); } }); addEventListener('pagehide', saveNow);
cv.addEventListener('webglcontextlost', ev => { ev.preventDefault(); saveNow(); ready = false; }); cv.addEventListener('webglcontextrestored', () => location.reload());

(async () => {
  try { if (typeof DecompressionStream === 'undefined') throw new Error('old'); e = new Engine(cv); } catch (x) { console.error(x); fail(t.bad); return; }
  try { await e.init('data/', () => $('#bar i').style.width = '45%'); } catch (x) { console.error(x); fail(t.net); return; }
  for (const p of e.meta.people) { const b = document.createElement('button'); b.dataset.i = p.id; b.setAttribute('aria-label', t.names[p.id]); b.innerHTML = `<img src="img/${p.id}.jpg" alt="">`; b.onclick = () => { if (ready && p.id !== id) pick(p.id); }; $('#who').append(b); }
  setTier(Math.min(TIER.length - 1, +(store.get('tier') || 0))); addEventListener('resize', size); const w = +(store.get('who') || 0); setMode('cut'); await pick(e.meta.people.some(p => p.id === w) ? w : 0);
  if (location.hostname === 'localhost') window.kg = { e, pick, setMode, setTier, info: () => { const o = { tier, slow: +slow.toFixed(1), js: +js.toFixed(1) }; js = 0; return o; } };
})();
