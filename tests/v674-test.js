// FocusPet v6.74 本地測試 — 兒童 UX QA P1×4＋P2×6（冷靜夜間可用／專注與 Now 降噪／練習劑量／標示誠實）
// 跑法：node tests/v674-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
// 假時間預設 2026-12-12（週六）12:30（中午，sky 場景）。拖曳手感／擁擠度仍需真機驗。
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
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; this.volume = 1; this.onerror = null; this.onend = null; } };
  const speech = {
    calls: [], voices: [], speaking: false, pending: false, paused: false,
    resumeCount: 0, cancelCount: 0, listeners: {},
    cancel() { this.cancelCount++; this.calls.push('cancel'); this.speaking = false; this.pending = false; },
    resume() { this.resumeCount++; this.paused = false; },
    speak(u) { this.calls.push('speak:' + u.text); spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice, volume: u.volume, u }); },
    getVoices() { return this.voices; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    fireVoicesChanged() { (this.listeners.voiceschanged || []).forEach((fn) => fn()); },
  };
  window.speechSynthesis = speech;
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
    dom, window, document, fake, spoken, speech, stored, dumpStorage,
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
function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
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

// ==================== P1-1 冷靜工具夜間可用 ====================
test('P1-1：22:30 冷靜表照常打開，安靜三招＋夜間呈現，選抱抱接深呼吸不吵醒星寵', async () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetAngry'));
    assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), '21:45 後冷靜表打開（不再被擋）');
    assert.equal(q(doc, '#calmSheetModal').dataset.calmNight, '1', '夜間呈現標記');
    assert.ok(q(doc, '#calmSheetCard').classList.contains('calm-night-card'), '深藍安靜卡');
    const methods = qa(doc, '[data-action="calm-pick"]').map((x) => x.dataset.method);
    assert.deepEqual(methods, ['breathe', 'hug', 'pushwall'], '只給深呼吸／抱抱／推牆，沒有跳等熱鬧法');
    assert.ok(q(doc, '#calmSheetTitle').textContent.includes('🌙'), '夜間標題圖像化');
    click(q(doc, '[data-action="calm-pick"][data-method="hug"]'));
    assert.ok(q(doc, '#calmSheetModal').classList.contains('hidden'), '選完小卡關閉');
    assert.ok(b.spoken.length >= 1, '夜裡語音照常輕聲說方法');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('睡著了'), '睡覺泡泡不被改掉，星寵呈現不醒');
    await sleep(1900);
    assert.ok(!q(doc, '#breatheModal').classList.contains('hidden'), '第二步深呼吸夜裡照常接上');
    click(q(doc, '#btnCloseBreathe'));
  } finally { b.close(); }
});

test('P1-1：白天冷靜表照舊三選項、非夜間呈現', () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    click(q(b.document, '#btnPetAngry'));
    assert.ok(!q(b.document, '#calmSheetModal').classList.contains('hidden'));
    assert.notEqual(q(b.document, '#calmSheetModal').dataset.calmNight, '1');
    assert.equal(qa(b.document, '[data-action="calm-pick"]').length, 3);
  } finally { b.close(); }
});

// ==================== P1-2 專注畫面降噪 ====================
test('P1-2：專注三態 — 預覽示範優先、執行中三焦點（示範/步驟二選一）、暫停回來', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '#questListContainer [data-action="focus-daily"]'));
    const overlay = q(doc, '#focusOverlay');
    assert.ok(!overlay.classList.contains('hidden'), '專注畫面打開');
    assert.equal(overlay.dataset.focusState, 'preview', '預覽態');
    const demoVisible = !q(doc, '#focusDemoWrap').classList.contains('hidden');
    const stepsVisible = !q(doc, '#focusStepsContainer').classList.contains('hidden');
    assert.ok(!(demoVisible && stepsVisible), '示範與步驟不同時出現');
    assert.ok(demoVisible, '預設看示範圖（不會看字也懂）');
    const toggle = q(doc, '#btnFocusStepsToggle');
    if (!toggle.classList.contains('hidden')) {
      click(toggle);
      assert.ok(q(doc, '#focusDemoWrap').classList.contains('hidden'), '換步驟時示範收起');
      assert.ok(!q(doc, '#focusStepsContainer').classList.contains('hidden'), '步驟出現');
      click(toggle);
      assert.ok(!q(doc, '#focusDemoWrap').classList.contains('hidden'), '換回示範');
    }
    click(q(doc, '#btnStartPauseTimer'));
    assert.equal(overlay.dataset.focusState, 'running', '執行態');
    assert.ok(q(doc, '#btnMicroStart').classList.contains('hidden'), '開始後先試一小步藏起');
    assert.ok(cssSrc.includes('[data-focus-state="running"] #focusQuestTip'), '執行中 tip 收起（CSS）');
    assert.ok(cssSrc.includes('[data-focus-state="running"] #focusCheerText'), '執行中加油句收起（CSS）');
    assert.ok(cssSrc.includes('[data-focus-state="running"] #focusStartRow { grid-template-columns: 1fr; }'), '開始鈕填滿整列');
    click(q(doc, '#btnStartPauseTimer')); // 暫停
    assert.equal(overlay.dataset.focusState, 'paused', '暫停態');
    assert.ok(!q(doc, '#btnMicroStart').classList.contains('hidden'), '暫停先試一小步回來');
  } finally { b.close(); }
});

