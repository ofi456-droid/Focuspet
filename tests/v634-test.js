// FocusPet v6.34 本地測試 — OT P1＋兒童 UI #3 P1＋GIF 4 動作接線
// 跑法：node tests/v634-test.js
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


function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ==================== OT P1-1／P1-7／GIF 資料 ====================
test('OT P1-1 情境動作對得上方法、P1-7 think 池沒有刺激尋求、GIF 4 動作對照完整', () => {
  const b = boot({ seed: seed() });
  try {
    const { window: win } = b;
    const scenarios = win.FocusPetPets.PRACTICE_SCENARIOS;
    const actionOf = (sid, key) => scenarios.find((s) => s.id === sid).methods.find((m) => m.key === key).action;
    const expected = {
      'sorry/apologize': 'none', 'sorry/care': 'particle:💛', 'scared/tell': 'particle:👋',
      'teased/walkaway': 'none', 'transition/goodbye': 'particle:👋', 'lost/congrats': 'particle:👏',
      'shy/friend': 'none', 'jealous/join': 'particle:👋', 'waiting/ask': 'none',
      'noisy/corner': 'none', 'noisy/tell': 'none',
    };
    for (const [k, v] of Object.entries(expected)) {
      const [sid, key] = k.split('/');
      assert.equal(actionOf(sid, key), v, `${k} 應該是 ${v}`);
    }
    const hops = scenarios.flatMap((s) => s.methods.filter((m) => m.action === 'hop').map((m) => `${s.id}/${m.key}`));
    assert.equal(hops.sort().join(','), 'frustrated/another,sorry/help,teased/friend,transition/tidy', '只剩本來就該蹦跳的 4 個方法用 hop');
    for (const pet of win.FocusPetPets.PET_CATALOG) {
      const think = (pet.stateLines.think || []).join(' ');
      assert.ok(!think.includes('跑三圈') && !think.includes('滑板'), `${pet.id} think 池不該示範刺激尋求：${think}`);
    }
    const items = win.FocusPetItems;
    assert.equal(items.GIF_DEMO_ACTIONS.length, 24, 'GIF 動作共 24 個');
    for (const id of ['wash', 'tidy', 'write', 'help']) assert.ok(items.GIF_DEMO_ACTIONS.some((a) => a.id === id), `GIF 動作要有 ${id}`);
    const map = items.TASK_DEMO_ACTIONS;
    const expectedMap = { q_toilet: 'wash', q_washhands: 'wash', q_pee: 'wash', q_books: 'tidy', q_craft: 'tidy', q_desk: 'tidy', q_toys: 'tidy', b2: 'tidy', q_contactbook: 'write', b1: 'help', b4: 'help' };
    for (const [k, v] of Object.entries(expectedMap)) assert.equal(map[k], v, `${k} → ${v}`);
    const builtInIds = new Set([...items.DEFAULT_QUESTS, ...items.DEFAULT_BONUS_QUESTS].map((x) => x.id));
    for (const id of Object.keys(map)) assert.ok(builtInIds.has(id), `對照表 id ${id} 必須是真的內建任務`);
    assert.equal(Object.keys(map).length, builtInIds.size, '19 個內建任務全部有示範');
  } finally { b.close(); }
});

// ==================== schema 24 遷移 ====================
test('schema 21→23 遷移（經 22 練習欄位）：只加練習欄位，星幣／XP／等級／totalDone 不扣', () => {
  const old = seed((s) => {
    s.schemaVersion = 21;
    s.coins = 123; s.pet.xp = 45; s.pet.level = 3; s.pet.totalDone = 9;
    s.practice = { currentId: null, lastCompletedDate: '2026-12-10', calmDate: '2026-12-11', done: { sorry: '2026-12-10' } };
  });
  const b = boot({ seed: old });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 32, 'schema 升到 25');
    assert.equal(st.coins, 123, '星幣不扣');
    assert.equal(st.pet.xp, 45, 'XP 不扣');
    assert.equal(st.pet.level, 3, '等級不扣');
    assert.equal(st.pet.totalDone, 9, 'totalDone 不扣');
    assert.equal(st.practice.completionCounts.sorry, 1, '舊 done 先記完成 1 次，不洗掉進度');
    assert.deepEqual(st.practice.methodCounts, {}, 'methodCounts 補齊');
    assert.equal(st.practice.calmUntil, null, 'calmUntil 補齊');
    assert.equal(st.practice.done.sorry, '2026-12-10', '舊 done 保留');
  } finally { b.close(); }
});

