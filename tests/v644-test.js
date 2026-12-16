// FocusPet v6.44 本地測試 — UI 遮擋 P1×8 修復（Shi 2026-12-12 21:55 批准專家建議；
// 報告 ~/workspace/research_notes/focuspet-ui-occlusion-review-20261212/report.md）
// 跑法：node tests/v644-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）12:30 白天；補做卡測試用 18:00（早上任務已過表定時間）。
// 注意：node 測試驗結構與行為，360px 實際像素、sticky 手感、家具遮擋觀感仍需真機驗。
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], randomValue = null } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  let fakeNow = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = fakeNow;
  if (randomValue !== null) window.Math.random = () => randomValue;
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
    advanceTime(ms) { fakeNow += ms; },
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


// ==================== P1-任務1 補做卡兩列＋朗讀 ====================
test('補做卡：兩列版面、標題完整不截斷、朗讀鈕唸出任務、兩顆按鈕各佔一半（v6.74 溫柔小條）', () => {
  const b = boot({
    seed: seed((s) => {
      const q0 = s.quests.find((x) => x.id === 'q_wakeup');
      q0.title = '自己起床伸懶腰跟媽媽說早安';
    }),
    fakeTime: [2026, 11, 12, 11, 0, 0] // v6.78：補做過午軟收起，小條在上午浮出時段驗,
  });
  try {
    const doc = b.document;
    const speakBtn = q(doc, '[data-action="speak-makeup"]');
    const card = speakBtn.parentElement.parentElement; // v6.74 補做小條（朗讀鈕上一層的上一層）
    assert.ok(card, '補做卡存在');
    assert.ok(card.textContent.includes('補做也可以喔'), '溫柔標籤還在');
    assert.ok(card.textContent.includes('自己起床伸懶腰跟媽媽說早安'), '完整標題顯示');
    const titleEl = [...card.querySelectorAll('div')].find((d) => d.textContent === '自己起床伸懶腰跟媽媽說早安');
    assert.ok(titleEl && !titleEl.className.includes('truncate'), '標題不再 truncate 截斷');
    assert.ok(titleEl.className.includes('break-words'), '標題可換行');
    const focusBtn = card.querySelector('[data-action="focus-daily"]');
    const doneBtn = card.querySelector('[data-action="quick-daily-arm"]');
    for (const btn of [focusBtn, doneBtn]) {
      assert.ok(btn.className.includes('flex-1'), '按鈕各佔一半寬');
      assert.ok(btn.className.includes('min-h-[56px]'), 'v6.74 補做小條按鈕 56px（降噪但仍好按）');
    }
    assert.ok(!focusBtn.parentElement.contains(speakBtn), '按鈕在第二列（與標題不同列）');
    click(speakBtn);
    assert.ok(b.spoken.some((t) => t.includes('補做也可以喔') && t.includes('自己起床伸懶腰跟媽媽說早安')), '朗讀唸出補做任務');
  } finally { b.close(); }
});

// ==================== P1-全域1/衣櫃1 深呼吸進導覽 ====================
test('深呼吸：底部導覽第五格＋桌機分頁列第五格，不再浮動、點了開深呼吸、衣櫃價格不被蓋', () => {
  const b = boot({ seed: seed((s) => { s.coins = 500; }) });
  try {
    const doc = b.document;
    const calm = q(doc, '#btnCalmFloat');
    assert.ok(calm.closest('#mobileBottomNav'), '手機深呼吸在底部導覽裡');
    assert.ok(!calm.className.includes('fixed'), '不再是 fixed 浮動鈕');
    assert.ok(q(doc, '#mobileBottomNav').className.includes('grid-cols-5'), '底部導覽五格');
    const calmDesktop = q(doc, '#btnCalmFloatDesktop');
    assert.ok(calmDesktop.closest('#desktopTopNav'), '桌機深呼吸在頂部分頁列');
    assert.ok(q(doc, '#desktopTopNav').className.includes('grid-cols-5'), '桌機分頁列五格');
    assert.equal(doc.querySelectorAll('#btnCalmFloat').length, 1, '只有一顆手機深呼吸鈕（舊浮動鈕已移除）');
    click(calm);
    assert.ok(!q(doc, '#breatheModal').classList.contains('hidden'), '點導覽深呼吸開啟深呼吸視窗');
    click(q(doc, '#btnCloseBreathe'));
    click(calmDesktop);
    assert.ok(!q(doc, '#breatheModal').classList.contains('hidden'), '桌機深呼吸鈕也開得起來');
    click(q(doc, '#btnCloseBreathe'));
    // 衣櫃價格：卡片上有價格、且沒有任何 fixed 浮動鈕會掃過它
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#wardrobeGrid').textContent.includes('⭐'), '衣櫃卡片價格顯示');
    assert.ok(!htmlSrc.includes('bottom-28 right-3'), '舊浮動位置已從 HTML 移除');
  } finally { b.close(); }
});

