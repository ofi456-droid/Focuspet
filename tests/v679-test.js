// FocusPet v6.79 本地測試 — 場景語音修正／玩具音效／天使髮箍破圖
// （Shi 2026-12-16 真機回報四件）
// 跑法：node tests/v678-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）；清晨 05:59／06:00、補做 11:59／12:00／晚間邊界分開驗。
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
  const tones = [];
  window.__tones = tones;
  window.AudioContext = class {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = {}; }
    resume() {}
    createOscillator() { const o = { type: '', frequency: { value: 0, setValueAtTime(f) { this.value = f; }, exponentialRampToValueAtTime() {} }, connect() {}, start() { tones.push(o.frequency.value); }, stop() {} }; return o; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, connect() {}, start() { tones.push('noise'); }, stop() {} }; }
    createBiquadFilter() { return { type: '', frequency: { value: 0 }, connect() {} }; }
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
    dom, window, document, fake, spoken, stored, dumpStorage, tones,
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

test('換場景語音不唸 emoji（場景移動語音異常）', () => {
  const b = boot({ seed: seed((s) => { s.unlockedScenes = ['forest','beach','home']; s.pet.sceneId = 'forest'; }), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    // 切到小屋再切回來，旅行台詞會唸；所有唸出的句子都不該有 emoji
    const homeBtn = b.document.querySelector('[data-action="select-scene"][data-id="home"]');
    if (homeBtn) click(homeBtn);
    assert.ok(b.spoken.some((t) => t.includes('去') && t.includes('囉')), `旅行台詞有唸：${JSON.stringify(b.spoken)}`);
    for (const t of b.spoken) assert.ok(!/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t), `語音無 emoji：${t}`);
    assert.ok(appSrc.includes('cleanSpeechText'), '中央清理在檔');
    assert.ok(appSrc.includes('stagePanSuppress'), '拖場景收尾 click 抑制在檔');
  } finally { b.close(); }
});

test('音樂盒玩具播小旋律（8 音），其他玩具各有聲音', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'musicbox' };
    s.pet.ownedWardrobe = ['musicbox','item-49','item-53'];
  }), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    click(q(b.document, '#btnPlayToy'));
    assert.deepEqual(b.tones, [659, 784, 1046, 784, 880, 1046, 1318, 1046], '音樂盒旋律 8 音');
  } finally { b.close(); }
  const b2 = boot({ seed: seed((s) => {
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'item-49' };
    s.pet.ownedWardrobe = ['item-49'];
  }), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    click(q(b2.document, '#btnPlayToy'));
    assert.deepEqual(b2.tones, ['noise','noise','noise','noise'], '小沙鈴沙沙聲');
  } finally { b2.close(); }
  // 18 個玩具全有專屬音效定義
  const toyIds = ['yarn','skate','palette','musicbox','soccer','item-47','item-48','item-49','item-50','item-51','item-52','item-53','item-54','item-55','item-56','item-58','item-61','item-65'];
  for (const id of toyIds) assert.ok(appSrc.includes(id === 'musicbox' || !id.startsWith('item') ? `${id}:` : `'${id}':`), `玩具音效定義 ${id}`);
});

test('晚間玩具音效依政策變短（19:45 後最多 2 音）', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'musicbox' };
    s.pet.ownedWardrobe = ['musicbox'];
  }), fakeTime: [2026, 11, 12, 20, 0, 0] });
  try {
    click(q(b.document, '#btnPlayToy'));
    assert.equal(b.tones.length, 2, '晚間只剩 2 音安靜陪伴');
  } finally { b.close(); }
});

test('天使髮箍錨點放大＋裁箍腳，不劃臉', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.typeId = 'mechrex'; s.pet.level = 1;
    s.pet.equipped = { hat: 'item-24', eyewear: null, outfit: null, toy: null };
    s.pet.ownedWardrobe = ['item-24'];
    s.pet.paperdoll = { version: 1, enabledPets: ['mechrex'] };
  }), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    const hat = q(b.document, '#petSlotHat');
    // mechrex1 帽錨點 w=0.32，髮箍 ×1.9 = 60.8%
    assert.equal(hat.style.width, '60.8%', '髮箍寬 1.9 倍（v6.80 再放大）');
    assert.ok(q(b.document, '#petSlotHatInner').innerHTML.includes('item-24'), '髮箍圖在槽位');
    assert.ok(cssSrc.includes('#petSlotHatInner img[src*="item-24"]'), 'CSS 裁箍腳在檔');
    assert.ok(cssSrc.includes('clip-path: inset(0 0 38% 0)'), '裁下半截');
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.80、?v=680 ×6、schema 維持 32', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.80'), 'app.js 檔頭 v6.80');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.80'"), 'APP_VERSION v6.80');
  assert.equal((htmlSrc.match(/\?v=680/g) || []).length, 6, '?v=680 ×6');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 維持 32');
});

(async () => {
  let pass = 0;
  for (const t of tests) {
    try { await t.fn(); pass += 1; console.log('PASS', t.name); }
    catch (e) { console.error('FAIL', t.name); console.error(e); process.exit(1); }
  }
  console.log(`v679 ${pass}/${tests.length} PASS`);
  process.exit(0);
})();
