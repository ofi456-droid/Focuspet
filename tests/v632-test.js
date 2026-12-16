// FocusPet v6.32 本地測試 — jsdom 走真實 DOM 流程＋抽出 shipped 函式測純邏輯
// 跑法：node tests/v632-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）12:30 — 白天、中午，不睡覺、不降溫，oasis 場景在時段內。
// 注意：這是 node 測試，不是瀏覽器 — 真手機上的滑動／拖曳／語音／兩指手勢仍需發版後實機驗證。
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

// ---------- 假 Firebase（記憶體 Firestore）：快照可控、上傳可失敗 ----------
function makeFakeFirebase() {
  const docs = new Map(); // "collection/id" -> data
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
  const vc = new VirtualConsole(); // 測試輸出乾淨一點（jsdom 的 not-implemented 提示不印）
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  // 假時間：window.Date 固定在 fakeTime；setTimeout/setInterval 仍走真實時間
  const RealDate = window.Date;
  const FIXED = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [FIXED])); }
    static now() { return FIXED; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = FIXED;
  // 假語音：錄下每一句說的話（冷靜台詞對不對就看這個）
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
  // 假 fetch：天氣／版本檢查都回 404（app 內有 try/catch，不擋開機）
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

// 預設 state：先空開機一次，用 app 自己的 loadLocalState 拿（一定是合法的預設形狀）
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
  s.lastResetDate = '2026-12-12'; // 假今天，不觸發每日重置（除非測試就是要測重置）
  if (mutator) mutator(s);
  return s;
}

// 從 shipped app.js 原始碼抽出一個 function（測純邏輯用 — 跑的是真正上線的程式碼，不是複製品）
function extractFn(name) {
  const start = appSrc.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `app.js 裡找不到 function ${name}`);
  let i = appSrc.indexOf('{', start);
  let depth = 0;
  for (; i < appSrc.length; i++) {
    if (appSrc[i] === '{') depth++;
    else if (appSrc[i] === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return appSrc.slice(start, i);
}
function evalExtracted(name, ctx = {}) {
  const src = extractFn(name);
  const keys = Object.keys(ctx);
  const fn = new Function(...keys, `${src}; return ${name};`)(...keys.map((k) => ctx[k]));
  return fn;
}

// 小工具
function q(doc, sel) { const el = doc.querySelector(sel); assert.ok(el, `找不到 ${sel}`); return el; }
function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function click(el) { el.click(); }
function storedQuest(b, id) { return (b.stored().quests || []).find((x) => x.id === id); }

// 進家長模式：數學題 → 按住 2 秒（用真實時間等 2.1 秒）
async function enterParentMode(b) {
  const { document: doc, window: win } = b;
  click(q(doc, '#btnParentMode'));
  assert.ok(!q(doc, '#parentGateModal').classList.contains('hidden'), '家長門應該打開');
  const m = q(doc, '#mathQuestion').textContent.match(/(\d+)\s*×\s*(\d+)/);
  assert.ok(m, `數學題讀不到：${q(doc, '#mathQuestion').textContent}`);
  q(doc, '#mathAnswerInput').value = String(Number(m[1]) * Number(m[2]));
  click(q(doc, '#btnVerifyMath'));
  assert.ok(!q(doc, '#mathStep2').classList.contains('hidden'), '答對應該進到按住確認');
  q(doc, '#btnHoldConfirm').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  await sleep(2100);
  q(doc, '#btnHoldConfirm').dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true }));
  assert.ok(!q(doc, '#parentView').classList.contains('hidden'), '按住 2 秒後應該進家長頁');
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ==================== QA P0-1：情境練習完整流程 ====================
test('QA P0-1：情境練習完整流程（點卡片 → 小卡開 → 選方法 → 動作跑 → 4.5 秒後收尾讚美）', async () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!q(doc, '#practiceCard').classList.contains('hidden'), '今天的小練習卡片應該出現');
    click(q(doc, '#practiceCardBtn'));
    assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), '點了卡片，小卡應該打開（以前 openModal 不存在，點了沒反應）');
    assert.ok(q(doc, '#calmSheetTitle').textContent.includes('不小心弄傷同學了'), '第一個情境應該是 S1 不小心弄傷同學了');
    const opts = qa(doc, '[data-action="scenario-pick"]');
    assert.equal(opts.length, 3, '一個情境有 3 個方法');
    const firstMethod = win.FocusPetPets.PRACTICE_SCENARIOS[0].methods[0];
    click(opts[0]);
    assert.ok(q(doc, '#calmSheetModal').classList.contains('hidden'), '選完方法小卡應該關掉');
    assert.equal(b.spoken[0], firstMethod.line, '選完應該先說那個方法的台詞');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('pet-act-hop'), 'v6.34 OT P1-1：好好說對不起是安靜的方法，寵物不該跳起來');
    assert.equal(b.stored().practice.done.sorry, '2026-12-12', '練完要記下來（今天練過了）');
    await sleep(5000);
    assert.equal(q(doc, '#petSpeechBubble').textContent, '你幫我選了一個好方法！', '4.5 秒後應該出現收尾讚美');
  } finally { b.close(); }
});

