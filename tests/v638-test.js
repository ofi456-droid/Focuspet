// FocusPet v6.38 本地測試 — 配件微調一屏看完（Shi 2026-12-12 19:00「調整玩具的時候很難調整 ui被遮住」）
// 跑法：node tests/v638-test.js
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], reducedMotion = false } = {}) {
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
  window.matchMedia = (query) => ({ matches: !!reducedMotion && query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} });
  const intervals = [];
  window.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; };
  window.clearInterval = () => {};
  // v6.36：閒置動作改 setTimeout 90–120 秒隨機 — 長計時器攔下來手動觸發，短的照常真的跑
  const timeouts = [];
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (ms >= 3600) { const t = { fn, ms, id: `fake-${timeouts.length}` }; timeouts.push(t); return t.id; }
    return realSetTimeout(fn, ms, ...args);
  };
  window.clearTimeout = (id) => {
    const i = timeouts.findIndex((t) => t.id === id);
    if (i >= 0) timeouts.splice(i, 1); else realClearTimeout(id);
  };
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
    dom, window, document, fake, spoken, stored, dumpStorage, intervals, timeouts,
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


function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }


// ==================== 配件微調一屏模式 ====================
function seedEquipped(mutator) {
  return seed((s) => {
    s.pet.ownedItems = ['crown', 'glasses', 'scarf', 'yarn'];
    s.pet.equipped = { hat: 'crown', eyewear: 'glasses', outfit: 'scarf', toy: 'yarn' };
    s.pet.sceneItems = ['yarn', 'yarn'];
    if (mutator) mutator(s);
  });
}
function openTune(doc) {
  click(q(doc, '[data-tab="pet"]'));
  click(q(doc, '#btnTuneAccessories'));
  assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '微調面板打開');
}
function pointer(win, el, type, id, x, y) {
  el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' }));
}

test('靜態檢查：版本標記 v6.38、schema 24、一屏模式 CSS 與底部留白在檔', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31（無存檔結構變化）');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.equal((htmlSrc.match(/\?v=638/g) || []).length, 0, '無殘留 ?v=638');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.38'), 'README v6.38 章節');
  // 一屏模式：收起中間 UI＋藏深呼吸＋舞台變矮
  assert.ok(/body\.tune-mode #btnCalmFloat/.test(cssSrc), '微調時藏深呼吸浮動按鈕');
  for (const id of ['#petSpeechWrap', '#petInteractRow', '#playBudgetLine', '#scenePickerWrap']) {
    assert.ok(cssSrc.includes(`body.tune-mode ${id}`), `微調時收起 ${id}`);
  }
  assert.ok(cssSrc.includes('body.tune-mode #petStageCard {\n  position: fixed; inset: 0;'), 'v6.67 微調進專用固定場景（全屏）');
  assert.ok(/inset: -12px -16px/.test(cssSrc), '配件抓取墊（約 68×60px 可抓）');
  assert.ok(/tune-selected/.test(cssSrc), '選中配件有虛線圈');
  // 底部留白＋衣櫃分類格
  assert.ok(htmlSrc.includes('pb-40'), '頁面底部留白 pb-40，內容捲得出底部導覽上方');
  assert.ok(/scroll-padding-bottom/.test(cssSrc), '捲動留白避開底部導覽');
  assert.ok(htmlSrc.includes('id="wardrobeTabs" class="grid grid-cols-2 sm:grid-cols-5'), '衣櫃分類手機 2×2＋家具一整排（v6.41 五分類），不再橫捲被切');
  assert.ok(!/id="wardrobeTabs"[^>]*overflow-x-auto/.test(htmlSrc), '衣櫃分類不再橫捲');
});

test('微調開／關：一屏模式進出，收起的 UI 全部還原（取消與完成都是）', () => {
  const b = boot({ seed: seedEquipped() });
  try {
    const doc = b.document;
    openTune(doc);
    assert.ok(doc.body.classList.contains('tune-mode'), '打開微調進入一屏模式（body.tune-mode）');
    // 面板是緊湊版：分頁籤＋一排控制＋讀數都在
    assert.equal(qa(doc, '[data-action="tune-select"]').length, 4, 'v6.67 分頁籤只列有穿的 4 個配件（含玩具）');
    assert.equal(qa(doc, '[data-action="tune-op"]').length, 5, '只有選中配件的一排 5 顆控制');
    assert.ok(q(doc, '#tuneReadout').textContent.includes('%'), '讀數在面板標題旁');
    click(q(doc, '[data-action="tune-cancel"]'));
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '取消後面板關掉');
    assert.ok(!doc.body.classList.contains('tune-mode'), '取消後離開一屏模式，泡泡／按鈕／深呼吸回來');
    assert.ok(!qa(doc, '.tune-selected').length, '取消後選中圈清掉');
    // 再開一次，用完成關閉
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(doc.body.classList.contains('tune-mode'), '再開微調又進一屏模式');
    click(q(doc, '[data-action="tune-save"]'));
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '完成後面板關掉');
    assert.ok(!doc.body.classList.contains('tune-mode'), '完成後離開一屏模式');
  } finally { b.close(); }
});