// ==================== P1-全域2 Toast ====================
test('Toast：header 下方、不可點不擋按鈕、最多 2 則、4.5/6 秒不變', () => {
  const b = boot({ seed: seed((s) => { s.pet.energy = 100; }) });
  try {
    const doc = b.document;
    const container = q(doc, '#toastContainer');
    assert.ok(container.className.includes('top-[68px]'), 'toast 容器在 header 下方');
    assert.ok(container.className.includes('pointer-events-none'), '容器不可點');
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest')); // 滿格休息 → toast
    click(q(doc, '#btnPetRest'));
    click(q(doc, '#btnPetRest'));
    assert.ok(container.children.length <= 2, '同時最多 2 則，舊的先消失');
    for (const el of container.children) {
      assert.ok(el.className.includes('pointer-events-none'), 'toast 本體不可點，不擋底下按鈕');
      assert.ok(!el.className.includes('pointer-events-auto'), '沒有殘留 pointer-events-auto');
    }
    assert.equal(container.firstElementChild.dataset.durationMs, '4500', '一般 toast 仍 4.5 秒（v6.43 不退化）');
  } finally { b.close(); }
});

// ==================== P1-小屋1 玩具鈕／睡眠徽章移出包裝 ====================
test('玩具鈕與睡眠徽章：舞台層 z-30、不在寵物包裝內、跟著寵物拖曳走、玩具照常玩', () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.energy = 100;
      s.pet.ownedItems = ['yarn'];
      s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'yarn' };
    }),
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const toy = q(doc, '#petSlotToy');
    const badge = q(doc, '#petSleepBadge');
    assert.equal(toy.parentElement.id, 'petMoveArea', '玩具鈕掛在舞台層');
    assert.equal(badge.parentElement.id, 'petMoveArea', '睡眠徽章掛在舞台層');
    assert.ok(!q(doc, '#petAvatarWrapper').contains(toy), '玩具鈕不在寵物包裝堆疊脈絡裡（家具前層蓋不到）');
    assert.ok(toy.className.includes('z-30') && badge.className.includes('z-30'), '兩者 z-30 高於家具前層 z-[15]');
    assert.ok(!toy.classList.contains('hidden'), '裝備玩具鈕顯示');
    assert.ok(toy.style.left.includes('calc(') && toy.style.top.includes('calc('), '位置由 JS 跟著寵物中心定位');
    const topBefore = toy.style.top;
    stubPhoneRoom(b);
    drag(q(doc, '#petAvatarWrapper'), b.window, 163, 220, [[163, 260], [163, 300]]);
    assert.notEqual(toy.style.top, topBefore, '拖寵物時玩具鈕跟著移');
    click(toy);
    assert.equal(b.stored().pet.energy, 96, '點玩具照常玩（活動力 −4）');
  } finally { b.close(); }
});

test('睡眠徽章：22:30 睡著時顯示、在舞台層不被家具蓋', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    const doc = b.document;
    const badge = q(doc, '#petSleepBadge');
    assert.ok(!badge.classList.contains('hidden'), '睡著顯示 💤 徽章');
    assert.equal(badge.parentElement.id, 'petMoveArea', '徽章在舞台層');
  } finally { b.close(); }
});

