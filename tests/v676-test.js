// FocusPet v6.76 本地測試 — 手勢體感重設計：門檻補償／橡皮筋／慣性／命中仲裁／上下不 scroll 場景
// 家具上下／斜向拖、空白處直向放行捲頁（方向鎖）、橫向滑房間、晚間拖家具安慰回應。
// 跑法：node tests/v669-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）12:30 — 白天、中午，不睡覺，sky 場景在時段內（睡著測試另外用 22:30）。
// 注意：這是 node 測試，不是瀏覽器 — 真手機上的拖曳手感、圖層縮放清晰度仍需發版後實機驗證。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const JSDOM_DIR = path.join(process.env.HOME || '', 'workspace', 'tools', 'jsdom');
let JSDOM, VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = require(path.join(JSDOM_DIR, 'node_modules', 'jsdom')));
} catch (e) {
  console.error('找不到 jsdom：請先在 ~/workspace/tools/jsdom 執行 npm install jsdom@31.2.0');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STORAGE_KEY = 'focuspet_adhd_user_data';
const POS_KEY = 'fp_pet_scene_pos';
const PAN_KEY = 'fp_scene_pan';

// ---------- 讀 shipped 原始檔 ----------
const htmlSrc = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const petsSrc = fs.readFileSync(path.join(REPO, 'data', 'pets.js'), 'utf8');
const itemsSrc = fs.readFileSync(path.join(REPO, 'data', 'items.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js', 'sync.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(REPO, 'css', 'style.css'), 'utf8');

// index.html：拔掉所有外部 script（Tailwind CDN、Firebase CDN、Google Fonts），本地檔用 eval 手動依序載入
const cleanHtml = htmlSrc
  .replace(/<script[^>]*src="https?:[^>]*><\/script>/g, '')
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '')
  .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '');

// ---------- 假 Firebase（記憶體 Firestore） ----------
function makeFakeFirebase() {
  const docs = new Map();
  const listeners = [];
  const sets = [];
  const api = {
    failSets: false,
    sets,
    docs,
    apps: [],
    initializeApp() {},
    firestore() { return firestore; },
    emitPublic(ideas) {
      for (const k of [...docs.keys()]) if (k.startsWith('public_game_ideas/')) docs.delete(k);
      (ideas || []).forEach((it) => docs.set('public_game_ideas/' + it.id, it));
      emit('public_game_ideas');
    },
  };
  function emit(name) {
    const snapDocs = [...docs.entries()]
      .filter(([k]) => k.startsWith(name + '/'))
      .map(([k, d]) => ({ id: k.slice(name.length + 1), data: () => d }));
    const snap = { forEach(fn) { snapDocs.forEach(fn); } };
    listeners.filter((l) => l.name === name).forEach((l) => l.cb(snap));
  }
  const firestore = {
    collection(name) {
      const col = {
        orderBy() { return col; },
        limit() { return col; },
        onSnapshot(cb) { listeners.push({ name, cb }); return () => {}; },
        doc(id) {
          return {
            set(data) {
              if (api.failSets) return Promise.reject(new Error('fake offline'));
              docs.set(name + '/' + id, data);
              sets.push({ collection: name, id, data });
              emit(name);
              return Promise.resolve();
            },
            update(data) {
              const k = name + '/' + id;
              docs.set(k, { ...(docs.get(k) || {}), ...data });
              emit(name);
              return Promise.resolve();
            },
            get() {
              const d = docs.get(name + '/' + id);
              return Promise.resolve({ exists: !!d, data: () => d || null });
            },
          };
        },
      };
      return col;
    },
    runTransaction(fn) {
      const tx = { get: async (ref) => ref.get(), update: (ref, data) => ref.update(data) };
      return Promise.resolve().then(() => fn(tx));
    },
  };
  return api;
}

// ---------- 開機：新 jsdom → 假時間／假 firebase／假語音 → 寫入 seed → 依序 eval 四個檔案 ----------
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0] } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  const FIXED = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [FIXED])); }
    static now() { return FIXED; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = FIXED;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
  if (seed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  if (storage) for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(flags)) window.localStorage.setItem(k, v);
  window.eval(petsSrc);
  window.eval(itemsSrc);
  window.eval(syncSrc);
  window.eval(appSrc);
  const stored = () => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  };
  const dumpStorage = () => {
    const out = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      out[k] = window.localStorage.getItem(k);
    }
    return out;
  };
  return {
    dom, window, document, fake, spoken, stored, dumpStorage,
    close() { try { dom.window.close(); } catch (e) {} },
  };
}