// ==================== OT P0-2：冷靜台詞對得上方法（7 隻全測第 3 選項） ====================
test('OT P0-2：7 隻寵物冷靜第 3 選項，說的話＝選的方法', () => {
  const petIds = ['sprout', 'spark', 'otter', 'fox', 'dragon', 'owl', 'mechrex'];
  for (const petId of petIds) {
    const b = boot({ seed: seed((s) => { s.pet.typeId = petId; }) });
    try {
      const { document: doc, window: win } = b;
      click(q(doc, '[data-tab="pet"]'));
      click(q(doc, '#btnPetAngry'));
      assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), `${petId} 冷靜小卡應該打開`);
      const btns = qa(doc, '[data-action="calm-pick"]');
      assert.equal(btns.length, 3, `${petId} 應該有 3 個方法`);
      const method = btns[2].dataset.method;
      click(btns[2]);
      assert.ok(q(doc, '#calmSheetModal').classList.contains('hidden'), `${petId} 選完小卡應該關掉`);
      assert.ok(b.spoken.length >= 1, `${petId} 應該有說話`);
      const line = b.spoken[0];
      const allLines = win.FocusPetPets.PET_CATALOG.flatMap((p) => p.calmLines || []);
      const hits = allLines.filter((c) => c.text === line);
      assert.ok(hits.length > 0, `${petId} 說的話應該是某隻寵物的冷靜台詞：${line}`);
      assert.ok(hits.every((c) => c.method === method),
        `${petId} 選了 ${method}，說的卻是 ${hits.map((c) => c.method).join(',')}：${line}`);
      assert.equal(q(doc, '#petSpeechBubble').textContent, line, `${petId} 泡泡也應該是同一句`);
    } finally { b.close(); }
  }
});

