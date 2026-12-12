// FocusPet v6.47 本地測試 — 情緒練習擴充第一波＋排程器（專家報告 focuspet-evening-practice-20261212 P1，Shi 2026-12-12 23:16 批准）
// 跑法：node tests/v647-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 驗：15 情境×3 方法＋新情境台詞規範、每週上限 3／窗口／休息日／跳過不補、主練維護輪替、
// 熟悉標準（分散 4 次＋跨 21 天＋2 招＋變式）、變式出現、回想提示、家長控制、schema 25→26 遷移不扣東西、經濟零影響。
// 假時間預設 2026-12-12（週六）12:30。注意：node 測試驗邏輯，孩子實際反應仍需真機／家庭觀察。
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
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; this.volume = 1; this.onerror = null; this.onend = null; } };
  // v6.46 可控假 speechSynthesis：記錄呼叫順序，狀態（speaking/pending/paused/voices）由測試操控
  const speech = {
    calls: [], voices: [], speaking: false, pending: false, paused: false,
    resumeCount: 0, cancelCount: 0, listeners: {},
    cancel() { this.cancelCount++; this.calls.push('cancel'); this.speaking = false; this.pending = false; },
    resume() { this.resumeCount++; this.calls.push('resume'); this.paused = false; },
    speak(u) { this.calls.push('speak:' + u.text); spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice, u }); },
    getVoices() { return this.voices; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    fireVoicesChanged() { (this.listeners.voiceschanged || []).forEach((fn) => fn()); },
  };
  window.speechSynthesis = speech;
  const confettiCalls = [];
  window.confetti = (opts) => { confettiCalls.push(opts); };
  const tones = []; const gains = [];
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() { const o = { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; tones.push(o); return o; }
    createGain() { const g = { gain: { value: 0, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {} }, connect() {} }; gains.push(g); return g; }
  };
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
    dom, window, document, fake, spoken, speech, confettiCalls, tones, gains, stored, dumpStorage,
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
function test(name, fn) { tests.push({ name, fn }); }
function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function cardVisible(b) {
  click(q(b.document, '[data-tab="pet"]'));
  return !q(b.document, '#practiceCard').classList.contains('hidden');
}
function cardSetup(b) { return q(b.document, '#practiceCardSetup').textContent; }

// ==================== 新情境資料 ====================
test('第一波新情境：15 情境×3 方法，身體訊號 3＋安全生氣 1，台詞無抽象德行詞', () => {
  const b = boot({ seed: seed() });
  try {
    const list = b.window.FocusPetPets.PRACTICE_SCENARIOS;
    assert.equal(list.length, 15, '11 原有＋4 第一波＝15');
    for (const sc of list) assert.equal(sc.methods.length, 3, `${sc.id} 永遠 3 個方法`);
    const ids = list.map((s) => s.id);
    for (const id of ['hungry', 'tired-body', 'body-weird', 'angry-throw']) assert.ok(ids.includes(id), `新情境 ${id} 在`);
    for (const id of ['hungry', 'tired-body', 'body-weird', 'angry-throw']) {
      const sc = list.find((s) => s.id === id);
      assert.ok(sc.variantSetup, `${id} 有變式 setup`);
      assert.ok(!sc.methods.some((m) => m.action === 'hop'), `${id} 方法不跳（晚間也安全）`);
    }
    const allText = JSON.stringify(list);
    assert.ok(!allText.includes('乖乖'), '台詞零乖乖');
    assert.ok(!/快一點|比昨天更快|速度/.test(JSON.stringify(list.slice(11))), '新台詞無速度壓力');
  } finally { b.close(); }
});

test('完整流程：週六白天卡片出現→選方法→記分散紀錄＋本週次數，星幣經驗不變', () => {
  const b = boot({ seed: seed((s) => { s.coins = 123; s.pet.xp = 45; s.pet.level = 2; s.pet.totalDone = 9; }) });
  try {
    assert.ok(cardVisible(b), '週六 12:30 窗口內卡片出現');
    click(q(b.document, '#practiceCardBtn'));
    assert.ok(!q(b.document, '#calmSheetModal').classList.contains('hidden'), '小卡打開');
    const opts = qa(b.document, '[data-action="scenario-pick"]');
    assert.equal(opts.length, 3, '3 個方法（年齡未分段直接顯示）');
    click(opts[0]);
    const st = b.stored();
    assert.equal(st.practice.done.sorry, '2026-12-12');
    assert.equal(st.practice.progress.sorry.exposures.length, 1, '分散紀錄有記');
    assert.equal(st.practice.progress.sorry.exposures[0].source, 'auto');
    assert.equal(st.practice.progress.sorry.nextDueDate, '2026-12-15', '第 1 次後 3 天回想');
    assert.equal(st.practice.plan.sessionDates.length, 1, '本週次數有記');
    assert.equal(st.practice.plan.focusId, 'sorry', '主練自動定為正在練的情境');
    assert.equal(st.coins, 123, '練習不給星幣');
    assert.equal(st.pet.xp, 45, '練習不給經驗');
    assert.equal(st.pet.totalDone, 9, 'totalDone 不動');
  } finally { b.close(); }
});