let DEFAULT_STATE = null;
function getDefaultState() {
  if (!DEFAULT_STATE) {
    const b = boot();
    DEFAULT_STATE = JSON.parse(JSON.stringify(b.window.FocusPetSync.loadLocalState()));
    b.close();
  }
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}
function seed(mutator) {
  const s = getDefaultState();
  s.lastResetDate = '2026-12-12';
  if (mutator) mutator(s);
  return s;
}

function q(doc, sel) { const el = doc.querySelector(sel); assert.ok(el, `找不到 ${sel}`); return el; }
function click(el) { el.click(); }

// 幾何 stub（jsdom 沒有排版）：手機舞台 326×440（390 寬扣留白、v6.40 擴大後高度）、寵物 208、玩具位 56 在左右地板高度
function stubRect(el, r) {
  el.getBoundingClientRect = () => ({
    x: r.left || 0, y: r.top || 0, left: r.left || 0, top: r.top || 0,
    right: (r.left || 0) + (r.width || 0), bottom: (r.top || 0) + (r.height || 0),
    width: r.width || 0, height: r.height || 0, toJSON() { return this; },
  });
}
function drag(el, win, x0, y0, moves) {
  el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x0, clientY: y0, pointerId: 1, button: 0, pointerType: 'touch' }));
  for (const [x, y] of moves) {
    el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch' }));
  }
  const [lx, ly] = moves[moves.length - 1];
  el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: lx, clientY: ly, pointerId: 1, button: 0, pointerType: 'touch' }));
}
function stubDesktopStage(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 800, height: 288 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 280, top: 24, width: 240, height: 240 });
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 112, width: 64, height: 64 });
  stubRect(q(doc, '#sceneSlot1'), { left: 736, top: 112, width: 64, height: 64 });
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// 手機擴大後舞台：寬 326（390 − 頁面留白 24 − 卡片留白 40）、高 440（clamp 上限）；
// 寵物 208 置中；玩具位 56×56 在左右邊、中心在舞台高 68%（地板高度）
function stubPhoneRoom(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 326, height: 440 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 59, top: 116, width: 208, height: 208 });
  const slotTop = 440 * 0.68 - 28;
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: slotTop, width: 56, height: 56 });
  stubRect(q(doc, '#sceneSlot1'), { left: 270, top: slotTop, width: 56, height: 56 });
}

// v6.69 手機舞台 390×694（近全屏）、寵物包裝 170、玩具位 48
function stubWideRoom(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 390, height: 694 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 110, top: 262, width: 170, height: 170 });
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 448, width: 48, height: 48 });
  stubRect(q(doc, '#sceneSlot1'), { left: 342, top: 448, width: 48, height: 48 });
}
function goHome(b) {
  click(q(b.document, '[data-tab="pet"]'));
  const homeBtn = b.document.querySelector('[data-action="select-scene"][data-id="home"]');
  if (homeBtn) click(homeBtn); // v6.80 晚間場景列改說明列、沒有鈕（本來晚間點了也被政策擋下）
  stubWideRoom(b);
}



function seedHome() {
  return seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 50, y: 50, flip: false, big: false }] };
  });
}
function pointer(el, win, type, x, y, id=1) {
  el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' }));
}

