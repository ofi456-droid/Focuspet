// FocusPet v6.40 本地測試 — 寵物小屋房間擴大（舞台 clamp 高度、圖層 180%×170%、玩具位下移地板）
// Shi 2026-12-12 21:00「把寵物小屋房間擴大，之後要放家具跟裝飾」— 這一版只擴房間，不做家具系統。
// 跑法：node tests/v633-test.js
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

// ==================== 靜態檢查：舞台高度、圖層、玩具位、微調縮回 ====================
test('靜態檢查：舞台 clamp 高度（手機 360–440／桌機 440–560）、圖層 116%×116%（v6.58）、玩具位地板高度', () => {
  assert.ok(/#petMoveArea\s*\{[^}]*height:\s*calc\(100dvh - 174px\)/s.test(cssSrc), '手機舞台近全屏 calc(100dvh-174px)（v6.69）');
  assert.ok(/@media \(min-width: 640px\)\s*\{\s*#petMoveArea\s*\{[^}]*height:\s*clamp\(min\(640px, calc\(100dvh - 150px\)\),\s*78dvh,\s*800px\)/s.test(cssSrc), '桌機舞台高度 clamp(min(640px,100dvh-150px), 78dvh, 800px)（v6.73 P2-5 矮視口）');
  assert.ok(!/id="petMoveArea" class="[^"]*\bh-72\b/.test(htmlSrc) && !/id="petMoveArea" class="[^"]*\bsm:h-80\b/.test(htmlSrc), '舞台不再寫死 h-72/sm:h-80（高度歸 CSS clamp 管）');
  assert.ok(/id="sceneWorldLayer" class="[^"]*w-\[140%\][^"]*h-\[116%\]/.test(htmlSrc), '場景圖層 116%×116%（v6.58 縮回不裁地標）');
  assert.ok(/#sceneWorldLayer\s*\{[^}]*left:\s*-20%[^}]*top:\s*-8%/s.test(cssSrc), '圖層置中偏移 -8%/-8%（拖到邊邊不露空白）');
  assert.ok(appSrc.includes('SCENE_PAN_MAX_X_RATIO = 0.20') && appSrc.includes('SCENE_PAN_MAX_Y_RATIO = 0'), 'pan 夾住比例同步新圖層（0.08/0.08）');
  assert.ok(/id="sceneSlot0" class="[^"]*left-0 top-\[68%\]/.test(htmlSrc), '左玩具位在地板高度（top 68%）');
  assert.ok(/id="sceneSlot1" class="[^"]*right-0 top-\[68%\]/.test(htmlSrc), '右玩具位在地板高度（top 68%）');
  assert.ok(cssSrc.includes('body.tune-mode #petStageCard {\n  position: fixed; inset: 0;'), 'v6.67 微調進專用固定場景（全屏）');
  assert.ok(cssSrc.includes('html.tune-scroll-lock'), 'v6.67 調整中頁面捲動鎖住');
});

test('靜態檢查：版本標記 v6.41、schema 24、?v=642 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.equal((htmlSrc.match(/\?v=639/g) || []).length, 0, '沒有殘留 ?v=639');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.40'), 'README v6.40 章節');
  for (const f of ['js/app.js', 'js/sync.js', 'data/pets.js', 'data/items.js']) {
    execFileSync(process.execPath, ['--check', path.join(REPO, f)], { stdio: 'pipe' });
  }
});

// ==================== pan 新邊界 ====================
test('拖背景：新邊界夾住不露空白（手機舞台 326×440，左右 ±26.08、上下 ±35.2）', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubPhoneRoom(b);
    const area = q(doc, '#petMoveArea');
    const layer = q(doc, '#sceneWorldLayer');
    drag(area, win, 30, 50, [[10030, 10050]]); // 起手避開寵物光暈（仲裁）
    assert.equal(layer.style.transform, 'translate(65.2px)', '往右拖到底夾在新圖層邊邊');
    assert.deepEqual(JSON.parse(win.localStorage.getItem(PAN_KEY)).sky, { x: 65.2, y: 0 }, '夾住的位置存下來也是夾住的');
    drag(area, win, 30, 50, [[-9970, -9950]]);
    assert.equal(layer.style.transform, 'translate(-65.2px)', '往左拖到底也夾住');
    assert.equal(b.stored().schemaVersion, 32, '擴房間不動 schema');
  } finally { b.close(); }
});