// ==================== 兒童 UI P0-1＋QA P1-3：商店兩段確認＋整筆反悔 ====================
test('兒童 UI P0-1＋QA P1-3：衣櫥兩段確認＋整筆反悔（退錢＋收回配件＋還原穿著）', () => {
  const b = boot({ seed: seed((s) => { s.coins = 200; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="wardrobe-item"][data-id="crown"]'));
    assert.equal(b.stored().coins, 200, '第一下只問，不扣錢');
    assert.ok(q(doc, '[data-action="wardrobe-item"][data-id="crown"]').textContent.includes('再點一次就買'),
      '第一下按鈕要變成「再點一次就買！」');
    click(q(doc, '[data-action="wardrobe-item"][data-id="crown"]'));
    assert.equal(b.stored().coins, 160, '第二下才扣 40');
    assert.equal(doc.getElementById('coinDisplay').textContent, '160', '星幣數字馬上更新');
    assert.ok(b.stored().pet.ownedItems.includes('crown'), '買下來了');
    assert.equal(b.stored().pet.equipped.hat, 'crown', '買完直接穿上');
    const undoRow = q(doc, '#shopUndoRow');
    assert.ok(!undoRow.classList.contains('hidden'), '反悔按鈕要出現');
    assert.ok(undoRow.textContent.includes('勇氣皇冠'), '反悔按鈕要寫品名');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    assert.equal(b.stored().coins, 200, '反悔退錢');
    assert.ok(!b.stored().pet.ownedItems.includes('crown'), '反悔收回配件');
    assert.equal(b.stored().pet.equipped.hat, null, '反悔還原原本穿的（本來沒穿）');
    assert.ok(q(doc, '#shopUndoRow').classList.contains('hidden'), '反悔完按鈕消失');
  } finally { b.close(); }
});

test('兒童 UI P0-1＋QA P1-3：照顧商店兩段確認＋整筆反悔（退錢＋還原飢餓／開心／經驗）', async () => {
  const b = boot({ seed: seed((s) => { s.coins = 200; s.pet.hunger = 50; s.pet.happiness = 50; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    assert.equal(b.stored().coins, 200, '第一下只問，不扣錢');
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    assert.equal(b.stored().coins, 185, '第二下才扣 15');
    assert.equal(b.stored().pet.hunger, 50, 'v6.44：按下當下數字還沒跳滿，3 秒漸進到帳（到帳驗證在 v643-test，本檔假時間凍結推進不了 tween）');
    assert.equal(b.stored().pet.xp, 35, '經驗 30 → 35（肚子沒飽，有經驗）');
    assert.ok(!q(doc, '#shopUndoRow').classList.contains('hidden'), '反悔按鈕要出現');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    assert.equal(b.stored().coins, 200, '反悔退錢');
    assert.equal(b.stored().pet.hunger, 50, '反悔還原飢餓');
    assert.equal(b.stored().pet.happiness, 50, '反悔還原開心');
    assert.equal(b.stored().pet.xp, 30, '反悔還原經驗');
  } finally { b.close(); }
});

test('QA P1-3：場景購買＋願望兌換也可以整筆反悔', () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 200;
    s.wishlist = [{ id: 'w-test', title: '測試願望', icon: '🎁', cost: 20, status: 'approved', createdAt: 1000 }];
  }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    // 場景：oasis 中午時段、15 星幣，點兩下買
    click(q(doc, '[data-action="select-scene"][data-id="oasis"]'));
    assert.equal(b.stored().coins, 200, '場景第一下只問，不扣錢');
    click(q(doc, '[data-action="select-scene"][data-id="oasis"]'));
    assert.equal(b.stored().coins, 185, '場景第二下扣 15');
    assert.ok(b.stored().unlockedScenes.includes('oasis'), '場景買下來了');
    assert.equal(b.stored().pet.sceneId, 'oasis', '場景換過去了');
    assert.ok(!q(doc, '#sceneTravelOverlay').classList.contains('hidden'), '換場景要播交通工具小過場');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    assert.equal(b.stored().coins, 200, '場景反悔退錢');
    assert.ok(!b.stored().unlockedScenes.includes('oasis'), '場景反悔收回場景');
    assert.equal(b.stored().pet.sceneId, 'sky', '場景反悔回到原本場景');
    // 願望：兌換一張券，再反悔（v6.73 起兩段確認：第一下只問、第二下才扣）
    click(q(doc, '[data-action="redeem-wish"][data-id="w-test"]'));
    assert.equal(b.stored().coins, 200, '願望第一下只問，不扣錢');
    click(q(doc, '[data-action="redeem-wish"][data-id="w-test"]'));
    assert.equal(b.stored().coins, 180, '願望兌換扣 20');
    assert.equal(b.stored().wishlist.find((w) => w.id === 'w-test').status, 'redeemed', '願望券兌換了');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    assert.equal(b.stored().coins, 200, '願望反悔退錢');
    assert.equal(b.stored().wishlist.find((w) => w.id === 'w-test').status, 'approved', '願望券回到兌換前');
  } finally { b.close(); }
});

// ==================== 兒童 UI P0-2：開發者解鎖自動到期＋橫條點一下就關 ====================
test('兒童 UI P0-2：開發者解鎖到 06:00 自動關，黃色橫條點一下就關', () => {
  // (a) 開著、還沒到期：橫條是孩子的話，點一下關掉
  const b1 = boot({ seed: seed(), flags: { fp_dev_unlock_all: '1', fp_dev_unlock_until: String(new Date(2026, 11, 12, 13, 30).getTime()) } });
  try {
    const { document: doc, window: win } = b1;
    const banner = q(doc, '#devUnlockBanner');
    assert.ok(!banner.classList.contains('hidden'), '解鎖開著，橫條要出現');
    assert.ok(banner.textContent.includes('點我關掉'), `橫條要用孩子的話：${banner.textContent}`);
    click(banner);
    assert.equal(win.localStorage.getItem('fp_dev_unlock_all'), '0', '點橫條就關掉');
    assert.ok(q(doc, '#devUnlockBanner').classList.contains('hidden'), '關掉後橫條消失');
  } finally { b1.close(); }
  // (b) 已經過期：開機就當作關的
  const b2 = boot({ seed: seed(), flags: { fp_dev_unlock_all: '1', fp_dev_unlock_until: String(new Date(2026, 11, 12, 11, 30).getTime()) } });
  try {
    assert.ok(b2.document.getElementById('devUnlockBanner').classList.contains('hidden'), '過期的解鎖開機就是關的');
    assert.equal(b2.window.localStorage.getItem('fp_dev_unlock_all'), '0', '過期的旗標開機就清掉');
  } finally { b2.close(); }
  // (c) 下一個 06:00 的算法（抽 shipped 函式；回傳時間戳數字）
  const nextSixAM = evalExtracted('nextSixAM');
  assert.equal(nextSixAM(new Date(2026, 11, 12, 1, 0)), new Date(2026, 11, 12, 6, 0).getTime(), '凌晨 1 點開 → 當天 06:00 關');
  assert.equal(nextSixAM(new Date(2026, 11, 12, 7, 0)), new Date(2026, 11, 13, 6, 0).getTime(), '早上 7 點開 → 隔天 06:00 關');
  assert.equal(nextSixAM(new Date(2026, 11, 12, 6, 0)), new Date(2026, 11, 13, 6, 0).getTime(), '剛好 06:00 開 → 隔天 06:00 關');
});

// ==================== QA P1-1：改期漂移每天重置還原 ====================
test('QA P1-1：每天重置把往後挪的時間還原（被挪的任務當下還是未完成也要還原）', () => {
  let wakeId = null;
  const b = boot({ seed: seed((s) => {
    s.lastResetDate = '2026-12-11'; // 昨天，開機觸發重置
    const w = s.quests.find((x) => x.time === '08:30');
    assert.ok(w, '預設任務裡要有 08:30 的任務');
    wakeId = w.id;
    w.time = '09:30'; w.origTime = '08:30'; w.rescheduled = true; w.status = 'todo';
  }) });
  try {
    const w = storedQuest(b, wakeId);
    assert.equal(w.time, '08:30', '時間還原回 08:30');
    assert.equal(w.origTime, undefined, 'origTime 清掉');
    assert.equal(w.rescheduled, undefined, 'rescheduled 清掉');
    assert.equal(b.stored().lastResetDate, '2026-12-12', '重置日更新到今天');
  } finally { b.close(); }
});

// ==================== QA P1-2：切步驟不吃字 ====================
test('QA P1-2：切步驟不吃字（純函式＋家長畫面）', async () => {
  const splitStepText = evalExtracted('splitStepText');
  assert.deepEqual(splitStepText('穿襪子、穿鞋子、拿書包、出門', 4, 1), ['穿襪子', '穿鞋子', '拿書包', '出門'], '放得下就全切');
  assert.deepEqual(splitStepText('穿襪子、穿鞋子、拿書包、帶水壺、出門', 4, 2),
    ['穿襪子', '穿鞋子', '拿書包、帶水壺、出門'], '放不下就把剩下的合併成最後一步，字還在');
  assert.deepEqual(splitStepText('刷牙', 4, 1), ['刷牙'], '一個動作不用切');
  assert.equal(splitStepText('穿襪子、穿鞋子、拿書包、帶水壺、出門', 4, 2).join('、').split('、').length, 5, '五個詞都在，一個不少');
  // 家長畫面真的點下去切
  const b = boot({ seed: seed((s) => {
    s.quests.push({ id: 'q_splittest', icon: '🧪', title: '切分測試', time: '10:00', routine: 'morning', minutes: 5, coins: 10, steps: ['穿襪子、穿鞋子、拿書包、帶水壺、出門', '關門'], status: 'todo', withMom: false });
  }) });
  try {
    await enterParentMode(b);
    click(q(b.document, '[data-action="split-step"][data-id="q_splittest"]'));
    const text = q(b.document, '#parentStepTuneList').textContent;
    for (const w of ['穿襪子', '穿鞋子', '拿書包', '帶水壺', '出門', '關門']) {
      assert.ok(text.includes(w), `切完還要有「${w}」：${text}`);
    }
  } finally { b.close(); }
});

// ==================== QA P1-4／v6.36：＋3 分鐘星幣凍結 ====================
test('QA P1-4／v6.36：給多一點時間 +3 分鐘，星幣不跟著變（脫鉤）', async () => {
  const base = getDefaultState();
  const t0 = base.quests.find((x) => x.minutes === 5 && x.coins === 10 && !x.withMom);
  assert.ok(t0, '預設任務裡要有 5 分鐘、10⭐、不加媽媽加碼的任務');
  assert.equal(t0.coins, 10, '5 分鐘本來就是 10⭐');
  const b = boot({ seed: seed((s) => {
    s.weeklyLogs = [{ d: '2026-12-12', ts: new Date(2026, 11, 12, 11, 0).getTime(), kind: 'done', taskId: t0.id, title: t0.title, routine: t0.routine || 'morning', lateMin: 30, coins: t0.coins }];
  }) });
  try {
    await enterParentMode(b);
    const btn = q(b.document, `[data-action="weekly-add-time"][data-id="${t0.id}"]`);
    click(btn);
    const t = storedQuest(b, t0.id);
    assert.equal(t.minutes, 8, '時間 5 → 8 分鐘');
    assert.equal(t.coins, 10, 'v6.36 星幣跟分鐘脫鉤：給時間不漲價');
    assert.ok(q(b.document, '#parentManageQuestsList').textContent.includes('(⭐10)'), '管理清單星幣不變');
  } finally { b.close(); }
});

// ==================== QA P1-5：4–5 歲核心要有睡前任務 ====================
test('QA P1-5：4–5 歲核心要有睡前任務（早上→睡前→中午→放學後輪替）', () => {
  const b = boot({ seed: seed((s) => { s.profile.ageBand = '45'; }) });
  try {
    const { document: doc } = b;
    const toggle = doc.querySelector('[data-action="toggle-now-next"]');
    if (toggle) click(toggle); // Now/Next 只看一步時改看全部任務
    const coreText = q(doc, '#questListContainer').textContent;
    const extraText = q(doc, '#bonusQuestListContainer').textContent;
    assert.ok(coreText.includes('洗澡'), `核心清單要有睡前任務「洗澡」（20:00）：${coreText.slice(0, 200)}`);
    assert.ok(!extraText.includes('洗澡'), '睡前任務不該被丟進加分區');
  } finally { b.close(); }
});

// ==================== QA P1-6：刪預設任務兩段確認＋補得回來 ====================
test('QA P1-6：刪預設任務兩段確認＋補得回來（補回來就是原本的預設 id）', async () => {
  const b = boot({ seed: seed() });
  try {
    await enterParentMode(b);
    const { document: doc } = b;
    const wake = b.stored().quests.find((x) => x.time === '08:30');
    assert.ok(wake, '預設任務裡要有 08:30 的任務');
    const wakeId = wake.id;
    const list = () => q(doc, '#parentManageQuestsList');
    assert.ok(list().textContent.includes('起床'), '本來有起床任務');
    click(q(doc, `[data-action="delete-daily"][data-id="${wakeId}"]`));
    assert.ok(b.stored().quests.some((x) => x.id === wakeId), '第一下只問，不刪');
    assert.ok(q(doc, `[data-action="delete-daily"][data-id="${wakeId}"]`).textContent.includes('真的刪掉'),
      '第一下按鈕要變成「真的刪掉？」');
    click(q(doc, `[data-action="delete-daily"][data-id="${wakeId}"]`));
    assert.ok(!b.stored().quests.some((x) => x.id === wakeId), '第二下真的刪掉');
    assert.ok(!list().textContent.includes('起床'), '清單上不見了');
    const restoreBtn = q(doc, '#restoreDefaultsRow button');
    assert.ok(restoreBtn.textContent.includes('少了 1 個'), '下面出現恢復預設任務（少了 1 個）');
    click(restoreBtn);
    const back = b.stored().quests.find((x) => x.id === wakeId);
    assert.ok(back, '補回來了');
    assert.equal(back.time, '08:30', '補回來是原本的預設時間');
    assert.ok(list().textContent.includes('起床'), '清單上回來了');
    assert.equal(q(doc, '#restoreDefaultsRow').textContent.trim(), '', '都補齊了，恢復按鈕消失');
  } finally { b.close(); }
});

// ==================== QA P1-7：離線點子不被公開池快照蓋掉 ====================
test('QA P1-7：離線點子不被公開池快照蓋掉（合併＋補傳＋旗標只在快照出現時清）', async () => {
  const b = boot({ seed: seed((s) => {
    s.gameIdeas = [{ id: 'idea_local_1', title: '本地點子', category: 'pet', icon: '🦄', createdAt: 1000, likes: 0, done: false, pendingUpload: true }];
  }) });
  try {
    const serverA = { id: 'idea_a', title: '大家的點子 A', category: 'toy', icon: '🚀', createdAt: 3000, likes: 2, done: false };
    const serverB = { id: 'idea_b', title: '大家的點子 B', category: 'outfit', icon: '🧚', createdAt: 2000, likes: 1, done: false };
    b.fake.failSets = true; // 離線：補傳失敗
    b.fake.emitPublic([serverA, serverB]);
    await sleep(50);
    let ideas = b.stored().gameIdeas;
    assert.equal(ideas.length, 3, '快照 2 個＋本地待上傳 1 個，合併後應該 3 個');
    const local = ideas.find((x) => x.id === 'idea_local_1');
    assert.ok(local && local.pendingUpload, '本地點子還在，而且還標著待上傳');
    assert.ok(ideas.some((x) => x.id === 'idea_a') && ideas.some((x) => x.id === 'idea_b'), '快照的點子也在');
    // 網路回來了：快照裡出現本地點子 → 旗標清掉
    b.fake.failSets = false;
    b.fake.emitPublic([serverA, serverB, { id: 'idea_local_1', title: '本地點子', category: 'pet', icon: '🦄', createdAt: 1000, likes: 0, done: false }]);
    await sleep(50);
    ideas = b.stored().gameIdeas;
    const local2 = ideas.find((x) => x.id === 'idea_local_1');
    assert.ok(local2, '本地點子還在');
    assert.equal(local2.pendingUpload, undefined, '快照裡出現了，旗標清掉');
    assert.ok(b.fake.sets.some((s) => s.id === 'idea_local_1'), '開機有補傳過這顆點子');
    // 別台刪掉的點子還是會跟著快照消失（只有待上傳的本地點子才留著）
    b.fake.emitPublic([serverA]);
    await sleep(50);
    ideas = b.stored().gameIdeas;
    assert.ok(!ideas.some((x) => x.id === 'idea_b'), '別台刪掉的點子跟著快照消失');
    assert.ok(ideas.some((x) => x.id === 'idea_a'), '還在的點子留著');
  } finally { b.close(); }
});

// ==================== 拖寵物：位置、點按、夾住、調整模式、睡著 ====================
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

test('拖寵物：拖了會動、放開留在那裡、重開還在', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const wrap = q(doc, '#petAvatarWrapper');
    assert.equal(wrap.style.left, '50%', '沒拖過就是正中間');
    assert.equal(wrap.style.top, '50%', '沒拖過就是正中間');
    drag(wrap, win, 400, 144, [[480, 180]]);
    assert.ok(Math.abs(parseFloat(wrap.style.left)-59.544)<0.01, 'v6.76 門檻補償：斜拖 80px 扣 4px 死區');
    const top = parseFloat(wrap.style.top);
    assert.ok(Math.abs(top - 58.3333) < 0.01, `往下拖 36px 應該夾在舞台下緣 58.33%，實際 ${wrap.style.top}`);
    const pos = JSON.parse(win.localStorage.getItem(POS_KEY));
    assert.deepEqual(pos.sky, { x: 59.5, y: 58.3 }, '放開就存下來（百分比，一位小數）');
    // 重開：同一個場景的位置還原
    const storage = b.dumpStorage();
    const b2 = boot({ storage });
    try {
      assert.equal(q(b2.document, '#petAvatarWrapper').style.left, '59.5%', '重開後 sky 的位置還原');
      assert.equal(parseFloat(q(b2.document, '#petAvatarWrapper').style.top), 58.3, '重開後上下位置也還原');
      assert.equal(b2.stored().schemaVersion, 32, '拖位置不動 schema、不進同步 state');
    } finally { b2.close(); }
  } finally { b.close(); }
});

