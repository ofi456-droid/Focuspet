/* 星寵專注冒險 v5.3 — Firebase 雲端即時同步與版本資料遷移模組
 * v5.1 新增：公開許願池 public_game_ideas，不用家庭碼，所有人共用。
 * v5.2 P0-1 新增：即時獎勵，家長蓋章改為加碼讚美（+2 星幣），不再擋星幣發放。
 * 家庭私人資料（任務、星幣、寵物、現實獎勵）仍走 families/{家庭碼}，需要家庭碼。
 * 公開池只存：id / title / category / icon / createdAt / likes / done / deviceId，
 * 不存小孩名字、家庭碼等個人資料。 */
window.FocusPetSync = (function () {
  const APP_VERSION = 'v6.80';
  const CURRENT_SCHEMA_VERSION = 32;
  const STORAGE_KEY = 'focuspet_adhd_user_data'; // 固定永久 Key，確保跨版本無縫保留紀錄
  const FAMILY_CODE_KEY = 'focuspet_family_sync_code';
  const DEVICE_ID_KEY = 'focuspet_device_uid';
  const PUBLIC_LIKED_KEY = 'focuspet_public_liked_ids';
  const PUBLIC_COLLECTION = 'public_game_ideas';
  const LEGACY_KEYS = ['focuspet_adhd_state_v2', 'focuspet_adhd_state_v1'];
  // v6.31 P0-3：本機備份 key（只留一份）＋損毀原始字串留存 key（供事後檢查）
  const BAK_KEY = STORAGE_KEY + '.bak';
  // v6.72 QA core P2-1：.bak 改存「最新一份的鏡像」（主檔損毀時最近一筆完成／購買不消失），
  // 再往前一份放 .bak.prev；家長明確備份（套用遠端／匯入前）寫進 .bak 並保留到下一次存檔，
  // 不被鏡像輪替蓋掉。主檔壞 → 先試 .bak（最新）→ 再試 .bak.prev（上一份）→ 舊 key。
  const BAK_PREV_KEY = STORAGE_KEY + '.bak.prev';
  const CORRUPT_KEY = STORAGE_KEY + '.corrupt';
  // v6.31 P0-2：本機有沒有「還沒上傳」的編輯 — 存在 state 外面（不同步到雲端、不污染遠端文件）
  const DIRTY_KEY = 'focuspet_adhd_dirty';
  // v6.66：上次成功同步的遠端版本（基準）＋同步資訊 — 只存本機，不進 state/schema。
  // 有基準才能分辨「遠端是這台上次同步的後代（可安心套用，含買東西扣幣）」
  // 還是「兩台各自改過（分歧，絕不靜默覆蓋）」。2026-12-13 平板 181／手機 35 事故就是缺這個。
  const SYNC_BASE_KEY = 'focuspet_adhd_sync_base';
  const SYNC_INFO_KEY = 'focuspet_adhd_sync_info';

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyADsrZZWNu5_8er0g-PxLOd4n2fwcaBl2I",
    authDomain: "focuspet-5e8e3.firebaseapp.com",
    projectId: "focuspet-5e8e3",
    storageBucket: "focuspet-5e8e3.firebasestorage.app",
    messagingSenderId: "621883573381",
    appId: "1:621883573381:web:897dbabb2a85091a2b55ec"
  };

  function getOrCreateDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_KEY);
      if (!id) {
        id = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem(DEVICE_ID_KEY, id);
      }
      return id;
    } catch (e) {
      return 'dev_' + Math.random().toString(36).slice(2, 10);
    }
  }

  const LOCAL_DEVICE_ID = getOrCreateDeviceId();
  let db = null;
  let familyCode = '';
  let cloudUnsubscribe = null;
  let publicUnsubscribe = null;
  let publicStatus = 'local'; // 'local' | 'connecting' | 'synced' | 'error'
  let cloudSyncStatus = 'local'; // 'local' | 'connecting' | 'synced' | 'error'
  let cloudSyncPushTimer = null;

  function getLikedIds() {
    try {
      return JSON.parse(localStorage.getItem(PUBLIC_LIKED_KEY) || '[]');
    } catch (e) { return []; }
  }
  function hasLiked(id) { return getLikedIds().includes(id); }
  function markLiked(id) {
    try {
      const arr = getLikedIds();
      if (!arr.includes(id)) arr.push(id);
      localStorage.setItem(PUBLIC_LIKED_KEY, JSON.stringify(arr));
    } catch (e) {}
  }
  function unmarkLiked(id) {
    try {
      localStorage.setItem(PUBLIC_LIKED_KEY, JSON.stringify(getLikedIds().filter((x) => x !== id)));
    } catch (e) {}
  }

  try {
    familyCode = (localStorage.getItem(FAMILY_CODE_KEY) || '').trim().toUpperCase();
  } catch (e) {}

  function initFirebaseDb() {
    if (db) return db;
    try {
      if (typeof firebase !== 'undefined' && firebase.initializeApp) {
        if (!firebase.apps || firebase.apps.length === 0) {
          firebase.initializeApp(FIREBASE_CONFIG);
        }
        db = firebase.firestore();
        return db;
      }
    } catch (e) {
      console.warn('Firebase init skipped:', e);
    }
    return null;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // v6.72 QA core P2-7：數字欄位消毒 — coins 為 null／NaN 的存檔以前能通過形狀檢查載入，
  // 之後運算變 NaN 還同步出去。載入（migrateState）、合併（mergeSafeStates）、存檔與推送前
  // 都跑這一輪：非有限數回退安全值、負數夾回 0、百分比夾 0–100；改了哪些欄位記下來，
  // 由 App 告訴家長（getLastSanitizeInfo），不靜默改數字。
  let lastSanitizeFields = [];
  function sanitizeNumericFields(m) {
    const fixed = [];
    if (!m || typeof m !== 'object') { lastSanitizeFields = fixed; return fixed; }
    const num = (obj, key, fallback, min, max, label) => {
      if (!obj || typeof obj !== 'object') return;
      const raw = obj[key];
      let v = Number(raw);
      if (!Number.isFinite(v)) v = fallback;
      if (typeof min === 'number') v = Math.max(min, v);
      if (typeof max === 'number') v = Math.min(max, v);
      if (raw !== v) { obj[key] = v; fixed.push(label || key); }
    };
    const int = (obj, key, fallback, min, max, label) => {
      if (!obj || typeof obj !== 'object') return;
      const raw = obj[key];
      let v = Math.floor(Number(raw));
      if (!Number.isFinite(v)) v = fallback;
      if (typeof min === 'number') v = Math.max(min, v);
      if (typeof max === 'number') v = Math.min(max, v);
      if (raw !== v) { obj[key] = v; fixed.push(label || key); }
    };
    int(m, 'coins', 0, 0, 999999, 'coins');
    int(m, 'focusMinutesTotal', 0, 0, null, 'focusMinutesTotal');
    if (m.pet && typeof m.pet === 'object') {
      int(m.pet, 'level', 1, 1, 99, 'pet.level');
      int(m.pet, 'xp', 0, 0, null, 'pet.xp');
      num(m.pet, 'hunger', 75, 0, 100, 'pet.hunger');
      num(m.pet, 'happiness', 80, 0, 100, 'pet.happiness');
      num(m.pet, 'energy', 100, 0, 100, 'pet.energy');
      int(m.pet, 'totalDone', 0, 0, null, 'pet.totalDone');
      int(m.pet, 'breatheTotal', 0, 0, null, 'pet.breatheTotal');
      int(m.pet, 'playCount', 0, 0, null, 'pet.playCount');
      if (m.pet.furniture && Array.isArray(m.pet.furniture.placed)) {
        m.pet.furniture.placed.forEach((pl) => { num(pl, 'x', 50, 0, 100, 'furniture.x'); num(pl, 'y', 50, 0, 100, 'furniture.y'); });
      }
    }
    if (m.petStats && typeof m.petStats === 'object') {
      Object.keys(m.petStats).forEach((k) => {
        const st = m.petStats[k];
        if (!st || typeof st !== 'object') { m.petStats[k] = { xp: 0, level: 1 }; fixed.push('petStats.' + k); return; }
        int(st, 'level', 1, 1, 99, 'petStats.level');
        int(st, 'xp', 0, 0, null, 'petStats.xp');
      });
    }
    if (m.dailyLog && typeof m.dailyLog === 'object') {
      Object.keys(m.dailyLog).forEach((d) => {
        const e = m.dailyLog[d];
        if (!e || typeof e !== 'object') { m.dailyLog[d] = { doneCount: 0, minutes: 0 }; fixed.push('dailyLog'); return; }
        int(e, 'doneCount', 0, 0, null, 'dailyLog.doneCount');
        num(e, 'minutes', 0, 0, null, 'dailyLog.minutes');
      });
    }
    const fixQuests = (list) => (Array.isArray(list) ? list : []).forEach((q) => {
      if (!q || typeof q !== 'object') return;
      int(q, 'coins', 0, 0, 10000, 'quest.coins');
      num(q, 'minutes', 5, 1, 600, 'quest.minutes');
      if (q.completedAt !== null && typeof q.completedAt !== 'undefined') {
        if (!Number.isFinite(Number(q.completedAt)) || Number(q.completedAt) <= 0) { q.completedAt = null; fixed.push('quest.completedAt'); }
      }
      // 過期／形狀壞掉的反悔快照直接清掉（v6.72：快照跟著存檔跨重開，但過期就不能再用）
      if (q._undoSnapshot || q._undoUntil) {
        const snap = q._undoSnapshot;
        const okSnap = snap && typeof snap === 'object' && Number.isFinite(Number(snap.coins));
        if (!okSnap || !(Number(q._undoUntil) > Date.now())) { delete q._undoSnapshot; delete q._undoUntil; }
      }
    });
    fixQuests(m.quests);
    fixQuests(m.bonusQuests);
    (Array.isArray(m.wishlist) ? m.wishlist : []).forEach((w) => {
      if (!w || typeof w !== 'object') return;
      if (w.cost !== null && typeof w.cost !== 'undefined') int(w, 'cost', 0, 0, 100000, 'wish.cost');
    });
    (Array.isArray(m.gameIdeas) ? m.gameIdeas : []).forEach((g) => { if (g && typeof g === 'object') int(g, 'likes', 0, 0, null, 'idea.likes'); });
    // v6.72 schema 32：購買收據跟著存檔（跨重開／跨裝置都能整筆退回，反悔不再免費拿東西）；
    // 只留 120 秒反悔窗內的合法收據，過期就清掉不佔存檔。
    if (!Array.isArray(m.shopPurchases)) { if (typeof m.shopPurchases !== 'undefined') fixed.push('shopPurchases'); m.shopPurchases = []; }
    m.shopPurchases = m.shopPurchases.filter((r) => r && typeof r === 'object' && r.kind && r.id
      && Number.isFinite(Number(r.cost)) && Number(r.cost) > 0
      && Number.isFinite(Number(r.at)) && Date.now() - Number(r.at) <= 120000 && Number(r.at) - Date.now() <= 60000).slice(0, 20);
    // v6.72 schema 32：孩子自加任務每日星幣上限的計數（日期＋今天已領），跨裝置／重開都算同一本帳
    if (!m.kidQuestCoinsToday || typeof m.kidQuestCoinsToday !== 'object') m.kidQuestCoinsToday = { date: null, coins: 0 };
    if (typeof m.kidQuestCoinsToday.date !== 'string') m.kidQuestCoinsToday.date = null;
    int(m.kidQuestCoinsToday, 'coins', 0, 0, 10000, 'kidQuestCoinsToday.coins');
    lastSanitizeFields = [...new Set(fixed)];
    return lastSanitizeFields;
  }

  function getDefaultState() {
    const items = window.FocusPetItems;
    // v6.24 P0-1：新檔案的基準日就是今天（用本地日期，跟 getTodayKey 一致，不要用 UTC）
    const _td = new Date();
    const todayKey = `${_td.getFullYear()}-${String(_td.getMonth() + 1).padStart(2, '0')}-${String(_td.getDate()).padStart(2, '0')}`;
    const s = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      profile: { childName: '小冒險家', avatar: '🧑‍🚀', helperName: '媽媽', ageBand: 'all', timerStyle: 'companion', weeklyItemsOn: true, furnitureOn: true },
      coins: 20,
      soundOn: true,
      focusMinutesTotal: 0,
      dailyLog: {},
      dailyChestOpenedDate: null,
      // v6.72 schema 32：購買收據（120 秒反悔窗，跨重開保留）＋孩子自加任務今日已領星幣（每日上限計數）
      shopPurchases: [],
      kidQuestCoinsToday: { date: todayKey, coins: 0 },
      // v6.24 P0-1：自動每日重置 — 上次重置是哪一天（新檔案就是今天，開機不用重置）
      lastResetDate: todayKey,
      // v6.24 P1：升級說明只跳一次 — 新檔案本來就知道分開練，不用跳
      v19ExplainerShown: true,
      // v6.7 家長每週總結：輕量事件紀錄（完成／蓋章／深呼吸），只留近 14 天
      weeklyLogs: [],
      // v6.12 Gemini P4：進行中的情境模板（沒有就是 null）
      activeScenario: null,
      // v6.29／v6.34 情緒小練習 — 練習進度：currentId＝家長手動叫出的情境（練完就清空），
      // lastCompletedDate＝上次練完的日期（練完休息 1 天才出現下一個），calmDate＝舊版欄位（保留相容，不再用來封鎖整天），
      // calmUntil＝完成冷靜呼吸後自動練習暫停到何時（家長手動叫出不受影響），done＝每個情境上次練完日期，
      // methodCounts／completionCounts／methodStreak＝方法次數、情境完成次數與同方法連選（練會與溫柔提醒用）
      practice: { currentId: null, lastCompletedDate: null, calmDate: null, calmUntil: null, done: {}, methodCounts: {}, completionCounts: {}, methodStreak: null,
        // v6.47 練習排程器（專家報告 P1）：plan＝本週主練／維護／窗口／暫停，progress＝每情境階段與分散練習紀錄
        plan: { focusId: null, maintenanceId: null, weekKey: null, sessionDates: [], window: 'afterschool', pausedUntil: null, manualOnly: false, priorityTheme: null, skipDate: null, skipStreak: 0, weeklyCap: 3, nextWeekCap: null },
        progress: {} },
      // v6.20：場景慢慢解鎖 — 已經解鎖（買下來／條件達成慶祝過）的場景 id
      unlockedScenes: [],
      // v6.45：延後大慶祝佇列 — 晚間進化／升級／新場景先入帳，早上第一次開 App 再慶祝（只播一次）
      pendingCelebrations: [],
      // v6.49 寵物圖鑑（長尾評估 §二）：每隻寵物亮到第幾階段＋亮格日期，永久保留（反悔不暗回去、不發星幣）
      dexSeen: {},
      // v6.49 每週新品聚光燈紀錄（長尾評估 §三）：本週聚光哪一件；實際排程由日期決定，這裡只留紀錄給同步比對
      shopSpotlight: { weekKey: null, itemId: null },
      pet: {
        typeId: 'sprout',
        name: '芽芽精靈',
        level: 1,
        xp: 30,
        hunger: 75,
        happiness: 80,
        // v6.30：活動力 0–100 — 玩耍會慢慢扣，休息＋40、晚上睡覺補滿；累了只是提醒，永遠不擋孩子
        energy: 100,
        adoptedDate: new Date().toISOString().slice(0, 10),
        totalDone: 0,
        // v6.20：深呼吸累計次數／每天打開 App 的日期（都不用連續，只算累計）
        breatheTotal: 0,
        usedDates: {},
        playDate: null,
        playCount: 0,
        sceneId: null,
        sceneDate: null,
        sceneItems: [],
        // v6.4：配件微調 — 每隻寵物、每個配件的位置／大小／角度分開記
        tune: {},
        // v6.4：微調次數 — 每天早／中／晚各 1 次
        tuneUsed: { date: null, morning: false, noon: false, evening: false },
        ownedItems: [],
        equipped: { hat: null, eyewear: null, outfit: null, toy: null },
        // v6.41：房間家具 — owned＝買下來的家具 id，placed＝擺在房間裡的（id＋舞台百分比位置，中心點）；
        // 一個房間一個佈置，換場景家具還在原地（跟著家庭資料同步，換手機看得到同一個房間）
        furniture: { owned: [], placed: [] },
        // v6.53 H3 房間的皮：壁紙／地板各選一槽位（預設款開局即擁有），heightMarks＝身高尺記號（永久保留）
        room: { wallpaper: 'room-wall-01', floor: 'room-floor-01', ownedWallpapers: ['room-wall-01'], ownedFloors: ['room-floor-01'], heightMarks: [] },
        // v6.56 紙娃娃 P1 引擎：雙軌切換旗標 — enabledPets 裡的寵物用分層新造型，
        // 沒列的照舊圓框圖；預設全關（家長在家長模式打開試用，量產齊了再逐隻切）
        paperdoll: { version: 1, enabledPets: [] }
      },
      quests: clone(items.DEFAULT_QUESTS),
      bonusQuests: clone(items.DEFAULT_BONUS_QUESTS),
      wishlist: clone(items.DEFAULT_WISHES),
      gameIdeas: []
    };
    // v6.24：每隻寵物分開練經驗值和等級 — 新檔案先把現在這隻的經驗／等級／名字記進對照表
    s.petStats = { [s.pet.typeId]: { xp: s.pet.xp, level: s.pet.level, name: s.pet.name } };
    // v6.49：新檔案的第一隻朋友第一階段今天亮格（之後換寵物／進化再一格一格亮）
    s.dexSeen = { [s.pet.typeId]: { stage: 1, dates: { 1: todayKey } } };
    return s;
  }

  // 安全向前遷移：v1 -> v2 -> v3 -> v4，永不遺失孩子歷史資料
  function migrateState(raw) {
    if (!raw || typeof raw !== 'object' || !raw.pet || !Array.isArray(raw.quests)) {
      return getDefaultState();
    }
    const items = window.FocusPetItems;
    const m = clone(raw);
    const ver = Number(m.schemaVersion) || 1;

    if (ver < 2) {
      if (!m.profile) m.profile = { childName: '小冒險家', avatar: '🧑‍🚀', helperName: '媽媽' };
      if (!m.dailyLog) m.dailyLog = {};
    }
    if (ver < 3) {
      if (!Array.isArray(m.wishlist)) m.wishlist = clone(items.DEFAULT_WISHES);
    }
    if (ver < 4) {
      if (!Array.isArray(m.bonusQuests)) m.bonusQuests = clone(items.DEFAULT_BONUS_QUESTS);
      if (typeof m.dailyChestOpenedDate === 'undefined') m.dailyChestOpenedDate = null;
      // 遷移舊版單一配件欄位至 4 欄位衣櫥
      if (!Array.isArray(m.pet.ownedItems)) {
        m.pet.ownedItems = Array.isArray(m.pet.ownedAccessories) ? [...m.pet.ownedAccessories] : [];
      }
      if (!m.pet.equipped || typeof m.pet.equipped !== 'object') {
        m.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: null };
        if (m.pet.equippedAccessory) {
          const found = items.WARDROBE_ITEMS.find(w => w.id === m.pet.equippedAccessory);
          if (found) m.pet.equipped[found.slot] = found.id;
        }
      }
    }
    if (ver < 5) {
      if (!Array.isArray(m.gameIdeas)) m.gameIdeas = [];
    }
    if (ver < 6) {
      // v5.1：gameIdeas 改由公開許願池提供，本地舊點子保留為備份，
      // 第一次連上公開池時會自動上傳一次，之後以公開池為主。
      if (!Array.isArray(m.gameIdeas)) m.gameIdeas = [];
      m.gameIdeas = m.gameIdeas.map((g) => ({
        id: g.id || ('idea_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
        category: ['pet', 'toy', 'outfit'].includes(g.category) ? g.category : 'pet',
        icon: g.icon || '🦄',
        title: String(g.title || '').slice(0, 80),
        done: !!g.done,
        likes: Number(g.likes) || 0,
        createdAt: Number(g.createdAt) || Date.now()
      }));
    }
    if (ver < 7) {
      // v5.2 P0-1：舊的 pending 待審任務改為已完成（星幣已算給孩子，不再卡住），
      // 加碼讚美預設為未給，讓家長可以在家長模式補蓋。
      const fixList = (arr) => {
        (arr || []).forEach((q) => {
          if (q.status === 'pending') q.status = 'done';
          if (typeof q.stampBonusGiven === 'undefined') q.stampBonusGiven = false;
        });
      };
      fixList(m.quests);
      fixList(m.bonusQuests);
    }
    if (ver < 12) {
      // v6.7 家長每週總結：輕量事件紀錄，舊資料沒有就從今天開始記
      if (!Array.isArray(m.weeklyLogs)) m.weeklyLogs = [];
    }
    if (ver < 11) {
      // v6.6 Quick wins：任務量年齡模式 — 預設不限制，家長在控制台選年齡
      if (!m.profile) m.profile = { childName: '小冒險家', avatar: '🧑‍🚀', helperName: '媽媽' };
      if (typeof m.profile.ageBand === 'undefined') m.profile.ageBand = 'all';
    }
    if (ver < 10) {
      // v6.4：配件微調 — 每隻寵物分開記位置，微調次數早／中／晚各 1 次
      if (!m.pet.tune || typeof m.pet.tune !== 'object') m.pet.tune = {};
      if (!m.pet.tuneUsed || typeof m.pet.tuneUsed !== 'object') m.pet.tuneUsed = { date: null, morning: false, noon: false, evening: false };
    }
    if (ver < 9) {
      // v6.0：玩耍獎勵每天最多 3 次，超過只能玩、沒有數值獎勵
      if (typeof m.pet.playDate === 'undefined') m.pet.playDate = null;
      if (typeof m.pet.playCount !== 'number') m.pet.playCount = 0;
    }
    if (ver < 8) {
      // v5.8：成長日記與小屋場景 — 領養日、累計完成、場景與場景擺設
      if (!m.pet.adoptedDate) m.pet.adoptedDate = new Date().toISOString().slice(0, 10);
      if (typeof m.pet.totalDone !== 'number') m.pet.totalDone = 0;
      if (typeof m.pet.sceneId === 'undefined') m.pet.sceneId = null;
      if (typeof m.pet.sceneDate === 'undefined') m.pet.sceneDate = null;
      if (!Array.isArray(m.pet.sceneItems)) m.pet.sceneItems = [];
    }
    if (ver < 13) {
      // v6.11：任務配合作息時序重排 — 三餐分開、回家多襪子洗衣間、中午寫聯絡簿、收拾書本／桌面／美勞紙屑、晚上洗澡
      // 合併式遷移：舊任務保留今天的完成狀態，只更新時間與內容；新任務直接加入
      const defaults = items.DEFAULT_QUESTS || [];
      const byId = {};
      (m.quests || []).forEach((q) => { byId[q.id] = q; });
      defaults.forEach((d) => {
        const cur = byId[d.id];
        if (cur) {
          cur.title = d.title; cur.tip = d.tip; cur.routine = d.routine; cur.time = d.time;
          cur.minutes = d.minutes; cur.coins = d.coins;
          cur.requiresApproval = !!d.requiresApproval; cur.withMom = !!d.withMom;
          cur.steps = Array.isArray(d.steps) ? [...d.steps] : cur.steps;
          cur.icon = d.icon || cur.icon;
        } else {
          m.quests.push(clone(d));
        }
      });
      m.quests.sort((a, b) => String(a.time || '99:99').localeCompare(String(b.time || '99:99')));
    }
    if (ver < 14) {
      // v6.12 Gemini P4：情境模板 — 舊資料沒有 activeScenario 就預設為沒有進行中的情境
      if (typeof m.activeScenario === 'undefined') m.activeScenario = null;
    }
    if (ver < 15) {
      // v6.12.1：睡前多一個「睡覺前先去尿尿」任務；睡覺任務的「先去上廁所」那一步移到新任務，不再重複
      const peeDef = (items.DEFAULT_QUESTS || []).find((d) => d.id === 'q_pee');
      if (peeDef && !(m.quests || []).some((q) => q.id === 'q_pee')) m.quests.push(clone(peeDef));
      const sleepQ = (m.quests || []).find((q) => q.id === 'q_sleep');
      if (sleepQ && Array.isArray(sleepQ.steps)) sleepQ.steps = sleepQ.steps.filter((s) => s !== '先去上廁所');
      m.quests.sort((a, b) => String(a.time || '99:99').localeCompare(String(b.time || '99:99')));
    }
    if (ver < 16) {
      // v6.18 專家 review P1-3：一個任務只留一個時間 — 標題裡的時間拿掉（時間只寫在時間那一欄）
      const wakeQ = (m.quests || []).find((q) => q.id === 'q_wakeup');
      if (wakeQ) wakeQ.title = '自己起床';
      const sleepQ2 = (m.quests || []).find((q) => q.id === 'q_sleep');
      if (sleepQ2) {
        sleepQ2.title = '躺進被窩睡覺';
        sleepQ2.tip = '換好睡衣、刷完牙，躺進被窩聽晚安故事！';
      }
    }
    if (ver < 17) {
      // v6.20：場景慢慢解鎖 — 補上已解鎖清單、深呼吸累計次數、每天打開的日期
      if (!Array.isArray(m.unlockedScenes)) m.unlockedScenes = [];
      if (typeof m.pet.breatheTotal === 'undefined') m.pet.breatheTotal = 0;
      if (!m.pet.usedDates || typeof m.pet.usedDates !== 'object') m.pet.usedDates = {};
    }
    if (ver < 18) {
      // v6.23 獎勵經濟統籌：舊任務的星幣跟著新公式重算（5 + 5×⌈分鐘÷5⌉＋媽媽 5，加分任務 ×2）
      // 只重算星幣：不動星幣餘額、不動經驗、不動等級、不動完成狀態 — 孩子已經賺到的東西一個都不扣
      const coinFor = (q, isBonus) => {
        const base = 5 + 5 * Math.ceil(Math.max(1, Number(q.minutes) || 5) / 5) + (q.withMom ? 5 : 0);
        return isBonus ? base * 2 : base;
      };
      (m.quests || []).forEach((q) => { q.coins = coinFor(q, false); });
      (m.bonusQuests || []).forEach((q) => { q.coins = coinFor(q, true); });
    }
    if (ver < 19) {
      // v6.24：每隻寵物分開練經驗值和等級 — 現在這隻的經驗／等級原封不動帶進 petStats，
      // 其他隻第一次換過去時從 Lv.1、0 經驗開始。只加一個對照表：不動星幣、不動 totalDone、不動經驗和等級本身
      if (!m.petStats || typeof m.petStats !== 'object') m.petStats = {};
      if (!m.petStats[m.pet.typeId]) m.petStats[m.pet.typeId] = { xp: m.pet.xp || 0, level: m.pet.level || 1 };
      // v6.24 P1：名字也跟著 petStats 走 — 現在這隻的名字帶進對照表
      if (!m.petStats[m.pet.typeId].name && m.pet.name) m.petStats[m.pet.typeId].name = m.pet.name;
      // v6.24 P0-1：自動每日重置的基準日 — 用最近一次任務完成時間判斷：
      // 今天做過任務就從今天開始算（升級當天不重置，免得把今天做好的洗掉）；
      // 之前做的、或從來沒做過的就留空，開機重置跑一次。
      if (typeof m.lastResetDate === 'undefined') {
        let latest = 0;
        (m.quests || []).forEach((q) => { if (q.completedAt) latest = Math.max(latest, q.completedAt); });
        (m.bonusQuests || []).forEach((q) => { if (q.completedAt) latest = Math.max(latest, q.completedAt); });
        if (latest) {
          const d = new Date(latest);
          m.lastResetDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        } else {
          m.lastResetDate = null;
        }
      }
      // v6.24 P1：升級說明只跳一次 — 舊用戶第一次開機跳，新檔案不用跳
      if (typeof m.v19ExplainerShown === 'undefined') m.v19ExplainerShown = false;
    }
    if (ver < 20) {
      // v6.29 情緒小練習 — 只加一個練習進度欄位：不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務
      if (!m.practice || typeof m.practice !== 'object') m.practice = {};
      if (typeof m.practice.currentId === 'undefined') m.practice.currentId = null;
      if (typeof m.practice.lastCompletedDate === 'undefined') m.practice.lastCompletedDate = null;
      if (typeof m.practice.calmDate === 'undefined') m.practice.calmDate = null;
      if (!m.practice.done || typeof m.practice.done !== 'object') m.practice.done = {};
    }
    if (ver < 21) {
      // v6.30 寵物活動力 — 只加一個活動力欄位（預設 100，滿的）：不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務
      if (typeof m.pet.energy !== 'number') m.pet.energy = 100;
    }
    if (ver < 22) {
      // v6.34 情緒練習記錄 — 只在 practice 裡加欄位：不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務。
      // 舊 done 只知道「練過至少一次」，所以 completionCounts 先記 1；之後完成 2 次就到練會門檻，不會把舊進度洗掉。
      if (!m.practice || typeof m.practice !== 'object') m.practice = {};
      if (typeof m.practice.currentId === 'undefined') m.practice.currentId = null;
      if (typeof m.practice.lastCompletedDate === 'undefined') m.practice.lastCompletedDate = null;
      if (typeof m.practice.calmDate === 'undefined') m.practice.calmDate = null;
      if (typeof m.practice.calmUntil === 'undefined') m.practice.calmUntil = null;
      if (!m.practice.done || typeof m.practice.done !== 'object') m.practice.done = {};
      if (!m.practice.methodCounts || typeof m.practice.methodCounts !== 'object') m.practice.methodCounts = {};
      if (!m.practice.completionCounts || typeof m.practice.completionCounts !== 'object') m.practice.completionCounts = {};
      Object.keys(m.practice.done).forEach((id) => {
        if (typeof m.practice.completionCounts[id] !== 'number') m.practice.completionCounts[id] = 1;
      });
      if (typeof m.practice.methodStreak === 'undefined') m.practice.methodStreak = null;
    }
    if (ver < 23) {
      // v6.36 時間壓力 P0：陪伴時間放寬 + 星幣跟分鐘脫鉤。
      // 只把「家長從沒改過」的預設任務分鐘往上調（現值等於舊預設才動）；家長改過的（含以前用過 +3 的）一律不碰。
      // 星幣、經驗、等級、完成狀態、totalDone 全部不動 — 遷移永遠不扣東西。
      if (!m.profile || typeof m.profile !== 'object') m.profile = {};
      if (!m.profile.timerStyle) m.profile.timerStyle = 'companion';
      const OLD_DEFAULT_MINUTES = { q_wakeup: 5, q_brush: 3, q_toilet: 3, q_breakfast: 15, q_lunch: 15, q_contactbook: 5, q_washhands: 2, q_books: 5, q_craft: 3, q_desk: 5, q_eat: 20, q_bath: 10, q_toys: 5, q_pee: 3, q_sleep: 10 };
      const NEW_DEFAULT_MINUTES = { q_wakeup: 8, q_brush: 5, q_toilet: 5, q_breakfast: 20, q_lunch: 20, q_contactbook: 8, q_washhands: 5, q_books: 10, q_craft: 8, q_desk: 10, q_eat: 25, q_bath: 15, q_toys: 10, q_pee: 5, q_sleep: 15 };
      (Array.isArray(m.quests) ? m.quests : []).forEach((q) => {
        if (q && OLD_DEFAULT_MINUTES[q.id] !== undefined && Number(q.minutes) === OLD_DEFAULT_MINUTES[q.id]) {
          q.minutes = NEW_DEFAULT_MINUTES[q.id];
        }
        // 速度文化標題只在還是舊預設文字時換掉，家長自己改過的標題不碰
        if (q && q.id === 'q_brush' && q.title === '刷牙洗臉大作戰') q.title = '刷牙洗臉慢慢來';
        if (q && q.id === 'q_toys' && q.title === '收拾玩具大作戰') q.title = '收拾玩具慢慢來';
        if (q && q.id === 'q_washhands' && q.tip === '進門脫好鞋子，第一件事就是衝去洗手台！') q.tip = '進門脫好鞋子，我們一起走到洗手台，慢慢洗乾淨！';
      });
      // v6.36 Shi：抽象評價詞拿掉：依 id＋舊文案逐字相同才換新文案，家長改過任何一字就整項不動；
      // 完成狀態、星幣、經驗、分鐘、時刻一律不碰。（舊字用 unicode 跳脫寫，孩子文案 grep 保持零殘留）
      const G = '\u4e56\u4e56';
      const RENAME = {
        q_wakeup: { steps: { '聽到提醒就坐起來不賴床': '聽到提醒就坐起來' } },
        q_toilet: { title: [G + '上廁所並洗手', '上廁所沖水洗手'] },
        q_breakfast: {
          title: ['早餐' + G + '坐好吃完', '坐著慢慢吃早餐'],
          tip: ['屁股' + G + '黏在椅子上，專心把早餐吃光光！', '屁股黏在椅子上，一口一口慢慢吃。肚子飽了就跟媽媽說！'],
          steps: { ['屁股' + G + '黏在椅子上']: '屁股黏在椅子上', '專心把碗裡的飯菜吃光光': '一口一口慢慢吃' }
        },
        q_lunch: {
          title: ['午餐' + G + '坐好吃完', '坐著慢慢吃午餐'],
          tip: ['坐好不亂跑，專心把午餐吃光光！', '坐在椅子上，一口一口慢慢吃。想起來走走，先跟媽媽說一聲！'],
          steps: { '坐好不離開餐桌亂跑': '坐在餐桌旁邊吃', '專心把午餐吃光光': '一口一口慢慢吃' }
        },
        q_eat: {
          title: ['晚餐' + G + '坐好吃完', '坐著慢慢吃晚餐'],
          tip: ['屁股' + G + '黏在椅子上，專心把碗裡的飯菜吃光光！', '屁股黏在椅子上，一口一口慢慢吃。肚子飽了就跟媽媽說！'],
          steps: { '坐好不離開餐桌亂跑': '坐在餐桌旁邊吃', '專心咀嚼不邊吃邊玩玩具': '嘴巴慢慢咬，玩具先在旁邊等', '吃完請媽媽蓋章稱讚！': '吃完請媽媽蓋章！' }
        },
        q_sleep: { title: [G + '睡覺', '躺進被窩睡覺'] }
      };
      (Array.isArray(m.quests) ? m.quests : []).forEach((q) => {
        const r = q && RENAME[q.id];
        if (!r) return;
        if (r.title && q.title === r.title[0]) q.title = r.title[1];
        if (r.tip && q.tip === r.tip[0]) q.tip = r.tip[1];
        if (r.steps && Array.isArray(q.steps)) q.steps = q.steps.map((st) => r.steps[st] || st);
      });
      const BONUS_RENAME = { b2: ['主動把玄關鞋子排整齊', '把玄關鞋子排整齊'], b4: ['主動幫忙家事或說謝謝', '幫忙家事或說謝謝'] };
      (Array.isArray(m.bonusQuests) ? m.bonusQuests : []).forEach((b) => {
        const r = b && BONUS_RENAME[b.id];
        if (r && b.title === r[0]) b.title = r[1];
      });
      const OLD_BONUS_MINUTES = { b1: 3, b2: 2, b4: 3 };
      const NEW_BONUS_MINUTES = { b1: 5, b2: 5, b4: 5 };
      (Array.isArray(m.bonusQuests) ? m.bonusQuests : []).forEach((b) => {
        if (b && OLD_BONUS_MINUTES[b.id] !== undefined && Number(b.minutes) === OLD_BONUS_MINUTES[b.id]) {
          b.minutes = NEW_BONUS_MINUTES[b.id];
        }
      });
    }
    if (ver < 25) {
      // v6.45：延後大慶祝佇列 — 只加一個欄位（舊存檔從空佇列開始）：
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務與完成狀態。
      if (!Array.isArray(m.pendingCelebrations)) m.pendingCelebrations = [];
      m.pendingCelebrations = m.pendingCelebrations.filter((c) => c && typeof c === 'object' && c.kind && c.label);
    }
    if (ver < 26) {
      // v6.47 練習排程器＋第一波新情境 — 只在 practice 裡加 plan／progress 欄位：
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務與完成狀態，舊練習進度全部保留。
      // 舊 completionCounts 沒有日期間隔證據，最高只算「越來越熟」，不直接判「可以自己想起來」（專家報告 §四）。
      if (!m.practice || typeof m.practice !== 'object') m.practice = {};
      if (!m.practice.plan || typeof m.practice.plan !== 'object') m.practice.plan = {};
      const planDefaults = { focusId: null, maintenanceId: null, weekKey: null, sessionDates: [], window: 'afterschool', pausedUntil: null, manualOnly: false, priorityTheme: null, skipDate: null, skipStreak: 0, weeklyCap: 3, nextWeekCap: null };
      Object.keys(planDefaults).forEach((k) => { if (typeof m.practice.plan[k] === 'undefined') m.practice.plan[k] = planDefaults[k]; });
      if (!Array.isArray(m.practice.plan.sessionDates)) m.practice.plan.sessionDates = [];
      if (!m.practice.progress || typeof m.practice.progress !== 'object') m.practice.progress = {};
      const counts = (m.practice.completionCounts && typeof m.practice.completionCounts === 'object') ? m.practice.completionCounts : {};
      Object.keys(counts).forEach((id) => {
        if (!m.practice.progress[id] || typeof m.practice.progress[id] !== 'object') {
          m.practice.progress[id] = {
            stage: (Number(counts[id]) || 0) >= 2 ? 'familiar' : 'new',
            exposures: [], nextDueDate: null, variantLevel: 0, lastPromptLevel: null, legacyCount: Number(counts[id]) || 0
          };
        }
      });
    }
    if (ver < 27) {
      // v6.49 寵物圖鑑＋每週新品（長尾評估 §二／§三／§五）— 只加欄位：
      // dexSeen（圖鑑亮格，永久）、shopSpotlight（本週聚光紀錄）、profile.weeklyItemsOn（家長開關，預設開）。
      // 圖鑑由現有 petStats 等級＋現在這隻回填已達階段；回填的日期留空，不假造歷史日期。
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任何任務與完成狀態、不動已擁有物品。
      if (!m.profile || typeof m.profile !== 'object') m.profile = {};
      if (typeof m.profile.weeklyItemsOn === 'undefined') m.profile.weeklyItemsOn = true;
      if (!m.shopSpotlight || typeof m.shopSpotlight !== 'object') m.shopSpotlight = { weekKey: null, itemId: null };
      if (typeof m.shopSpotlight.weekKey === 'undefined') m.shopSpotlight.weekKey = null;
      if (typeof m.shopSpotlight.itemId === 'undefined') m.shopSpotlight.itemId = null;
      if (!m.dexSeen || typeof m.dexSeen !== 'object') m.dexSeen = {};
      const stageOf = (lv) => (Number(lv) >= 5 ? 3 : Number(lv) >= 3 ? 2 : 1); // 與 data/pets.js getEvolutionStage 同門檻（Lv.3／Lv.5）
      const backfillDex = (petId, level) => {
        if (!petId) return;
        const cur = m.dexSeen[petId];
        const stg = stageOf(level);
        if (!cur || typeof cur !== 'object') {
          m.dexSeen[petId] = { stage: stg, dates: {} };
        } else {
          if (typeof cur.stage !== 'number' || cur.stage < stg) cur.stage = stg;
          if (!cur.dates || typeof cur.dates !== 'object') cur.dates = {};
        }
      };
      const stats = (m.petStats && typeof m.petStats === 'object') ? m.petStats : {};
      Object.keys(stats).forEach((petId) => backfillDex(petId, stats[petId] && stats[petId].level));
      if (m.pet) backfillDex(m.pet.typeId, m.pet.level);
    }
    if (ver < 28) {
      // v6.50 小屋 H1 佈置安全感包 — 只加欄位：profile.furnitureOn（家長暫停商店與佈置，預設開）、
      // 每件已擺家具補 flip/big 預設 false（左右翻面／大一點，舊佈置原樣不動）。
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任務、不動已擁有家具與位置。
      if (!m.profile || typeof m.profile !== 'object') m.profile = {};
      if (typeof m.profile.furnitureOn === 'undefined') m.profile.furnitureOn = true;
      if (m.pet && m.pet.furniture && Array.isArray(m.pet.furniture.placed)) {
        m.pet.furniture.placed.forEach((pl) => {
          if (pl && typeof pl === 'object') {
            if (typeof pl.flip === 'undefined') pl.flip = false;
            if (typeof pl.big === 'undefined') pl.big = false;
          }
        });
      }
    }
    if (ver < 29) {
      // v6.53 小屋 H3 房間的皮 — 只加 state.pet.room 一個欄位：壁紙／地板槽位（預設款免費擁有，
      // 房間不能沒有牆和地板）、已擁有清單、身高尺記號（舊存檔從空開始，買身高尺時依目前階段回填）。
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任務、不動已擁有家具與佈置。
      if (!m.pet.room || typeof m.pet.room !== 'object') m.pet.room = {};
      const room = m.pet.room;
      if (!Array.isArray(room.ownedWallpapers)) room.ownedWallpapers = [];
      if (!room.ownedWallpapers.includes('room-wall-01')) room.ownedWallpapers.push('room-wall-01');
      if (!Array.isArray(room.ownedFloors)) room.ownedFloors = [];
      if (!room.ownedFloors.includes('room-floor-01')) room.ownedFloors.push('room-floor-01');
      if (!room.wallpaper || !room.ownedWallpapers.includes(room.wallpaper)) room.wallpaper = 'room-wall-01';
      if (!room.floor || !room.ownedFloors.includes(room.floor)) room.floor = 'room-floor-01';
      if (!Array.isArray(room.heightMarks)) room.heightMarks = [];
    }
    if (ver < 30) {
      // v6.56 紙娃娃 P1 引擎 — 只加 state.pet.paperdoll 旗標（雙軌逐寵物切換，預設全關，
      // 家長打開才用新造型）。不動星幣、不動經驗、不動等級、不動 totalDone、不動任務、
      // 不動已擁有／已穿戴配件與微調成果（微調在新造型下轉義為圖層偏移，值原樣保留）。
      if (!m.pet.paperdoll || typeof m.pet.paperdoll !== 'object') m.pet.paperdoll = {};
      if (typeof m.pet.paperdoll.version !== 'number') m.pet.paperdoll.version = 1;
      if (!Array.isArray(m.pet.paperdoll.enabledPets)) m.pet.paperdoll.enabledPets = [];
    }
    if (ver < 24) {
      // v6.41：房間家具 — 只加一個家具欄位（買下來的＋擺出來的，舊存檔從空房間開始）：
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動已擁有的衣櫥與穿戴、不動任何任務。
      if (!m.pet.furniture || typeof m.pet.furniture !== 'object') m.pet.furniture = {};
      if (!Array.isArray(m.pet.furniture.owned)) m.pet.furniture.owned = [];
      if (!Array.isArray(m.pet.furniture.placed)) m.pet.furniture.placed = [];
    }
    if (ver < 31) {
      // v6.69 小屋寬房間（Shi 真機：手機直式左右沒空間拖、家具像被鎖住）— 房間畫布改 170% 舞台寬、
      // 左右滑著看；家具 x 從「舞台百分比」換成「寬畫布百分比」：舊位置等比縮進中央區
      // （x_new = (35 + x_old) / 1.7，舊 0→20.6、50→50、100→79.4），佈置相對位置不變、家具一件不少。
      // 不動星幣、不動經驗、不動等級、不動 totalDone、不動任務、不動已擁有家具與 y／flip／big。
      if (m.pet && m.pet.furniture && Array.isArray(m.pet.furniture.placed)) {
        m.pet.furniture.placed.forEach((pl) => {
          if (pl && typeof pl === 'object') {
            const oldX = Math.min(Math.max(Number.isFinite(Number(pl.x)) ? Number(pl.x) : 50, 0), 100);
            pl.x = Math.round(((35 + oldX) / 1.7) * 10) / 10;
          }
        });
      }
    }
    if (ver < 32) {
      // v6.72 QA core P1-3／P1-4 — 只加兩個欄位：shopPurchases（購買收據跟著存檔，
      // 重開 App 後任務反悔仍會收回期間買的東西，不再免費）與 kidQuestCoinsToday
      // （孩子自加任務每日星幣上限計數）。不動星幣／經驗／等級／totalDone／任務完成狀態。
      if (!Array.isArray(m.shopPurchases)) m.shopPurchases = [];
      if (!m.kidQuestCoinsToday || typeof m.kidQuestCoinsToday !== 'object') m.kidQuestCoinsToday = { date: null, coins: 0 };
    }
    sanitizeNumericFields(m); // v6.72 P2-7：載入／遷移一律消毒（coins null 不再變 NaN 同步出去）
    m.schemaVersion = CURRENT_SCHEMA_VERSION;
    return m;
  }

  // ---------- v6.31 P0-2 / P0-3：本機備份、未推送旗標、遠端衝突 ----------
  let lastLoadInfo = { source: 'empty', primaryCorrupt: false };
  let lastConflictRemoteTime = 0;

  function isDirty() {
    try { return localStorage.getItem(DIRTY_KEY) === '1'; } catch (e) { return false; }
  }
  function setDirty(v) {
    try { localStorage.setItem(DIRTY_KEY, v ? '1' : '0'); } catch (e) {}
  }
  // 本機字串看起來像不像一份能用的 FocusPet 存檔（JSON 能 parse、且有 pet 與 quests）
  function looksLikeStateString(rawStr) {
    try {
      const o = JSON.parse(rawStr);
      return !!(o && typeof o === 'object' && o.pet && typeof o.pet === 'object' && Array.isArray(o.quests));
    } catch (e) { return false; }
  }
  function tryLoadCandidate(rawStr) {
    try {
      if (!rawStr || !looksLikeStateString(rawStr)) return null;
      return migrateState(JSON.parse(rawStr));
    } catch (e) { return null; }
  }
  // 套用遠端之前，先把現在的本機 state 存一份備份（只留一份）
  // v6.72 P2-1：家長明確備份（套用遠端／匯入前）後，下一次存檔不要用鏡像輪替蓋掉這份退路
  let preserveBackupUntil = 0;
  function backupLocalState() {
    try {
      const prevRaw = localStorage.getItem(STORAGE_KEY);
      if (prevRaw && looksLikeStateString(prevRaw)) {
        const oldBak = localStorage.getItem(BAK_KEY);
        if (oldBak && oldBak !== prevRaw && looksLikeStateString(oldBak)) {
          try { localStorage.setItem(BAK_PREV_KEY, oldBak); } catch (e) {}
        }
        localStorage.setItem(BAK_KEY, prevRaw);
        preserveBackupUntil = Date.now() + 10000;
      }
    } catch (e) {}
  }

  // ---------- v6.66 同步分歧防護 ----------
  let lastSyncHandlers = null;
  function getSyncBase() { try { return Number(localStorage.getItem(SYNC_BASE_KEY)) || 0; } catch (e) { return 0; } }
  function setSyncBase(t) { try { localStorage.setItem(SYNC_BASE_KEY, String(Number(t) || 0)); } catch (e) {} }
  function getSyncInfo() {
    try { return JSON.parse(localStorage.getItem(SYNC_INFO_KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function recordSynced(at, deviceId) {
    try { localStorage.setItem(SYNC_INFO_KEY, JSON.stringify({ at: at || Date.now(), deviceId: deviceId || LOCAL_DEVICE_ID })); } catch (e) {}
  }
  function unionIds(a, b) {
    const out = [];
    [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach((id) => { if (id && !out.includes(id)) out.push(id); });
    return out;
  }
  // v6.71 QA core P1-1：安全合併逐欄位取「不吃虧」值（方法論第 9、24 條：守門／合併要看整個狀態，
  // 不能只看星幣＋衣櫥）。舊版以較新一份為底、只聯集星幣／物品，另一台的任務完成會消失、
  // 今日寶箱會重開（再領 +40）、已兌換願望會變回可兌換、家具擺放聯集超上限被靜默截斷。
  function finiteNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function maxFinite(a, b) { return Math.max(finiteNum(a), finiteNum(b)); }
  function laterDateStr(a, b) {
    const x = typeof a === 'string' && a ? a : null;
    const y = typeof b === 'string' && b ? b : null;
    if (!x) return y;
    if (!y) return x;
    return x >= y ? x : y; // YYYY-MM-DD 字串比較＝日期比較
  }
  function isKidAddedQuest(q) {
    return !!q && (q.isKidAdded === true || String(q.id || '').indexOf('q_kid_') === 0);
  }
  // 任務清單聯集：任一台 done 就 done（完成永遠不消失），只在一台出現的任務也保留；
  // stampBonusGiven 任一台給過就記給過（不重複蓋章 +2）；反悔快照是暫存，合併時清掉
  // （跨裝置反悔會還原到另一台的快照，方法論第 29 條）。
  function mergeQuestLists(baseList, otherList) {
    const out = [];
    const byId = {};
    const addAll = (list, isOther) => {
      (Array.isArray(list) ? list : []).forEach((q) => {
        if (!q || typeof q !== 'object' || !q.id) return;
        const cur = byId[q.id];
        if (!cur) {
          const copy = clone(q);
          delete copy._undoSnapshot;
          delete copy._undoUntil;
          byId[q.id] = copy;
          out.push(copy);
          return;
        }
        if (q.status === 'done' && cur.status !== 'done') {
          cur.status = 'done';
          cur.completedAt = finiteNum(q.completedAt) || cur.completedAt || null;
        } else if (q.status === 'done' && cur.status === 'done') {
          cur.completedAt = Math.max(finiteNum(cur.completedAt), finiteNum(q.completedAt)) || cur.completedAt || null;
        } else if (q.status === 'pending' && cur.status !== 'done') {
          cur.status = 'pending';
        }
        if (q.stampBonusGiven) cur.stampBonusGiven = true;
        void isOther;
      });
    };
    addAll(baseList, false);
    addAll(otherList, true);
    return out;
  }
  function countCountableDone(list) {
    return (Array.isArray(list) ? list : []).filter((q) => q && q.status === 'done' && !isKidAddedQuest(q)).length;
  }
  // 願望聯集：redeemed 是終態，任一台兌換過就永遠 redeemed（不能再兌換一次）；
  // approved 蓋過 pending_price（家長定過價不退回待定價）。
  function mergeWishlists(baseList, otherList) {
    const rank = { redeemed: 3, approved: 2, pending_price: 1 };
    const out = [];
    const byId = {};
    const addAll = (list) => {
      (Array.isArray(list) ? list : []).forEach((w) => {
        if (!w || typeof w !== 'object' || !w.id) return;
        const cur = byId[w.id];
        if (!cur) {
          const copy = clone(w);
          byId[w.id] = copy;
          out.push(copy);
          return;
        }
        if ((rank[w.status] || 0) > (rank[cur.status] || 0)) cur.status = w.status;
        // 價格：保留合法正數（任一台定過價就不要變回 0／缺失，免得兌換算出 NaN）
        if (!(Number.isFinite(Number(cur.cost)) && Number(cur.cost) > 0) &&
            Number.isFinite(Number(w.cost)) && Number(w.cost) > 0) cur.cost = Number(w.cost);
      });
    };
    addAll(baseList);
    addAll(otherList);
    return out;
  }
  const FURNITURE_FLOOR_CAP = 8; // 與 js/app.js FURNITURE_MAX_PLACED 同值（地上 8）
  const FURNITURE_WALL_CAP = 3; // 與 js/app.js WALL_MAX_PLACED 同值（牆上 3）
  function isWallFurnitureId(id) {
    const items = window.FocusPetItems;
    const cat = items && Array.isArray(items.FURNITURE_ITEMS) ? items.FURNITURE_ITEMS : null;
    if (cat) {
      const found = cat.find((f) => f.id === id);
      if (found) return !!found.wall;
    }
    // 目錄還沒載入（沙箱）時的已知牆飾 id（data/items.js furn-13～18、26 帶 wall:true）
    return ['furn-13', 'furn-14', 'furn-15', 'furn-16', 'furn-17', 'furn-18', 'furn-26'].includes(id);
  }
  // 安全合併：以較新的一份為底（畫面／排程跟著新的一台），但每一種「已賺到／已花掉／已完成」
  // 都取不吃虧值：星幣取多、完成聯集、寶箱已開保留、願望已兌換保留、擁有聯集、
  // 家具擺放聯集後超額的退回「已擁有未擺放」（不靜默消失，家長／孩子收起一件就能再擺）。
  function mergeSafeStates(local, remote) {
    const lt = Number(local && local.updatedAt) || 0;
    const rt = Number(remote && remote.updatedAt) || 0;
    const base = clone(rt >= lt ? remote : local);
    const other = rt >= lt ? local : remote;
    base.coins = maxFinite(local && local.coins, remote && remote.coins);
    // 任務完成聯集（quests＋bonusQuests 都算；只在一台的自訂任務也留著）
    base.quests = mergeQuestLists(base.quests, other && other.quests);
    base.bonusQuests = mergeQuestLists(base.bonusQuests, other && other.bonusQuests);
    // totalDone：先取較多，再補「兩台各自完成、聯集才看得到」的那幾件 —
    // 聯集完成數比任一台都多出來的件數，就是另一台獨自完成、還沒計進較多那台 totalDone 的件數。
    // 孩子自加任務本來就不計 totalDone（v6.24.1），這裡同樣不計。
    const unionDone = countCountableDone(base.quests) + countCountableDone(base.bonusQuests);
    const localDone = countCountableDone(local && local.quests) + countCountableDone(local && local.bonusQuests);
    const remoteDone = countCountableDone(remote && remote.quests) + countCountableDone(remote && remote.bonusQuests);
    const extraDone = Math.max(0, unionDone - Math.max(localDone, remoteDone));
    // 寶箱：任一台今天開過就記開過（取較晚日期），合併後不能再開一次領 +40
    base.dailyChestOpenedDate = laterDateStr(local && local.dailyChestOpenedDate, remote && remote.dailyChestOpenedDate);
    base.lastResetDate = laterDateStr(local && local.lastResetDate, remote && remote.lastResetDate);
    base.wishlist = mergeWishlists(base.wishlist, other && other.wishlist);
    base.focusMinutesTotal = maxFinite(local && local.focusMinutesTotal, remote && remote.focusMinutesTotal);
    // dailyLog：每一天取較多（doneCount／minutes 都不倒退）
    if (other && other.dailyLog && typeof other.dailyLog === 'object') {
      base.dailyLog = base.dailyLog && typeof base.dailyLog === 'object' ? base.dailyLog : {};
      Object.keys(other.dailyLog).forEach((day) => {
        const inc = other.dailyLog[day] || {};
        const cur = base.dailyLog[day] || { doneCount: 0, minutes: 0 };
        base.dailyLog[day] = {
          doneCount: maxFinite(cur.doneCount, inc.doneCount),
          minutes: maxFinite(cur.minutes, inc.minutes)
        };
      });
    }
    // weeklyLogs：聯集去重（家長每週總結不漏記），依時間排序、上限 300 筆與 app 一致
    if (Array.isArray(other && other.weeklyLogs) && other.weeklyLogs.length) {
      const seen = new Set();
      const mergedLogs = [];
      [...(Array.isArray(base.weeklyLogs) ? base.weeklyLogs : []), ...other.weeklyLogs].forEach((e) => {
        if (!e || typeof e !== 'object') return;
        const key = [e.ts || '', e.kind || '', e.taskId || '', e.d || ''].join('|');
        if (seen.has(key)) return;
        seen.add(key);
        mergedLogs.push(clone(e));
      });
      mergedLogs.sort((a, b) => finiteNum(a.ts) - finiteNum(b.ts));
      base.weeklyLogs = mergedLogs.slice(-300);
    }
    if (base.pet && other && other.pet) {
      base.pet.ownedItems = unionIds(base.pet.ownedItems, other.pet.ownedItems);
      base.pet.totalDone = maxFinite(base.pet.totalDone, other.pet.totalDone) + extraDone;
      base.pet.breatheTotal = maxFinite(base.pet.breatheTotal, other.pet.breatheTotal);
      if (other.pet.usedDates && typeof other.pet.usedDates === 'object') {
        base.pet.usedDates = base.pet.usedDates && typeof base.pet.usedDates === 'object' ? base.pet.usedDates : {};
        Object.keys(other.pet.usedDates).forEach((d) => { base.pet.usedDates[d] = true; });
      }
      // 穿戴：底的那台空著的槽位，用另一台穿著的補（且必須已擁有，聯集後一定擁有）— 不沒收穿搭
      if (other.pet.equipped && typeof other.pet.equipped === 'object') {
        if (!base.pet.equipped || typeof base.pet.equipped !== 'object') base.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: null };
        ['hat', 'eyewear', 'outfit', 'toy'].forEach((slot) => {
          if (!base.pet.equipped[slot] && other.pet.equipped[slot] && base.pet.ownedItems.includes(other.pet.equipped[slot])) {
            base.pet.equipped[slot] = other.pet.equipped[slot];
          }
        });
      }
      // 家具：擁有聯集；擺放聯集（底的佈置優先佔位）後守上限 8＋3，
      // 超額的只退回未擺放、擁有保留 — 之後 ensureFurnitureState 不會再靜默截斷掉任何一件。
      if (!base.pet.furniture || typeof base.pet.furniture !== 'object') base.pet.furniture = { owned: [], placed: [] };
      const otherFurn = other.pet.furniture && typeof other.pet.furniture === 'object' ? other.pet.furniture : {};
      base.pet.furniture.owned = unionIds(base.pet.furniture.owned, otherFurn.owned);
      const placedUnion = [];
      const placedSeen = new Set();
      [...(Array.isArray(base.pet.furniture.placed) ? base.pet.furniture.placed : []),
       ...(Array.isArray(otherFurn.placed) ? otherFurn.placed : [])].forEach((pl) => {
        if (!pl || !pl.id || placedSeen.has(pl.id)) return;
        placedSeen.add(pl.id);
        placedUnion.push(clone(pl));
        if (!base.pet.furniture.owned.includes(pl.id)) base.pet.furniture.owned.push(pl.id);
      });
      let floorN = 0, wallN = 0;
      base.pet.furniture.placed = placedUnion.filter((pl) => {
        if (isWallFurnitureId(pl.id)) { wallN++; return wallN <= FURNITURE_WALL_CAP; }
        floorN++; return floorN <= FURNITURE_FLOOR_CAP;
      });
      // v6.66：紙娃娃開關在 state 裡跟著同步；分歧合併時任一台開著就保持開（分歧存檔曾讓手機變回舊圓框圖）
      const pdOn = [base, other].some((s) => s.pet && s.pet.paperdoll && Array.isArray(s.pet.paperdoll.enabledPets) && s.pet.paperdoll.enabledPets.length > 0);
      if (pdOn) {
        if (!base.pet.paperdoll || typeof base.pet.paperdoll !== 'object') base.pet.paperdoll = { version: 1, enabledPets: [] };
        base.pet.paperdoll.enabledPets = unionIds(base.pet.paperdoll.enabledPets, other.pet.paperdoll && other.pet.paperdoll.enabledPets);
        if (!base.pet.paperdoll.enabledPets.length) base.pet.paperdoll.enabledPets = ['sprout'];
      }
      if (base.pet.room && other.pet.room) {
        base.pet.room.ownedWallpapers = unionIds(base.pet.room.ownedWallpapers, other.pet.room.ownedWallpapers);
        base.pet.room.ownedFloors = unionIds(base.pet.room.ownedFloors, other.pet.room.ownedFloors);
        // 身高尺記號聯集（同階段只留一筆，永久保留不倒退）
        const marks = Array.isArray(base.pet.room.heightMarks) ? base.pet.room.heightMarks : [];
        (Array.isArray(other.pet.room.heightMarks) ? other.pet.room.heightMarks : []).forEach((mk) => {
          if (mk && !marks.some((m) => m && m.stage === mk.stage)) marks.push(clone(mk));
        });
        marks.sort((a, b) => finiteNum(a && a.stage) - finiteNum(b && b.stage));
        base.pet.room.heightMarks = marks;
      }
    }
    base.unlockedScenes = unionIds(base.unlockedScenes, other && other.unlockedScenes);
    if (other && other.dexSeen && typeof other.dexSeen === 'object') {
      base.dexSeen = base.dexSeen && typeof base.dexSeen === 'object' ? base.dexSeen : {};
      Object.keys(other.dexSeen).forEach((k) => {
        const inc = other.dexSeen[k];
        const cur = base.dexSeen[k];
        if (!cur || typeof cur !== 'object') { base.dexSeen[k] = clone(inc); return; }
        cur.stage = Math.max(finiteNum(cur.stage, 1), finiteNum(inc && inc.stage, 1));
        cur.dates = cur.dates && typeof cur.dates === 'object' ? cur.dates : {};
        if (inc && inc.dates && typeof inc.dates === 'object') {
          Object.keys(inc.dates).forEach((stg) => { if (!cur.dates[stg]) cur.dates[stg] = inc.dates[stg]; });
        }
      });
    }
    // petStats：每隻取較高等級、同等級取較高 xp（舊版同等級不比 xp，低 xp 會蓋掉高 xp）；
    // 兩台現在這隻的即時 xp／等級也先折進對照表，換寵物時不倒退。
    const foldCurrentPet = (stats, st) => {
      if (!st || !st.pet || !st.pet.typeId) return;
      const cur = stats[st.pet.typeId] || {};
      const level = Math.max(finiteNum(cur.level, 1), finiteNum(st.pet.level, 1));
      const xp = finiteNum(st.pet.level, 1) > finiteNum(cur.level, 1)
        ? finiteNum(st.pet.xp)
        : Math.max(finiteNum(cur.xp), finiteNum(st.pet.xp));
      stats[st.pet.typeId] = { ...cur, level, xp, name: cur.name || st.pet.name };
    };
    base.petStats = base.petStats && typeof base.petStats === 'object' ? base.petStats : {};
    foldCurrentPet(base.petStats, base);
    if (other && other.petStats && typeof other.petStats === 'object') {
      Object.keys(other.petStats).forEach((k) => {
        const cur = base.petStats[k]; const inc = other.petStats[k];
        if (!cur) { base.petStats[k] = clone(inc); return; }
        const curLv = finiteNum(cur.level, 1), incLv = finiteNum(inc && inc.level, 1);
        if (incLv > curLv || (incLv === curLv && finiteNum(inc && inc.xp) > finiteNum(cur.xp))) {
          base.petStats[k] = { ...clone(inc), name: (inc && inc.name) || cur.name };
        }
      });
    }
    foldCurrentPet(base.petStats, other);
    // v6.72：購買收據聯集（任一台 120 秒內買的，合併後仍可整筆退回；過期由消毒清掉）
    {
      const seenR = new Set();
      const receipts = [];
      [...(Array.isArray(base.shopPurchases) ? base.shopPurchases : []),
       ...(Array.isArray(other && other.shopPurchases) ? other.shopPurchases : [])].forEach((r) => {
        if (!r || typeof r !== 'object') return;
        const key = [r.at || '', r.kind || '', r.id || ''].join('|');
        if (seenR.has(key)) return;
        seenR.add(key);
        receipts.push(clone(r));
      });
      receipts.sort((a, b) => finiteNum(b.at) - finiteNum(a.at));
      base.shopPurchases = receipts.slice(0, 20);
    }
    // v6.72：孩子自加任務今日已領 — 同一天取較多（上限不能因合併重領），不同天取較晚那天
    {
      const a = base.kidQuestCoinsToday && typeof base.kidQuestCoinsToday === 'object' ? base.kidQuestCoinsToday : { date: null, coins: 0 };
      const b = other && other.kidQuestCoinsToday && typeof other.kidQuestCoinsToday === 'object' ? other.kidQuestCoinsToday : { date: null, coins: 0 };
      if (a.date && b.date && a.date === b.date) base.kidQuestCoinsToday = { date: a.date, coins: maxFinite(a.coins, b.coins) };
      else if (b.date && (!a.date || b.date > a.date)) base.kidQuestCoinsToday = { date: b.date, coins: finiteNum(b.coins) };
      else base.kidQuestCoinsToday = { date: a.date || null, coins: finiteNum(a.coins) };
    }
    // 現在這隻若另一台練得比較高，即時等級／xp 跟著不倒退
    if (base.pet && base.pet.typeId && base.petStats[base.pet.typeId]) {
      const best = base.petStats[base.pet.typeId];
      if (finiteNum(best.level, 1) > finiteNum(base.pet.level, 1) ||
          (finiteNum(best.level, 1) === finiteNum(base.pet.level, 1) && finiteNum(best.xp) > finiteNum(base.pet.xp))) {
        base.pet.level = finiteNum(best.level, 1);
        base.pet.xp = finiteNum(best.xp);
      }
    }
    sanitizeNumericFields(base); // v6.72 P2-7：合併結果也消毒，壞數字不從合併路徑同步出去
    return base;
  }
  // v6.71 QA core P1-6：匯入備份形狀驗證 — 合法 JSON 但不是 FocusPet 存檔（選錯檔案）
  // 絕對不能進 migrateState（它會回全新預設檔，進度被洗掉還同步出去）。
  // 只驗「是不是一份 FocusPet 存檔」：pet＋quests＋schemaVersion 合理範圍＋關鍵數字有限。
  function validateBackupState(parsed) {
    const bad = (reason) => ({ ok: false, reason });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return bad('not-an-object');
    if (!parsed.pet || typeof parsed.pet !== 'object' || Array.isArray(parsed.pet)) return bad('missing-pet');
    if (typeof parsed.pet.typeId !== 'string' || !parsed.pet.typeId) return bad('missing-pet-type');
    if (!Array.isArray(parsed.quests)) return bad('missing-quests');
    if (!parsed.quests.every((q) => q && typeof q === 'object' && typeof q.id === 'string' && q.id)) return bad('bad-quests');
    const ver = Number(parsed.schemaVersion);
    if (!Number.isInteger(ver) || ver < 1 || ver > CURRENT_SCHEMA_VERSION) return bad('bad-schema-version');
    if (typeof parsed.coins !== 'number' || !Number.isFinite(parsed.coins) || parsed.coins < 0) return bad('bad-coins');
    if (typeof parsed.pet.level !== 'undefined' && (typeof parsed.pet.level !== 'number' || !Number.isFinite(parsed.pet.level))) return bad('bad-pet-level');
    if (typeof parsed.pet.xp !== 'undefined' && (typeof parsed.pet.xp !== 'number' || !Number.isFinite(parsed.pet.xp))) return bad('bad-pet-xp');
    if (typeof parsed.pet.totalDone !== 'undefined' && (typeof parsed.pet.totalDone !== 'number' || !Number.isFinite(parsed.pet.totalDone))) return bad('bad-total-done');
    const pets = window.FocusPetPets;
    if (pets && Array.isArray(pets.PET_CATALOG) && !pets.PET_CATALOG.some((spec) => spec.id === parsed.pet.typeId)) return bad('unknown-pet-type');
    if (typeof parsed.bonusQuests !== 'undefined' && (!Array.isArray(parsed.bonusQuests) ||
        !parsed.bonusQuests.every((q) => q && typeof q === 'object' && typeof q.id === 'string' && q.id))) return bad('bad-bonus-quests');
    if (typeof parsed.wishlist !== 'undefined' && (!Array.isArray(parsed.wishlist) ||
        !parsed.wishlist.every((w) => w && typeof w === 'object' && typeof w.id === 'string' && w.id))) return bad('bad-wishlist');
    if (typeof parsed.profile !== 'undefined' && (!parsed.profile || typeof parsed.profile !== 'object' || Array.isArray(parsed.profile))) return bad('bad-profile');
    return { ok: true };
  }
  function ownedWouldBeLost(local, remote) {
    const r = new Set((remote && remote.pet && remote.pet.ownedItems) || []);
    return ((local && local.pet && local.pet.ownedItems) || []).some((id) => !r.has(id));
  }
  // 判斷遠端能不能自動套用：apply＝可套用（含安全合併後）、conflict＝要家長選、ignore＝遠端沒比較新。
  function assessRemote(local, remote, dirty, baseTime) {
    const lt = Number(local && local.updatedAt) || 0;
    const rt = Number(remote && remote.updatedAt) || 0;
    const base = Number(baseTime) || 0;
    if (!remote || rt <= 0) return { action: 'ignore', reason: 'no-remote-time' };
    const remoteIsDescendant = base > 0 && rt > base; // 遠端在上次同步之後又被推過
    const localDiverged = !!dirty; // 這台有還沒上傳的編輯
    if (localDiverged && (remoteIsDescendant || rt > lt || (base === 0 && rt !== lt))) {
      return { action: 'conflict', reason: 'both-changed' };
    }
    if (rt <= lt && !remoteIsDescendant) return { action: 'ignore', reason: 'remote-not-newer' };
    // 沒分歧但套用會讓星幣變少、且無法證明遠端是上次同步的後代（例如買東西）→ 不靜默扣幣，問家長
    const coinDrop = (Number(remote.coins) || 0) < (Number(local && local.coins) || 0);
    if (coinDrop && !(base > 0 && rt > base && !localDiverged)) {
      return { action: 'conflict', reason: 'coin-drop' };
    }
    if (ownedWouldBeLost(local, remote)) return { action: 'apply', reason: 'merge-owned', merged: mergeSafeStates(local, remote) };
    return { action: 'apply', reason: 'remote-newer' };
  }

  function notifyRemoteConflict(remote, remoteTime, onRemoteConflict, showToast) {
    if (remoteTime && remoteTime === lastConflictRemoteTime) return; // 同一個遠端版本只問一次
    lastConflictRemoteTime = remoteTime || 0;
    if (onRemoteConflict) {
      try { onRemoteConflict(remote); return; } catch (e) {}
    }
    if (showToast) showToast('☁️ 另一台裝置有新進度，這台還有還沒上傳的進度 — 先到家長模式按「立即手動同步」上傳這台，再連線一次。', 'info');
  }

  function loadLocalState() {
    // v6.31 P0-3：本機讀不到時不要靜默回新檔案 — 先試 .bak 備份、再試舊版 key，最後才回預設值；
    // 每一次的來源都記在 lastLoadInfo，開機時由 App 告訴家長（見 js/app.js 開機段）。
    // v6.72 P2-1：.bak 是最新一份的鏡像，.bak.prev 是再往前一份 — 主檔損毀先還原最新鏡像
    // （最近一筆完成／購買不消失），鏡像也壞才退到上一份（文案要老實說可能少最後一步）。
    lastLoadInfo = { source: 'empty', primaryCorrupt: false, sanitizedFields: [] };
    try {
      const rawStr = localStorage.getItem(STORAGE_KEY);
      if (rawStr) {
        const primary = tryLoadCandidate(rawStr);
        if (primary) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(primary)); } catch (e) {}
          lastLoadInfo = { source: 'primary', primaryCorrupt: false, sanitizedFields: [...lastSanitizeFields] };
          return primary;
        }
        // 主 key 存在但讀不出來（損毀／形狀不對）— 原始字串留著供事後檢查，再試備份
        lastLoadInfo.primaryCorrupt = true;
        try { localStorage.setItem(CORRUPT_KEY, rawStr); } catch (e) {}
      }
      const bak = tryLoadCandidate(localStorage.getItem(BAK_KEY));
      if (bak) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(bak)); } catch (e) {}
        lastLoadInfo.source = 'backup';
        lastLoadInfo.sanitizedFields = [...lastSanitizeFields];
        return bak;
      }
      const bakPrev = tryLoadCandidate(localStorage.getItem(BAK_PREV_KEY));
      if (bakPrev) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(bakPrev)); } catch (e) {}
        lastLoadInfo.source = 'backup-prev';
        lastLoadInfo.sanitizedFields = [...lastSanitizeFields];
        return bakPrev;
      }
      for (const oldKey of LEGACY_KEYS) {
        const legacy = tryLoadCandidate(localStorage.getItem(oldKey));
        if (legacy) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy)); } catch (e) {}
          lastLoadInfo.source = 'legacy';
          lastLoadInfo.sanitizedFields = [...lastSanitizeFields];
          return legacy;
        }
      }
    } catch (e) { console.warn('loadLocalState failed:', e); }
    lastLoadInfo.source = 'default';
    return getDefaultState();
  }

  // v6.72 QA core P2-1：存檔失敗不能靜默（方法論第 31 條）— 空間滿時先清非關鍵快取再重試，
  // 還不行就透過 handler 告訴家長（節流，避免每次 commit 都跳）。回傳是否存成功。
  let saveErrorHandler = null;
  let lastSaveError = null;
  let lastSaveWarnAt = 0;
  function warnSaveError(kind, err) {
    lastSaveError = { kind, at: Date.now(), message: String((err && err.message) || err || '') };
    console.warn('saveLocalState ' + kind + ':', err);
    if (saveErrorHandler && Date.now() - lastSaveWarnAt > 60000) {
      lastSaveWarnAt = Date.now();
      try { saveErrorHandler(kind, lastSaveError); } catch (e) {}
    }
  }

  // v6.31 P0-2：每次「本機編輯」都要蓋 updatedAt（以前只在推送時蓋，離線玩一天的 updatedAt 還是舊的，
  // 另一台一推就整份蓋掉）；stampDevice=true＝本機家庭編輯（commitState 專用）：蓋章＋標記「還沒上傳」。
  // stampDevice=false＝家務存檔（公開池、提示旗標、開機記錄、套用遠端）：不蓋章、不動未推送旗標。
  // v6.72 P2-1：主檔寫成功後，.bak 鏡像同一份最新狀態、舊鏡像退到 .bak.prev（主檔損毀不丟最近一筆）；
  // 家長明確備份過（套用遠端／匯入前）就保留那份退路，不被這次鏡像蓋掉。
  function saveLocalState(stateObj, stampDevice, options) {
    try {
      stateObj.schemaVersion = CURRENT_SCHEMA_VERSION;
      sanitizeNumericFields(stateObj); // v6.72 P2-7：壞數字不進本機存檔、更不進雲端
      if (stampDevice) {
        stateObj.updatedAt = Date.now();
        stateObj.lastDeviceId = LOCAL_DEVICE_ID;
        setDirty(true);
      } else if (!(options && options.fromRemote)) {
        // v6.66：每一次本機編輯都蓋 updatedAt（不只推送時）— 家務存檔也算這台改過，
        // 時間戳才誠實；dirty 只由真正的家庭編輯（stampDevice）標記。
        stateObj.updatedAt = Date.now();
        stateObj.lastDeviceId = LOCAL_DEVICE_ID;
      }
      if (options && options.fromRemote) setDirty(false); // 剛套用遠端，本機＝遠端，沒有未推送的編輯
      const serialized = JSON.stringify(stateObj);
      try {
        localStorage.setItem(STORAGE_KEY, serialized);
      } catch (e1) {
        // 空間滿：先清非關鍵資料（天氣快取、最舊的 .bak.prev）再重試；家長錄音不刪（那是家長的心意）
        try { localStorage.removeItem('fp_weather_cache'); } catch (e) {}
        try { localStorage.removeItem(BAK_PREV_KEY); } catch (e) {}
        try {
          localStorage.setItem(STORAGE_KEY, serialized);
        } catch (e2) {
          // 再不行：犧牲 .bak 鏡像也要把主檔寫下去（主檔是真相，鏡像只是退路）
          try { localStorage.removeItem(BAK_KEY); } catch (e) {}
          try {
            localStorage.setItem(STORAGE_KEY, serialized);
          } catch (e3) {
            warnSaveError('primary', e3);
            return false;
          }
        }
      }
      // 鏡像備份：失敗不擋主檔，但要讓家長知道備份沒跟上
      if (Date.now() <= preserveBackupUntil) {
        preserveBackupUntil = 0; // 明確備份的退路保留完畢，之後照常鏡像
      } else {
        try {
          const oldBak = localStorage.getItem(BAK_KEY);
          if (oldBak && oldBak !== serialized && looksLikeStateString(oldBak)) {
            try { localStorage.setItem(BAK_PREV_KEY, oldBak); } catch (e) {}
          }
          localStorage.setItem(BAK_KEY, serialized);
        } catch (e) {
          warnSaveError('backup', e);
        }
      }
      lastSaveError = null;
      return true;
    } catch (e) {
      warnSaveError('primary', e);
      return false;
    }
  }

  function detachListener() {
    if (cloudUnsubscribe) {
      try { cloudUnsubscribe(); } catch (e) {}
      cloudUnsubscribe = null;
    }
    lastConflictRemoteTime = 0; // v6.31 P0-2：換連線就重新問一次，不要沿用上一個連線的紀錄
  }

  return {
    APP_VERSION,
    CURRENT_SCHEMA_VERSION,
    LOCAL_DEVICE_ID,
    getDefaultState,
    migrateState,
    loadLocalState,
    saveLocalState,
    backupLocalState, // v6.31 P0-2：套用遠端前，先把本機 state 明確備份一份（.bak 輪替是同一機制的第二道防線）
    hasUnpushedChanges: () => isDirty(), // v6.31 P0-2：本機有沒有還沒上傳的編輯
    getSyncInfo, // v6.66：上次成功同步時間＋裝置（家長看得到）
    mergeSafeStates, // v6.66：安全合併（星幣取多、物品聯集）；v6.71 逐欄位不吃虧（完成／寶箱／願望／家具上限）
    validateBackupState, // v6.71 QA core P1-6：匯入備份形狀驗證（選錯 JSON 不洗進度）
    sanitizeNumericFields, // v6.72 QA core P2-7：數字欄位消毒（載入／合併／存檔／推送前）
    getLastSanitizeInfo: () => [...lastSanitizeFields], // v6.72：剛才消毒改了哪些欄位（告訴家長）
    setSaveErrorHandler: (fn) => { saveErrorHandler = typeof fn === 'function' ? fn : null; }, // v6.72 P2-1：存不下來要說
    getLastSaveError: () => lastSaveError,
    assessRemote, // v6.66：遠端可否自動套用（測試與診斷用）
    getLastLoadInfo: () => ({ ...lastLoadInfo }), // v6.31 P0-3：這次開機的本機紀錄從哪裡來（primary / backup / legacy / default）
    getFamilyCode: () => familyCode,
    getStatus: () => cloudSyncStatus,

    schedulePush(getStateFn, onStatusChange) {
      if (!familyCode) return;
      if (cloudSyncPushTimer) clearTimeout(cloudSyncPushTimer);
      cloudSyncPushTimer = setTimeout(() => {
        this.pushNow(getStateFn, onStatusChange, false);
      }, 350);
    },

    async pushNow(getStateFn, onStatusChange, showToastFn, options) {
      if (!familyCode) return;
      const firestore = initFirebaseDb();
      if (!firestore) {
        cloudSyncStatus = 'error';
        if (onStatusChange) onStatusChange();
        return;
      }
      try {
        const st = getStateFn();
        // v6.66：推送前先讀遠端 — 遠端已被另一台改過（不是這台上次同步的基準）時，
        // 絕不盲推整份覆蓋（平板 181 被手機 35 蓋掉就是這樣）；停下來讓家長選。
        // v6.71 QA core P0-1：守門不再看星幣多寡／衣櫥物品 — 舊條件下本機星幣較多時，
        // 另一台的任務完成／家具／願望券／寶箱紀錄仍被整份蓋掉。現在只要遠端不是
        // 同步基準本身（rt !== base，含無基準、無時間戳），一律走衝突流程讓家長選，
        // 與 assessRemote 的分歧判斷一致；只有家長明選（force）才整份覆蓋。
        if (!(options && options.force)) {
          let cur;
          try {
            cur = await firestore.collection('families').doc(familyCode).get();
          } catch (e) {
            // 讀不到遠端就無法證明推送安全 — 不盲推（本機進度留著、dirty 不清，下次連線再試）
            cloudSyncStatus = 'error';
            if (onStatusChange) onStatusChange();
            if (showToastFn) showToastFn('☁️ 還沒辦法確認另一台的進度，先不上傳，本機進度安全無虞。', 'error');
            return;
          }
          if (cur.exists) {
            const remote = cur.data();
            const rt = Number(remote && remote.updatedAt) || 0;
            const base = getSyncBase();
            if (rt !== base) {
              cloudSyncStatus = 'error';
              if (onStatusChange) onStatusChange();
              const h = lastSyncHandlers || {};
              // 家長手動按推送／連線時要再問一次（自動推送維持同版本只問一次，不打擾孩子）
              if (options && options.manual) lastConflictRemoteTime = 0;
              notifyRemoteConflict(remote, rt, h.onRemoteConflict, showToastFn || h.showToast);
              return;
            }
          }
        }
        const payload = clone(st);
        sanitizeNumericFields(payload); // v6.72 P2-7：推送前最後消毒，NaN 不進雲端
        payload.updatedAt = Date.now();
        payload.lastDeviceId = LOCAL_DEVICE_ID;
        st.updatedAt = payload.updatedAt;
        await firestore.collection('families').doc(familyCode).set(payload);
        setDirty(false); // v6.31 P0-2：推上去了，本機沒有未推送的編輯了
        setSyncBase(payload.updatedAt); // v6.66：記住同步基準，之後才能分辨分歧
        recordSynced(payload.updatedAt, LOCAL_DEVICE_ID);
        cloudSyncStatus = 'synced';
        if (onStatusChange) onStatusChange();
        if (showToastFn) showToastFn(`⬆️ 已將最新進度上傳至家庭空間 ${familyCode}！`, 'success');
      } catch (err) {
        console.warn('Cloud push error:', err);
        cloudSyncStatus = 'error';
        if (onStatusChange) onStatusChange();
        if (showToastFn) showToastFn('雲端上傳失敗，請確認網路或規則設定（本機資料安全無虞）', 'error');
      }
    },

    async connect(rawCode, { getState, applyRemoteState, onStatusChange, showToast, userInitiated, onRemoteConflict }) {
      const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (code.length < 4) {
        if (userInitiated && showToast) showToast('請輸入至少 4 碼英文或數字的配對碼喔！', 'warn');
        return;
      }
      const firestore = initFirebaseDb();
      if (!firestore) {
        cloudSyncStatus = 'error';
        if (onStatusChange) onStatusChange();
        if (userInitiated && showToast) showToast('無法載入雲端元件，請確認網路連線後再試', 'error');
        return;
      }

      detachListener();
      lastSyncHandlers = { getState, applyRemoteState, onStatusChange, showToast, onRemoteConflict }; // v6.66：推送守門也要能叫家長選
      familyCode = code;
      try { localStorage.setItem(FAMILY_CODE_KEY, familyCode); } catch (e) {}
      cloudSyncStatus = 'connecting';
      if (onStatusChange) onStatusChange();

      const docRef = firestore.collection('families').doc(familyCode);
      try {
        const snap = await docRef.get();
        const localSt = getState();
        if (snap.exists) {
          const remote = snap.data();
          const remoteTime = Number(remote && remote.updatedAt) || 0;
          const localTime = Number(localSt.updatedAt) || 0;
          const verdict = (remote && remote.pet && Array.isArray(remote.quests))
            ? assessRemote(localSt, remote, isDirty(), getSyncBase()) : { action: 'ignore' };
          if (verdict.action === 'conflict') {
            // v6.66：兩台都改過／套用會靜默扣星幣 — 不自動套用，讓家長看著兩邊數字選
            notifyRemoteConflict(remote, remoteTime, onRemoteConflict, showToast);
          } else if (verdict.action === 'apply') {
            backupLocalState(); // v6.66：套用遠端前一定先備份本機（.bak）
            applyRemoteState(migrateState(verdict.merged || remote), false);
            setSyncBase(remoteTime); recordSynced(remoteTime, remote.lastDeviceId);
            if (userInitiated && showToast) showToast(`☁️ 已連線 ${familyCode} 並同步最新家庭紀錄！`, 'success');
          } else {
            await this.pushNow(getState, onStatusChange, null, { manual: !!userInitiated });
            if (userInitiated && showToast && cloudSyncStatus !== 'error') showToast(`☁️ 已連線並同步至家庭空間 ${familyCode}！`, 'success');
          }
        } else {
          await this.pushNow(getState, onStatusChange, null);
          if (userInitiated && showToast) showToast(`✨ 已建立全新家庭雲端空間「${familyCode}」！`, 'success');
        }

        if (cloudSyncStatus !== 'error') cloudSyncStatus = 'synced'; // v6.71：推送被守門擋下時不要假裝已同步
        if (onStatusChange) onStatusChange();

        cloudUnsubscribe = docRef.onSnapshot((docSnap) => {
          if (!docSnap.exists) return;
          const remote = docSnap.data();
          if (!remote || !remote.pet || !Array.isArray(remote.quests)) return;
          if (remote.lastDeviceId === LOCAL_DEVICE_ID) return;
          const remoteTime = Number(remote.updatedAt) || 0;
          const curLocalTime = Number(getState().updatedAt) || 0;
          const verdict = assessRemote(getState(), remote, isDirty(), getSyncBase());
          if (verdict.action === 'conflict') {
            notifyRemoteConflict(remote, remoteTime, onRemoteConflict, showToast);
          } else if (verdict.action === 'apply') {
            backupLocalState();
            applyRemoteState(migrateState(verdict.merged || remote), true);
            setSyncBase(remoteTime); recordSynced(remoteTime, remote.lastDeviceId);
            if (onStatusChange) onStatusChange();
          }
        }, (err) => {
          console.warn('Snapshot error:', err);
          cloudSyncStatus = 'error';
          if (onStatusChange) onStatusChange();
        });
      } catch (err) {
        console.warn('Connect cloud failed:', err);
        cloudSyncStatus = 'error';
        if (onStatusChange) onStatusChange();
        if (userInitiated && showToast) showToast('連線失敗，請確認網路與 Firestore 規則已發佈', 'error');
      }
    },

    disconnect(onStatusChange, showToast) {
      detachListener();
      familyCode = '';
      cloudSyncStatus = 'local';
      try { localStorage.removeItem(FAMILY_CODE_KEY); } catch (e) {}
      if (onStatusChange) onStatusChange();
      if (showToast) showToast('已中斷雲端同步，目前恢復為還沒連線', 'info');
    },

    // ---------- 公開許願池（不用家庭碼） ----------
    getPublicStatus: () => publicStatus,
    hasLikedPublic: hasLiked,

    // 訂閱公開池：不用家庭碼，所有裝置都看到同一份清單。
    // onIdeas(ideas, isRealtime) 會在初次載入與每次變動時被呼叫。
    subscribePublicIdeas(onIdeas, onStatusChange) {
      const firestore = initFirebaseDb();
      if (!firestore) {
        publicStatus = 'error';
        if (onStatusChange) onStatusChange();
        return;
      }
      if (publicUnsubscribe) return; // 已訂閱中
      publicStatus = 'connecting';
      if (onStatusChange) onStatusChange();
      try {
        const col = firestore.collection(PUBLIC_COLLECTION);
        let query = col;
        try { query = col.orderBy('createdAt', 'desc').limit(100); } catch (e) {}
        publicUnsubscribe = query.onSnapshot((snap) => {
          const ideas = [];
          snap.forEach((doc) => {
            const d = doc.data() || {};
            if (!d.title) return;
            ideas.push({
              id: doc.id,
              category: ['pet', 'toy', 'outfit'].includes(d.category) ? d.category : 'pet',
              icon: d.icon || '🦄',
              title: String(d.title).slice(0, 80),
              done: !!d.done,
              likes: Number(d.likes) || 0,
              createdAt: Number(d.createdAt) || 0,
              liked: hasLiked(doc.id)
            });
          });
          // 依建立時間新到舊排序（避免 orderBy 在舊規則下失敗時順序亂掉）
          ideas.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          publicStatus = 'synced';
          if (onStatusChange) onStatusChange();
          if (onIdeas) onIdeas(ideas, true);
        }, (err) => {
          console.warn('Public pool snapshot error:', err);
          publicStatus = 'error';
          if (onStatusChange) onStatusChange();
        });
      } catch (err) {
        console.warn('Subscribe public pool failed:', err);
        publicStatus = 'error';
        if (onStatusChange) onStatusChange();
      }
    },

    // 把一個點子寫進公開池。只寫公開欄位，不寫名字、家庭碼。
    async addPublicIdea(idea) {
      const firestore = initFirebaseDb();
      if (!firestore) throw new Error('firebase unavailable');
      const clean = {
        id: String(idea.id || ('idea_' + Date.now())),
        title: String(idea.title || '').trim().slice(0, 80),
        category: ['pet', 'toy', 'outfit'].includes(idea.category) ? idea.category : 'pet',
        icon: String(idea.icon || '🦄').slice(0, 4),
        createdAt: Number(idea.createdAt) || Date.now(),
        likes: 0,
        done: false,
        deviceId: LOCAL_DEVICE_ID
      };
      if (!clean.title) throw new Error('empty title');
      await firestore.collection(PUBLIC_COLLECTION).doc(clean.id).set(clean);
      return clean;
    },

    // 幫公開點子按讚 / 收回讚（每台裝置對同一點子只能讚一次，用本機記錄）。
    async togglePublicLike(id) {
      const firestore = initFirebaseDb();
      if (!firestore) throw new Error('firebase unavailable');
      const ref = firestore.collection(PUBLIC_COLLECTION).doc(id);
      const liked = hasLiked(id);
      const delta = liked ? -1 : 1;
      await firestore.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error('idea not found');
        const cur = Number((snap.data() || {}).likes) || 0;
        tx.update(ref, { likes: Math.max(0, cur + delta) });
      });
      if (liked) unmarkLiked(id); else markLiked(id);
      return !liked;
    },

    async setPublicIdeaDone(id, done) {
      const firestore = initFirebaseDb();
      if (!firestore) throw new Error('firebase unavailable');
      await firestore.collection(PUBLIC_COLLECTION).doc(id).update({ done: !!done });
    },

    async deletePublicIdea(id) {
      const firestore = initFirebaseDb();
      if (!firestore) throw new Error('firebase unavailable');
      await firestore.collection(PUBLIC_COLLECTION).doc(id).delete();
      unmarkLiked(id);
    }
  };
})();