// ==================== OT P1-2 收尾讚美不插話 ====================
test('OT P1-2：選了深呼吸方法，收尾讚美等呼吸結束才說', async () => {
  const b = boot({ seed: seed((s) => { s.pet.name = '小星星'; s.practice.currentId = 'scared'; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!q(doc, '#practiceCard').classList.contains('hidden'), '家長叫出的情境卡出現');
    click(q(doc, '#practiceCardBtn'));
    click(q(doc, '[data-action="scenario-pick"][data-method="breathe"]'));
    assert.ok(!q(doc, '#breatheModal').classList.contains('hidden'), '深呼吸視窗打開');
    await sleep(5000);
    assert.ok(!b.spoken.includes('你幫我選了一個好方法！'), '呼吸中間不插話說收尾讚美');
    click(q(doc, '#btnCloseBreathe'));
    assert.equal(b.spoken[b.spoken.length - 1], '你幫我選了一個好方法！', '呼吸結束才說收尾讚美');
    assert.equal(q(doc, '#petSpeechBubble').textContent, '你幫我選了一個好方法！', '泡泡也換成收尾讚美');
    assert.equal(b.stored().practice.methodCounts.scared.breathe, 1, '方法次數有記');
    assert.equal(b.stored().practice.completionCounts.scared, 1, '完成次數有記');
  } finally { b.close(); }
});

// ==================== OT P1-3／P1-5 冷靜第二步呼吸＋好奇不封鎖 ====================
test('OT P1-3＋兒童 P1-5：冷靜方法第二步接深呼吸；只是選了又提早關，不封鎖練習', async () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetAngry'));
    const btns = qa(doc, '[data-action="calm-pick"]');
    const nonBreathe = btns.find((x) => !['breathe', 'bubble'].includes(x.dataset.method)) || btns[0];
    click(nonBreathe);
    assert.ok(q(doc, '#breatheModal').classList.contains('hidden'), '先做方法自己的動作，呼吸還沒開');
    assert.ok(!b.stored().practice.calmUntil, '光是選方法不封鎖自動練習');
    await sleep(2000);
    assert.ok(!q(doc, '#breatheModal').classList.contains('hidden'), '第二步自動接深呼吸視窗');
    assert.ok(q(doc, '#breatheCountText').textContent.includes('共 3 下'), '冷靜呼吸是短版 3 下');
    click(q(doc, '#btnCloseBreathe'));
    assert.ok(!b.stored().practice.calmUntil, '提早關掉不算真的難過，不封鎖');
  } finally { b.close(); }
});