test('拖寵物：位置按場景分開記，換場景回來還在原位', () => {
  const b = boot({ seed: seed(), flags: {
    fp_dev_unlock_all: '1',
    fp_dev_unlock_until: String(new Date(2026, 11, 12, 13, 30).getTime()),
    [POS_KEY]: JSON.stringify({ sky: { x: 60, y: 58.3 }, forest: { x: 30, y: 40 } }),
  } });
  try {
    const { document: doc } = b;
    const wrap = q(doc, '#petAvatarWrapper');
    assert.equal(wrap.style.left, '60%', 'sky 的位置還原');
    click(q(doc, '[data-action="select-scene"][data-id="forest"]'));
    assert.equal(b.stored().pet.sceneId, 'forest', '開發者解鎖時可以直接切到早上場景');
    assert.equal(wrap.style.left, '30%', 'forest 的位置還原');
    assert.equal(wrap.style.top, '40%', 'forest 的上下位置也還原');
  } finally { b.close(); }
});

test('拖寵物：點一下（不動）照常播動作，不會把寵物拖走', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    const img = q(doc, '#petMainImg');
    const wrap = q(doc, '#petAvatarWrapper');
    const before = wrap.style.left;
    img.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 400, clientY: 144, pointerId: 1 }));
    img.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: 402, clientY: 145, pointerId: 1 }));
    img.click();
    assert.equal(wrap.style.left, before, '點一下不移動');
    assert.equal(b.stored().pet.energy, 98, '點一下播動作，活動力 −2（v6.44）');
    assert.equal(win.localStorage.getItem(POS_KEY), null, '點一下不存位置');
  } finally { b.close(); }
});