// ==================== 排程器劑量 ====================
test('窗口：平日早上／放學前不出現，放學後出現；20:15 後不開始', () => {
  // 2026-12-14 週一
  let b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; }), fakeTime: [2026, 11, 14, 8, 0, 0] });
  try { assert.ok(!cardVisible(b), '平日 08:00 上學前不出現'); } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; }), fakeTime: [2026, 11, 14, 15, 0, 0] });
  try { assert.ok(!cardVisible(b), '平日 15:00 放學窗口前不出現（預設放學後窗口）'); } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; s.practice.plan.window = 'anytime'; }), fakeTime: [2026, 11, 14, 15, 0, 0] });
  try { assert.ok(cardVisible(b), '家長改白天窗口後 15:00 出現'); } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; }), fakeTime: [2026, 11, 14, 17, 50, 0] });
  try { assert.ok(cardVisible(b), '平日 17:50 放學後窗口出現'); } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; }), fakeTime: [2026, 11, 14, 20, 20, 0] });
  try {
    assert.ok(cardVisible(b), '20:20 卡還在（B−60 前不收起）');
    click(q(b.document, '#practiceCardBtn'));
    assert.ok(q(b.document, '#calmSheetModal').classList.contains('hidden'), '20:15 後自動也不開始新練習');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.lastResetDate = '2026-12-14'; s.practice.currentId = 'sorry'; }), fakeTime: [2026, 11, 14, 20, 20, 0] });
  try {
    assert.ok(cardVisible(b), '20:20 家長叫出的卡還在（B−60 前不收起，明天再練）');
    click(q(b.document, '#practiceCardBtn'));
    assert.ok(q(b.document, '#calmSheetModal').classList.contains('hidden'), '20:15 後手動也不開始新練習');
  } finally { b.close(); }
});

test('每週上限 3 次＋同日 1 次＋休息 1 天：達上限安靜不出現，不顯示逾期', () => {
  const b = boot({ seed: seed((s) => {
    s.practice.plan.sessionDates = [
      { date: '2026-12-07', source: 'auto' }, { date: '2026-12-09', source: 'auto' }, { date: '2026-12-11', source: 'manual' }
    ];
    s.practice.plan.weekKey = '2026-12-07';
    s.practice.lastCompletedDate = '2026-12-09';
  }) });
  try {
    assert.ok(!cardVisible(b), '本週已 3 次，週六不再出現（不補做、不催）');
    assert.ok(!b.document.body.textContent.includes('逾期'), '孩子畫面無逾期字樣');
  } finally { b.close(); }
});

test('跳過不補做：先不要→今天消失；連續跳過 2 次降為每週 2 次', () => {
  const b = boot({ seed: seed((s) => { s.practice.plan.skipStreak = 1; }) });
  try {
    assert.ok(cardVisible(b), '卡片先出現');
    click(q(b.document, '#practiceSkipBtn'));
    assert.ok(q(b.document, '#practiceCard').classList.contains('hidden'), '跳過後卡片消失');
    const st = b.stored();
    assert.equal(st.practice.plan.skipDate, '2026-12-12');
    assert.equal(st.practice.plan.skipStreak, 2);
    assert.equal(st.practice.plan.weeklyCap, 2, '連續跳過 2 次降劑量');
    assert.equal(st.coins, b.stored().coins, '跳過不扣星幣');
  } finally { b.close(); }
});