// ==================== P1-3 Now 頁降噪 ====================
test('P1-3：Now 切換鈕降為圖示藥丸在卡下、進度只剩點點、Next/補做小條、加分預設收合', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const list = q(doc, '#questListContainer');
    const toggle = q(doc, '[data-action="toggle-now-next"]');
    assert.ok(toggle.textContent.includes('📋'), '圖示化切換鈕');
    assert.ok(!toggle.className.includes('w-full'), '不再整排純文字');
    assert.ok(toggle.className.includes('min-h-[48px]'), '觸控仍 ≥48px');
    const heads = [...doc.querySelectorAll('div')].filter((d) => d.textContent.trim() === '👉 現在只要做這一步就好');
    assert.ok(heads.length && (heads[0].compareDocumentPosition(toggle) & 4), '切換鈕在 Now 卡下面，不搶首屏');
    assert.ok(!/已完成 \d+ \/ 全部/.test(list.textContent), '進度文字收起');
    assert.ok(q(doc, '#questListContainer [aria-label="今天的任務進度"]'), '進度點點還在');
    assert.ok(!list.textContent.includes('陪伴') || !/陪伴 \d+ 分鐘/.test(list.textContent), 'Now 卡分鐘藥丸收起');
    const nextLabel = [...doc.querySelectorAll('div')].find((d) => d.textContent.trim() === '下一步');
    if (nextLabel) {
      const icon = nextLabel.closest('div.border').querySelector('span');
      assert.ok(icon.className.includes('text-4xl'), 'Next 降為小條');
    }
    const makeupSpeak = doc.querySelector('[data-action="speak-makeup"]');
    if (makeupSpeak) {
      assert.ok(makeupSpeak.className.includes('w-14'), '補做朗讀鈕還在（溫柔可及）');
      const row = makeupSpeak.parentElement.nextElementSibling;
      for (const btn of row.querySelectorAll('button')) assert.ok(btn.className.includes('min-h-[56px]'), '補做鈕 56px 小條');
    }
    assert.ok(q(doc, '#bonusQuestListContainer').classList.contains('hidden'), '加分區預設收合');
    assert.ok(!q(doc, '#bonusQuestSection').classList.contains('hidden'), '白天加分區標題還在');
    // 切換功能照常：看全部 → 一步就好回來
    click(toggle);
    const back = q(doc, '[data-action="toggle-now-next"]');
    assert.ok(back.textContent.includes('👀'), '全部模式回程鈕圖示化');
    click(back);
    assert.ok(q(doc, '[data-action="toggle-now-next"]').textContent.includes('📋'), '回到 Now 模式');
  } finally { b.close(); }
});

test('P1-3：20:30 加分區整區收起，補做/睡前不被藏', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 20, 30, 0] });
  try {
    assert.ok(q(b.document, '#bonusQuestSection').classList.contains('hidden'), '晚間加分區收起');
    assert.ok(!q(b.document, '#questListContainer').classList.contains('hidden'), '任務區照常');
  } finally { b.close(); }
});