test('拖寵物：夾住邊界（v6.76 取消擺設位硬夾、只夾舞台邊）', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 296, height: 288 });
    stubRect(q(doc, '#petAvatarWrapper'), { left: 44, top: 40, width: 208, height: 208 });
    stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 116, width: 56, height: 56 });
    stubRect(q(doc, '#sceneSlot1'), { left: 240, top: 116, width: 56, height: 56 });
    const wrap = q(doc, '#petAvatarWrapper');
    drag(wrap, win, 148, 144, [[48, 144]]);
    assert.ok(Math.abs(parseFloat(wrap.style.left)-35.1351)<0.01, '夾在舞台左緣（半寬 104/296）');
    drag(wrap, win, 148, 144, [[148, 260]]);
    const top = parseFloat(wrap.style.top);
    assert.ok(Math.abs(top - 63.8889) < 0.01, `往下拖要夾在舞台下緣 63.89%，實際 ${wrap.style.top}`);
    const pos = JSON.parse(win.localStorage.getItem(POS_KEY));
    assert.equal(pos.sky.x, 35.1, '夾住的位置存下來也是夾住的');
  } finally { b.close(); }
});

test('拖寵物：調整模式開著時拖寵物不動，拖配件照常調', () => {
  const b = boot({ seed: seed((s) => { s.pet.ownedItems = ['crown']; s.pet.equipped.hat = 'crown'; }) });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '調整面板應該打開');
    const wrap = q(doc, '#petAvatarWrapper');
    stubDesktopStage(b);
    const before = wrap.style.left;
    drag(wrap, win, 400, 144, [[500, 144]]);
    assert.equal(wrap.style.left, before, '調整模式：拖寵物不動');
    const hatInner = q(doc, '#petSlotHatInner');
    const beforeTransform = hatInner.style.transform;
    drag(q(doc, '#petSlotHat'), win, 400, 100, [[430, 130]]);
    assert.notEqual(hatInner.style.transform, beforeTransform, '調整模式：拖配件要動');
    assert.ok(hatInner.style.transform.includes('translate'), `配件 transform 要有位移：${hatInner.style.transform}`);
    click(q(doc, '[data-action="tune-cancel"]'));
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '取消後面板關掉');
  } finally { b.close(); }
});