test('門檻補償：pan 起手不跳（拖 100px 只走 96，死區不補跳）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea');
    pointer(area,win,'pointerdown',300,600); pointer(area,win,'pointermove',296,600);
    assert.ok(q(doc,'#sceneWorldLayer').style.transform.includes('0px'),'4px 內不動');
    pointer(area,win,'pointermove',200,600); pointer(area,win,'pointerup',200,600);
    const pan=JSON.parse(win.localStorage.getItem(PAN_KEY)||'{}');
    assert.ok(Math.abs(pan.home.x+96)<0.01,`compensated pan ${pan.home.x}`);
  } finally { b.close(); }
});

test('上下不 scroll 場景：直拖不捲頁不存 pan，之後橫拖照常', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    let scrolled=0; win.scrollBy=(x,y)=>{scrolled+=Math.abs(y);};
    const area=q(doc,'#petMoveArea');
    drag(area,win,195,200,[[197,400],[198,600]]);
    assert.equal(scrolled,0,'舞台直拖不捲頁（Shi 拍板）');
    assert.equal(win.localStorage.getItem(PAN_KEY),null,'不存 pan');
    drag(area,win,300,600,[[200,605]]);
    const pan=JSON.parse(win.localStorage.getItem(PAN_KEY)||'{}');
    assert.ok(Math.abs(pan.home.x+96)<0.01,'橫拖照常');
  } finally { b.close(); }
});

test('橡皮筋：pan 超出邊界 0.35 跟隨、放開彈回邊界存檔', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea');
    pointer(area,win,'pointerdown',100,600); pointer(area,win,'pointermove',400,600);
    // raw=296，邊界 136.5，顯示=136.5+(296-136.5)*0.35=192.3
    assert.ok(q(doc,'#sceneWorldLayer').style.transform.includes('192.3'),'rubber display '+q(doc,'#sceneWorldLayer').style.transform);
    pointer(area,win,'pointerup',400,600);
    const pan=JSON.parse(win.localStorage.getItem(PAN_KEY)||'{}');
    assert.ok(Math.abs(pan.home.x-136.5)<0.01,`settled at bound ${pan.home.x}`);
  } finally { b.close(); }
});

test('慣性：甩動放開後繼續滑行並存檔（樣本跨 120ms）', async () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea');
    pointer(area,win,'pointerdown',300,600);
    pointer(area,win,'pointermove',280,600); await sleep(60);
    pointer(area,win,'pointermove',240,600); await sleep(60);
    pointer(area,win,'pointermove',200,600);
    pointer(area,win,'pointerup',200,600);
    await sleep(700);
    const pan=JSON.parse(win.localStorage.getItem(PAN_KEY)||'{}');
    assert.ok(pan.home && pan.home.x < -100,`inertia carried beyond -96: ${pan.home&&pan.home.x}`);
  } finally { b.close(); }
});

test('命中仲裁：寵物光暈邊緣外起手仍拖寵物、不滑房間', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea'); const wrap=q(doc,'#petAvatarWrapper');
    const y0=parseFloat(wrap.style.top)||50;
    // 寵物中心 (195,347)，光暈半徑 113；起手 (195,347-100) 在包裝外（包裝上緣 262）但光暈內
    pointer(area,win,'pointerdown',195,247); pointer(wrap,win,'pointermove',195,347); pointer(wrap,win,'pointerup',195,347);
    assert.ok(parseFloat(wrap.style.top)>y0+5,'halo drags pet');
    assert.equal(win.localStorage.getItem(PAN_KEY),null,'room did not pan');
  } finally { b.close(); }
});