// ==================== OT P1-4／P1-6 連選提醒＋練會 ====================
test('OT P1-4：同方法連選 3 次，收尾溫柔提還沒試過的方法', async () => {
  const b = boot({ seed: seed((s) => {
    s.practice.currentId = 'frustrated';
    s.practice.methodCounts = { frustrated: { half: 2 } };
    s.practice.completionCounts = { frustrated: 2 };
    s.practice.methodStreak = { scenarioId: 'frustrated', methodKey: 'half', count: 2 };
  }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#practiceCardBtn'));
    click(q(doc, '[data-action="scenario-pick"][data-method="half"]'));
    const st = b.stored();
    assert.equal(st.practice.methodCounts.frustrated.half, 3, '方法次數累計');
    assert.equal(st.practice.completionCounts.frustrated, 3, '完成 3 次＝練會門檻');
    assert.equal(st.practice.methodStreak.count, 3, '連選 3 次');
    await sleep(5000);
    const closing = b.spoken[b.spoken.length - 1];
    assert.ok(closing.includes('你幫我選了一個好方法！'), `收尾先肯定選擇：${closing}`);
    assert.ok(closing.includes('下次也可以試試'), `溫柔提還沒試過的方法：${closing}`);
    assert.ok(!closing.includes('怎麼都只選'), '絕不責備');
  } finally { b.close(); }
});

test('OT P1-5／P1-6：練熟進維護期、冷靜暫停擋自動與手動（v6.74 劑量守門）、休息 1 天', () => {
  // v6.47：完成 3 次不再等於練會 — 要分散 4 次＋跨 21 天＋試過 2 招＋變式才進維護期；
  // 維護期還沒到加強日就不自動出現，換下一個主練情境
  let b = boot({ seed: seed((s) => {
    s.practice.done = { sorry: '2026-12-08' };
    s.practice.completionCounts = { sorry: 4 };
    s.practice.methodCounts = { sorry: { apologize: 2, care: 2 } };
    s.practice.progress = { sorry: { stage: 'recall', nextDueDate: '2027-01-29', variantLevel: 1, lastPromptLevel: 'recall', legacyCount: 0,
      exposures: [
        { date: '2026-11-10', source: 'auto', variant: false },
        { date: '2026-11-14', source: 'auto', variant: false },
        { date: '2026-11-25', source: 'auto', variant: true },
        { date: '2026-12-08', source: 'auto', variant: false }
      ] } };
    s.practice.lastCompletedDate = '2026-12-08';
  }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(!q(b.document, '#practiceCard').classList.contains('hidden'), '還有沒練會的，卡片照常出現');
    assert.ok(!q(b.document, '#practiceCardSetup').textContent.includes('積木城堡'), '維護期未到期的 sorry 不自動出現');
  } finally { b.close(); }
  // 冷靜暫停中：自動不出現；v6.74 起家長手動叫出也守劑量（二次確認才破例，見 v674）
  b = boot({ seed: seed((s) => { s.practice.calmUntil = new Date(2026, 11, 12, 15, 0, 0).getTime(); }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#practiceCard').classList.contains('hidden'), '冷靜暫停中自動練習不出現');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.practice.calmUntil = new Date(2026, 11, 12, 15, 0, 0).getTime(); s.practice.currentId = 'sorry'; s.practice.completionCounts = { sorry: 3 }; }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#practiceCard').classList.contains('hidden'), 'v6.74：冷靜暫停中手動卡也收起，不繞過劑量');
  } finally { b.close(); }
  // 休息 1 天：昨天練完今天還休息，前天練完今天可以練
  b = boot({ seed: seed((s) => { s.practice.lastCompletedDate = '2026-12-11'; }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#practiceCard').classList.contains('hidden'), '昨天練完，今天休息');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.practice.lastCompletedDate = '2026-12-10'; }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(!q(b.document, '#practiceCard').classList.contains('hidden'), '前天練完，休息 1 天後今天可以練');
  } finally { b.close(); }
});

// ==================== OT P1-8 本週專心方法 ====================
test('OT P1-8：專心方法每週只輪 4 句，家長頁看得到本週方法', () => {
  assert.ok(appSrc.includes('lines.concat(getWeeklyFocusTips()'), '中午池只加本週 4 句');
  assert.ok(appSrc.includes('CHEER_MESSAGES.concat(getWeeklyFocusTips())'), '專注池只加本週 4 句');
  const b = boot({ seed: seed() });
  try {
    const list = q(b.document, '#parentPracticeList');
    assert.ok(list.textContent.includes('本週專心方法'), '家長頁顯示本週專心方法');
    const weeklyBox = list.children[1]; // v6.47：children[0] 是本週練習計畫，專心方法是第二格
    assert.equal((weeklyBox.textContent.match(/・/g) || []).length, 4, '本週剛好 4 句');
  } finally { b.close(); }
});

// ==================== OT P1-9＋兒童 P1-7 寶箱 ====================
test('寶箱：還不能開按了會說明、開箱開心 +5、開過再按會說明、晚上安靜領取不扣到明天', () => {
  let b = boot({ seed: seed((s) => { s.coins = 50; s.pet.happiness = 50; s.quests[0].status = 'done'; s.quests[1].status = 'done'; }) });
  try {
    const btn = q(b.document, '#btnOpenDailyChest');
    assert.equal(btn.disabled, false, '寶箱按鈕不是死按鈕');
    click(btn);
    assert.ok(toastText(b.document).includes('再完成 1 個'), `還差 1 個要說清楚：${toastText(b.document)}`);
    assert.equal(b.stored().coins, 50, '還不能開不發星幣');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.coins = 50; s.pet.happiness = 50; s.pet.xp = 30; s.quests[0].status = 'done'; s.quests[1].status = 'done'; s.quests[2].status = 'done'; }) });
  try {
    click(q(b.document, '#btnOpenDailyChest'));
    assert.equal(b.stored().coins, 90, '寶箱固定 +40 星幣不變');
    assert.equal(b.stored().pet.happiness, 55, '寶箱開心 +5（不再 +15 抵掉一整天）');
    click(q(b.document, '#btnOpenDailyChest'));
    assert.ok(toastText(b.document).includes('已經開過'), '開過再按會說明明天再來');
    assert.equal(b.stored().coins, 90, '不會重複領');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.coins = 50; s.quests[0].status = 'done'; s.quests[1].status = 'done'; s.quests[2].status = 'done'; }), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    click(q(b.document, '#btnOpenDailyChest'));
    assert.ok(toastText(b.document).includes('安安靜靜打開寶箱'), `v6.45 晚上已解鎖寶箱安靜領取：${toastText(b.document)}`);
    assert.equal(b.stored().coins, 90, 'v6.45 晚上照常入帳 +40，不扣到明天');
  } finally { b.close(); }
});

// ==================== 兒童 P1-1／P1-2／P1-3／P1-4 ====================
test('兒童 P1-1～P1-4：人稱一致＋孩子取的名字、需要幫忙橫條在 Now 卡下面、場景卡字放大、活動力用文字＋休息鈕常駐', () => {
  const b = boot({ seed: seed((s) => { s.pet.name = '小星星'; s.pet.hunger = 30; s.pet.energy = 100; }) });
  try {
    const { document: doc } = b;
    // P1-2：Now 模式下需要幫忙橫條在任務列表（Now 卡）之後、加分區之前
    const banner = q(doc, '#petNeedHelpBanner');
    const list = q(doc, '#questListContainer');
    const bonus = q(doc, '#bonusQuestSection');
    assert.ok(!banner.classList.contains('hidden'), '肚子餓時橫條出現');
    assert.ok(list.compareDocumentPosition(banner) & 4, '橫條在 Now 卡下面，不擠首屏');
    assert.ok(banner.compareDocumentPosition(bonus) & 4, '橫條在加分區上面，還是看得到');
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#btnPetAngry').textContent.includes('星寵生氣了，幫幫他'), '按鈕人稱：星寵生氣、孩子幫忙');
    assert.ok(!doc.body.textContent.includes('我生氣了'), '畫面上不再有「我生氣了」');
    click(q(doc, '#btnPetAngry'));
    assert.ok(q(doc, '#calmSheetTitle').textContent.includes('小星星'), '冷靜小卡用孩子取的名字');
    assert.ok(!q(doc, '#calmSheetTitle').textContent.includes('芽芽精靈'), '不用圖鑑原名');
    click(q(doc, '#calmSheetModal [data-close-modal="calmSheetModal"]'));
    // P1-4
    assert.equal(q(doc, '#petEnergyText').textContent, '精神滿滿', '活動力用文字不用百分比');
    const rest = q(doc, '#btnPetRest');
    assert.ok(!rest.classList.contains('hidden'), '休息按鈕滿格也存在');
    assert.ok(rest.textContent.includes('活動力滿滿'), '滿格時按鈕自己說明不用休息');
    click(rest);
    assert.ok(toastText(doc).includes('活動力滿滿'), '滿格按下去會說明');
    assert.equal(b.stored().pet.energy, 100, '滿格按休息不扣不加');
    // P1-3
    const card = q(doc, '#scenePickerRow [data-action="select-scene"]');
    assert.ok(card.className.includes('w-[112px]'), '場景卡加寬到 112px');
    const spans = card.querySelectorAll('span');
    assert.ok(spans[0].className.includes('text-[11px]') && spans[1].className.includes('text-[11px]'), '場景卡兩行字都至少 11px');
  } finally { b.close(); }
});

// ==================== 兒童 P1-6 情境橫條 ====================
test('兒童 P1-6：情境橫條沒有倒數、結束情境要點兩下、按鈕夠大', () => {
  const startedAt = new Date(2026, 11, 12, 12, 20, 0).getTime();
  const b = boot({ seed: seed((s) => { s.activeScenario = { id: 'morning40', startedAt }; }) });
  try {
    const { document: doc } = b;
    const text = q(doc, '#scenarioBannerText').textContent;
    assert.ok(text.includes('慢慢來就好'), `橫條說慢慢來：${text}`);
    assert.ok(!/剩\s*\d+\s*分鐘/.test(text), '橫條不顯示倒數分鐘');
    const endBtn = q(doc, '[data-action="end-scenario"]');
    assert.ok(endBtn.className.includes('min-h-[48px]'), '結束情境按鈕至少 48px');
    click(endBtn);
    assert.ok(b.stored().activeScenario, '第一次點不結束，先問');
    assert.ok(endBtn.textContent.includes('真的要結束嗎'), '第一次點變成確認問句');
    click(endBtn);
    assert.equal(b.stored().activeScenario, null, '第二次點才真的結束');
  } finally { b.close(); }
  assert.ok(appSrc.includes("const focusOpen = $('focusOverlay')"), '情境到期先檢查專注頁開著沒');
  assert.ok(appSrc.includes('updateScenarioBanner(); // v6.34 兒童 P1-6'), '關掉專注頁才處理到期情境');
});

// ==================== 兒童 P1-8～P1-13 ====================
test('兒童 P1-8～P1-13：看全部真的全部、徽章最多兩顆、按鈕尺寸、小 ✓ 不擠字、時鐘條不給數字時間', () => {
  const b = boot({ seed: seed((s) => {
    s.profile.ageBand = '45';
    const q0 = s.quests.find((x) => x.id === 'q_wakeup');
    q0.withMom = true; q0.rescheduled = true;
  }) });
  try {
    const { document: doc } = b;
    assert.ok(q(doc, '#nextAnchorText').textContent.startsWith('接下來：'), '時鐘條說接下來做什麼');
    assert.ok(!/\d{2}:\d{2}/.test(q(doc, '#nextAnchorText').textContent), '時鐘條不顯示數字時間');
    assert.ok(q(doc, '#btnOpenKidAddQuest').className.includes('min-h-[48px]'), '我想自己加任務至少 48px');
    click(q(doc, '[data-action="toggle-now-next"]')); // 看全部任務
    const list = q(doc, '#questListContainer');
    assert.equal(qa(list, '[data-action="focus-daily"]').length, 15, '年齡模式下看全部＝15 個任務全在主清單');
    assert.ok(!q(doc, '#bonusQuestListContainer').textContent.includes('今天先不用'), '非核心不再被丟到下面重複出現');
    const wakeCard = qa(list, 'div').find((d) => d.textContent.includes('自己起床') && d.querySelector('[data-action="focus-daily"]'));
    assert.ok(wakeCard, '找得到起床卡');
    assert.ok(!wakeCard.textContent.includes('已往後挪'), '不再有「已往後挪」徽章');
    assert.ok(wakeCard.textContent.includes('時間往後挪了，慢慢來'), '往後挪改成溫柔小字');
    const badgeRow = wakeCard.querySelector('.flex.items-center.gap-1\\.5.flex-wrap');
    assert.ok(badgeRow.children.length <= 2, `徽章最多兩顆（現在 ${badgeRow.children.length}）`);
    assert.ok([...badgeRow.children].every((x) => x.className.includes('text-xs')), '徽章字放大到 text-xs');
    const checkBtn = q(list, '[data-action="quick-daily-arm"]');
    assert.equal(checkBtn.textContent.trim(), '✓ 完成', '小完成鈕有字有勾');
    assert.ok(checkBtn.className.includes('min-h-[48px]'), '小完成鈕至少 48px');
    click(checkBtn);
    assert.equal(checkBtn.textContent.trim(), '✓ 完成', 'armed 時小鈕不塞「真的做好了嗎」擠爆文字');
    assert.ok(checkBtn.classList.contains('animate-pulse'), 'armed 用脈衝表示');
    const bonusStart = q(doc, '#bonusQuestListContainer [data-action="focus-bonus"]');
    const bonusCheck = q(doc, '#bonusQuestListContainer [data-action="quick-bonus-arm"]');
    assert.ok(bonusStart.className.includes('min-h-[56px]'), '加分挑戰鈕 56px');
    assert.ok(bonusCheck.className.includes('min-h-[48px]'), '加分完成鈕 48px');
    assert.ok(bonusStart.parentElement.className.includes('gap-2.5'), '兩顆按鈕間距 10px');
  } finally { b.close(); }
  // 白天沒有接下來的任務時不說晚安
  const b2 = boot({ seed: seed((s) => { s.quests.forEach((x) => { x.time = '06:00'; }); }) });
  try {
    assert.ok(q(b2.document, '#nextAnchorText').textContent.includes('慢慢來'), '白天說慢慢來，不說晚安');
    assert.ok(!q(b2.document, '#nextAnchorText').textContent.includes('晚安'), '白天不出現晚安');
  } finally { b2.close(); }
});

// ==================== GIF 示範流程 ====================
test('GIF 示範：洗手任務顯示 wash 示範＋孩子取的名字；自加任務不顯示示範區', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.name = '小星星';
    s.quests.push({ id: 'custom1', icon: '🧸', title: '我自己的任務', tip: '', routine: 'morning', time: '09:00', minutes: 5, coins: 15, withMom: false, status: 'todo', steps: [] });
  }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-action="toggle-now-next"]'));
    click(q(doc, '[data-action="focus-daily"][data-id="q_washhands"]'));
    assert.ok(!q(doc, '#focusDemoWrap').classList.contains('hidden'), '洗手任務有示範區');
    assert.ok(q(doc, '#focusDemoLabel').textContent.startsWith('🐾 小星星示範：洗手'), '示範標籤用孩子取的名字');
    assert.ok(q(doc, '#focusDemoGif').src.includes('assets/pets/gifs/sprout/wash.gif'), `GIF 路徑正確：${q(doc, '#focusDemoGif').src}`);
    click(q(doc, '#btnExitFocus'));
    click(q(doc, '[data-action="focus-daily"][data-id="custom1"]'));
    assert.ok(q(doc, '#focusDemoWrap').classList.contains('hidden'), '自加任務不顯示示範區');
  } finally { b.close(); }
});

// ==================== 版本 ====================
test('版本與靜態檢查：v6.41、schema 24、?v=638 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'sync.js APP_VERSION v6.76');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, 'index.html 6 處 ?v=676');
  assert.equal((htmlSrc.match(/\?v=635/g) || []).length, 0, '沒有殘留 ?v=635');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.36'), 'README 有 v6.36 章節');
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