test('拖寵物：睡著時可以拖，但不叫醒、不播動作', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    const { document: doc, window: win } = b;
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), '22:30 寵物應該睡著（💤 徽章）');
    stubDesktopStage(b);
    const wrap = q(doc, '#petAvatarWrapper');
    drag(wrap, win, 400, 144, [[480, 144]]);
    assert.equal(wrap.style.left, '59.5%', '睡著也可以拖（門檻補償）');
    const sceneId = b.stored().pet.sceneId;
    const pos = JSON.parse(win.localStorage.getItem(POS_KEY));
    assert.equal(pos[sceneId].x, 59.5, '睡著拖的位置也存下來');
    assert.equal(b.stored().pet.energy, 100, '拖睡著的寵物不扣活動力、不播動作');
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), '拖完還是睡著');
  } finally { b.close(); }
});

// ==================== 靜態檢查：版本、縮圖列、速度台詞 ====================
test('版本與靜態檢查：v6.41、縮圖列 pan-x、速度台詞清掉', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.80'), 'app.js 檔頭 v6.80');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.80'"), 'sync.js APP_VERSION v6.80');
  assert.equal((htmlSrc.match(/\?v=680/g) || []).length, 6, 'index.html 6 處 ?v=680');
  assert.equal((htmlSrc.match(/\?v=632/g) || []).length, 0, 'index.html 沒有殘留 ?v=632');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.32'), 'README 有 v6.32 章節');
  assert.ok(/#scenePickerRow\s*\{[^}]*touch-action:\s*pan-x/s.test(cssSrc), '縮圖列要有 touch-action: pan-x（Shi 問的那條，確認在檔）');
  assert.ok(htmlSrc.includes('id="btnScenePrev"') && htmlSrc.includes('id="btnSceneNext"'), '左右箭頭留著');
  const gone = ['衝啊！快到連閃電都追不上我', '速度就是我的超能力', '等一下再一起衝', '三秒完成，效率滿分', '三、二、一，起飛！',
    '比閃電還快', '跑贏了閃電', '下午繼續衝', '再衝也來得及', '跟雲比賽', '跑更快', '明天再衝', '速度都存起來',
    '推進器全開', '最快的方法', '噴射引擎全開'];
  for (const s of gone) assert.ok(!petsSrc.includes(s), `pets.js 不該再有「${s}」`);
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