test('分頁籤：只列有穿的、點分頁切換、點寵物身上的配件也切、控制只動選中的', () => {
  const b = boot({ seed: seedEquipped((s) => { s.pet.equipped.outfit = null; s.pet.equipped.toy = null; }) });
  try {
    const doc = b.document, win = b.window;
    openTune(doc);
    const tabs = qa(doc, '[data-action="tune-select"]');
    assert.equal(tabs.length, 2, '只穿帽子＋眼鏡就只列 2 個分頁');
    assert.deepEqual(tabs.map((t) => t.dataset.slot), ['hat', 'eyewear'], '分頁是帽子／眼鏡');
    assert.equal(q(doc, '[data-action="tune-select"][aria-pressed="true"]').dataset.slot, 'hat', '預設選第一個（帽子）');
    assert.ok(q(doc, '#petSlotHat').classList.contains('tune-selected'), '帽子有選中圈');
    // 點眼鏡分頁
    click(q(doc, '[data-action="tune-select"][data-slot="eyewear"]'));
    assert.equal(q(doc, '[data-action="tune-select"][aria-pressed="true"]').dataset.slot, 'eyewear', '切到眼鏡分頁');
    assert.ok(q(doc, '#petSlotEyewear').classList.contains('tune-selected'), '眼鏡有選中圈');
    assert.ok(!q(doc, '#petSlotHat').classList.contains('tune-selected'), '帽子選中圈拿掉');
    // 控制只動選中的（眼鏡放大，帽子不變）
    const hatBefore = q(doc, '#petSlotHatInner').style.transform;
    click(q(doc, '[data-action="tune-op"][data-op="scaleUp"]'));
    assert.ok(q(doc, '#petSlotEyewearInner').style.transform.includes('scale(1.1)'), '眼鏡放大到 110%');
    assert.equal(q(doc, '#petSlotHatInner').style.transform, hatBefore, '帽子沒被動到');
    assert.ok(q(doc, '#tuneReadout').textContent.includes('110%'), '讀數跟著更新');
    // 點寵物身上的帽子 → 分頁切回帽子
    pointer(win, q(doc, '#petSlotHat'), 'pointerdown', 1, 200, 100);
    pointer(win, q(doc, '#petSlotHat'), 'pointerup', 1, 200, 100);
    assert.equal(q(doc, '[data-action="tune-select"][aria-pressed="true"]').dataset.slot, 'hat', '點帽子切回帽子分頁');
    click(q(doc, '[data-action="tune-cancel"]'));
  } finally { b.close(); }
});

test('一指拖曳只改位置、永遠不改大小角度；誤觸第二指忽略；真捏合照常', () => {
  const b = boot({ seed: seedEquipped() });
  try {
    const doc = b.document, win = b.window;
    openTune(doc);
    const hat = q(doc, '#petSlotHat');
    const inner = q(doc, '#petSlotHatInner');
    // 一指拖曳
    pointer(win, hat, 'pointerdown', 1, 200, 100);
    pointer(win, hat, 'pointermove', 1, 230, 120);
    assert.ok(inner.style.transform.includes('translate(30px, 20px)'), `拖曳移動位置：${inner.style.transform}`);
    assert.ok(inner.style.transform.includes('scale(1)'), '一指拖曳大小不變');
    assert.ok(inner.style.transform.includes('rotate(0deg)'), '一指拖曳角度不變');
    // 誤觸第二指：太近（10px）→ 忽略，繼續拖也不改大小角度
    pointer(win, hat, 'pointerdown', 2, 240, 125);
    pointer(win, hat, 'pointermove', 2, 290, 160);
    pointer(win, hat, 'pointermove', 1, 240, 130);
    assert.ok(inner.style.transform.includes('scale(1)'), '誤觸第二指不改大小');
    assert.ok(inner.style.transform.includes('rotate(0deg)'), '誤觸第二指不改角度');
    pointer(win, hat, 'pointerup', 2, 290, 160);
    pointer(win, hat, 'pointerup', 1, 240, 130);
    // 第二指落在別的配件 → 忽略，不算捏合
    pointer(win, hat, 'pointerdown', 1, 200, 100);
    pointer(win, q(doc, '#petSlotEyewear'), 'pointerdown', 2, 200, 220);
    pointer(win, q(doc, '#petSlotEyewear'), 'pointermove', 2, 260, 260);
    pointer(win, hat, 'pointermove', 1, 210, 110);
    assert.ok(inner.style.transform.includes('scale(1)'), '第二指在別的配件不改大小');
    assert.ok(inner.style.transform.includes('rotate(0deg)'), '第二指在別的配件不改角度');
    pointer(win, q(doc, '#petSlotEyewear'), 'pointerup', 2, 260, 260);
    pointer(win, hat, 'pointerup', 1, 210, 110);
    // 真捏合：兩指同配件、分開 60px → 拉開到 90px，大小 1.5 被夾到上限 1.4
    pointer(win, hat, 'pointerdown', 1, 170, 100);
    pointer(win, hat, 'pointerdown', 2, 230, 100);
    pointer(win, hat, 'pointermove', 2, 260, 100);
    assert.ok(inner.style.transform.includes('scale(1.4)'), `真捏合放大並夾在上限 1.4：${inner.style.transform}`);
    pointer(win, hat, 'pointerup', 2, 260, 100);
    // 兩指變一指：剩下的手指繼續拖不跳、大小不變
    const before = inner.style.transform;
    pointer(win, hat, 'pointermove', 1, 150, 80); // 往回拖（之前已拖到 dx/dy 上限 40，往外拖會被夾住不動）
    assert.ok(inner.style.transform.includes('scale(1.4)'), '變回一指後大小不變');
    assert.notEqual(inner.style.transform, before, '變回一指後照常拖曳移動');
    pointer(win, hat, 'pointerup', 1, 150, 80);
    click(q(doc, '[data-action="tune-cancel"]'));
    // 取消不存檔：大小回到原來的
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('scale(1)'), '取消後草稿不存，大小還原');
  } finally { b.close(); }
});