// ==================== 靜態檢查：modal／header／專注／P2 順手修 ====================
test('靜態檢查：版本 v6.44、schema 24、?v=679 ×6、modal max-h、header 瘦身、專注不退化、P2 觸控補高', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31（純版面，無存檔結構變化）');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.equal((htmlSrc.match(/\?v=643/g) || []).length, 0, '沒有殘留 ?v=643');
  // P1-全域3 modal 統一 max-h＋捲動＋抽屜 safe-area
  assert.ok(cssSrc.includes('[id$="Modal"] > div'), 'modal 統一 max-h 規則在 CSS');
  assert.ok(cssSrc.includes('max-height: calc(100dvh - 2rem)'), 'modal 高度上限 100dvh−2rem');
  assert.ok(cssSrc.includes('#helpModal > div') && cssSrc.includes('env(safe-area-inset-bottom)'), '抽屜 safe-area 留白');
  // 微調／佈置藏深呼吸＋導覽改回四格（v6.38 規則保留）
  assert.ok(/body\.tune-mode #btnCalmFloat/.test(cssSrc), '微調時藏深呼吸（手機）');
  assert.ok(/body\.arrange-mode #btnCalmFloat/.test(cssSrc), '佈置時藏深呼吸（手機）');
  assert.ok(cssSrc.includes('body.tune-mode #mobileBottomNav'), '微調時導覽改回四格不留空位');
  // P1-全域4 header 360px
  assert.ok(htmlSrc.includes('hidden min-[400px]:block'), '360px 藏版本小字');
  assert.ok(htmlSrc.includes('max-w-[64px] min-[400px]:max-w-[92px]'), '窄螢幕名字上限縮小');
  for (const id of ['btnOpenProfile', 'btnCloudSync', 'btnSoundToggle', 'btnParentMode']) {
    const m = htmlSrc.match(new RegExp(`id="${id}"[^>]*class="([^"]*)"`));
    assert.ok(m && m[1].includes('min-h-[44px]'), `header ${id} 觸控高度 44px`);
  }
  // P1-專注1：sticky 控制列（v6.43）＋safe-area；示範 128px、餅圖 192px、GIF 循環不退化
  assert.ok(htmlSrc.includes('sticky bottom-0'), '專注控制列 sticky 貼底');
  assert.ok(htmlSrc.includes('env(safe-area-inset-bottom)'), '專注控制列 safe-area 留白');
  assert.ok(htmlSrc.includes('id="focusDemoGif"') && htmlSrc.includes('w-44 h-44'), '專注示範圖 176px（v6.67 放大）');
  assert.ok(htmlSrc.includes('relative w-48 h-48'), '陪伴計時餅圖維持 192px');
  // P2 順手修
  assert.ok(htmlSrc.includes('id="windDownOverlay" class="hidden fixed inset-0 z-[65]'), '降溫膜 z-[65] 蓋專注與 modal');
  assert.equal((appSrc.match(/min-h-\[52px\] rounded-2xl font-black text-xs/g) || []).length, 3, '寶箱鈕三態補回 min-h 52px');
  assert.ok((appSrc.match(/min-h-\[48px\] rounded-full">↩ 按錯了，改回來/g) || []).length >= 3, '反悔鈕補高 48px（v6.48 任務頁 P2-3 再加大＋文案說清楚）');
  assert.ok(appSrc.includes('min-h-[44px] rounded-full transition active:scale-95'), '佈置擺出 chips 補高 44px');
  assert.ok(!htmlSrc.includes('class="w-8 h-8 rounded-full bg-slate-100'), 'modal ✕ 不再 32px');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.44'), 'README v6.44 章節');
  for (const f of ['js/app.js', 'js/sync.js', 'data/pets.js', 'data/items.js']) {
    execFileSync(process.execPath, ['--check', path.join(REPO, f)], { stdio: 'pipe' });
  }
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
