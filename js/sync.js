/* 星寵專注冒險 v5.0 — Firebase 雲端即時同步與版本資料遷移模組 */
window.FocusPetSync = (function () {
  const APP_VERSION = 'v5.0';
  const CURRENT_SCHEMA_VERSION = 5;
  const STORAGE_KEY = 'focuspet_adhd_user_data'; // 固定永久 Key，確保跨版本無縫保留紀錄
  const FAMILY_CODE_KEY = 'focuspet_family_sync_code';
  const DEVICE_ID_KEY = 'focuspet_device_uid';
  const LEGACY_KEYS = ['focuspet_adhd_state_v2', 'focuspet_adhd_state_v1'];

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
  let cloudSyncStatus = 'local'; // 'local' | 'connecting' | 'synced' | 'error'
  let cloudSyncPushTimer = null;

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

  function getDefaultState() {
    const items = window.FocusPetItems;
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      profile: { childName: '小冒險家', avatar: '🧑‍🚀', helperName: '媽媽' },
      coins: 60,
      soundOn: true,
      focusMinutesTotal: 0,
      dailyLog: {},
      dailyChestOpenedDate: null,
      pet: {
        typeId: 'sprout',
        name: '芽芽精靈',
        level: 1,
        xp: 20,
        hunger: 75,
        happiness: 80,
        ownedItems: [],
        equipped: { hat: null, eyewear: null, outfit: null, toy: null }
      },
      quests: clone(items.DEFAULT_QUESTS),
      bonusQuests: clone(items.DEFAULT_BONUS_QUESTS),
      wishlist: clone(items.DEFAULT_WISHES),
      gameIdeas: []
    };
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
    m.schemaVersion = CURRENT_SCHEMA_VERSION;
    return m;
  }

  function loadLocalState() {
    try {
      let rawStr = localStorage.getItem(STORAGE_KEY);
      if (!rawStr) {
        for (const oldKey of LEGACY_KEYS) {
          const oldVal = localStorage.getItem(oldKey);
          if (oldVal) { rawStr = oldVal; break; }
        }
      }
      if (rawStr) {
        const migrated = migrateState(JSON.parse(rawStr));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch (e) {}
    return getDefaultState();
  }

  function saveLocalState(stateObj, stampDevice) {
    try {
      stateObj.schemaVersion = CURRENT_SCHEMA_VERSION;
      if (stampDevice) {
        stateObj.updatedAt = Date.now();
        stateObj.lastDeviceId = LOCAL_DEVICE_ID;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateObj));
    } catch (e) {}
  }

  function detachListener() {
    if (cloudUnsubscribe) {
      try { cloudUnsubscribe(); } catch (e) {}
      cloudUnsubscribe = null;
    }
  }

  return {
    APP_VERSION,
    CURRENT_SCHEMA_VERSION,
    LOCAL_DEVICE_ID,
    getDefaultState,
    migrateState,
    loadLocalState,
    saveLocalState,
    getFamilyCode: () => familyCode,
    getStatus: () => cloudSyncStatus,

    schedulePush(getStateFn, onStatusChange) {
      if (!familyCode) return;
      if (cloudSyncPushTimer) clearTimeout(cloudSyncPushTimer);
      cloudSyncPushTimer = setTimeout(() => {
        this.pushNow(getStateFn, onStatusChange, false);
      }, 350);
    },

    async pushNow(getStateFn, onStatusChange, showToastFn) {
      if (!familyCode) return;
      const firestore = initFirebaseDb();
      if (!firestore) {
        cloudSyncStatus = 'error';
        if (onStatusChange) onStatusChange();
        return;
      }
      try {
        const st = getStateFn();
        const payload = clone(st);
        payload.updatedAt = Date.now();
        payload.lastDeviceId = LOCAL_DEVICE_ID;
        st.updatedAt = payload.updatedAt;
        await firestore.collection('families').doc(familyCode).set(payload);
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

    async connect(rawCode, { getState, applyRemoteState, onStatusChange, showToast, userInitiated }) {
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
          if (remote && remote.pet && Array.isArray(remote.quests) && (remoteTime >= localTime || userInitiated)) {
            applyRemoteState(migrateState(remote), false);
            if (userInitiated && showToast) showToast(`☁️ 已連線 ${familyCode} 並同步最新家庭紀錄！`, 'success');
          } else {
            await this.pushNow(getState, onStatusChange, null);
            if (userInitiated && showToast) showToast(`☁️ 已連線並同步至家庭空間 ${familyCode}！`, 'success');
          }
        } else {
          await this.pushNow(getState, onStatusChange, null);
          if (userInitiated && showToast) showToast(`✨ 已建立全新家庭雲端空間「${familyCode}」！`, 'success');
        }

        cloudSyncStatus = 'synced';
        if (onStatusChange) onStatusChange();

        cloudUnsubscribe = docRef.onSnapshot((docSnap) => {
          if (!docSnap.exists) return;
          const remote = docSnap.data();
          if (!remote || !remote.pet || !Array.isArray(remote.quests)) return;
          if (remote.lastDeviceId === LOCAL_DEVICE_ID) return;
          const remoteTime = Number(remote.updatedAt) || 0;
          const curLocalTime = Number(getState().updatedAt) || 0;
          if (remoteTime > curLocalTime) {
            applyRemoteState(migrateState(remote), true);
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
      if (showToast) showToast('已中斷雲端同步，目前恢復為僅本機儲存', 'info');
    }
  };
})();