test('場景玩具 ✕：40px 可點、28px 視覺、往舞台內側偏、不疊玩具點按區', () => {
  const b = boot({ seed: seedEquipped() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const removes = qa(doc, '[data-action="remove-scene-item"]');
    assert.equal(removes.length, 2, '兩個場景位都有收起鈕');
    for (const btn of removes) {
      assert.ok(btn.className.includes('w-10') && btn.className.includes('h-10'), '✕ 可點範圍 40×40px');
      const visual = btn.querySelector('span');
      assert.ok(visual && visual.className.includes('w-7') && visual.className.includes('h-7'), '✕ 看得見的圓 28×28px');
    }
    assert.ok(removes[0].className.includes('-right-4'), '左位 ✕ 往舞台內側（右）偏');
    assert.ok(removes[1].className.includes('-left-4'), '右位 ✕ 往舞台內側（左）偏，不被舞台邊裁掉');
    // 玩具本身照常可點（收起鈕是獨立按鈕，不疊在上面）
    assert.equal(qa(doc, '[data-action="play-scene-item"]').length, 2, '玩具點按鈕還在');
    click(removes[0]);
    assert.equal(qa(doc, '[data-action="remove-scene-item"]').length, 1, '點 ✕ 真的收起一個');
  } finally { b.close(); }
});

test('深呼吸按鈕（v6.44 進導覽）：平時在、微調時被 CSS 藏起、關掉回來；衣櫃分類五個都在', () => {
  const b = boot({ seed: seedEquipped() });
  try {
    const doc = b.document;
    const calm = q(doc, '#btnCalmFloat');
    assert.ok(!calm.classList.contains('hidden'), '平時深呼吸按鈕在');
    assert.ok(calm.closest('#mobileBottomNav') && !calm.className.includes('fixed'), 'v6.44：深呼吸進底部導覽第五格，不再浮動蓋價格');
    openTune(doc);
    assert.ok(doc.body.classList.contains('tune-mode'), '微調中 body.tune-mode（CSS 藏深呼吸按鈕）');
    click(q(doc, '[data-action="tune-cancel"]'));
    assert.ok(!doc.body.classList.contains('tune-mode'), '關掉微調深呼吸按鈕回來');
    const cats = qa(doc, '#wardrobeTabs [data-wardrobe-slot]');
    assert.deepEqual(cats.map((c) => c.dataset.wardrobeSlot), ['hat', 'eyewear', 'outfit', 'toy', 'furniture'], '五個分類都在，不被切掉（v6.41 加房間家具）');
    assert.ok(cats[3].textContent.includes('互動玩具'), '🧸 互動玩具完整顯示');
    assert.ok(cats[4].textContent.includes('房間家具'), '🛋️ 房間家具完整顯示');
    assert.ok(cats[4].className.includes('col-span-2'), '家具分類手機佔一整排，標籤不被切');
  } finally { b.close(); }
});

(async () => {
  let passed = 0, failed = 0;
  for (const t of tests) {
    try { await t.fn(); passed++; console.log(`PASS ${t.name}`); }
    catch (e) { failed++; console.log(`FAIL ${t.name}\n  ${e.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