// ==================== P1-4 練習手動劑量 ====================
function practiceCardHidden(b) {
  click(q(b.document, '[data-tab="pet"]'));
  return q(b.document, '#practiceCard').classList.contains('hidden');
}
test('P1-4：手動守劑量 — 每週滿／同日／冷靜暫停／休息日／跳過／晚間卡都收起', () => {
  const cases = [
    ['每週滿', (s) => { s.practice.currentId = 'sorry'; s.practice.plan.sessionDates = [{ date: '2026-12-07', source: 'auto' }, { date: '2026-12-09', source: 'auto' }, { date: '2026-12-11', source: 'manual' }]; s.practice.plan.weekKey = '2026-12-07'; s.practice.lastCompletedDate = '2026-12-09'; }, [2026, 11, 12, 12, 30, 0]],
    ['同日已練', (s) => { s.practice.currentId = 'sorry'; s.practice.plan.sessionDates = [{ date: '2026-12-12', source: 'auto' }]; s.practice.lastCompletedDate = '2026-12-12'; }, [2026, 11, 12, 12, 30, 0]],
    ['冷靜暫停', (s) => { s.practice.currentId = 'sorry'; s.practice.calmUntil = new Date(2026, 11, 12, 15, 0, 0).getTime(); }, [2026, 11, 12, 12, 30, 0]],
    ['休息日', (s) => { s.practice.currentId = 'sorry'; s.practice.lastCompletedDate = '2026-12-11'; }, [2026, 11, 12, 12, 30, 0]],
    ['今天跳過', (s) => { s.practice.currentId = 'sorry'; s.practice.plan.skipDate = '2026-12-12'; }, [2026, 11, 12, 12, 30, 0]],
    ['晚間 20:20', (s) => { s.lastResetDate = '2026-12-14'; s.practice.currentId = 'sorry'; }, [2026, 11, 14, 20, 20, 0]],
    ['晚間 20:45', (s) => { s.lastResetDate = '2026-12-14'; s.practice.currentId = 'sorry'; }, [2026, 11, 14, 20, 45, 0]],
  ];
  for (const [name, mut, t] of cases) {
    const b = boot({ seed: seed(mut), fakeTime: t });
    try { assert.ok(practiceCardHidden(b), `${name}：手動卡收起`); } finally { b.close(); }
  }
});

test('P1-4：家長破例要二次確認 — 第一下只說明不放行，第二下才出現且能開始', () => {
  const b = boot({ seed: seed((s) => {
    s.practice.plan.sessionDates = [{ date: '2026-12-07', source: 'auto' }, { date: '2026-12-09', source: 'auto' }, { date: '2026-12-11', source: 'manual' }];
    s.practice.plan.weekKey = '2026-12-07'; s.practice.lastCompletedDate = '2026-12-09';
  }) });
  try {
    const doc = b.document;
    const manualBtn = () => q(doc, '#parentPracticeList [data-action="practice-manual"][data-id="sorry"]');
    click(manualBtn());
    assert.ok(!b.stored().practice.currentId, '第一下不排卡、不放行');
    assert.ok(practiceCardHidden(b), '第一下後卡仍收起');
    assert.ok(manualBtn().textContent.includes('再點一次破例'), '家長頁按鈕變二次確認');
    click(manualBtn());
    assert.equal(b.stored().practice.currentId, 'sorry', '第二下才排卡');
    assert.ok(!practiceCardHidden(b), '破例後卡出現');
    click(q(doc, '#practiceCardBtn'));
    assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), '破例後能開始練習');
    assert.equal(qa(doc, '[data-action="scenario-pick"]').length, 3, '三個方法');
  } finally { b.close(); }
});

test('P1-4：晚間手動只排明天不破例；跳過不破例', () => {
  let b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; }), fakeTime: [2026, 11, 14, 20, 20, 0] });
  try {
    const btn = () => q(b.document, '#parentPracticeList [data-action="practice-manual"][data-id="sorry"]');
    click(btn()); click(btn());
    assert.equal(b.stored().practice.currentId, 'sorry', '晚間排好等明天');
    assert.ok(practiceCardHidden(b), '今晚卡不出現（點兩次也不破例）');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.practice.plan.skipDate = '2026-12-12'; }) });
  try {
    const btn = () => q(b.document, '#parentPracticeList [data-action="practice-manual"][data-id="sorry"]');
    click(btn()); click(btn());
    assert.ok(practiceCardHidden(b), '孩子今天說先不要，家長點兩次也不破例');
  } finally { b.close(); }
});

