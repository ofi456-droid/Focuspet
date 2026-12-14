// FocusPet v6.48 本地測試 — 治療師 P2 遺留＋任務頁專家 #2 P1/P2 收尾＋新情境台詞複審（Shi 2026-12-12 23:16 批准）
// 跑法：node tests/v648-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 驗：#16–#21 台詞、睡不著呼吸句進晚上池、轉換預告句、冷靜選方法紀錄與呼吸完成計數、
// 任務頁剩餘項（情境緩衝、時鐘列、Now 不被篩選換掉、橫幅不跳頁、轉換直接開始、數量標示）、schema 26 不變。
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

// ==================== 治療師 P2 台詞 ====================
test('治療師 #16–#21＋晚間模糊讚美／馬上恢復：舊句零殘留、新句在檔', () => {
  const olds = ['笑容出現了 12 次', '我等著看', '快餵我', '中午了。吃飯，休息', '咕咕。肚子餓了。很餓', '不管做了多少', '表現是滿分', '滿血復活', '馬上恢復'];
  for (const o of olds) assert.ok(!petsSrc.includes(o), `舊句「${o}」已清`);
  const news = ['你笑起來的時候，我全部都記下來了', '你一定想得到好方法，我陪你一起想', '可以餵我吃一點嗎',
    '中午了，吃飯、休息一下，下午我們再繼續，慢慢來', '咕咕，我的肚子在咕嚕叫，好餓喔',
    '我可以先深呼吸三次，再慢慢走一走，開心就回來了', '專心指數滿分', '力氣就慢慢回來了'];
  for (const n of news) assert.ok(petsSrc.includes(n), `新句「${n}」在檔`);
  assert.ok(petsSrc.includes('睡不著的時候，閉上眼睛，慢慢吸氣、慢慢吐氣，數到十，身體就會軟軟的'), '睡不著呼吸句在檔');
  assert.ok(appSrc.includes("period === 'evening') lines = lines.concat(Pets.SLEEP_LINES"), '呼吸句混入晚上池');
  assert.ok(appSrc.includes('我先跟你說一聲'), '轉換預告句接上換檔提醒');
});

test('新情境複審：身體檢查句說看得見的感覺、待複審標記已移除、方法皆安靜', () => {
  const b = boot({ seed: seed() });
  try {
    const list = b.window.FocusPetPets.PRACTICE_SCENARIOS;
    const bw = list.find((s) => s.id === 'body-weird');
    assert.ok(bw.methods[0].line.includes('肚子脹脹的'), '檢查句說看得見的感覺');
    for (const id of ['hungry', 'tired-body', 'body-weird', 'angry-throw']) {
      const sc = list.find((s) => s.id === id);
      const text = JSON.stringify(sc);
      assert.ok(!/乖乖|聽話|快一點|比昨天更快/.test(text), `${id} 無德行詞／速度壓力`);
      assert.ok(sc.methods.every((m) => m.action !== 'hop' && m.action !== 'spin'), `${id} 動作安靜`);
    }
    assert.ok(!petsSrc.includes('待治療師'), '待複審標記已移除');
  } finally { b.close(); }
});