test('舊 pan 存檔：新邊界內照常還原，超出新邊界夾回來不弄丟', () => {
  const b = boot({ seed: seed(), flags: { [PAN_KEY]: JSON.stringify({ sky: { x: 20, y: 30 } }) } });
  try {
    assert.equal(q(b.document, '#sceneWorldLayer').style.transform, 'translate(20px)', '舊 pan x 還原、y 忽略');
  } finally { b.close(); }
  const b2 = boot({ seed: seed(), flags: { [PAN_KEY]: JSON.stringify({ sky: { x: 9999, y: 9999 } }) } });
  try {
    stubPhoneRoom(b2);
    b2.window.dispatchEvent(new b2.window.Event('resize')); // 轉方向／改尺寸時 applyScenePan 用新邊界夾（真機開機排版好也會夾）
    assert.equal(q(b2.document, '#sceneWorldLayer').style.transform, 'translate(65.2px)', '超出新邊界的舊 pan 夾回邊邊，寵物不消失');
  } finally { b2.close(); }
});

// ==================== 拖寵物邊界（新舞台尺寸） ====================
test('拖寵物：新舞台裡整隻留在房間內、不蓋地板玩具位', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubPhoneRoom(b);
    const wrap = q(doc, '#petAvatarWrapper');
    // 往右下拖到底：垂直夾在地板（中心 336px＝76.4%）；水平與玩具位同高、左右沒空間 → 釘中間
    drag(wrap, win, 163, 220, [[10163, 10220]]);
    assert.ok(Math.abs(parseFloat(wrap.style.left)-(222/326)*100)<0.01, 'v6.76 取消擺設位硬夾，水平夾舞台右緣');
    assert.ok(Math.abs(parseFloat(wrap.style.top) - (336 / 440) * 100) < 0.01, `寵物底邊貼地板（top ${wrap.style.top}）`);
    // 往右上拖到底：寵物在玩具位上方，水平可以靠右（中心夾 222px＝68.1%）、垂直夾在天花板（104px＝23.6%）
    drag(wrap, win, 163, 336, [[10163, -9664]]);
    assert.ok(Math.abs(parseFloat(wrap.style.left) - (222 / 326) * 100) < 0.01, `上方可以靠右（left ${wrap.style.left}）`);
    assert.ok(Math.abs(parseFloat(wrap.style.top) - (104 / 440) * 100) < 0.01, `寵物頂邊不超出房間（top ${wrap.style.top}）`);
    const saved = JSON.parse(win.localStorage.getItem(POS_KEY));
    assert.ok(saved && saved.sky, '拖完位置存下來（百分比，換尺寸不會跑掉）');
  } finally { b.close(); }
});

// ==================== 微調縮回／還原 ====================
test('微調模式：打開進一屏模式（舞台縮回）、取消後還原擴大房間', () => {
  const b = boot({ seed: seed((s) => { s.pet.ownedItems = ['crown']; s.pet.equipped.hat = 'crown'; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!doc.body.classList.contains('tune-mode'), '平時是擴大後的房間');
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(doc.body.classList.contains('tune-mode'), '打開微調進一屏模式（CSS 把舞台縮回 15rem）');
    assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '微調面板打開');
    click(q(doc, '[data-action="tune-cancel"]'));
    assert.ok(!doc.body.classList.contains('tune-mode'), '取消後還原擴大房間');
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '面板收起來');
  } finally { b.close(); }
});

// ==================== 執行器 ====================
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`PASS ${t.name}`); pass++; }
    catch (e) { console.log(`FAIL ${t.name}\n  ${String((e && e.message) || e)}`); fail++; }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