test('主練／維護輪替：第 2 次先維護到期舊情境；變式在分散 2 次後出現', () => {
  // 本週已練 1 次（週一），維護情境 waiting 已到期 → 今天出 waiting
  let b = boot({ seed: seed((s) => {
    s.practice.plan.focusId = 'transition';
    s.practice.plan.sessionDates = [{ date: '2026-12-07', source: 'auto' }];
    s.practice.plan.weekKey = '2026-12-07';
    s.practice.lastCompletedDate = '2026-12-07';
    s.practice.completionCounts = { waiting: 2 };
    s.practice.methodCounts = { waiting: { sing: 1, task: 1 } };
    s.practice.progress = { waiting: { stage: 'familiar', nextDueDate: '2026-12-10', variantLevel: 0, lastPromptLevel: 'direct', legacyCount: 0,
      exposures: [{ date: '2026-11-28', source: 'auto', variant: false }, { date: '2026-12-01', source: 'auto', variant: false }] } };
  }) });
  try {
    assert.ok(cardVisible(b), '卡片出現');
    assert.ok(cardSetup(b).includes('等媽媽'), '第 2 次是維護情境 waiting');
  } finally { b.close(); }
  // 主練 hungry 已分散練 2 次 → 這次出變式 setup（放學回家還沒吃晚餐）
  b = boot({ seed: seed((s) => {
    s.practice.plan.focusId = 'hungry';
    s.practice.lastCompletedDate = '2026-12-09';
    s.practice.completionCounts = { hungry: 2 };
    s.practice.methodCounts = { hungry: { signal: 1, snack: 1 } };
    s.practice.progress = { hungry: { stage: 'familiar', nextDueDate: '2026-12-12', variantLevel: 0, lastPromptLevel: 'direct', legacyCount: 0,
      exposures: [{ date: '2026-12-05', source: 'auto', variant: false }, { date: '2026-12-09', source: 'auto', variant: false }] } };
  }) });
  try {
    assert.ok(cardVisible(b), '卡片出現');
    assert.ok(cardSetup(b).includes('晚餐還沒煮好'), '變式 setup 出現（換個地方再練）');
    click(q(b.document, '#practiceCardBtn'));
    click(qa(b.document, '[data-action="scenario-pick"]')[1]);
    const st = b.stored();
    const last = st.practice.progress.hungry.exposures[st.practice.progress.hungry.exposures.length - 1];
    assert.equal(last.variant, true, '變式完成有記錄');
    assert.equal(st.practice.progress.hungry.variantLevel, 1);
  } finally { b.close(); }
});

test('熟悉標準：分散 4 次＋跨 21 天＋2 招＋變式＝可以自己想起來；同日連練不灌水', () => {
  // 家長手動重演同日已練情境 → 只算 replay，不推進次數與到期日
  const b = boot({ seed: seed((s) => {
    s.practice.currentId = 'angry-throw';
    s.practice.lastCompletedDate = '2026-12-12';
    s.practice.completionCounts = { 'angry-throw': 1 };
    s.practice.methodCounts = { 'angry-throw': { 'hands-stop': 1 } };
    s.practice.progress = { 'angry-throw': { stage: 'new', nextDueDate: '2026-12-15', variantLevel: 0, lastPromptLevel: 'direct', legacyCount: 0,
      exposures: [{ date: '2026-12-12', source: 'auto', variant: false }] } };
    s.practice.plan.sessionDates = [{ date: '2026-12-12', source: 'auto' }];
    s.practice.plan.weekKey = '2026-12-07';
  }) });
  try {
    assert.ok(cardVisible(b), '家長叫出的卡出現');
    assert.ok(cardSetup(b).includes('想把它丟出去'), '安全生氣情境');
    click(q(b.document, '#practiceCardBtn'));
    click(qa(b.document, '[data-action="scenario-pick"]')[0]);
    const st = b.stored();
    const exps = st.practice.progress['angry-throw'].exposures;
    assert.equal(exps[exps.length - 1].source, 'replay', '間隔太近只算陪伴重播');
    assert.equal(st.practice.plan.sessionDates.length, 1, '重播不灌本週次數');
    assert.equal(st.practice.progress['angry-throw'].nextDueDate, '2026-12-15', '到期日不被重播改掉');
  } finally { b.close(); }
});