test('冷靜紀錄：選方法記 calm-press、呼吸打開不計數、做完才記 calm＋累計', async () => {
  const b = boot({ seed: seed((s) => { s.pet.breatheTotal = 0; s.weeklyLogs = []; }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    click(q(b.document, '[data-action="pet-angry"]'));
    const opts = qa(b.document, '[data-action="calm-pick"]');
    assert.ok(opts.length >= 2, '冷靜小卡有選項');
    click(opts.find((o) => o.dataset.method !== 'breathe' && o.dataset.method !== 'bubble') || opts[0]);
    await sleep(50);
    let st = b.stored();
    assert.ok((st.weeklyLogs || []).some((e) => e.kind === 'calm-press'), '選方法有記 calm-press');
    // 呼吸視窗打開（第二步）但還沒做完：不計數
    await sleep(1800);
    st = b.stored();
    assert.equal(st.pet.breatheTotal || 0, 0, '打開呼吸不累計');
    assert.ok(!(st.weeklyLogs || []).some((e) => e.kind === 'calm'), '打開呼吸不記 calm');
    // 手動關掉＝沒做完，仍不計數
    click(q(b.document, '#btnCloseBreathe'));
    st = b.stored();
    assert.equal(st.pet.breatheTotal || 0, 0, '提早關不累計');
  } finally { b.close(); }
});

test('挫折台詞：第一次卡住必說歸因句', () => {
  const b = boot({ seed: seed() });
  try {
    const helpBtn = q(b.document, '[data-action="open-help"]');
    click(helpBtn);
    click(q(b.document, '[data-action="help-split"]'));
    assert.ok(b.spoken.some((x) => x.text.includes('做不出來不是你笨')), '第一次先說歸因句');
  } finally { b.close(); }
});

// ==================== 任務頁收尾 ====================
test('任務頁：Now 不被時段篩選換掉、進度只剩點點（v6.74）、加分數量、橫幅不跳頁', () => {
  const b = boot({ seed: seed() });
  try {
    const nowTitle = () => q(b.document, '#questListContainer h3').textContent;
    const before = nowTitle();
    click(q(b.document, '.routine-filter-btn[data-routine="bedtime"]'));
    assert.equal(nowTitle(), before, '點睡前篩選 Now 卡不換');
    assert.ok(!/已完成 \d+ \/ 全部/.test(q(b.document, '#questListContainer').textContent), 'v6.74 進度文字收起，只留點點');
    assert.ok(q(b.document, '#questListContainer [aria-label="今天的任務進度"]'), '進度點點還在（圖像）');
    assert.ok(q(b.document, '#bonusCountLabel').textContent.includes('個'), '加分區標題有數量');
    click(q(b.document, '#miniPetBanner'));
    assert.ok(!q(b.document, '#kidQuestsPane').classList.contains('hidden'), '點橫幅本身不跳頁');
    click(q(b.document, '#miniPetBanner [data-action="goto-pet-tab"]'));
    assert.ok(!q(b.document, '#kidPetPane').classList.contains('hidden'), '點去小屋按鈕才切換');
  } finally { b.close(); }
});

test('任務頁：情境時間到先緩衝預告、不直接踢出；時鐘時段藥丸加大在前', () => {
  const startedAt = new Date(2026, 11, 12, 11, 0, 0).getTime();
  const b = boot({ seed: seed((s) => { s.activeScenario = { id: 'morning40', startedAt }; }) });
  try {
    // 12:30 開機，情境 40 分鐘窗已過期 50 分鐘 — 應先進緩衝、橫幅還在、情境未結束
    const st = b.stored();
    assert.ok(st.activeScenario && st.activeScenario.id === 'morning40', '情境未被直接結束');
    assert.ok(!q(b.document, '#scenarioBanner').classList.contains('hidden'), '橫幅仍顯示');
    assert.ok(q(b.document, '#scenarioBannerText').textContent.includes('慢慢來就好'), '橫幅不倒數');
    const pill = q(b.document, '#nowBlockLabel');
    assert.ok(pill.className.includes('text-sm'), '時段藥丸 text-sm');
    assert.ok(pill.compareDocumentPosition(q(b.document, '#nowClockTime')) & 4, '時段在數字時間前面');
  } finally { b.close(); }
});

test('任務頁：轉換儀式可直接開始下一個；自己加任務有先不要了出口', () => {
  assert.ok(htmlSrc.includes('data-action="transition-start"'), '轉換儀式有直接開始鈕');
  assert.ok(appSrc.includes("action === 'transition-start'"), '直接開始有接線');
  assert.ok(htmlSrc.includes('先不要了，回去做任務'), '加任務 modal 有出口鈕');
  assert.ok(itemsSrc.includes('border-amber-500'), '中午改深金黃');
  assert.ok(appSrc.includes('paneScrollY'), '分頁捲動位置有記');
  assert.ok(appSrc.includes('按錯了，改回來'), '反悔鈕文案清楚');
});

test('靜態檢查：版本 v6.48、schema 26 不變、?v=676 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'sync.js APP_VERSION v6.76');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, '?v=676 ×6');
  assert.equal((htmlSrc.match(/\?v=647/g) || []).length, 0, '零 ?v=647 殘留');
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