test('命中仲裁：家具墊外 14px 內起手拖家具；重疊離中心近者贏', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea');
    // 家具中心 (195,347) 與寵物同心；起手偏下 40px：家具 score 40/38>1 不中、寵物中 -> 拖寵物
    // 改家具位置到右下再測墊外命中
    const st=b.stored(); st.pet.furniture.placed[0].x=65; st.pet.furniture.placed[0].y=80;
    win.localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    b.close();
    const b2=boot({ seed: st });
    try {
      const doc2=b2.document, win2=b2.window; goHome(b2);
      const area2=q(doc2,'#petMoveArea');
      // 家具螢幕中心 x=houseWideToStageX(65)=75.5%*390=294, y=80%*694=555；墊半寬約24+14=38，起手 x=294+34
      pointer(area2,win2,'pointerdown',328,555); pointer(area2,win2,'pointermove',328,455); pointer(area2,win2,'pointerup',328,455);
      assert.ok(b2.stored().pet.furniture.placed[0].y<75,'halo drags furniture '+b2.stored().pet.furniture.placed[0].y);
    } finally { b2.close(); }
  } catch(e){ if(!/halo/.test(e.message)) throw e; throw e; }
});

test('佈置模式拖寵物＝拖寵物，房間不捲', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    click(q(doc,'[data-action="open-arrange"]'));
    const wrap=q(doc,'#petAvatarWrapper'); const y0=parseFloat(wrap.style.top)||50;
    drag(wrap,win,195,347,[[195,450]]);
    assert.ok(parseFloat(wrap.style.top)>y0+5,'arrange pet drag');
    assert.equal(win.localStorage.getItem(PAN_KEY),null,'room did not pan');
  } finally { b.close(); }
});

test('晚間拖家具：原地回答、房間不捲', () => {
  const b = boot({ seed: seedHome(), fakeTime:[2026,11,12,21,45,0] });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const area=q(doc,'#petMoveArea');
    const piece=q(doc,'.furniture-piece[data-id="furn-01"]'); pointer(piece,win,'pointerdown',195,347); pointer(area,win,'pointermove',100,347); pointer(area,win,'pointerup',100,347);
    assert.equal(win.localStorage.getItem(PAN_KEY),null,'evening furniture drag does not pan room');
    assert.ok(q(doc,'#petSpeechBubble').textContent.includes('💤'),'rest answer in place');
  } finally { b.close(); }
});

test('寵物拖曳門檻補償＋直接 transform（move 當下就寫，不等 rAF）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b; goHome(b);
    const wrap=q(doc,'#petAvatarWrapper');
    pointer(wrap,win,'pointerdown',195,347);
    assert.ok(wrap.classList.contains('pet-lifted'),'lift on pointerdown');
    pointer(wrap,win,'pointermove',195,351);
    assert.equal(wrap.style.transform,'','4px 內不動');
    pointer(wrap,win,'pointermove',195,447);
    assert.ok(wrap.style.transform.includes('96'),'direct compensated transform '+wrap.style.transform);
    pointer(wrap,win,'pointerup',195,447);
    assert.ok(!wrap.classList.contains('pet-lifted'),'lift cleared');
  } finally { b.close(); }
});

test('靜態：140% 圖層、無 blur/filter、仲裁與慣性、版本儀式', () => {
  assert.ok(/w-\[140%\]/.test(htmlSrc),'scene layer 140%');
  assert.ok(!cssSrc.includes('backdrop-filter'),'no backdrop blur');
  assert.ok(!cssSrc.includes('.scene-night'),'no world filter');
  assert.ok(appSrc.includes('setupStageHitArbitration') && appSrc.includes('startPanInertia'),'arbitration+inertia');
  assert.ok(appSrc.includes('compensatedDragDelta') && appSrc.includes('rubberBandValue'),'compensation+rubber');
  assert.ok(!appSrc.includes("mode = 'scroll'"),'no JS page scroll from stage');
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.80'),'header');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.80'"),'APP_VERSION');
  assert.equal((htmlSrc.match(/\?v=680/g)||[]).length,6,'?v=680 x6');
  assert.ok(fs.readFileSync(path.join(REPO,'README.md'),'utf8').startsWith('## v6.80 '),'README');
});

(async () => {
  let pass=0, fail=0;
  for (const t of tests) { try { await t.fn(); console.log(`PASS ${t.name}`); pass++; }
    catch(e){ console.log(`FAIL ${t.name}\n  ${String((e&&e.message)||e)}`); fail++; } }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
})();