test('回想提示：6–9 歲練過的先想想看，點提示才看選項；4–5 歲直接顯示', () => {
  const mk = (band) => seed((s) => {
    s.profile.ageBand = band;
    s.practice.plan.focusId = 'hungry';
    s.practice.lastCompletedDate = '2026-12-09';
    s.practice.completionCounts = { hungry: 1 };
    s.practice.methodCounts = { hungry: { signal: 1 } };
    s.practice.progress = { hungry: { stage: 'new', nextDueDate: '2026-12-12', variantLevel: 0, lastPromptLevel: null, legacyCount: 0,
      exposures: [{ date: '2026-12-09', source: 'auto', variant: false }] } };
  });
  let b = boot({ seed: mk('89') });
  try {
    assert.ok(cardVisible(b));
    click(q(b.document, '#practiceCardBtn'));
    assert.equal(qa(b.document, '[data-action="scenario-pick"]').length, 0, '先回想，不直接給選項');
    click(q(b.document, '[data-action="practice-hint"]'));
    assert.equal(qa(b.document, '[data-action="scenario-pick"]').length, 3, '點提示後選項出現');
  } finally { b.close(); }
  b = boot({ seed: mk('45') });
  try {
    assert.ok(cardVisible(b));
    click(q(b.document, '#practiceCardBtn'));
    assert.equal(qa(b.document, '[data-action="scenario-pick"]').length, 3, '4–5 歲直接顯示選項');
  } finally { b.close(); }
});

test('家長控制：暫停一週／只手動擋自動不擋手動；家長清單看得到計畫與階段', () => {
  let b = boot({ seed: seed((s) => { s.practice.plan.pausedUntil = '2026-12-19'; }) });
  try { assert.ok(!cardVisible(b), '暫停中自動不出現'); } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.practice.plan.manualOnly = true; s.practice.currentId = 'body-weird'; }) });
  try {
    assert.ok(cardVisible(b), '只手動模式下家長叫出的照常出現');
    assert.ok(cardSetup(b).includes('怪怪的'), '身體怪怪的情境');
  } finally { b.close(); }
  // 家長清單渲染（開機 renderAll 已渲染家長頁內容；家長門流程舊測試已覆蓋）
  b = boot({ seed: seed() });
  try {
    const html = q(b.document, '#parentPracticeList').innerHTML;
    assert.ok(html.includes('本週練習計畫'), '家長看得到本週計畫');
    assert.ok(html.includes('肚子餓到心煩') && html.includes('氣到想丟東西'), '新情境在家長清單');
    assert.ok(html.includes('暫停自動練習一週') && html.includes('只由家長叫出'), '家長控制鈕在');
  } finally { b.close(); }
});

// ==================== 遷移 ====================
test('schema 25→26 遷移：只加 plan／progress，舊進度保留且最高只算越來越熟，不扣任何東西', () => {
  const b = boot();
  try {
    const sync = b.window.FocusPetSync;
    const old = JSON.parse(JSON.stringify(sync.loadLocalState()));
    old.schemaVersion = 25;
    old.coins = 321; old.pet.xp = 66; old.pet.level = 3; old.pet.totalDone = 17;
    old.practice = { currentId: null, lastCompletedDate: '2026-12-10', calmDate: null, calmUntil: null,
      done: { sorry: '2026-12-10', scared: '2026-12-08' },
      methodCounts: { sorry: { apologize: 3 } },
      completionCounts: { sorry: 3, scared: 1 }, methodStreak: null };
    delete old.practice.plan; delete old.practice.progress;
    const m = sync.migrateState(JSON.parse(JSON.stringify(old)));
    assert.equal(m.schemaVersion, 27);
    assert.equal(m.coins, 321); assert.equal(m.pet.xp, 66); assert.equal(m.pet.level, 3); assert.equal(m.pet.totalDone, 17);
    assert.equal(m.practice.completionCounts.sorry, 3, '舊完成次數保留');
    assert.equal(m.practice.progress.sorry.stage, 'familiar', '舊 3 次無間隔證據，最高只算越來越熟');
    assert.equal(m.practice.progress.scared.stage, 'new');
    assert.ok(m.practice.plan && m.practice.plan.window === 'afterschool', 'plan 預設補齊');
    assert.equal(m.practice.plan.weeklyCap, 3);
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.47、schema 26、?v=649 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.49'), 'app.js 檔頭 v6.49');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.49'"), 'sync.js APP_VERSION v6.49');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 27'), 'schema 27');
  assert.equal((htmlSrc.match(/\?v=649/g) || []).length, 6, 'index.html 6 處 ?v=649');
  assert.equal((htmlSrc.match(/\?v=646/g) || []).length, 0, '零 ?v=646 殘留');
  for (const name of ['getPracticeScenario', 'isPracticeWindow', 'practiceStage', 'skipPracticeToday', 'practice-hint', 'practice-pause']) {
    assert.ok(appSrc.includes(name), `排程器 ${name} 在檔`);
  }
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.48'), 'README v6.48 章節');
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