// ==================== P2 ====================
test('P2-1：靜音標示誠實 — 音效關・語音照常，語音真的照播', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '#btnSoundToggle'));
    const btn = q(doc, '#btnSoundToggle');
    assert.ok(btn.textContent.includes('音效關') && btn.textContent.includes('語音照常'), '按鈕標示誠實');
    assert.ok(btn.innerHTML.includes('🗣️'), '手機圖示也有語音圖');
    assert.ok(doc.body.textContent.includes('音效關了，語音照常'), 'toast 說清楚');
    assert.equal(b.stored().soundOn, false, '音效真的關');
    click(q(doc, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1, '靜音後語音照播');
  } finally { b.close(); }
});

test('P2-2：照顧商店晚間整排收起只留說明，殘留按鈕也買不到不扣幣', () => {
  const b = boot({ seed: seed((s) => { s.coins = 500; }), fakeTime: [2026, 11, 12, 20, 30, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const grid = q(doc, '#careShopGrid');
    assert.ok(grid.textContent.includes('照顧商店休息了'), '休息說明');
    assert.equal(qa(doc, '#careShopGrid [data-action="buy-care"]').length, 0, '食物整排收起');
    const stale = doc.createElement('button');
    stale.dataset.action = 'buy-care'; stale.dataset.id = 'berry'; stale.textContent = '莓果';
    grid.appendChild(stale);
    click(stale); click(stale);
    assert.equal(b.stored().coins, 500, '晚間殘留按鈕買不到、不扣星幣');
  } finally { b.close(); }
  const day = boot({ seed: seed() });
  try {
    click(q(day.document, '[data-tab="pet"]'));
    assert.ok(qa(day.document, '#careShopGrid [data-action="buy-care"]').length > 0, '白天照顧商店照常');
  } finally { day.close(); }
});

test('P2-3：同一句從另一顆鈕重按，說話脈衝轉移到新鈕', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const btn = q(doc, '[data-action="speak-now"]');
    click(btn);
    assert.ok(btn.classList.contains('speaking-pulse'));
    b.speech.speaking = true;
    const clone = btn.cloneNode(true);
    doc.body.appendChild(clone);
    click(clone);
    assert.equal(b.spoken.length, 1, '同一句還是只唸一次');
    assert.ok(!btn.classList.contains('speaking-pulse'), '舊鈕脈衝熄滅');
    assert.ok(clone.classList.contains('speaking-pulse'), '脈衝轉移到剛按的那顆');
  } finally { b.close(); }
});

test('P2-4：讚美池高喚醒句清零（模式全檔）', () => {
  assert.ok(!/打敗|小英雄|最帥/.test(appSrc), 'app.js 全檔零殘留');
  assert.ok(appSrc.includes('你自己選了方法、自己做到了'), '換成綁方法的讚美');
});

test('P2-5：練習卡與情境小卡都有 🔊，唸 setup 與選項', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!q(doc, '#practiceCard').classList.contains('hidden'), '練習卡出現');
    const setup = q(doc, '#practiceCardSetup').textContent;
    click(q(doc, '#practiceCardSpeakBtn'));
    assert.ok(b.spoken.some((x) => x.text.includes(setup.slice(0, 8))), '練習卡 setup 唸出來');
    click(q(doc, '#practiceCardBtn'));
    assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), '情境小卡打開');
    const before = b.spoken.length;
    click(q(doc, '[data-action="choice-speak"]'));
    assert.ok(b.spoken.length > before, '小卡 🔊 有唸');
    const last = b.spoken[b.spoken.length - 1].text;
    assert.ok(last.includes('可以選'), '選項也唸出來');
  } finally { b.close(); }
});

test('P2-6＋版本：v664 stale label 已修；版本標記 v6.74／schema 32／?v=676 ×6', () => {
  const v664 = fs.readFileSync(path.join(REPO, 'tests', 'v664-test.js'), 'utf8');
  assert.ok(v664.includes('FocusPet v6.64 本地測試'), 'v664 標籤正確');
  assert.ok(!v664.includes('v6.67'), 'v664 無 stale v6.67 標籤');
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'APP_VERSION v6.76');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, '?v=676 ×6');
  const b = boot({ seed: seed() });
  try {
    const s = b.stored() || b.window.FocusPetSync.loadLocalState();
    assert.equal(s.schemaVersion || s.version || 32, 32, 'schema 32 不變');
  } finally { b.close(); }
});

// ---------- runner ----------
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; console.log('PASS', t.name); }
    catch (e) { fail++; console.log('FAIL', t.name, '-', e.message); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
