/* 星寵專注冒險 v6.80 — 主程式邏輯（與寵物/道具資料分離）
 * v5.2 P0-1：即時獎勵，家長蓋章改為加碼讚美，不再擋星幣發放。 */
(function () {
  const Pets = window.FocusPetPets;
  const Items = window.FocusPetItems;
  const Sync = window.FocusPetSync;

  let state = Sync.loadLocalState();
  let activeTab = 'quests';
  let activeRoutineFilter = 'all';
  let activeWardrobeSlot = 'hat';
  let activeWishSubtab = 'family';
  let selectedIdeaCategory = 'pet';
  let selectedIdeaIcon = '🦄';
  let selectedKidIcon = '🧸';
  let selectedPetTypeTemp = state.pet.typeId;
  let selectedAvatarTemp = state.profile.avatar;
  // v5.3 P0-2：一次只看一步 Now/Next 模式，預設開啟（ADHD 孩子一次看 6 項會直接放棄）
  let nowNextMode = true;
  // v6.17 專家 review P0-1：小 ✓ 按鈕的兩段確認狀態（哪顆按鈕正在等第二次點擊）
  let quickConfirmArm = { key: null, timer: null };
  // v6.32 兒童 UI #3 P0-1＋QA P1-3：商店購買的兩段確認與反悔收據。
  // v6.72 QA core P1-3：收據改跟著 state 存檔／同步（state.shopPurchases，只留 120 秒窗內）—
  // 以前快照進存檔、收據只在記憶體，重開 App 後「完成→買東西→重開→反悔」免費拿東西的漏洞回來了。
  // 現在兩邊一起跨重開：反悔照樣先收回期間買的東西，再還原任務快照。
  let shopBuyArm = { key: null, timer: null }; // 兩段確認：第一次點只「預備」，20 秒內再點才真的買（v6.43：10 秒太短，孩子找第二下、家長分心都超過）
  let careTween = null; // v6.43：餵食／洗澡數字漸進到帳的 tween — 只放記憶體，反悔時取消
  let shopPurchases = []; // 每一筆購買的收據（新→舊）：買了什麼、花了多少、買之前是什麼樣子；與 state.shopPurchases 同一份（開機／套用遠端時 hydrate）
  let shopUndoTimer = null;
  // v6.41：佈置房間模式 — 只放記憶體，不進 state（家具擁有／位置本身在 state.pet.furniture，跟著同步走）
  let arrangeAdjusting = false;
  let arrangeSelectedId = null;
  let arrangeDrag = null; // { pointerId, id, startX, startY, startXPct, startYPct, moved }
  let arrangeSnapshot = null; // v6.50 H1：進佈置模式那一刻的佈置快照（只放記憶體），「還原」一鍵變回原來的樣子
  let arrangeScrollY = null; // v6.67：佈置全屏固定場景，離開還原進來時的捲動位置（比照 v6.62 微調）
  const HOME_VISIT_KEY = 'fp_home_visit'; // v6.50：白天主動回家停留的時段（本機旗標，不進同步／schema）
  // v6.73 QA gestures P1-1：拖完放開的 click 抑制改時間戳（350ms）— 以前是布林旗標，
  // pointer capture 後 click 改送舞台、旗標沒被清掉，孩子下一次真的點家具／寵物被吃掉（死按鈕）。
  // 現在只擋放開後 350ms 內的收尾 click；下一次 pointerdown（真的再點）也先清，點按永遠有回應。
  const DRAG_TAP_SUPPRESS_MS = 350;
  let furnitureTapSuppressUntil = 0; // 拖完家具放開的那一下 click 不是點，是拖完的收尾
  // v6.51 H2：寵物去用家具（走過去坐／躺／站旁邊）— 只放記憶體，不進 state／schema；
  // 位置本身存本機 fp_pet_scene_pos（跟拖寵物同一個家），重開 App 寵物還在家具旁邊
  let furnitureVisit = null; // { id, raf, timer, target:{x,y} }
  let idleActionCount = 0; // 閒置動作計數：約每 4 次閒置，1 次改成自己去家具待著（低頻，不讓孩子盯著等）
  let lastIdleFurnitureId = null;
  let publicRetryDone = new Set(); // v6.32 QA P1-7：開機補傳待上傳點子時，每顆 id 只補一次（補傳失敗會把 id 拿掉，等下次重試）
  let deleteTaskArm = { key: null, timer: null }; // v6.32 QA P1-6：刪任務兩段確認（刪掉預設任務就回不來了，先問一次）
  let scenarioEndArm = { timer: null };
  let scenarioGrace = { id: null, until: 0 }; // v6.48 任務頁 P1-4：情境時間到先給 5 分鐘緩衝＋預告，不無聲把孩子踢出情境 // v6.34 兒童 UI #3 P1-6：結束情境兩段確認，避免孩子誤觸把家長排好的情境關掉
  let pendingScenarioClosing = null; // v6.34 OT P1-2：深呼吸視窗開著時，情境收尾讚美先等呼吸結束，不插話
  let breatheOrigin = null; // v6.34 OT P1-5／兒童 P1-5：這次呼吸是不是從冷靜小卡來的（完成才暫停自動練習）
  let calmBreatheTimer = null; // v6.34 OT P1-3：冷靜方法先做自己的動作，第二步再開深呼吸
  let moveBreakCount = 0;
  let moveBreakTimer = null;
  let moveBreakRemain = 30;
  let pendingMoveBreak = false; // v6.10.1：媽媽蓋章正在處理時，先記著要動一動，等蓋章彈窗關了再出現

  // v6.45：語音也走全站刺激政策 — 晚間語速放慢；自動播報（換檔預告、場景旅行等 opts.auto）
  // 從 B−120 起不自動出聲，孩子／家長自己點的朗讀、任務必要說明與具體讚美照常播。
  // v6.46 語音可靠性（Shi 2026-12-12 22:40「有時候點了沒出來」）：以前每次 speak 前都無條件
  // cancel() 再立刻 speak()，iOS Safari 會把緊接著的那句吞掉；也沒選 zh-TW 語音（getVoices
  // 開機常是空的、要等 voiceschanged）、沒 resume（iOS 會卡在 paused）、onerror 沒人接。
  // 現在走單一管線：閒置時不 cancel 直接說、忙碌時 cancel 後等 80ms 再說（latest-wins）、
  // 快取 zh-TW 語音、第一次手勢解鎖、播放中 watchdog 盯 paused、錯誤自動重試一次。
  // 硬規則：自己點的朗讀永遠出聲（晚間只放慢語速，絕不靜音）；只有 opts.auto 受政策管。
  let speechVoice = null; // 快取的 zh-TW 語音（voiceschanged 後更新）
  let speechUnlocked = false; // 第一次手勢解鎖過了沒（iOS 要求第一次 speak 在手勢裡）
  let speechSeq = 0; // latest-wins 序號：舊的延遲播放自動作廢
  let speechWatchdog = null;
  let lastSpeechText = '';
  let lastSpeechAt = 0;
  // v6.64 語音體感（Shi 2026-12-13 09:33「用戶按了等2秒再撥，重複按的話算一次就好」）：
  // 延遲根源有三個 — (1) 第一次點朗讀鈕時，pointerdown 先排了一句無聲解鎖句進佇列，
  // click 的真句看到佇列忙碌就走 cancel＋等 80ms，iOS 的 cancel→speak 本身又慢又會吞；
  // (2) zh-TW 語音沒預熱時，iOS 第一次出聲才載入語音；(3) 重複點同一句時舊保護窗只有
  // 700ms，唸到一半再點會 cancel 重唸，孩子覺得「按了沒反應、等很久才出聲」又一直按。
  // 修法：點朗讀鈕不排無聲句（真句本身就在手勢裡、順便解鎖）、開機主動預熱語音清單、
  // 同一句從排隊到唸完都算一次（整句去重）、按鈕立刻亮「說話中」脈衝讓孩子知道有收到。
  let speechActive = null; // { text, seq, startedAt, chunksLeft, button } 目前這句（排隊中也算）
  function setSpeechButtonState(button, speaking) {
    if (!button || !button.classList) return;
    try {
      button.classList.toggle('speaking-pulse', !!speaking);
      if (speaking) button.setAttribute('aria-pressed', 'true');
      else button.removeAttribute('aria-pressed');
    } catch (e) {}
  }
  function clearSpeechActive(seq) {
    if (!speechActive) return;
    if (seq !== undefined && speechActive.seq !== seq) return;
    setSpeechButtonState(speechActive.button, false);
    speechActive = null;
  }
  let scenarioAudio = null; // 家長情境錄音的播放器（跟 TTS 互斥，不疊音）
  function pickSpeechVoice() {
    try {
      const synth = window.speechSynthesis;
      if (!synth || typeof synth.getVoices !== 'function') return null;
      const voices = synth.getVoices() || [];
      if (!voices.length) return null;
      const norm = (v) => String(v.lang || '').toLowerCase().replace('_', '-');
      return voices.find((v) => norm(v) === 'zh-tw')
        || voices.find((v) => norm(v).startsWith('zh-hant'))
        || voices.find((v) => norm(v).startsWith('zh'))
        || voices.find((v) => /chinese|中文|台灣|臺灣/i.test(v.name || ''))
        || null;
    } catch (e) { return null; }
  }
  function refreshSpeechVoices() {
    const v = pickSpeechVoice();
    if (v) speechVoice = v;
  }
  function stopSpeechWatchdog() {
    if (speechWatchdog) { clearInterval(speechWatchdog); speechWatchdog = null; }
  }
  function startSpeechWatchdog(seq) {
    stopSpeechWatchdog();
    const startedAt = Date.now();
    speechWatchdog = setInterval(() => {
      try {
        const synth = window.speechSynthesis;
        if (!synth || seq !== speechSeq) { stopSpeechWatchdog(); return; }
        // iOS 已知問題：播放中會自己卡進 paused、或整句卡死不出聲也不結束。
        // 卡 paused 就 resume 推它一把；卡超過 45 秒就 cancel 解開佇列，下一點才有聲音。
        if (synth.paused && typeof synth.resume === 'function') synth.resume();
        if (!synth.speaking && !synth.pending) { clearSpeechActive(seq); stopSpeechWatchdog(); return; }
        if (Date.now() - startedAt > 45000) { synth.cancel(); clearSpeechActive(seq); stopSpeechWatchdog(); }
      } catch (e) { stopSpeechWatchdog(); }
    }, 2000);
  }
  function splitSpeechText(text) {
    // 太長的句子 iOS 會唸到一半停住；切成 ≤140 字的段落依序排隊唸（行程朗讀最長）
    if (text.length <= 140) return [text];
    const parts = text.match(/[^。！？；]+[。！？；]?/g) || [text];
    const chunks = [];
    let cur = '';
    for (const p of parts) {
      if (cur && (cur + p).length > 140) { chunks.push(cur); cur = p; } else cur += p;
      while (cur.length > 140) { chunks.push(cur.slice(0, 140)); cur = cur.slice(140); }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }
  function speakChunk(text, rate, seq, retried) {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    if (speechVoice) u.voice = speechVoice;
    u.rate = rate;
    const chunkDone = () => {
      // v6.64：整句唸完（最後一段結束）才清掉 active，之後再點同一句才會重唸
      if (speechActive && speechActive.seq === seq) {
        speechActive.chunksLeft -= 1;
        if (speechActive.chunksLeft <= 0) clearSpeechActive(seq);
      }
    };
    u.onend = chunkDone;
    u.onerror = (ev) => {
      // interrupted／canceled 是我們自己 cancel 造成的，不重試；其他錯誤（synthesis-failed 等）
      // 在還是最新一句的前提下自動重試一次，孩子不用再點一次
      const err = ev && ev.error;
      if (retried || seq !== speechSeq || err === 'interrupted' || err === 'canceled') { chunkDone(); return; }
      setTimeout(() => { if (seq === speechSeq) speakChunk(text, rate, seq, true); }, 150);
    };
    if (synth.paused && typeof synth.resume === 'function') synth.resume(); // 只在真的卡 paused 時才 resume（v6.64：沒事 resume 在 iOS 也可能拖慢出聲）
    synth.speak(u);
  }
  function cancelSpeech() {
    speechSeq += 1; // 讓還沒播的延遲播放作廢
    clearSpeechActive();
    stopSpeechWatchdog();
    try {
      const synth = window.speechSynthesis;
      if (synth && (synth.speaking || synth.pending)) synth.cancel();
    } catch (e) {}
  }
  // v6.79 場景移動語音異常（Shi 真機）：換場景台詞帶交通工具／場景 emoji
  // （「搭著🚂 小火車去『🌳 森林』囉」），iOS TTS 會把 emoji 唸成怪聲／停頓。
  // 修模式不修清單：所有語音在進管線前統一清掉 emoji 與裝飾符號，只留唸得懂的字。
  function cleanSpeechText(text) {
    return String(text || '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
      .replace(/[「」『』《》〈〉【】⭐★✨💤]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([，。！？；：、])/g, '$1')
      .trim();
  }
  function speakTask(text, opts = {}) {
    try {
      text = cleanSpeechText(text);
      if (!text || !('speechSynthesis' in window)) return;
      const policy = getStimulationPolicy();
      if (opts.auto && !policy.autoSpeech) return;
      const synth = window.speechSynthesis;
      const now = Date.now();
      // v6.64 整句去重：同一句從排隊、唸到一半到唸完之前，重複點都算一次 — 不 cancel
      // 重唸、不排第二遍。唸完了（active 已清）再點才重唸，「再聽一次」照常可用。
      // iOS 的 speaking 旗標起播時可能慢半拍，所以排隊後 1.5 秒內也算正在唸。
      if (speechActive && speechActive.text === text
        && (synth.speaking || synth.pending || performance.now() - speechActive.startedAt < 1500)) {
        // v6.74 P2-3：同一句從另一顆鈕重按，脈衝要跟著手指走 — 舊鈕熄、新鈕亮，
        // 不然孩子按的那顆沒回饋、亮的是別顆，看起來像按錯了。
        if (opts.button && opts.button !== speechActive.button) {
          setSpeechButtonState(speechActive.button, false);
          speechActive.button = opts.button;
          setSpeechButtonState(opts.button, true);
        }
        return;
      }
      lastSpeechText = text;
      lastSpeechAt = now;
      const seq = ++speechSeq;
      if (scenarioAudio) { try { scenarioAudio.pause(); } catch (e) {} } // TTS 出聲，錄音先停
      if (!speechVoice) refreshSpeechVoices();
      const chunks = splitSpeechText(String(text));
      clearSpeechActive(); // 上一句被這句取代：舊按鈕的說話中狀態先收掉
      speechActive = { text, seq, startedAt: performance.now(), chunksLeft: chunks.length, button: opts.button || null };
      setSpeechButtonState(speechActive.button, true); // 按下立刻有回饋，不等出聲
      const speakAll = () => {
        if (seq !== speechSeq) return; // 已被更新的一句取代
        // v6.78：呼吸引導可指定更慢語速（opts.rate，專家腳本約 0.8／晚安版更慢）；其他呼叫照政策語速
        const rate = typeof opts.rate === 'number' ? opts.rate : policy.speechRate;
        chunks.forEach((c) => speakChunk(c, rate, seq, false));
        startSpeechWatchdog(seq);
      };
      if (synth.speaking || synth.pending) {
        // 有句子在播／排隊：先 cancel 清掉，再等一小下才說 — cancel 後立刻 speak 在 iOS 會被吞
        synth.cancel();
        setTimeout(speakAll, 80);
      } else {
        speakAll(); // 閒置就直接說，不 cancel（以前無條件 cancel 是「點了沒出來」的主因）
      }
    } catch (e) { console.warn('speakTask failed', e); }
  }
  function unlockSpeech(ev) {
    if (speechUnlocked) return;
    speechUnlocked = true;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      refreshSpeechVoices();
      if (synth.paused && typeof synth.resume === 'function') synth.resume();
      // v6.64：第一次手勢正好點在朗讀鈕上時，不排無聲解鎖句 — click 的真句本身就在
      // 手勢裡、順便解鎖；排了無聲句，真句反而要走 cancel＋延遲，是「按了等2秒」的來源。
      const t = ev && ev.target;
      const onVoiceButton = t && t.closest && t.closest('[data-action^="speak-"], [data-action="help-listen"]');
      if (onVoiceButton) return;
      // iOS Safari：第一次 speak 必須發生在手勢裡，之後 setTimeout 的語音
      // （情境收尾讚美、換檔預告）才播得出來；先用無聲句解鎖，孩子聽不到。
      if (/iPhone|iPad|iPod/.test(navigator.userAgent || '') && !synth.speaking && !synth.pending) {
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        u.lang = 'zh-TW';
        if (speechVoice) u.voice = speechVoice;
        synth.speak(u);
      }
    } catch (e) {}
  }
  // 語音清單開機常是空的，載入完成才有 zh-TW；一到就快取起來
  // v6.64 預熱：voiceschanged 在 iOS 不一定觸發，開機再主動問幾次清單，
  // 讓第一次點朗讀時 zh-TW 語音已快取好，不用等 iOS 現場載入語音。
  try {
    refreshSpeechVoices();
    [300, 1000, 2500].forEach((ms) => setTimeout(() => { if (!speechVoice) refreshSpeechVoices(); }, ms));
    const synth0 = window.speechSynthesis;
    if (synth0) {
      if (typeof synth0.addEventListener === 'function') synth0.addEventListener('voiceschanged', refreshSpeechVoices);
      else synth0.onvoiceschanged = refreshSpeechVoices;
    }
    document.addEventListener('pointerdown', unlockSpeech, { passive: true });
    document.addEventListener('touchend', unlockSpeech, { passive: true });
    document.addEventListener('click', unlockSpeech, { passive: true });
  } catch (e) {}

  // v6.43 關燈時間 B＝21:45（Shi 2026-12-12 22:04 拍板，專家晚間梯度報告）：
  // 寵物 21:45–06:00 睡覺（跟 21:30 尿尿、21:45 躺進被窩的睡前任務對齊，不再寵物先睡孩子還要做任務）；
  // 降溫暗膜／許願池休息／寶箱睡覺提示從 B−30＝21:15 晚安模式開始，不再 21:00 啪一聲全關。
  const LIGHTS_OUT_MIN = 21 * 60 + 45;
  // v6.45 全站刺激政策（專家晚間梯度報告 P0，Shi 2026-12-12 22:04 拍板 B＝21:45）：
  // 以前晚間守衛只管閒置／點寵物／慶祝動作，彩帶、粒子、音效、語音、商店、練習、場景旅行
  // 各走各的入口，19:45 後換裝不轉圈、買東西卻還大彩帶，規則不一致孩子學不到。
  // 現在所有側效應入口都先問 getStimulationPolicy()，五段梯度錨定關燈時間 B：
  //   dusk 黃昏收心 B−180 18:45 ／ quieting 慢慢安靜 B−120 19:45 ／ companionship 安靜陪伴 B−90 20:15
  //   ritual 睡前儀式 B−60 20:45 ／ goodnight 晚安 B−30 21:15 ／ sleep 入睡 B 21:45–06:00
  // 原則：降刺激不降溫暖（孩子主動找安慰永遠有回應）、改呈現不改獎勵（星幣／經驗立刻到帳，
  // 大慶祝延到早上）、不顯示睡前倒數、不用鎖頭責備句、身體需求與冷靜工具永遠可用。
  // 開發者解鎖不繞過政策（這是孩子體驗、不是鎖；跟 v6.43 動作梯度同一條規則）。
  const DAY_PHASES = ['day', 'dusk', 'quieting', 'companionship', 'ritual', 'goodnight', 'sleep'];
  function getDayPhase(now = new Date()) {
    const m = minutesOfDay(now);
    if (m >= LIGHTS_OUT_MIN || m < 6 * 60) return 'sleep';
    if (m >= LIGHTS_OUT_MIN - 30) return 'goodnight';
    if (m >= LIGHTS_OUT_MIN - 60) return 'ritual';
    if (m >= LIGHTS_OUT_MIN - 90) return 'companionship';
    if (m >= LIGHTS_OUT_MIN - 120) return 'quieting';
    if (m >= LIGHTS_OUT_MIN - 180) return 'dusk';
    return 'day';
  }
  function phaseAtLeast(phase, name) {
    return DAY_PHASES.indexOf(phase) >= DAY_PHASES.indexOf(name);
  }
  function getStimulationPolicy(now = new Date()) {
    const phase = getDayPhase(now);
    const base = {
      phase,
      idleActionIds: ['stretch', 'yawn', 'daydream', 'spin', 'hop'],
      tapActionIds: ['stretch', 'yawn', 'daydream', 'spin', 'hop'],
      celebrationActionId: 'hop',
      idleDelayRange: [90000, 120000],
      confetti: 'big', // 這一段最多允許的彩帶等級：big／small／stars（星星徽章）／none
      particles: 'normal', // normal／reduced（減量）／one（只一顆）／none（💤 除外）
      toneGain: 0.08,
      toneMaxNotes: 99,
      autoSpeech: true,
      speechRate: 0.9,
      overlayOpacity: 0,
      saturation: 1,
      canPractice: true,
      practiceCardVisible: true,
      canShop: true,
      canWish: true,
      canArrange: true,
      canTune: true,
      canTravel: true, // 交通工具橫越動畫；false 時場景靜靜淡入換過去
      scenePickerVisible: true,
      quietScenesOnly: false,
      moveBreak: 'normal', // normal／quiet（推牆握拳）／none（不跳彈窗）
      deferBigCelebration: false,
      demoWarmFilter: false,
      demoBedtimeOnly: false,
      idleLines: 'normal' // normal／quiet（濾掉高喚醒句）／none（不輪播）
    };
    if (phase === 'dusk') {
      // 黃昏收心：還能玩，但不再開新熱鬧 — 大彩帶降小彩帶，天空開始變暖
      return { ...base, confetti: 'small', overlayOpacity: 0.04, saturation: 0.95 };
    }
    if (phase === 'quieting') {
      return {
        ...base,
        idleActionIds: ['stretch', 'yawn', 'daydream'],
        tapActionIds: ['stretch', 'yawn', 'daydream'],
        celebrationActionId: 'stretch',
        confetti: 'small', particles: 'reduced',
        toneGain: 0.05, toneMaxNotes: 2,
        autoSpeech: false, speechRate: 0.86,
        overlayOpacity: 0.08, saturation: 0.9,
        quietScenesOnly: true, moveBreak: 'quiet',
        deferBigCelebration: true, demoWarmFilter: true, idleLines: 'quiet'
      };
    }
    if (phase === 'companionship') {
      return {
        ...base,
        idleActionIds: ['yawn', 'daydream'],
        tapActionIds: ['stretch', 'yawn', 'daydream'],
        celebrationActionId: 'yawn',
        idleDelayRange: [150000, 210000],
        confetti: 'stars', particles: 'one',
        toneGain: 0.03, toneMaxNotes: 2,
        autoSpeech: false, speechRate: 0.84,
        overlayOpacity: 0.12, saturation: 0.82,
        canPractice: false, canShop: false, canWish: false,
        canArrange: false, canTune: false, canTravel: false,
        quietScenesOnly: true, moveBreak: 'quiet',
        deferBigCelebration: true, demoWarmFilter: true, demoBedtimeOnly: true,
        idleLines: 'quiet'
      };
    }
    if (phase === 'ritual') {
      return {
        ...base,
        idleActionIds: ['yawn'],
        tapActionIds: ['yawn', 'daydream'],
        celebrationActionId: 'yawn',
        idleDelayRange: [180000, 240000],
        confetti: 'none', particles: 'none',
        toneGain: 0.015, toneMaxNotes: 2,
        autoSpeech: false, speechRate: 0.82,
        overlayOpacity: 0.16, saturation: 0.72,
        canPractice: false, practiceCardVisible: false,
        canShop: false, canWish: false, canArrange: false, canTune: false, canTravel: false,
        scenePickerVisible: false, quietScenesOnly: true, moveBreak: 'none',
        deferBigCelebration: true, demoWarmFilter: true, demoBedtimeOnly: true,
        idleLines: 'quiet'
      };
    }
    if (phase === 'goodnight') {
      return {
        ...base,
        idleActionIds: [],
        tapActionIds: ['yawn', 'daydream'],
        celebrationActionId: 'yawn',
        idleDelayRange: null,
        confetti: 'none', particles: 'none',
        toneGain: 0.015, toneMaxNotes: 1,
        autoSpeech: false, speechRate: 0.82,
        overlayOpacity: 0.18, saturation: 0.65,
        canPractice: false, practiceCardVisible: false,
        canShop: false, canWish: false, canArrange: false, canTune: false, canTravel: false,
        scenePickerVisible: false, quietScenesOnly: true, moveBreak: 'none',
        deferBigCelebration: true, demoWarmFilter: true, demoBedtimeOnly: true,
        idleLines: 'none'
      };
    }
    if (phase === 'sleep') {
      return {
        ...base,
        idleActionIds: [], tapActionIds: [],
        celebrationActionId: 'yawn',
        idleDelayRange: null,
        confetti: 'none', particles: 'none',
        toneGain: 0, toneMaxNotes: 0,
        autoSpeech: false, speechRate: 0.82,
        overlayOpacity: 0.2, saturation: 0.6,
        canPractice: false, practiceCardVisible: false,
        canShop: false, canWish: false, canArrange: false, canTune: false, canTravel: false,
        scenePickerVisible: false, quietScenesOnly: true, moveBreak: 'none',
        deferBigCelebration: true, demoWarmFilter: true, demoBedtimeOnly: true,
        idleLines: 'none'
      };
    }
    return base;
  }
  // 睡前儀式起（B−60）算降溫時段：橫幅、暗膜深段都看這個；開發者解鎖不繞過
  function isWindDownTime(now = new Date()) {
    return phaseAtLeast(getDayPhase(now), 'ritual');
  }
  function shopRestingToast() {
    showToast('🌙 商店休息了，明天再一起看。你的星星都還在。', 'info');
  }

  // v6.29 開發者模式「全部限制打開（測試用）」— 只存在 localStorage，不進雲端同步、不進 schema；
  // 開關在開發者模式卡片裡（家長數學門後面），預設關。只解測試時的門，永遠不發星幣、不扣星幣、不改存檔。
  // v6.32 兒童 UI #3 P0-2：開發者解鎖不是永久狀態 — 開啟時只到「下一個 06:00」，到期自動關閉（測試是一次性的事，不該是永久狀態）；
  // 旗標＋到期時間都只存在 localStorage，不進雲端同步、不進 schema；關閉是安全方向（只會恢復正常規則）。
  const DEV_UNLOCK_KEY = 'fp_dev_unlock_all';
  const DEV_UNLOCK_UNTIL_KEY = 'fp_dev_unlock_until';
  function nextSixAM(from) {
    const d = new Date(from.getTime());
    d.setHours(6, 0, 0, 0);
    if (d.getTime() <= from.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function devUnlockExpiresAt() {
    try { const v = Number(localStorage.getItem(DEV_UNLOCK_UNTIL_KEY) || 0); return v > 0 ? v : 0; } catch (e) { return 0; }
  }
  function devUnlocked() {
    try {
      if (localStorage.getItem(DEV_UNLOCK_KEY) !== '1') return false;
      const until = devUnlockExpiresAt();
      if (!until || Date.now() >= until) {
        // 到期了（或舊版升上來、沒有到期時間）：清掉旗標，下次就是關的 — 寧可提早關，不要讓孩子拿到全解鎖的世界
        try { localStorage.setItem(DEV_UNLOCK_KEY, '0'); localStorage.removeItem(DEV_UNLOCK_UNTIL_KEY); } catch (e) {}
        return false;
      }
      return true;
    } catch (e) { return false; }
  }
  function setDevUnlocked(on) {
    try {
      localStorage.setItem(DEV_UNLOCK_KEY, on ? '1' : '0');
      if (on) localStorage.setItem(DEV_UNLOCK_UNTIL_KEY, String(nextSixAM(new Date())));
      else localStorage.removeItem(DEV_UNLOCK_UNTIL_KEY);
    } catch (e) {}
  }
  // App 開著跨過 06:00 時也要自動關（30 秒 interval 會呼叫）；devUnlocked() 裡已經做了到期清理，這裡只負責「剛過期那一刻」把畫面換掉、跟家長說一聲
  function checkDevUnlockExpiry() {
    let wasOn = false;
    try { wasOn = localStorage.getItem(DEV_UNLOCK_KEY) === '1'; } catch (e) {}
    const on = devUnlocked();
    if (wasOn && !on) {
      updateDevUnlockUI();
      showToast('🧪 測試時間到了，全部限制自動關回來了喔！', 'info');
    }
  }
  function updateDevUnlockUI() {
    const banner = $('devUnlockBanner');
    if (banner) banner.classList.toggle('hidden', !devUnlocked());
    // v6.30.2：家長頁也要一眼看到解鎖開著（之前只有孩子畫面有黃色橫條）
    const parentBanner = $('devUnlockBannerParent');
    if (parentBanner) parentBanner.classList.toggle('hidden', !devUnlocked());
    const btn = $('btnDevUnlock');
    if (btn) {
      btn.textContent = devUnlocked() ? '🔒 全部限制已打開 — 點我關閉' : '🔓 全部限制打開（測試用）';
      // v6.30.2：開著變綠、關著變紅，按下去有沒有效果一眼就看得出來
      btn.className = devUnlocked()
        ? 'bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black px-3 py-1.5 rounded-full'
        : 'bg-rose-500 hover:bg-rose-600 text-white text-xs font-black px-3 py-1.5 rounded-full';
    }
    const status = $('devUnlockStatus');
    if (status) {
      status.textContent = devUnlocked()
        ? '🧪 測試解鎖：開啟中 — 全部限制已打開，回到孩子畫面頂端也看得到黃色橫條'
        : '測試解鎖：關閉 — 所有限制正常作用中';
      status.className = devUnlocked() ? 'text-sm font-black text-emerald-300' : 'text-sm font-black text-slate-400';
    }
  }
  // v6.30.2：開發者模式開關按鈕自己也要顯示開著還是關著
  function updateDevModeToggleBtn() {
    const btn = $('btnToggleDevMode');
    if (!btn) return;
    const open = !$('devModeCard').classList.contains('hidden');
    btn.textContent = open ? '🛠️ 開發者模式：已開啟（點我收起）' : '🛠️ 開發者模式';
    btn.className = open
      ? 'bg-amber-400 hover:bg-amber-500 text-slate-900 px-3.5 py-2 rounded-full text-xs font-black transition'
      : 'bg-slate-700 hover:bg-slate-600 text-white px-3.5 py-2 rounded-full text-xs font-bold transition';
  }

  // v5.6 P0-3：看得見的時間 — 現在幾點、現在是哪個時段、下一個錨點
  function timeToMinutes(t) {
    const p = String(t || '').split(':');
    if (p.length < 2) return null;
    const h = Number(p[0]);
    const m = Number(p[1]);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }
  function minutesToTime(mins) {
    const m = ((mins % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  function getCurrentBlock(nowMin) {
    if (nowMin >= 480 && nowMin < 540) return { label: '🌅 早晨準備', cls: 'bg-amber-100 text-amber-800' };
    if (nowMin >= 720 && nowMin < 810) return { label: '☀️ 中午時光', cls: 'bg-yellow-100 text-yellow-800' };
    if (nowMin >= 960 && nowMin < 1170) return { label: '🏠 回家與用餐', cls: 'bg-indigo-100 text-indigo-800' };
    if (nowMin >= 1200 && nowMin < 1320) return { label: '🌙 睡前習慣', cls: 'bg-violet-100 text-violet-800' };
    if (nowMin >= 1320 || nowMin < 360) return { label: '🌙 睡覺時間', cls: 'bg-slate-800 text-white' };
    return { label: '☀️ 自由時間', cls: 'bg-teal-100 text-teal-800' };
  }
  function updateNowClock() {
    const timeEl = $('nowClockTime');
    const blockEl = $('nowBlockLabel');
    const anchorEl = $('nextAnchorText');
    if (!timeEl || !blockEl || !anchorEl) return;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    timeEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const block = getCurrentBlock(nowMin);
    blockEl.textContent = block.label;
    blockEl.className = `text-sm font-black px-3 py-1 rounded-full ${block.cls}`; // v6.48 任務頁 P1-8：時段是孩子讀得懂的主資訊，要比數字時間大
    const upcoming = state.quests
      .filter((q) => q.status !== 'done' && q.time && timeToMinutes(q.time) != null && timeToMinutes(q.time) >= nowMin)
      .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
    if (upcoming.length > 0) {
      const n = upcoming[0];
      anchorEl.textContent = `接下來：${n.icon} ${n.title}`; // v6.34 兒童 P1-10：只說接下來做什麼，數字時間在作息頁
    } else if (state.quests.every((q) => q.status === 'done')) {
      anchorEl.textContent = '今天的任務都完成啦 🎉';
    } else if (nowMin >= LIGHTS_OUT_MIN || nowMin < 6 * 60) {
      anchorEl.textContent = '今天剩下的明天再說，晚安 🌙';
    } else {
      anchorEl.textContent = '還有任務沒做完，慢慢來就好 💛'; // v6.34 兒童 P1-10：白天不要說晚安
    }
  }

  // v5.6 P0-3：動態改期 — 晚做完不扣分，同一個時段後面的任務自動往後挪（最多 60 分鐘，不超過 22:00）
  function rescheduleAfterLateCompletion(task) {
    if (!task || !task.time) return;
    const sched = timeToMinutes(task.time);
    if (sched == null) return;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const delay = nowMin - sched;
    if (delay <= 0) return;
    const shift = Math.min(delay, 60);
    let moved = 0;
    state.quests.forEach((q) => {
      if (q.id === task.id || q.status === 'done' || q.routine !== task.routine) return;
      const t = timeToMinutes(q.time);
      if (t == null || t <= sched) return;
      const nt = Math.min(t + shift, 1320);
      if (nt !== t) {
        if (!q.origTime) q.origTime = q.time; // v6.32 QA P1-1：第一次往後挪時先把原始時間存下來，每天重置要還原，不能永久漂移
        q.time = minutesToTime(nt);
        q.rescheduled = true;
        moved += 1;
      }
    });
    if (moved > 0) {
      commitState(true);
      showToast(`🌿 後面 ${moved} 個任務的時間幫你往後挪了，慢慢來就好 💛`, 'info');
    }
  }

  // Focus Timer State
  let currentFocusTask = null; // { kind: 'daily' | 'bonus', id: string }
  let stepsCelebrated = false; // v5.7 P0-5：專注模式步驟全部打勾時只提醒一次
  // v6.36 陪伴計時：只記「已經一起做了多久」跟一個安靜的陪伴目標。
  // 目標到了不停、不慶祝、不變色、不出聲，繼續往上陪；孩子按「再給我一點時間」就把目標往後推 3 分鐘（不限次數、不顯示次數）。
  // 這些都只放記憶體，不進 state／存檔（暫存不進存檔）。
  let timerTargetSec = 300;
  let timerElapsedSec = 0;
  let timerRunning = false;
  let timerInterval = null;
  // v6.72 QA core P2-5：陪伴計時改時間戳差 — 以前 setInterval 每秒 +1，iOS 背景／鎖屏被節流就少算，
  // focusMinutesTotal 低估。現在 elapsed＝暫停前累積＋(now−startedAt)，背景回來立刻正確。
  let timerStartedAt = null;
  let timerAccumulatedSec = 0;
  let focusStepsShown = false; // v6.74 P1-2：示範／步驟二選一（預設看示範圖，不會看字也懂）
  let focusStarted = false; // v6.74：開始過沒（暫停態判定，不靠 elapsed>0，0 秒暫停也算暫停）
  function currentTimerElapsedSec() {
    if (timerRunning && timerStartedAt) {
      return timerAccumulatedSec + Math.max(0, Math.floor((Date.now() - timerStartedAt) / 1000));
    }
    return timerAccumulatedSec;
  }
  let lastTransitionWarn = ''; // v6.1 P0-4：行程換檔 5 分／2 分預告，同一任務同一分鐘只提醒一次
  let pendingStampTask = null;
  let pendingHelpTask = null; // v6.8：孩子按「我卡住了」時，正在卡的那個任務
  let lastFrustrationIdx = -1; // v6.28：挫折台詞不連續重複
  let mathExpectedAnswer = 0;
  let routineChartInstance = null;
  let breatheInterval = null;
  let breatheTotalTimer = null;

  const $ = (id) => document.getElementById(id);

  function getTodayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // v6.39：衣櫥新品（item-17～56）有水彩圖就顯示圖片，原有 16 件維持 emoji。
  // 圖片載入失敗（還沒上傳完／離線）就藏起破圖、換回 emoji，絕不出現破圖圖示；
  // 退場 span 先用 inline style 藏好，不靠 Tailwind，CDN 掛掉也不會圖文一起出現。
  // imgCls 由呼叫端給固定尺寸（w-/h- ＋ object-contain），容器大小不因載入而跳動。
  function wardrobeIconHtml(item, imgCls) {
    if (!item) return '';
    if (!item.img) return item.emoji;
    return `<img src="${item.img}" alt="${escapeHtml(item.name)}" loading="lazy" draggable="false" class="${imgCls}" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display=''" /><span style="display:none" aria-hidden="true">${item.emoji}</span>`;
  }

  // ==================== SOUND (Web Audio API) ====================
  let audioCtx = null;
  let toySoundNodes = []; // v6.79：玩具音效連點時先停上一串，不疊成噪音
  function playTone(freqs, duration = 0.14, opts = {}) {
    if (!state.soundOn) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      // v6.45：音量與音數走全站刺激政策 — B−120 起約半音量、最多兩個較低的音，
      // B−90 再小、B−60 只留完成音、入睡無聲。白天 0.08 全音階不變。
      const policy = getStimulationPolicy();
      const vol = policy.toneGain * (opts.gainScale || 1);
      if (!(vol > 0)) return;
      if (opts.tag === 'toy') {
        toySoundNodes.forEach((n) => { try { n.stop(); } catch (e) {} });
        toySoundNodes = [];
      }
      const step = typeof opts.step === 'number' ? opts.step : 0.08;
      const notes = freqs.slice(0, Math.max(1, policy.toneMaxNotes));
      const noteDur = phaseAtLeast(policy.phase, 'quieting') ? Math.max(duration, 0.18) : duration;
      notes.forEach((f, idx) => {
        const t0 = audioCtx.currentTime + idx * step;
        if (f === 'noise') { // 沙鈴／泡泡這類沙沙聲：短噪聲＋低通
          const len = Math.max(1, Math.floor(audioCtx.sampleRate * noteDur));
          const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
          const src = audioCtx.createBufferSource(); src.buffer = buf;
          const filter = audioCtx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = opts.noiseFreq || 3200;
          const gain = audioCtx.createGain();
          gain.gain.setValueAtTime(vol * 0.9, t0);
          gain.gain.exponentialRampToValueAtTime(0.001, t0 + noteDur);
          src.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
          src.start(t0); src.stop(t0 + noteDur);
          if (opts.tag === 'toy') toySoundNodes.push(src);
          return;
        }
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = opts.type || 'triangle';
        if (osc.frequency.setValueAtTime) osc.frequency.setValueAtTime(f, t0); else osc.frequency.value = f;
        if (opts.slideTo && idx === notes.length - 1 && osc.frequency.exponentialRampToValueAtTime) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + noteDur);
        gain.gain.setValueAtTime(vol, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + noteDur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + noteDur);
        if (opts.tag === 'toy') toySoundNodes.push(osc);
      });
    } catch (e) {}
  }
  // v6.79 玩具音效（Shi：「音樂盒玩具需要有音效，其他玩具互動時候也做一點音效增加遊戲性」）：
  // 每個玩具自己的聲音，白天完整、晚間自動依刺激政策變小變短（toneMaxNotes／toneGain 照舊管）。
  // 音樂盒＝叮叮咚咚小旋律（sine 長尾音）；其餘照玩具性格：沙鈴沙沙、泡泡啵啵、陀螺轉圈下行、
  // 火車嘟嘟、舞獅咚咚鏘。靜音（音效關）照舊全關，語音不受影響。
  const TOY_SOUNDS = {
    musicbox: { notes: [659, 784, 1046, 784, 880, 1046, 1318, 1046], step: 0.24, dur: 0.55, type: 'sine', gainScale: 1.15 },
    yarn: { notes: [392, 330, 392], step: 0.13, dur: 0.16, type: 'sine' },
    skate: { notes: [523, 659, 784, 1046], step: 0.09, dur: 0.14 },
    palette: { notes: [784, 880, 987], step: 0.11, dur: 0.2, type: 'sine' },
    soccer: { notes: [262, 392, 523], step: 0.12, dur: 0.15 },
    'item-47': { notes: [880, 1174, 880, 1318], step: 0.14, dur: 0.12, type: 'sine' },
    'item-48': { notes: [330, 440, 587, 784], step: 0.1, dur: 0.13 },
    'item-49': { notes: ['noise', 'noise', 'noise', 'noise'], step: 0.13, dur: 0.09, noiseFreq: 4200 },
    'item-50': { notes: [587, 784, 1046], step: 0.12, dur: 0.22, type: 'sine', slideTo: 1318 },
    'item-51': { notes: [1046, 1318, 1568, 2093], step: 0.09, dur: 0.3, type: 'sine' },
    'item-52': { notes: [1046, 880, 740, 587, 440], step: 0.11, dur: 0.16 },
    'item-53': { notes: [523, 659, 784, 659, 523], step: 0.17, dur: 0.32, type: 'sine' },
    'item-54': { notes: [330, 392], step: 0.22, dur: 0.4, type: 'sine', gainScale: 0.8 },
    'item-55': { notes: [987, 1318], step: 0.14, dur: 0.2, type: 'sine' },
    'item-56': { notes: [659, 880, 659], step: 0.18, dur: 0.35, type: 'sine' },
    'item-58': { notes: [1318, 1174, 1046, 880], step: 0.2, dur: 0.4, type: 'sine', gainScale: 0.85 },
    'item-61': { notes: [440, 440, 587, 440], step: 0.18, dur: 0.16, type: 'square', gainScale: 0.45 },
    'item-65': { notes: [196, 196, 262, 392], step: 0.16, dur: 0.18, gainScale: 1.1 }
  };
  function playToySound(item) {
    const snd = (item && TOY_SOUNDS[item.id]) || { notes: [587, 784, 987], step: 0.1, dur: 0.14 };
    playTone(snd.notes, snd.dur, { step: snd.step, type: snd.type, gainScale: snd.gainScale, slideTo: snd.slideTo, noiseFreq: snd.noiseFreq, tag: 'toy' });
  }

  // v6.45：彩帶自己依政策降級，呼叫端不用各自寫 if（未來新增獎勵也不會漏）—
  // 白天照舊；黃昏大彩帶降小；B−120 約 18 顆慢速小彩帶；B−90 只亮一顆星星徽章；
  // B−60 後無彩帶。獎勵金額永遠不變，變的只有呈現。減少動態偏好一律不噴。
  function fireConfetti(big = false) {
    try {
      if (prefersReducedMotion()) return;
      const allowed = getStimulationPolicy().confetti;
      if (allowed === 'none') return;
      if (allowed === 'stars') { spawnStarBadge(); return; }
      if (typeof confetti !== 'function') return;
      if (allowed === 'small') {
        confetti({ particleCount: 18, spread: 45, startVelocity: 22, scalar: 0.8, origin: { y: 0.65 } });
        return;
      }
      confetti({
        particleCount: big ? 110 : 55,
        spread: big ? 85 : 65,
        origin: { y: 0.65 }
      });
    } catch (e) {}
  }
  // B−90～B−60 的完成呈現：一顆星星慢慢亮一下，不噴彩帶
  function spawnStarBadge() {
    const layer = $('petParticleLayer');
    if (!layer) return;
    const span = document.createElement('span');
    span.textContent = '⭐';
    span.className = 'float-particle absolute text-3xl';
    span.style.left = '46%';
    span.style.top = '22%';
    layer.appendChild(span);
    setTimeout(() => span.remove(), 1400);
  }

  // v6.45 延後大慶祝（專家報告＋Shi 拍板）：進化／升級／新場景若在 B−120 後發生，
  // 獎勵立刻入帳、小徽章先確認，大彩帶與秀排到早上第一次開 App 再播，只播一次不重複發獎。
  // 佇列進 state.pendingCelebrations（schema 25 只加欄位）跟著家庭資料同步，
  // 重開 App／換手機都不會消失，也不會兩台各播一次。
  function ensurePendingCelebrations() {
    if (!Array.isArray(state.pendingCelebrations)) state.pendingCelebrations = [];
    return state.pendingCelebrations;
  }
  function queueBigCelebration(kind, label) {
    const q = ensurePendingCelebrations();
    if (q.some((c) => c && c.kind === kind && c.label === label)) return; // 同一件大事不重複排
    q.push({ kind, label, createdAt: Date.now() });
  }
  function maybePlayPendingCelebrations() {
    const q = ensurePendingCelebrations();
    if (!q.length) return;
    const policy = getStimulationPolicy();
    if (phaseAtLeast(policy.phase, 'quieting') || policy.phase === 'sleep') return; // 晚上／睡覺不播，等早上
    if (document.hidden) return;
    const labels = q.map((c) => c && c.label).filter(Boolean);
    state.pendingCelebrations = [];
    commitState(true); // 先清佇列再慶祝，播一次就不會重播
    fireConfetti(true);
    playTone([523, 659, 784, 1046], 0.2);
    if (labels.length) showToast(`🎉 早安！昨天的大事今天一起慶祝：${labels.join('、')}！`, 'success');
    const bubble = $('petSpeechBubble');
    if (bubble && labels.length) { bubble.textContent = `早安！${labels[0]}，我們一起慶祝！`; setBubbleOverride(8000); }
  }

  // v6.43 時間常數（專家盤點 P0：讀字類與等人類都太短）— 兩段確認 20 秒（刪除類 30 秒）、
  // 反悔窗 120 秒、情境錄音上限 10 秒；閒置 90–120 秒／泡泡 8 秒／陪伴計時等「剛好」的不要動。
  const CONFIRM_ARM_MS = 20000;
  const DELETE_ARM_MS = 30000;
  const UNDO_WINDOW_MS = 120000;
  const SCENARIO_RECORD_CAP_MS = 10000;

  // ==================== TOAST ====================
  // v6.43：toast 一般 4.5 秒、含數字或長句 6 秒（以前 2.8 秒，4–6 歲讀不完就消失）
  function toastDurationMs(msg) {
    const text = String(msg || '');
    return (text.length >= 24 || /\d/.test(text)) ? 6000 : 4500;
  }
  function showToast(msg, type = 'info') {
    const container = $('toastContainer');
    if (!container) return;
    const colors = {
      success: 'bg-emerald-600 text-white',
      warn: 'bg-amber-500 text-white',
      error: 'bg-rose-600 text-white',
      info: 'bg-slate-800 text-white'
    };
    const el = document.createElement('div');
    // v6.44 UI 遮擋 P1-全域2：toast 不可點（以前 pointer-events-auto 擋住底下按鈕 4.5–6 秒，
    // 家長模式／星幣／專注離開鈕都點不到）；容器也下移到 header 下方（index.html top-[68px]）。
    el.className = `pointer-events-none px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold shadow-lg text-center transition-all duration-300 ${colors[type] || colors.info}`;
    el.textContent = msg;
    el.dataset.durationMs = String(toastDurationMs(msg));
    // 同時最多 2 則，舊的先消失 — 多則向下疊會蓋住更多內容
    while (container.children.length >= 2) container.firstElementChild.remove();
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      setTimeout(() => el.remove(), 300);
    }, toastDurationMs(msg));
  }

  // ==================== STATE PERSISTENCE & SYNC ====================
  // v6.72 QA core P2-1：存不下來（空間滿等）要告訴家長，不靜默（sync 已先清快取重試、節流警告）
  if (Sync.setSaveErrorHandler) {
    Sync.setSaveErrorHandler((kind) => {
      showToast(kind === 'backup'
        ? '⚠️ 家長提醒：進度有存下來，但自動備份存不下去了（裝置空間可能滿了）。請清一點空間，或先匯出備份檔。'
        : '⚠️ 家長提醒：進度存不下來（裝置空間可能滿了）！先不要關 App，請清一點空間，或到家長模式匯出備份檔。', 'error');
    });
  }
  function commitState(pushCloud = true) {
    Sync.saveLocalState(state, pushCloud);
    if (pushCloud) {
      Sync.schedulePush(() => state, updateCloudUI);
    }
    renderAll();
  }

  // 公開許願池狀態（不用家庭碼）
  let publicPoolConnected = false;
  function updatePublicUI() {
    const badge = $('publicPoolStatusBadge');
    if (!badge) return;
    const st = Sync.getPublicStatus ? Sync.getPublicStatus() : 'local';
    if (st === 'synced') {
      badge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700';
      badge.textContent = '🌍 公開許願池已連線・不用家庭碼';
      publicPoolConnected = true;
    } else if (st === 'connecting') {
      badge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-amber-100 text-amber-700';
      badge.textContent = '🌍 公開許願池連線中…';
    } else if (st === 'error') {
      badge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-rose-100 text-rose-700';
      badge.textContent = '🌍 公開許願池連線異常・先存本機，連上後自動上傳';
      publicPoolConnected = false;
    } else {
      badge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-slate-100 text-slate-600';
      badge.textContent = '🌍 公開許願池・本機模式';
      publicPoolConnected = false;
    }
  }

  // v6.32 QA P1-7：公開池快照不能整份蓋掉本地 — 離線時寫的點子還沒上傳，快照裡沒有它；整份取代會把孩子的點子靜默刪掉。
  // 合併規則：快照為主，本地「標記待上傳且快照裡沒有」的點子補進來（同一顆 id 優先用快照的版本）；
  // 待上傳旗標只在「快照裡出現」時才清掉 — 上傳成功不等於快照到了，網路慢的時候可能兩者差一輪，急著清旗標會漏
  function applyPublicIdeas(ideas) {
    const byId = new Map();
    (ideas || []).forEach((it) => { if (it && it.id) byId.set(it.id, it); });
    (state.gameIdeas || []).forEach((it) => {
      if (it && it.id && it.pendingUpload && !byId.has(it.id)) byId.set(it.id, it);
    });
    state.gameIdeas = [...byId.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    state.gameIdeas.forEach((it) => { if (it.pendingUpload && (ideas || []).some((x) => x && x.id === it.id)) delete it.pendingUpload; });
    Sync.saveLocalState(state, false);
    renderAll();
  }

  function updateCloudUI() {
    const status = Sync.getStatus();
    const code = Sync.getFamilyCode();
    const dot = $('cloudStatusDot');
    const txt = $('cloudStatusText');
    const modalBadge = $('cloudModalStatusBadge');
    const connectedBox = $('cloudConnectedBox');
    const activeCode = $('cloudActiveCodeDisplay');
    // v6.66：同步狀態看得見 — 上次同步時間＋哪台裝置＋這台有沒有還沒上傳的編輯
    const infoLine = $('cloudSyncInfoLine');
    if (infoLine) {
      const info = Sync.getSyncInfo ? Sync.getSyncInfo() : {};
      const dirty = Sync.hasUnpushedChanges && Sync.hasUnpushedChanges();
      const when = info.at ? new Date(info.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '還沒成功同步過';
      const dev = info.deviceId ? (info.deviceId === Sync.LOCAL_DEVICE_ID ? '這台裝置' : '另一台裝置') : '';
      infoLine.textContent = `上次同步：${when}${dev ? '（' + dev + '）' : ''}・${dirty ? '● 這台有還沒上傳的進度' : '這台進度都上傳了'}`;
      infoLine.className = 'text-[11px] font-bold ' + (dirty ? 'text-amber-600' : 'text-slate-500');
    }

    if (status === 'synced' && code) {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-500';
      txt.textContent = `雲端 ${code}` + (Sync.hasUnpushedChanges && Sync.hasUnpushedChanges() ? ' ●未上傳' : '');
      modalBadge.className = 'text-xs font-bold px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700';
      modalBadge.textContent = `目前狀態：✅ 已與家庭空間 ${code} 即時連線`;
      connectedBox.classList.remove('hidden');
      activeCode.textContent = code;
    } else if (status === 'connecting') {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse';
      txt.textContent = '連線中...';
      modalBadge.className = 'text-xs font-bold px-3 py-2 rounded-xl bg-amber-50 text-amber-700';
      modalBadge.textContent = '目前狀態：⏳ 正在連線至雲端...';
    } else if (status === 'error') {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500';
      txt.textContent = '同步異常';
      modalBadge.className = 'text-xs font-bold px-3 py-2 rounded-xl bg-rose-50 text-rose-700';
      modalBadge.textContent = '目前狀態：⚠️ 雲端連線異常（已自動保留在本機）';
      connectedBox.classList.toggle('hidden', !code);
      if (code) activeCode.textContent = code;
    } else {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-slate-300';
      txt.textContent = '還沒連線';
      modalBadge.className = 'text-xs font-bold px-3 py-2 rounded-xl bg-slate-100 text-slate-700';
      modalBadge.textContent = '目前狀態：還沒連線（還沒綁定家庭配對碼）';
      connectedBox.classList.add('hidden');
    }
  }

  // ==================== PET HELPERS ====================
  function getCurrentPetSpec() {
    return Pets.PET_CATALOG.find((p) => p.id === state.pet.typeId) || Pets.PET_CATALOG[0];
  }

  // v6.24：每隻寵物各練各的經驗值和等級 — state.pet.xp/level 永遠是「現在這隻」的即時值，
  // 換寵物時先把舊的存進 petStats，再把新的那隻從 petStats 讀出來；沒玩過的寵物從 Lv.1、0 經驗開始
  function getPetStats(typeId) {
    if (!state.petStats || typeof state.petStats !== 'object') state.petStats = {};
    const s = state.petStats[typeId];
    return {
      xp: (s && typeof s.xp === 'number') ? s.xp : 0,
      level: (s && typeof s.level === 'number') ? s.level : 1,
      // v6.24 P1：名字也跟著 petStats 走，沒存過就回 null（呼叫方用預設名）
      name: (s && typeof s.name === 'string' && s.name) ? s.name : null
    };
  }
  function saveCurrentPetStats() {
    if (!state.petStats || typeof state.petStats !== 'object') state.petStats = {};
    // v6.24 P1：名字也跟著 petStats 走，每隻寵物各存各的名字
    state.petStats[state.pet.typeId] = { xp: state.pet.xp, level: state.pet.level, name: state.pet.name };
  }
  function loadPetStats(typeId) {
    const s = getPetStats(typeId);
    state.pet.xp = s.xp;
    state.pet.level = s.level;
    // v6.24 P1：名字跟著 petStats 走 — 沒存過名字就用預設名
    const spec = Pets.PET_CATALOG.find((p) => p.id === typeId);
    state.pet.name = s.name || (spec && spec.defaultName) || state.pet.name;
  }

  // v6.24：預設任務 id 清單 — 自動每日重置／寶箱門檻只數這些。
  // 自訂任務的 id 雖然也是 q_/b_ 開頭，但不在清單裡，所以不會被重置、不會算進寶箱。
  const DEFAULT_QUEST_IDS = new Set((Items.DEFAULT_QUESTS || []).map((q) => q.id));
  const DEFAULT_BONUS_QUEST_IDS = new Set((Items.DEFAULT_BONUS_QUESTS || []).map((q) => q.id));
  function isDefaultQuest(q) { return !!q && DEFAULT_QUEST_IDS.has(q.id); }
  function isDefaultBonusQuest(q) { return !!q && DEFAULT_BONUS_QUEST_IDS.has(q.id); }
  // v6.24 P0-2：孩子自己加的任務 — 新的有 isKidAdded 旗標；舊的用 q_kid_ 開頭認
  // （孩子加任務的 modal 從以前就用 'q_kid_' + 時間戳當 id，家長加的任務不會有這個前綴）
  function isKidAddedTask(q) { return !!q && (q.isKidAdded === true || String(q.id || '').indexOf('q_kid_') === 0); }
  function countUnfinishedKidQuests() { return state.quests.filter((q) => isKidAddedTask(q) && q.status !== 'done').length; }
  // v6.72 QA core P1-4：孩子自加任務每日星幣上限 30（經濟重算：預設每日 215＋加分 110＋寶箱 40；
  // 自加 30 約一成、願望定價 100–200 仍是家長把關的目標，不能一下午自己刷出來）。
  // 超過上限照常完成、照常讚美、開心照給，只是不再發星幣，並用圖＋話溫柔說明（不羞辱、不擋孩子加任務）。
  const KID_QUEST_DAILY_COIN_CAP = 30;
  function ensureKidQuestCoinsToday() {
    const today = getTodayKey();
    if (!state.kidQuestCoinsToday || typeof state.kidQuestCoinsToday !== 'object' || state.kidQuestCoinsToday.date !== today) {
      state.kidQuestCoinsToday = { date: today, coins: 0 };
    }
    if (!Number.isFinite(Number(state.kidQuestCoinsToday.coins))) state.kidQuestCoinsToday.coins = 0;
    return state.kidQuestCoinsToday;
  }
  function kidQuestCoinsRemaining() {
    return Math.max(0, KID_QUEST_DAILY_COIN_CAP - (Number(ensureKidQuestCoinsToday().coins) || 0));
  }
  // 任務卡上顯示的星幣要跟真的會拿到的的一致（自加任務到上限就顯示讚美，不先承諾再少給）
  function questCoinLabel(q, suffix = '') {
    if (q && q.status !== 'done' && isKidAddedTask(q)) {
      const pay = Math.min(Number(q.coins) || 0, kidQuestCoinsRemaining());
      return pay > 0 ? `⭐ +${pay}${suffix}` : '🌟 大大的讚美';
    }
    return `⭐ +${q ? q.coins : 0}${suffix}`;
  }
  function countDoneDefaultQuests() { return state.quests.filter((q) => q.status === 'done' && isDefaultQuest(q)).length; }
  // v6.24 追趕加成：帳號裡等級最高的那隻寵物（現在這隻的即時等級也要算進去，petStats 只有換寵物時才寫入）
  function getMaxPetLevel() {
    let max = state.pet.level || 1;
    const ps = state.petStats || {};
    Object.keys(ps).forEach((k) => { const lv = Number(ps[k] && ps[k].level) || 1; if (lv > max) max = lv; });
    return max;
  }
  function isCatchingUp() { return (state.pet.level || 1) < getMaxPetLevel(); }
  function getPetName(typeId) {
    if (typeId === state.pet.typeId) return state.pet.name;
    const s = getPetStats(typeId);
    return (s && s.name) || (Pets.PET_CATALOG.find((p) => p.id === typeId) || {}).defaultName || '';
  }

  // ==================== v6.49 寵物圖鑑＋每週新品（長尾評估 §二／§三，Shi 2026-12-12 23:18 批准專家版） ====================
  // 圖鑑：併進換寵物畫面，每隻朋友 3 個階段格；亮格＝第一次到達該階段（Lv.1／Lv.3／Lv.5），
  // 只留日期紀錄＋寵物一句話，不發星幣、不寫差距、集滿不設大獎（亮格發錢會加重星幣盈餘）。
  // dexSeen 永久保留：任務反悔還原等級，圖鑑不暗回去（慶祝不收回）。
  function ensureDexSeen() {
    if (!state.dexSeen || typeof state.dexSeen !== 'object') state.dexSeen = {};
    // 注意：這裡不自動補現在這隻的格子 — 補格子是 markDexStage 的事（要記日期），
    // 自動升格會搶在標記前把格子亮掉、日期就記不到了。顯示端需要時用 backfillDexEntry 補（不假造日期）。
    Object.values(state.dexSeen).forEach((cur) => {
      if (cur && typeof cur === 'object' && (!cur.dates || typeof cur.dates !== 'object')) cur.dates = {};
    });
    return state.dexSeen;
  }
  // 顯示端補齊：現在這隻若不在圖鑑（舊存檔／遠端舊狀態），照目前階段補進去，日期留空不假造
  function backfillDexEntry(petId, stage) {
    const dex = ensureDexSeen();
    if (!petId) return;
    const cur = dex[petId];
    if (!cur || typeof cur !== 'object') dex[petId] = { stage: Math.min(Math.max(stage || 1, 1), 3), dates: {} };
    else if (typeof cur.stage !== 'number' || cur.stage < stage) cur.stage = Math.min(stage, 3);
  }
  // 亮一格：只往上亮、日期只記第一次。回傳 true 表示這次真的新亮了格。
  function markDexStage(petId, stage) {
    if (!petId || !(stage >= 1)) return false;
    const dex = ensureDexSeen();
    const cur = dex[petId];
    if (!cur || typeof cur !== 'object') {
      const dates = {};
      dates[Math.min(stage, 3)] = getTodayKey();
      dex[petId] = { stage: Math.min(stage, 3), dates };
      return true;
    }
    if (!cur.dates || typeof cur.dates !== 'object') cur.dates = {};
    if ((cur.stage || 0) >= stage) return false;
    cur.stage = Math.min(stage, 3);
    if (!cur.dates[cur.stage]) cur.dates[cur.stage] = getTodayKey();
    return true;
  }
  function dexStageOf(petId) {
    const dex = ensureDexSeen();
    const cur = dex[petId];
    return (cur && typeof cur.stage === 'number') ? Math.min(Math.max(cur.stage, 0), 3) : 0;
  }
  function dexLitCount() {
    return (Pets.PET_CATALOG || []).reduce((sum, p) => sum + dexStageOf(p.id), 0);
  }
  // 7–9 歲（89／未設定年齡）才看亮格數與日期；4–6 歲只看圖（數字與日期小字對小小孩是壓力不是資訊）
  function dexShowsNumbers() { const b = getAgeBand(); return b === '89' || b === 'all'; }
  function dexDateLabel(dateKey) {
    if (!dateKey || typeof dateKey !== 'string') return '';
    const parts = dateKey.split('-');
    if (parts.length !== 3) return '';
    return `${Number(parts[1])} 月 ${Number(parts[2])} 日長大`;
  }

  // 每週新品：輪換的是聚光燈不是販售期。每週一聚光一件（spotlightFrom＝那週週一），
  // 那週之前商店看不到（存量保密）；聚光那週只在商店頂卡買（家長暫停就先休息、下一週進分類）；
  // 過了那週永久進正常分類、永不下架、無倒數無推播。已買的永遠看得到、穿得上（不沒收）。
  function weeklyItemsOn() { return !state.profile || state.profile.weeklyItemsOn !== false; }
  function isWeeklyItem(item) { return !!(item && item.spotlightFrom); }
  function weeklyItemReleased(item, todayKey = getTodayKey()) {
    return !isWeeklyItem(item) || todayKey >= item.spotlightFrom;
  }
  function addDaysKey(dateKey, days) {
    const parts = String(dateKey).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    d.setDate(d.getDate() + days);
    return getTodayKey(d);
  }
  // v6.53 H4：聚光擴到家具（第二季衣櫥／家具交替）。第二季衣櫥 item-69～74 還沒設計進目錄時，
  // 那些週 currentSpotlightItem 自然回 null、頂卡安靜不出現（跳過不硬湊），家具週照常聚光。
  function spotlightCatalog() {
    return [...(Items.WARDROBE_ITEMS || []), ...(Items.FURNITURE_ITEMS || [])];
  }
  function isFurnitureSpotlight(item) {
    return !!(item && (Items.FURNITURE_ITEMS || []).some((f) => f.id === item.id));
  }
  // 本週聚光的那一件（聚光週＝spotlightFrom 起 7 天）；季前／季後回 null，頂卡安靜不出現
  function currentSpotlightItem(todayKey = getTodayKey()) {
    return spotlightCatalog().find((i) => isWeeklyItem(i)
      && todayKey >= i.spotlightFrom && todayKey < addDaysKey(i.spotlightFrom, 7)) || null;
  }
  function hasNextSpotlight(todayKey = getTodayKey()) {
    return spotlightCatalog().some((i) => isWeeklyItem(i) && i.spotlightFrom > todayKey);
  }
  // 家具格子看不看得到這件（同衣櫥規則）：未聚光的先保密；聚光當週只在頂卡（已買的例外）
  function furnitureItemVisible(item, owned, todayKey = getTodayKey()) {
    if (!isWeeklyItem(item)) return true;
    if ((owned || []).includes(item.id)) return true;
    if (!weeklyItemReleased(item, todayKey)) return false;
    const spot = currentSpotlightItem(todayKey);
    return !(spot && spot.id === item.id);
  }
  // 衣櫥格子看不看得到這件：未聚光的先保密；聚光當週只在頂卡（已買的例外，永遠能換上／卸下）
  function wardrobeItemVisible(item, owned, todayKey = getTodayKey()) {
    if (!isWeeklyItem(item)) return true;
    if ((owned || []).includes(item.id)) return true;
    if (!weeklyItemReleased(item, todayKey)) return false;
    const spot = currentSpotlightItem(todayKey);
    return !(spot && spot.id === item.id);
  }
  // 聚光紀錄跟著日期走（跨裝置以 weekKey 比對、舊的被新的取代不回退）；只寫紀錄，不在 render 裡 commit
  function syncSpotlightRecord(todayKey = getTodayKey()) {
    if (!state.shopSpotlight || typeof state.shopSpotlight !== 'object') state.shopSpotlight = { weekKey: null, itemId: null };
    const spot = currentSpotlightItem(todayKey);
    const weekKey = spot ? spot.spotlightFrom : null;
    if (state.shopSpotlight.weekKey !== weekKey || state.shopSpotlight.itemId !== (spot ? spot.id : null)) {
      state.shopSpotlight = { weekKey, itemId: spot ? spot.id : null };
    }
    return spot;
  }

  // v6.24 P0-1：自動每日重置 — 開機比對 lastResetDate，不是今天就把 15 個預設日常＋4 個預設加分
  // 變回未完成；自訂任務、星幣、經驗、等級、totalDone 全部不動；每日寶箱跟著重開；
  // 飢餓度每天降 25（P1-2，肚子餓的狀態每天都會出現一次），開心度每天降 15（v6.28：以前開心度只加不減，開心低的「想想」台詞幾乎永遠觸發不到；每天扣一點，寵物才有機會在需要的時候說出方法）。
  // 回傳 true 表示今天是新的一天。
  function runDailyResetIfNeeded() {
    const today = getTodayKey();
    if (state.lastResetDate === today) return false;
    const resetOne = (q, isDefault) => {
      if (!isDefault) return;
      // v6.32 QA P1-1：每天重置要把往後挪的時間還原 — 只還原「真的被挪過」的任務（rescheduled 或 origTime 還在），
      // 不管今天做完沒做完（被挪的任務當下還是未完成，重置時不能因為 status 已經是 todo 就跳過）；
      // 優先用挪之前存的 origTime；沒有 origTime 的舊漂移任務，從預設任務表拿回原始時間（家長沒有改時間的介面，所以預設表就是原始時間）
      if (q.rescheduled || q.origTime) {
        if (q.origTime) q.time = q.origTime;
        else {
          const defList = isDefaultQuest(q) ? Items.DEFAULT_QUESTS : Items.DEFAULT_BONUS_QUESTS;
          const def = (defList || []).find((d) => d.id === q.id);
          if (def && def.time) q.time = def.time;
        }
        delete q.origTime;
        delete q.rescheduled;
      }
      if (q.status === 'todo') return;
      q.status = 'todo';
      q.completedAt = null;
      q.stampBonusGiven = false;
      delete q._undoSnapshot;
      delete q._undoUntil;
    };
    state.quests.forEach((q) => resetOne(q, isDefaultQuest(q)));
    state.bonusQuests.forEach((q) => resetOne(q, isDefaultBonusQuest(q)));
    state.dailyChestOpenedDate = null;
    state.kidQuestCoinsToday = { date: today, coins: 0 }; // v6.72：自加任務星幣上限每天重新算
    state.pet.hunger = Math.max(0, (state.pet.hunger || 0) - 25);
    state.pet.happiness = Math.max(0, (state.pet.happiness || 0) - 15); // v6.28：開心度每天降 15（判斷值，見上）
    state.pet.energy = 100; // v6.30：新的一天 — 晚上睡了一覺，活動力補滿（跟飢餓／開心每天降同一個位置）
    state.lastResetDate = today;
    return true;
  }

  function addPetXp(amount) {
    // v6.24 追趕加成：現在這隻等級低於帳號最高等級時，經驗 ×2 直到追上
    const amt = isCatchingUp() ? amount * 2 : amount;
    // v6.24 滿級溢出：已經第三階段（Lv.5 以上）的寵物不再升級，多餘的經驗每滿 100 換 20 星幣
    if (Pets.getEvolutionStage(state.pet.level) >= 3) {
      state.pet.xp += amt;
      let converted = 0;
      while (state.pet.xp >= 100) { state.pet.xp -= 100; state.coins += 20; converted += 20; }
      if (converted > 0) showToast(`${phaseAtLeast(getDayPhase(), 'quieting') ? '🌙' : '🌟'} ${state.pet.name}已經最厲害了！多餘的經驗變成 +${converted} ⭐ 星幣囉！`, 'success');
      return;
    }
    const oldStage = Pets.getEvolutionStage(state.pet.level);
    state.pet.xp += amt;
    let leveledUp = false;
    while (state.pet.xp >= Pets.getXpNeeded(state.pet.level)) {
      state.pet.xp -= Pets.getXpNeeded(state.pet.level);
      state.pet.level += 1;
      leveledUp = true;
    }
    if (leveledUp) {
      const spec = getCurrentPetSpec();
      const stage = Pets.getEvolutionStage(state.pet.level);
      // v6.49 圖鑑：進化當下亮格＋留日期（晚間也照亮，紀錄不延後；大慶祝照 v6.45 延到早上）
      if (stage > oldStage) { markDexStage(state.pet.typeId, stage); addHeightMark(stage); } // v6.53 H3：進化當下身高尺多一個記號（有買尺才記，沒買的買時回填）
      // v6.2：升到新階段就是進化 — 換造型、變大隻，要特別慶祝
      // v6.45：B−120 後升級／進化獎勵照常入帳、造型照常換，只把大彩帶與秀延到早上（小徽章先確認）
      if (getStimulationPolicy().deferBigCelebration) {
        if (stage > oldStage) {
          queueBigCelebration('evolution', `${state.pet.name}進化成「${spec.evolutions[stage - 1]}」`);
          showToast(`🌟 ${state.pet.name}進化成「${spec.evolutions[stage - 1]}」了！明天早上我們一起慶祝喔。`, 'success');
        } else {
          queueBigCelebration('levelup', `${state.pet.name}升到 Lv.${state.pet.level}`);
          showToast(`🌟 ${state.pet.name}升到 Lv.${state.pet.level} 了！明天早上我們一起慶祝喔。`, 'success');
        }
        spawnStarBadge();
      } else {
        playTone([523, 659, 784, 1046], 0.2);
        fireConfetti(true);
        if (stage > oldStage) {
          showToast(`🎉 進化了！${state.pet.name} 變成「${spec.evolutions[stage - 1]}」了！變大隻了，也變厲害了！`, 'success');
          // v6.49 圖鑑亮格的一句話放泡泡：等慶祝動作說完再說（toast 會被讚美擠掉、泡泡會被動作台詞蓋掉）
          // 讚美綁陪伴過程，不綁速度、不發星幣
          const dexPetId = state.pet.typeId, dexStage = stage;
          setTimeout(() => {
            if (state.pet.typeId !== dexPetId || isPetAsleep() || isNapping()) return;
            const dexBubble = $('petSpeechBubble');
            if (dexBubble) { dexBubble.textContent = `你陪我長到第${['一', '二', '三'][dexStage - 1]}階段了，謝謝你慢慢陪我。`; setBubbleOverride(8000); }
          }, 2600);
        } else {
          showToast(`🌟 恭喜！${state.pet.name} 升到 Lv.${state.pet.level}（${spec.evolutions[stage - 1]}）！`, 'success');
        }
      }
    }
  }

  let lastParticleAt = 0;
  function spawnPetParticle(emoji) {
    if (prefersReducedMotion()) return; // v6.36：減少動態偏好不噴粒子
    if (typeof napState !== 'undefined' && napState && emoji !== '💤') return; // v6.43：小睡中只冒 💤，不吵牠
    // v6.45：粒子走政策 — B−120 減量（同一波只冒第一顆）、B−90 只一顆、B−60 後不冒（💤 睡覺符號除外）
    const particlePolicy = getStimulationPolicy().particles;
    if (emoji !== '💤') {
      if (particlePolicy === 'none') return;
      const nowMs = Date.now();
      if (particlePolicy === 'reduced' && nowMs - lastParticleAt < 700) return;
      if (particlePolicy === 'one' && nowMs - lastParticleAt < 2000) return;
      lastParticleAt = nowMs;
    }
    const layer = $('petParticleLayer');
    if (!layer) return;
    const span = document.createElement('span');
    span.textContent = emoji;
    span.className = 'float-particle absolute text-2xl sm:text-3xl';
    span.style.left = `${30 + Math.random() * 40}%`;
    span.style.top = `${25 + Math.random() * 30}%`;
    layer.appendChild(span);
    setTimeout(() => span.remove(), 1000);
  }

  function bouncePet() {
    if (typeof napState !== 'undefined' && napState) return; // v6.43：小睡中不蹦跳
    if (phaseAtLeast(getDayPhase(), 'quieting')) return; // v6.45：B−120 後不彈跳（玩具／摸頭／換裝／購買全站一致）
    const img = $('petMainImg');
    if (!img) return;
    img.classList.remove('animate-pet-happy');
    void img.offsetWidth;
    img.classList.add('animate-pet-happy');
  }

  // v6.30：寵物活動力 0–100 — 舊存檔沒有這欄就當 100（滿的），第一次開機不會突然變累。
  // v6.43 消耗端重算（專家盤點：慶祝扣能是全站最大消耗，「做完任務所以累了」敘事是反的）：
  // 做完任務慶祝 0、玩玩具（裝備＋場景統一）−4、點寵物 −2、摸頭 −1、換裝轉圈 −2。
  // 硬規則不變：活動力低永遠不擋孩子 — 所有按鈕照常能按，玩耍照常有獎勵（每天 3 次預算不變），累了只是提醒休息。
  const ENERGY_TIRED_BELOW = 30;
  function getPetEnergy() { return typeof state.pet.energy === 'number' ? state.pet.energy : 100; }
  function isPetTired() { return getPetEnergy() < ENERGY_TIRED_BELOW; }
  function drainEnergy(amount) { state.pet.energy = Math.max(0, getPetEnergy() - amount); }

  // v6.43 小睡陪伴模式（Shi：休息瞬間恢復沒有遊戲性；專家方案 A）— 按休息，寵物蜷起來睡，
  // 活動力每秒 +1 看得見地慢慢回，單次最多 +50／50 秒自動醒，睡到 100 也自動醒；
  // 孩子隨時按「叫醒牠」，已回的保留、不扣不責備；小睡中可以離開去做任務、去別的頁面，背景繼續睡；
  // 沒有冷卻（時間本身就是成本）。小睡狀態只放記憶體、不進 state／schema：App 關掉再開小睡直接結束，
  // 能量停在已回的值，不補算不倒扣。每 5 秒或醒來才 commit，避免每秒同步風暴。
  const NAP_MAX_GAIN = 50;
  let napState = null; // { startedAt, startEnergy, gained, line, timer, lastCommitGain }
  function isNapping() { return !!napState; }
  function napBubbleLine() {
    return napState ? napState.line : '';
  }
  function showNapQuietLine() {
    // 小睡中點寵物／摸頭／玩玩具：只輕聲提醒，不醒、不扣、不給獎勵 — 教「別人休息時我們放輕」
    if (napState) napState.line = `💤 噓～${state.pet.name}在睡覺，我們小聲一點`;
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = napBubbleLine();
    spawnPetParticle('💤');
  }
  function updateNapDom() {
    const energyNow = getPetEnergy();
    const bar = $('petEnergyBar');
    if (bar) bar.style.width = `${energyNow}%`;
    const txt = $('petEnergyText');
    if (txt) txt.textContent = '小睡中，活動力慢慢回來…';
    const restText = $('btnPetRestText');
    if (restText) restText.textContent = '☀️ 叫醒牠';
  }
  function startNap() {
    if (napState) return; // 連按休息不疊加（小睡中那顆按鈕是「叫醒牠」）
    if (isPetAsleep()) { showSleepSoftLine(); return; }
    if (getPetEnergy() >= 100) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = '我現在精神滿滿，不用休息喔！我們一起玩吧！';
      setBubbleOverride(8000);
      showToast('活動力滿滿，不用休息喔！', 'info');
      return;
    }
    napState = {
      startedAt: Date.now(),
      startEnergy: getPetEnergy(),
      gained: 0,
      line: `💤 ${state.pet.name}小睡一下，活動力會慢慢回來。你可以去做別的事，想叫醒牠就按「叫醒牠」。`,
      timer: null,
      lastCommitGain: 0
    };
    if (mainPetGif) { clearTimeout(mainPetGif.timer); mainPetGif = null; }
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = napState.line;
    setBubbleOverride(8000);
    spawnPetParticle('💤');
    updatePetMainImage();
    renderPetPane();
    napState.timer = setInterval(napTick, 1000);
  }
  function napTick() {
    if (!napState) return;
    if (isPetAsleep()) { endNap('night'); return; } // 睡到晚上 21:45：小睡交給大睡覺，能量保留
    // 用牆鐘算（切頁／鎖屏回來照算，不靠計時器跳了幾次）
    const elapsedGain = Math.floor((Date.now() - napState.startedAt) / 1000);
    const targetGain = Math.min(NAP_MAX_GAIN, Math.max(0, elapsedGain));
    const prevEnergy = getPetEnergy();
    const nextEnergy = Math.min(100, napState.startEnergy + targetGain);
    napState.gained = targetGain;
    state.pet.energy = Math.max(prevEnergy, nextEnergy);
    // 里程碑台詞：身體訊號要有語言，孩子才學得會說「我有點累了」
    const milestones = [
      { at: 30, line: '好一點了…' },
      { at: 70, line: '精神回來囉' }
    ];
    for (const m of milestones) {
      if (prevEnergy < m.at && state.pet.energy >= m.at && state.pet.energy < 100) {
        napState.line = `💤 ${m.line}`;
        const bubble = $('petSpeechBubble');
        if (bubble) bubble.textContent = napState.line;
        setBubbleOverride(8000);
      }
    }
    updateNapDom();
    if (state.pet.energy >= 100) { endNap('full'); return; }
    if (targetGain >= NAP_MAX_GAIN) { endNap('cap'); return; }
    if (targetGain - napState.lastCommitGain >= 5) {
      napState.lastCommitGain = targetGain;
      commitState(true); // 每 5 秒存一次就好，不每秒同步
    }
  }
  function endNap(reason) {
    if (!napState) return;
    clearInterval(napState.timer);
    const gained = napState.gained;
    napState = null;
    const lines = {
      full: '睡飽了！謝謝你讓我休息',
      cap: '睡飽一下下囉，謝謝你讓我休息！',
      early: '睡一下下也很好，謝謝你',
      night: '',
      care: '' // 被食物香醒：台詞留給吃東西，不另外跳休息訊息
    };
    commitState(true); // 醒來時把已回的能量存下來（提前醒也保留，不扣）
    updatePetMainImage();
    const line = lines[reason] || lines.early;
    if (line && !isPetAsleep()) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = line;
      setBubbleOverride(8000);
      if (gained > 0) showToast(`💤 ${state.pet.name}休息好了，活動力回來 ${gained} 點！`, 'success');
    }
  }
  // v6.30：睡醒補滿 — App 開著跨過 06:00（睡著→醒來）時補滿；新的一天開機則由每日重置補滿
  let wasAsleepAtBoot = false;
  function checkWakeRestore() {
    const asleep = isPetAsleep();
    if (wasAsleepAtBoot && !asleep) {
      state.pet.energy = 100;
      commitState(true);
      showToast(`☀️ 早安！${state.pet.name}睡了一覺，活動力補滿囉！`, 'success');
    }
    wasAsleepAtBoot = asleep;
  }

  function playWithEquippedToy() {
    const toyId = state.pet.equipped && state.pet.equipped.toy;
    if (!toyId) {
      activeWardrobeSlot = 'toy';
      renderWardrobe();
      showToast('先去下方「🧸 互動玩具」區挑一個玩具給星寵吧！', 'info');
      return;
    }
    const toy = Items.WARDROBE_ITEMS.find((i) => i.id === toyId);
    if (!toy) return;
    if (isPetAsleep()) { showSleepSoftLine(); return; } // v6.26：睡著了不玩玩具，泡泡不換
    if (isNapping()) { showNapQuietLine(); return; } // v6.43：小睡中不玩玩具，想玩先叫醒牠
    // v6.45：B−120 後玩具改抱抱陪伴 — 不彈跳、不播玩耍 GIF、不噴粒子，獎勵與活動力規則不變、不因晚間少給
    const eveningToy = phaseAtLeast(getDayPhase(), 'quieting');
    playToySound(toy); // v6.79：每個玩具自己的音效（音樂盒小旋律）
    bouncePet();
    showMainPetGif(eveningToy ? 'read' : 'play', eveningToy ? 2000 : 2600); // v6.35：跟玩具玩，主圖播正在玩的動畫；晚間改看書陪伴
    drainEnergy(4); // v6.43：跟玩具玩一次，活動力 −4（裝備玩具與場景玩具統一；累了也照玩照拿獎勵）
    spawnPetParticle(toy.emoji);
    spawnPetParticle('✨');
    $('petSpeechBubble').textContent = eveningToy ? `抱著${toy.name}，我們一起安靜陪著。` : (toy.playMsg || '這個玩具好好玩喔！');
    setBubbleOverride(8000); // v6.25：玩玩具的訊息先留著，平時台詞 8 秒後再回來
    // v6.0：玩耍獎勵每天最多 3 次，超過只能玩、沒有開心度與經驗
    if (usePlayReward()) {
      state.pet.happiness = Math.min(100, state.pet.happiness + 8);
      commitState(true);
      showToast(eveningToy ? `🌙 抱著${toy.name}陪${state.pet.name}，開心度 +8` : `${toy.emoji} ${state.pet.name}玩得好開心！開心度 +8`, 'success');
    } else {
      commitState(true);
      showToast(eveningToy ? `🌙 抱著${toy.name}陪${state.pet.name}。今天的玩耍獎勵已經拿滿 3 次了，明天再一起玩。` : `${toy.emoji} ${state.pet.name}玩得好開心！今天的玩耍獎勵已經拿滿 3 次了，想拿經驗要去做任務喔 💪`, 'success');
    }
  }

  // ==================== QUEST & CHEST LOGIC ====================
  function recordTodayCompletion(minutes = 0) {
    const today = getTodayKey();
    if (!state.dailyLog[today]) state.dailyLog[today] = { doneCount: 0, minutes: 0 };
    state.dailyLog[today].doneCount += 1;
    state.dailyLog[today].minutes += minutes;
    state.focusMinutesTotal = (state.focusMinutesTotal || 0) + minutes;
  }

  // v6.23 獎勵經濟統籌：星幣只看分鐘數和要不要媽媽陪做；經驗是星幣的一半（捨去到 5 的倍數）
  // 之後所有地方都呼叫這兩個函式，不要再有任何地方手寫星幣／經驗數字。
  function calcTaskCoins(minutes, withMom, isBonus) {
    const base = 5 + 5 * Math.ceil(Math.max(1, Number(minutes) || 5) / 5) + (withMom ? 5 : 0);
    return isBonus ? base * 2 : base;
  }
  function calcTaskXp(coins) {
    return Math.floor(coins / 2 / 5) * 5;
  }

  // v5.2 P0-1 即時獎勵：孩子點「完成了」當下立刻給星幣，不等家長蓋章。
  // 家長蓋章改為「加碼讚美」：+2 星幣＋一句具體讚美，晚蓋也沒關係。
  // 原理：ADHD 延遲厭惡，延遲的獎勵價值幾乎歸零；等蓋章才有幣＝懲罰努力。
  // v6.17 專家 review P0-2：專注分鐘只算真的在專注畫面裡花的時間 — focusMinutesToCredit 由呼叫方傳入
  // （專注畫面完成時傳實際經過的分鐘；卡片直接完成傳 0），不再用任務的表定分鐘數灌水。
  function awardTaskCompletion(kind, taskId, forceInstant = false, focusMinutesToCredit = 0) {
    const list = kind === 'bonus' ? state.bonusQuests : state.quests;
    const task = list.find((q) => q.id === taskId);
    if (!task) return;
    if (task.status === 'done') return;
    // v6.78：00:00–06:00 任務不開張 — 函式層也擋（殘留按鈕／舊畫面點了不發星幣），
    // 溫柔回應不裝死；六點後全額照常，不扣任何東西。
    if (tasksSleeping() && !parentModeOn()) { showToast('🌙 星寵還在睡覺，太陽出來我們再一起開始喔。', 'info'); speakSleepTasksLine(); return; } // 家長模式不受清晨限制

    // v6.17 專家 review P0-1：先存一張「反悔快照」，120 秒內按「按錯了？」可以完整還原
    // （星幣、經驗、等級、開心度、完成數、專注分鐘、今日紀錄都還原；還原只允許是「最近一次完成」的那個任務，
    // 這樣中間沒有別的任務完成，就不會誤還原到別人的獎勵；動態往後挪的時間不還原，反正不扣分）
    const todayKey0 = getTodayKey();
    task._undoSnapshot = {
      status: task.status,
      coins: state.coins,
      petXp: state.pet.xp,
      petLevel: state.pet.level,
      happiness: state.pet.happiness,
      energy: getPetEnergy(), // 反悔快照含活動力（v6.43 慶祝不再扣能，快照照留，整筆還原才完整）
      totalDone: state.pet.totalDone || 0,
      focusMinutesTotal: state.focusMinutesTotal || 0,
      dailyLog: state.dailyLog[todayKey0] ? { ...state.dailyLog[todayKey0] } : null,
      pendingCelebrations: ensurePendingCelebrations().length, // v6.45：反悔時把這次完成排進去的延後慶祝一起收回，早上不慶祝沒發生的事
      kidQuestCoinsToday: { ...ensureKidQuestCoinsToday() } // v6.72：反悔時自加任務今日已領也還原（上限不被反悔吃掉）
    };
    task._undoUntil = Date.now() + UNDO_WINDOW_MS; // v6.43：反悔窗 60→120 秒，家長常不在旁邊

    // 1) 立刻給獎勵：星幣、寵物開心、經驗值、音效、彩帶，全部在數秒內到帳
    task.status = 'done';
    task.completedAt = Date.now();
    task.stampBonusGiven = false;
    // v6.72 P1-4：自加任務星幣每日上限 — 部分到頂就給到頂的那幾顆，超過照常讚美不發幣
    const nominalCoins = Math.max(0, Number(task.coins) || 0);
    let paidCoins = nominalCoins;
    if (isKidAddedTask(task)) {
      paidCoins = Math.min(nominalCoins, kidQuestCoinsRemaining());
      ensureKidQuestCoinsToday().coins += paidCoins;
    }
    const kidCapReached = isKidAddedTask(task) && paidCoins < nominalCoins;
    state.coins += paidCoins;
    state.pet.happiness = Math.min(100, state.pet.happiness + 2); // v6.31 遊戲邏輯 P1-1：做任務開心 +10 → +2 — 每天 −15 才追得上，想想台詞才會在正常遊玩時出現；開心度不連星幣／經驗，零經濟影響
    // v6.24.1：孩子自加任務不算進場景解鎖的累計次數（不然自己加幾個簡單任務就能刷開場景）
    if (!isKidAddedTask(task)) state.pet.totalDone = (state.pet.totalDone || 0) + 1;
    // v6.24 P0-2：孩子自加任務只有星幣、沒有經驗（家長加的任務照舊有經驗，家長就是把關的人）
    if (!isKidAddedTask(task)) addPetXp(calcTaskXp(task.coins)); // v6.23：經驗從任務星幣推導，不再各寫一個數字
    recordTodayCompletion(focusMinutesToCredit);
    playTone([523, 659, 784], 0.15);
    fireConfetti(false);
    // v6.3：做完任務寵物開心蹦跳一下
    playPetAction(celebrationActionId(), { tone: false }); // v6.43：慶祝不扣活動力（成就時刻不該是最大消耗）；19:45 後改伸懶腰不青蛙跳（晚上梯度）；小睡中不跳、不吵醒
    // v6.7：記一筆本週總結用的事件（晚幾分鐘完成也記，之後才能看出哪個任務最常卡住）
    logWeeklyEvent({ kind: 'done', taskId, title: task.title, routine: task.routine || null, lateMin: lateMinutesFor(task), coins: paidCoins });
    commitState(true);
    // v6.6 Quick wins：具體讚美 — 說出孩子做了什麼，輪換著說，順便用語音唸出來
    const praise = pickPraise(task.title);
    speakTask(praise);
    showToast(kidCapReached
      ? `🌟⭐⭐⭐ ${praise} 今天自己加的任務星星拿滿 ${KID_QUEST_DAILY_COIN_CAP} 顆了，做得好！明天還有新的星星等你。${paidCoins > 0 ? `這次先拿 +${paidCoins} ⭐。` : ''}`
      : `${phaseAtLeast(getDayPhase(), 'quieting') ? '🌙' : '🎉'} ${praise} 立刻獲得 +${paidCoins} ⭐ 星幣！`, 'success');
    // v6.20：做完任務可能剛好打開一個新場景（累計完成數到了就慶祝＋自動換過去）
    checkSceneUnlocks();
    // v5.6 P0-3：晚做完不扣分，同一時段後面的任務自動往後挪
    if (kind === 'daily') rescheduleAfterLateCompletion(task);

    // 2) 需要家長看一眼的任務：不擋獎勵，只彈出「加碼讚美」邀請，媽媽不在也沒關係
    // v6.45：B−60 睡前儀式不彈蓋章邀請打斷流程，家長晚點在家長模式補蓋就好
    if (!forceInstant && (task.requiresApproval || task.withMom) && !phaseAtLeast(getDayPhase(), 'ritual')) {
      pendingStampTask = { kind, id: taskId };
      $('momStampTitle').textContent = `太棒了！「${task.title}」已經拿到 +${paidCoins} ⭐ 囉！`;
      $('momStampDesc').textContent = `星幣已經給孩子了，不用等蓋章。${state.profile.helperName || '媽媽'}如果在旁邊，可以按「蓋章加碼」再送 +2 ⭐ 和一句讚美；不在也沒關係，晚點在家長模式也能補蓋。`;
      $('momStampModal').classList.remove('hidden');
    }
  }

  // v6.17 專家 review P0-1：「按錯了？」反悔 — 120 秒內、且是最近一次完成的任務，才能還原
  function canUndoTask(task) {
    if (!task || task.status !== 'done' || !task._undoSnapshot || !task.completedAt) return false;
    if (Date.now() > (task._undoUntil || 0)) return false;
    const all = [...state.quests, ...state.bonusQuests].filter((t) => t.status === 'done' && t.completedAt);
    const latest = all.length ? Math.max(...all.map((t) => t.completedAt)) : 0;
    return task.completedAt >= latest;
  }
  function undoTaskCompletion(kind, taskId) {
    const list = kind === 'bonus' ? state.bonusQuests : state.quests;
    const task = list.find((q) => q.id === taskId);
    if (!task || !canUndoTask(task)) {
      showToast('已經超過可以反悔的時間，或是之後又完成了別的任務囉！', 'info');
      return;
    }
    const s = task._undoSnapshot;
    // v6.32 QA P1-3：反悔要完整逆轉整個交易 — 120 秒內如果買了東西，先把那些東西收回來（退錢＋收回物品／場景／願望券），
    // 再還原任務快照；順序不能反：先退購買（錢回到完成後的水位），快照再把錢設回完成前 — 最後星幣跟快照一致，東西也沒了
    // v6.72：用 >=（完成與購買同一毫秒也要收回，寧可安全方向，不留免費漏洞）
    const boughtAfter = shopPurchases.filter((p) => p.at >= (task.completedAt || 0));
    if (boughtAfter.length) {
      boughtAfter.slice().reverse().forEach((p) => reverseShopPurchase(p));
      shopPurchases = shopPurchases.filter((p) => p.at < (task.completedAt || 0));
      persistShopPurchases();
    }
    state.coins = s.coins;
    state.pet.xp = s.petXp;
    state.pet.level = s.petLevel;
    state.pet.happiness = s.happiness;
    if (typeof s.energy === 'number' && !isNapping()) state.pet.energy = s.energy; // 小睡中反悔任務不把小睡回的能量倒扣回去
    state.pet.totalDone = s.totalDone;
    state.focusMinutesTotal = s.focusMinutesTotal;
    if (typeof s.pendingCelebrations === 'number') ensurePendingCelebrations().length = Math.min(ensurePendingCelebrations().length, s.pendingCelebrations);
    if (s.kidQuestCoinsToday && typeof s.kidQuestCoinsToday === 'object') state.kidQuestCoinsToday = { ...s.kidQuestCoinsToday }; // v6.72
    const today = getTodayKey();
    if (s.dailyLog) state.dailyLog[today] = s.dailyLog; else delete state.dailyLog[today];
    // 還原前先把這次完成的本週紀錄拿掉（只拿掉這個任務的那一筆，之後的其他紀錄不受影響）
    for (let i = state.weeklyLogs.length - 1; i >= 0; i--) {
      if (state.weeklyLogs[i].kind === 'done' && state.weeklyLogs[i].taskId === taskId) { state.weeklyLogs.splice(i, 1); break; }
    }
    // 如果 120 秒內家長已經蓋了加碼讚美（+2 星幣、+5 開心），一起扣回來
    if (task.stampBonusGiven) {
      state.coins = Math.max(0, state.coins - 2);
      state.pet.happiness = Math.max(0, state.pet.happiness - 5);
    }
    task.status = s.status;
    task.completedAt = null;
    task.stampBonusGiven = false;
    delete task._undoSnapshot;
    delete task._undoUntil;
    commitState(true);
    renderAll();
    showToast(boughtAfter.length ? '好，已經幫你改回未完成囉！剛剛買的東西也一起收回來了，星幣都算好了喔！' : '好，已經幫你改回未完成囉！', 'info');
  }

  // v6.32 兒童 UI #3 P0-1：商店購買的收據與整筆退回 — 每一筆購買（衣櫥／照顧／場景／願望／家具／房間皮）都留一張收據，
  // 120 秒內可以整筆退回：退錢＋收回物品，回到買之前的樣子。
  // v6.72 QA core P1-3：收據跟著 state 存檔／同步（與任務反悔快照一起跨重開、跨裝置），
  // 「完成→買東西→重開→反悔」時期間的購買照樣被收回，不再免費。過期收據在載入消毒時清掉。
  function persistShopPurchases() {
    state.shopPurchases = shopPurchases;
  }
  function scheduleShopUndoExpiry() {
    clearTimeout(shopUndoTimer);
    if (!shopPurchases.length) return;
    const latestAt = Math.max(...shopPurchases.map((p) => Number(p.at) || 0));
    const wait = Math.max(0, latestAt + UNDO_WINDOW_MS + 1000 - Date.now());
    shopUndoTimer = setTimeout(() => {
      shopPurchases = shopPurchases.filter((p) => Date.now() - p.at <= UNDO_WINDOW_MS);
      persistShopPurchases();
      renderPetPane();
      renderWishlistPane();
    }, wait);
  }
  // 開機／套用遠端／匯入後，把存檔裡的收據接回來（只留反悔窗內的）
  function hydrateShopPurchases() {
    shopPurchases = (Array.isArray(state.shopPurchases) ? state.shopPurchases : [])
      .filter((p) => p && Number.isFinite(Number(p.at)) && Date.now() - Number(p.at) <= UNDO_WINDOW_MS)
      .sort((a, b) => Number(b.at) - Number(a.at));
    persistShopPurchases();
    scheduleShopUndoExpiry();
  }
  function recordShopPurchase(receipt) {
    receipt.at = Date.now();
    shopPurchases.unshift(receipt);
    shopPurchases = shopPurchases.filter((p) => Date.now() - p.at <= UNDO_WINDOW_MS).slice(0, 20);
    persistShopPurchases(); // 呼叫端隨後 commitState，收據跟著這筆購買一起存檔／同步
    scheduleShopUndoExpiry();
  }
  function latestUndoablePurchase() {
    const p = shopPurchases[0];
    return (p && Date.now() - p.at <= UNDO_WINDOW_MS) ? p : null;
  }
  // 整筆退回一筆購買：退錢＋收回物品／場景／願望券，回到買之前的樣子。
  // 注意：活動力慶祝扣的 3 點不還（只是轉圈秀一下，不是經濟數字）；照顧食物的飢餓／開心／經驗要整組還回去，不然等於白吃。
  function reverseShopPurchase(p) {
    if (!p) return;
    state.coins += p.cost;
    if (p.kind === 'wardrobe') {
      state.pet.ownedItems = (state.pet.ownedItems || []).filter((id) => id !== p.id);
      if (state.pet.equipped && state.pet.equipped[p.slot] === p.id) state.pet.equipped[p.slot] = (p.prevEquipped === undefined ? null : p.prevEquipped);
    } else if (p.kind === 'furniture') {
      // v6.41：家具整筆退回 — 退錢＋收回擁有＋從房間拿掉（買的時候有自動擺出來也要一起收）
      const furn = ensureFurnitureState();
      furn.owned = furn.owned.filter((id) => id !== p.id);
      furn.placed = furn.placed.filter((pl) => pl.id !== p.id);
      if (arrangeSelectedId === p.id) arrangeSelectedId = null;
    } else if (p.kind === 'room-skin') {
      // v6.53 H3：壁紙／地板整筆退回 — 退錢＋收回擁有＋換回買之前那一款（預設款永遠在，不會沒牆沒地板）
      const room = ensureRoomState();
      if (p.skinKind === 'wallpaper') {
        room.ownedWallpapers = room.ownedWallpapers.filter((id) => id !== p.id);
        if (room.wallpaper === p.id) room.wallpaper = p.prevEquipped || 'room-wall-01';
      } else {
        room.ownedFloors = room.ownedFloors.filter((id) => id !== p.id);
        if (room.floor === p.id) room.floor = p.prevEquipped || 'room-floor-01';
      }
    } else if (p.kind === 'care') {
      cancelCareTween(); // v6.43：數字還在漸進到帳就反悔 — 先停 tween，不然它會把還原的值又寫回去
      state.pet.hunger = p.prevHunger;
      state.pet.happiness = p.prevHappiness;
      state.pet.xp = p.prevXp;
      state.pet.level = p.prevLevel;
    } else if (p.kind === 'scene') {
      state.unlockedScenes = (state.unlockedScenes || []).filter((id) => id !== p.id);
      if (state.pet.sceneId === p.id && p.prevSceneId) { state.pet.sceneId = p.prevSceneId; state.pet.sceneDate = getTodayKey(); }
    } else if (p.kind === 'wish') {
      const w = state.wishlist.find((x) => x.id === p.id);
      if (w) w.status = p.prevStatus || 'approved';
    }
  }
  function undoShopPurchase() {
    const p = latestUndoablePurchase();
    if (!p) { showToast('已經超過可以反悔的時間囉！', 'info'); return; }
    reverseShopPurchase(p);
    shopPurchases = shopPurchases.filter((x) => x !== p);
    persistShopPurchases();
    commitState(true);
    renderHeader(); // v6.32：退錢後星幣數字也要馬上回來
    renderPetPane();
    renderWishlistPane(); // v6.71：願望券退回後願望頁也要馬上看得到
    showToast(`↩ 已經把「${p.label}」退回去了，${p.cost} 顆星星也還給你了！`, 'info');
  }
  // v6.32：反悔按鈕列單獨畫 — 場景購買不能走 renderPetPane（會觸發 ensureTimeScene，把剛買的非當下時段場景換回去），買完只更新星幣＋反悔列就好
  function renderShopUndoRow() {
    // v6.71 QA core P1-2：小屋與願望頁各一列反悔按鈕（願望兌換後不用跨頁找）
    const p = latestUndoablePurchase();
    [$('shopUndoRow'), $('wishUndoRow')].forEach((undoRow) => {
      if (!undoRow) return;
      if (p) {
        undoRow.classList.remove('hidden');
        undoRow.innerHTML = `<button type="button" data-action="undo-shop-purchase" class="w-full bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-2xl px-4 py-3 text-sm font-black text-rose-700 transition active:scale-95">↩ 買錯了？把「${escapeHtml(p.label)}」退回去（${p.cost} ⭐ 還給你）</button>`;
      } else {
        undoRow.classList.add('hidden');
        undoRow.innerHTML = '';
      }
    });
  }

  // v6.12 Gemini P4：情境錄音 — 家長錄 10 秒話，存在本機（不進雲端同步，聲音只留在這台裝置）
  function getScenarioVoices() {
    try { return JSON.parse(localStorage.getItem(SCENARIO_VOICE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveScenarioVoice(id, dataUrl) {
    try {
      const v = getScenarioVoices();
      v[id] = dataUrl;
      localStorage.setItem(SCENARIO_VOICE_KEY, JSON.stringify(v));
    } catch (e) { showToast('錄音存不下來，可能是空間滿了，刪掉舊錄音再試試！', 'info'); }
  }
  function deleteScenarioVoice(id) {
    const v = getScenarioVoices();
    delete v[id];
    try { localStorage.setItem(SCENARIO_VOICE_KEY, JSON.stringify(v)); } catch (e) {}
  }
  function playScenarioVoice(id) {
    const url = getScenarioVoices()[id];
    if (!url) return false;
    try {
      cancelSpeech(); // v6.46：錄音出聲前先停 TTS，不要疊音；播放失敗要說出來，不要靜默沒反應
      if (!scenarioAudio) scenarioAudio = new Audio();
      scenarioAudio.src = url;
      const p = scenarioAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => showToast('錄音播不出來，再點一次試試看！', 'warn'));
      }
      return true;
    } catch (e) { return false; }
  }
  function startScenarioRecording(scenarioId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('這個瀏覽器不能錄音，換個瀏覽器試試看喔！', 'info');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      scenarioRecordChunks = [];
      scenarioRecorder = new MediaRecorder(stream);
      scenarioRecorder.ondataavailable = (e) => { if (e.data && e.data.size) scenarioRecordChunks.push(e.data); };
      scenarioRecorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recordingScenarioId = null;
        const blob = new Blob(scenarioRecordChunks, { type: (scenarioRecorder && scenarioRecorder.mimeType) || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          saveScenarioVoice(scenarioId, reader.result);
          renderParentView();
          showToast('🎙️ 錄好了！孩子開始情境時會聽到你的聲音 💛', 'success');
        };
        reader.readAsDataURL(blob);
      };
      scenarioRecorder.start();
      recordingScenarioId = scenarioId;
      // 最多錄 10 秒，自動停
      scenarioRecordTimer = setTimeout(() => stopScenarioRecording(), SCENARIO_RECORD_CAP_MS); // v6.43：5→10 秒，家長一句完整的話才說得完
      renderParentView();
      showToast('🔴 開始錄音囉，最多 10 秒，說完就自動存起來！', 'info');
    }).catch(() => showToast('沒辦法用麥克風，請檢查瀏覽器的麥克風權限喔！', 'info'));
  }
  function stopScenarioRecording() {
    clearTimeout(scenarioRecordTimer);
    if (scenarioRecorder && scenarioRecorder.state !== 'inactive') scenarioRecorder.stop();
    else recordingScenarioId = null;
  }

  // v6.12：現在進行中的情境（沒有就回傳 null）
  function getActiveScenario() {
    const s = state.activeScenario;
    return (s && SCENARIOS[s.id]) ? SCENARIOS[s.id] : null;
  }
  function scenarioRemainMin() {
    const sc = getActiveScenario();
    if (!sc || !state.activeScenario) return 0;
    return Math.max(0, sc.windowMin - Math.floor((Date.now() - state.activeScenario.startedAt) / 60000));
  }
  function applyScenario(id) {
    const sc = SCENARIOS[id];
    if (!sc) return;
    state.activeScenario = { id, startedAt: Date.now() };
    activeRoutineFilter = 'all';
    commitState(true);
    // 家長點套用的當下是手勢操作，可以直接播錄音給孩子聽（有錄才播）
    playScenarioVoice(id);
    activeTab = 'quests';
    renderTabs();
    showToast(`${sc.icon} ${sc.name}開始囉！${sc.windowMin} 分鐘內慢慢做完就好 💛`, 'success');
  }
  function endScenario(silent) {
    state.activeScenario = null;
    commitState(true);
    if (!silent) showToast('情境結束了，回到全部任務囉！', 'info');
    renderTabs();
  }
  // v6.34 兒童 P1-6：情境橫條不顯示倒數（數字只會給時間壓力）；時間到了也不要在孩子專注到一半時把他踢出去 —
  // 專注頁開著就先等他做完這一件，關掉專注頁（closeFocusOverlay）才結束情境
  function updateScenarioBanner() {
    const banner = $('scenarioBanner');
    if (!banner) return;
    const sc = getActiveScenario();
    if (!sc) { banner.classList.add('hidden'); return; }
    const remain = scenarioRemainMin();
    const focusOpen = $('focusOverlay') && !$('focusOverlay').classList.contains('hidden');
    if (remain > 0) scenarioGrace = { id: null, until: 0 };
    if (remain <= 0 && !focusOpen) {
      // v6.48 任務頁 P1-4：時間到不直接結束 — 先預告＋5 分鐘緩衝，做完手邊這件再回全部任務
      if (scenarioGrace.id !== sc.id) {
        scenarioGrace = { id: sc.id, until: Date.now() + 5 * 60 * 1000 };
        showToast('⏰ 情境快結束囉，做完這件就回到全部任務，慢慢來。', 'info');
      } else if (Date.now() >= scenarioGrace.until) {
        scenarioGrace = { id: null, until: 0 };
        endScenario(true); showToast('⏰ 情境時間到囉，回到全部任務！', 'info'); return;
      }
    }
    banner.classList.remove('hidden');
    $('scenarioBannerText').textContent = `${sc.icon} ${sc.name}・慢慢來就好 💛`;
    const voiceBtn = $('scenarioVoiceBtn');
    if (voiceBtn) voiceBtn.classList.toggle('hidden', !getScenarioVoices()[sc.id]);
  }

  // v6.13：開發者模式 — 版本檢查、清除快取、診斷資訊
  // 快取問題的根治方法：index.html 引用本地檔案時都帶 ?v=版本號，發版就換號，瀏覽器一定載新程式；
  // 這裡再加一個手動檢查：直接抓線上檔案比對版本，有新版就用時間戳網址重載，連 index.html 的快取一起跳過。
  function compareVersions(a, b) {
    const pa = String(a || '').replace(/^v/, '').split('.').map((x) => Number(x) || 0);
    const pb = String(b || '').replace(/^v/, '').split('.').map((x) => Number(x) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d;
    }
    return 0;
  }
  async function fetchLiveVersion() {
    try {
      const res = await fetch('js/sync.js', { cache: 'no-store' });
      if (!res.ok) return null;
      const text = await res.text();
      const m = text.match(/APP_VERSION\s*=\s*'([^']+)'/);
      return m ? m[1] : null;
    } catch (e) { return null; }
  }
  function reloadFresh() {
    // 時間戳網址讓瀏覽器把整頁當新網址重新抓，index.html 新了，帶版本號的程式檔也一定是新的
    location.href = location.pathname + '?v=' + Date.now();
  }
  async function checkForUpdate() {
    const live = await fetchLiveVersion();
    const running = window.FocusPetSync ? window.FocusPetSync.APP_VERSION : null;
    if (!live) { showToast('現在連不上網路，晚點再檢查更新喔！', 'info'); return; }
    if (compareVersions(live, running) > 0) {
      showToast(`發現新版本 ${live}，正在重新載入最新版…`, 'success');
      setTimeout(reloadFresh, 800);
    } else {
      showToast(`已經是最新版 ${running} ✓`, 'success');
    }
  }
  function clearCacheAndReload() {
    showToast('正在清除快取、載入最新版…（星幣和進度不會動）', 'info');
    setTimeout(reloadFresh, 500);
  }
  function renderDevMode() {
    const el = $('devVersionText');
    if (!el) return;
    const sync = window.FocusPetSync;
    const statusLabel = { local: '本機（還沒設定家庭碼）', connecting: '連線中…', synced: '已同步 ☁️', error: '同步失敗（先用本機資料）' }[sync ? sync.getStatus() : 'local'] || '本機';
    const doneToday = state.quests.filter((q) => q.status === 'done').length;
    // v6.31 P0-3：本機紀錄這次開機從哪裡來（正常／已用備份還原／已用舊版升級／損毀已用新檔案）
    const li = sync && sync.getLastLoadInfo ? sync.getLastLoadInfo() : null;
    const loadLabel = !li ? '未知' : li.source === 'primary' ? '正常' : li.source === 'backup' ? '已用備份還原 ⚠️' : li.source === 'legacy' ? '已用舊版升級' : (li.primaryCorrupt ? '損毀，已用新檔案 ⚠️' : '新檔案');
    el.innerHTML = `目前版本：<span class="text-white">${sync ? sync.APP_VERSION : '?'}</span>（資料架構 ${sync ? sync.CURRENT_SCHEMA_VERSION : '?'}）<br>` +
      `雲端同步：${statusLabel}・家庭碼：${sync && sync.getFamilyCode() ? '已設定' : '未設定'}<br>` +
      `本機紀錄：${loadLabel}・未推送的本機編輯：${sync && sync.hasUnpushedChanges ? (sync.hasUnpushedChanges() ? '有（還沒上傳）' : '沒有') : '未知'}<br>` +
      `今日任務：${doneToday} / ${state.quests.length} 已完成・星幣 ${state.coins} ⭐・星寵 Lv.${state.pet.level}<br>` +
      `測試解鎖：${devUnlocked() ? '開啟中 🧪（全部限制已打開，明天 06:00 自動關）' : '關閉'}<br>` +
      `開啟時間：${new Date().toLocaleString('zh-TW')}`;
  }
  function copyDiagnostics() {
    const sync = window.FocusPetSync;
    const statusLabel = { local: '本機', connecting: '連線中', synced: '已同步', error: '同步失敗' }[sync ? sync.getStatus() : 'local'] || '本機';
    // v6.31 P0-3：診斷資訊也帶上本機紀錄來源，家長貼給開發者時能直接看到有沒有用過備份
    const li2 = sync && sync.getLastLoadInfo ? sync.getLastLoadInfo() : null;
    const loadLabel2 = !li2 ? '未知' : li2.source === 'primary' ? '正常' : li2.source === 'backup' ? '已用備份還原' : li2.source === 'legacy' ? '已用舊版升級' : (li2.primaryCorrupt ? '損毀，已用新檔案' : '新檔案');
    const text = `FocusPet 診斷資訊\n版本：${sync ? sync.APP_VERSION : '?'}（架構 ${sync ? sync.CURRENT_SCHEMA_VERSION : '?'}）\n同步：${statusLabel}・家庭碼：${sync && sync.getFamilyCode() ? '已設定' : '未設定'}\n本機紀錄：${loadLabel2}・未推送的本機編輯：${sync && sync.hasUnpushedChanges ? (sync.hasUnpushedChanges() ? '有' : '沒有') : '未知'}\n今日任務：${state.quests.filter((q) => q.status === 'done').length} / ${state.quests.length} 已完成\n星幣：${state.coins}・星寵 Lv.${state.pet.level}\n測試解鎖：${devUnlocked() ? '開啟中' : '關閉'}\n時間：${new Date().toLocaleString('zh-TW')}`;
    const done = () => showToast('📋 診斷資訊複製好了，貼給開發者就能對版本！', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => showToast('複製失敗，請手動記下版本號喔！', 'info'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { showToast('複製失敗，請手動記下版本號喔！', 'info'); }
      document.body.removeChild(ta);
    }
  }

  // v6.10：現在的 Now 任務（跟 Now 卡片同一個算法：先找時間 >= 現在的第一個未完成任務，全部都過期了才拿最早的那個）
  function getCurrentNowTask() {
    // v6.12：情境進行中時，Now 從情境的任務裡挑
    const sc = getActiveScenario();
    const base = sc ? state.quests.filter((q) => sc.taskIds.includes(q.id)) : state.quests;
    const { core: coreQuests } = sc ? { core: base } : splitCoreExtra(state.quests);
    const filtered = coreQuests.filter((q) => activeRoutineFilter === 'all' || q.routine === activeRoutineFilter);
    const todos = filtered.filter((q) => q.status !== 'done');
    if (todos.length === 0) return null;
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const sorted = [...todos].sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999));
    const idx = sorted.findIndex((q) => (timeToMinutes(q.time) ?? 9999) >= nowMin);
    return idx >= 0 ? sorted[idx] : sorted[0];
  }

  // v6.10 Gemini P3：五秒轉換儀式 — 做完一個任務，寵物帶著孩子慢慢走向下一步，5 秒後自動關閉
  let transitionTimer = null;
  let transitionNextId = null; // v6.48 任務頁 P2-4：轉換儀式可以直接開始下一個，不用關掉再找回 Now 卡
  function maybeShowTransition() {
    // 動一動時間或家長蓋章正在處理時，不搶畫面
    if (!$('moveBreakModal').classList.contains('hidden')) return;
    if (!$('momStampModal').classList.contains('hidden')) return;
    const next = getCurrentNowTask();
    if (!next) return; // 今天的任務都做完了，慶祝已經在完成提示裡了
    const spec = getCurrentPetSpec();
    $('transitionPetImg').src = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
    $('transitionNextTitle').textContent = next.title;
    const firstStep = Array.isArray(next.steps) && next.steps.length > 0 ? next.steps[0] : (next.tip || '');
    $('transitionNextStep').textContent = firstStep ? `第一步：${firstStep}` : '一次只做一件，慢慢來就好！';
    transitionNextId = next.id;
    $('transitionModal').classList.remove('hidden');
    speakTask(`接下來是${next.title}。${firstStep ? `第一步是，${firstStep}` : '慢慢來，你可以的！'}`);
    let remain = 5;
    const bar = $('transitionBar');
    if (bar) bar.style.width = '100%';
    clearInterval(transitionTimer);
    transitionTimer = setInterval(() => {
      remain -= 1;
      if (bar) bar.style.width = `${Math.max(0, (remain / 5) * 100)}%`;
      if (remain <= 0) closeTransition();
    }, 1000);
  }
  function closeTransition() {
    clearInterval(transitionTimer);
    $('transitionModal').classList.add('hidden');
  }

  // v5.3 P0-4 / P0-6：每完成 2 步就動一動 30 秒，動了才能專心
  function maybeShowMoveBreak() {
    moveBreakCount += 1;
    if (moveBreakCount % 2 !== 0) return;
    // v6.45：B−60 後不跳動一動彈窗打斷睡前流程（呼吸／握緊放開只在孩子卡住或主動求助時出現）
    if (getStimulationPolicy().moveBreak === 'none') return;
    // v6.10.1：媽媽蓋章正在處理時，先不要把動一動疊在底下（計時會偷偷倒數，孩子實際能動的時間就少了）— 等蓋章彈窗關了再出現
    if (!$('momStampModal').classList.contains('hidden')) {
      pendingMoveBreak = true;
      return;
    }
    showMoveBreakNow();
  }
  // v6.14 Gemini P5：動一動的動作 — 星寵帶頭示範，每 10 秒換一個（30 秒剛好 3 個）
  const MOVE_BREAK_MOVES = [
    { id: 'rocket', icon: '🚀', name: '火箭伸展', desc: '手伸高高，像火箭一樣往上長！', petCls: 'pet-act-stretch', dur: 1600, voice: '手伸高高，像火箭一樣往上長！' },
    { id: 'frog', icon: '🐸', name: '青蛙跳', desc: '蹲下來，再像青蛙一樣跳起來！', petCls: 'pet-act-hop', dur: 900, voice: '蹲下來，再像青蛙一樣跳起來！' },
    { id: 'fist', icon: '✊', name: '拳頭握緊放開', desc: '手握緊拳頭，再慢慢放開！', petCls: 'pet-act-squeeze', dur: 1400, voice: '手握緊拳頭，再慢慢放開！' }
  ];
  let moveBreakMoveTimer = null;
  let moveBreakMoveIdx = 0;
  // v6.45：B−120～B−60 動一動改「安靜動一動」— 推牆／握緊放開／抱抱自己（本體感覺慢動作），
  // 不做青蛙跳（Shi：晚上不要再青蛙跳了，會讓孩子亢奮）；B−60 後整個彈窗不出現（見 maybeShowMoveBreak）
  const MOVE_BREAK_QUIET_MOVES = [
    { id: 'wall', icon: '🧱', name: '推牆五秒', desc: '手推著牆，慢慢用力，再慢慢放開！', petCls: 'pet-act-squeeze', dur: 1600, voice: '手推著牆，慢慢用力，再慢慢放開！' },
    { id: 'fist', icon: '✊', name: '拳頭握緊放開', desc: '手握緊拳頭，再慢慢放開！', petCls: 'pet-act-squeeze', dur: 1400, voice: '手握緊拳頭，再慢慢放開！' },
    { id: 'hug', icon: '🧸', name: '抱抱自己', desc: '雙手抱抱自己，慢慢呼吸。', petCls: 'pet-act-daydream', dur: 2000, voice: '雙手抱抱自己，慢慢呼吸。' }
  ];
  function moveBreakMovesNow() {
    return getStimulationPolicy().moveBreak === 'quiet' ? MOVE_BREAK_QUIET_MOVES : MOVE_BREAK_MOVES;
  }
  function setMoveBreakMove(idx, speakIt) {
    const moves = moveBreakMovesNow();
    const move = moves[idx % moves.length];
    moveBreakMoveIdx = idx % moves.length;
    const icon = $('moveBreakMoveIcon'); if (icon) icon.textContent = move.icon;
    const name = $('moveBreakMoveName'); if (name) name.textContent = move.name;
    const desc = $('moveBreakMoveDesc'); if (desc) desc.textContent = move.desc;
    const dots = $('moveBreakMoveDots');
    if (dots) dots.innerHTML = moves.map((m, i) => `<span class="w-2 h-2 rounded-full ${i === moveBreakMoveIdx ? 'bg-teal-600' : 'bg-slate-300'}"></span>`).join('');
    // 星寵在彈窗裡示範這個動作
    const wrap = $('moveBreakPetWrapper');
    if (wrap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      wrap.classList.remove('pet-act-stretch', 'pet-act-hop', 'pet-act-squeeze', 'pet-act-daydream');
      void wrap.offsetWidth;
      wrap.classList.add(move.petCls);
      setTimeout(() => wrap.classList.remove(move.petCls), move.dur);
    }
    if (speakIt) speakTask(move.voice);
  }
  function showMoveBreakNow() {
    const modal = $('moveBreakModal');
    if (!modal) return;
    moveBreakRemain = 30;
    const txt = $('moveBreakTimerText');
    if (txt) txt.textContent = '30';
    // 星寵頭像換成現在的進化造型
    const spec = getCurrentPetSpec();
    const img = $('moveBreakPetImg');
    if (img) img.src = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
    const quietBreak = getStimulationPolicy().moveBreak === 'quiet';
    const titleEl = $('moveBreakTitle');
    if (titleEl) titleEl.textContent = quietBreak ? '安靜動一動' : '動一動 30 秒！';
    const subEl = $('moveBreakSub');
    if (subEl) subEl.textContent = quietBreak ? '身體慢慢充電，我們安安靜靜動一動。' : '做了兩步了，好厲害！跟著星寵一起動，動了才能更專心喔～';
    modal.classList.remove('hidden');
    // 每次從一個隨機動作開始
    setMoveBreakMove(Math.floor(Math.random() * moveBreakMovesNow().length), true);
    clearInterval(moveBreakMoveTimer);
    moveBreakMoveTimer = setInterval(() => setMoveBreakMove(moveBreakMoveIdx + 1, true), 10000);
    clearInterval(moveBreakTimer);
    moveBreakTimer = setInterval(() => {
      moveBreakRemain -= 1;
      const t = $('moveBreakTimerText');
      if (t) t.textContent = String(Math.max(0, moveBreakRemain));
      if (moveBreakRemain <= 0) {
        clearInterval(moveBreakTimer);
        clearInterval(moveBreakMoveTimer);
        modal.classList.add('hidden');
        showToast(phaseAtLeast(getDayPhase(), 'quieting') ? '🌙 身體慢慢充電好了，我們安安靜靜繼續。' : '⚡ 動完了！準備好做下一步囉！', 'success');
        playPetAction(celebrationActionId(), { speak: false, tone: false }); // v6.45：慶祝動作走政策，晚間不青蛙跳
      }
    }, 1000);
  }
  function flushPendingMoveBreak() {
    if (!pendingMoveBreak) return;
    pendingMoveBreak = false;
    showMoveBreakNow();
  }

  // 家長蓋章加碼：已完成的任務再 +2 星幣，不重複給
  function giveStampBonus(kind, taskId) {
    const list = kind === 'bonus' ? state.bonusQuests : state.quests;
    const task = list.find((q) => q.id === taskId);
    if (!task || task.status !== 'done' || task.stampBonusGiven) return false;
    task.stampBonusGiven = true;
    task.stampedAt = Date.now();
    state.coins += 2;
    state.pet.happiness = Math.min(100, state.pet.happiness + 5);
    // v6.7：記一筆蓋章事件
    logWeeklyEvent({ kind: 'stamp', taskId, title: task.title, routine: task.routine || null });
    commitState(true);
    showToast(`💜 ${state.profile.helperName || '媽媽'}蓋章加碼！「${task.title}」再 +2 ⭐，你做得真的很棒！`, 'success');
    return true;
  }

  // v6.32 QA P1-2：切更小不能吃字 — 把一步切開後，全部的字都要留下來，一個都不能少；
  // 放得下就全切，放不下就把剩下的合併成最後一步（字還在，只是同一句），絕對不用 slice(0, 2) 靜默丟掉
  function splitStepText(step, maxSteps, currentCount) {
    const parts = String(step || '').split('、').map((s) => s.trim()).filter(Boolean);
    const room = Math.max(1, maxSteps - (currentCount - 1)); // 切完總步數不能超過上限
    if (parts.length <= room) return parts;
    return [...parts.slice(0, room - 1), parts.slice(room - 1).join('、')];
  }
  // v5.7 P0-5：家長切更小 / 合併步驟 — 一步只做一個動作，最多 4 步
  function splitTaskStep(taskId) {
    const t = state.quests.find((q) => q.id === taskId);
    if (!t || !Array.isArray(t.steps)) return;
    if (t.steps.length >= 4) {
      showToast('已經 4 步了，不能再切，先合併再說喔', 'info');
      return;
    }
    const idx = t.steps.findIndex((s) => s.includes('、'));
    if (idx === -1) {
      showToast('這幾步都是一個動作，已經夠小了 👍', 'info');
      return;
    }
    const parts = splitStepText(t.steps[idx], 4, t.steps.length);
    if (parts.length < 2) {
      showToast('這幾步都是一個動作，已經夠小了 👍', 'info');
      return;
    }
    t.steps.splice(idx, 1, ...parts);
    commitState(true);
    renderParentView();
    showToast(`✂️ 「${t.title}」切更小了，現在 ${t.steps.length} 步！`, 'success');
  }
  // v6.36：陪伴時間跟星幣脫鉤 — 給多一點時間，星幣不變（不然放寬分鐘＝通膨；給時間也不該變成獎勵談判）
  function addTaskMinutes(taskId) {
    const t = state.quests.find((q) => q.id === taskId) || state.bonusQuests.find((q) => q.id === taskId);
    if (!t) return;
    t.minutes = (Number(t.minutes) || 5) + 3;
    commitState(true);
    renderParentView();
    showToast(`🌿 「${t.title}」的陪伴時間變成 ${t.minutes} 分鐘了，星幣不變，慢慢來就好！`, 'success');
  }
  // v6.36 家長陪伴時間 ±1（下限 3 分鐘，軟提醒不硬擋；星幣永遠不跟著變）
  function adjustTaskMinutes(kind, taskId, delta) {
    const list = kind === 'bonus' ? state.bonusQuests : state.quests;
    const t = list.find((q) => q.id === taskId);
    if (!t) return;
    const next = Math.max(3, (Number(t.minutes) || 5) + delta);
    if (next === t.minutes) {
      showToast('🌿 陪伴時間最少留 3 分鐘，孩子比較好開始喔！', 'info');
      return;
    }
    t.minutes = next;
    commitState(true);
    renderParentView();
    if (next <= 3) showToast('🌿 已經是 3 分鐘了。如果孩子常常卡住，可以試著給多一點時間。', 'info');
  }
  function mergeTaskSteps(taskId) {
    const t = state.quests.find((q) => q.id === taskId);
    if (!t || !Array.isArray(t.steps)) return;
    if (t.steps.length <= 1) {
      showToast('只剩一步，沒得合併了', 'info');
      return;
    }
    const last = t.steps.pop();
    t.steps[t.steps.length - 1] = `${t.steps[t.steps.length - 1]}、${last}`;
    commitState(true);
    renderParentView();
    showToast(`🔗 「${t.title}」合併成 ${t.steps.length} 步了！`, 'success');
  }

  // v5.9 時間場景：場景跟著時間走，固定不能亂切 — 早上森林、中午藍天、下午海邊、晚上星空、21:45 後回到溫暖小屋
  let pendingSceneSlot = null;
  function getSceneById(id) {
    const scenes = Items.SCENES || [];
    return scenes.find((s) => s.id === id) || scenes[0];
  }
  // v6.20：場景慢慢解鎖 — 做任務／深呼吸／來玩的天數／用星幣買／特殊事件（只看累計，不用連續，不倒扣）
  let sceneBuyArm = { id: null, timer: null };
  function isEventActive(scene) {
    const ev = scene.unlock && scene.unlock.eventId ? scene.unlock : null;
    if (!ev) return false;
    const now = new Date();
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return md >= ev.start && md <= ev.end;
  }
  function sceneConditionMet(scene) {
    const u = scene.unlock || { type: 'free' };
    if (u.type === 'tasks') return (state.pet.totalDone || 0) >= u.count;
    if (u.type === 'breathe') return (state.pet.breatheTotal || 0) >= u.count;
    if (u.type === 'days') return Object.keys(state.pet.usedDates || {}).length >= u.count;
    return false;
  }
  function isSceneUnlocked(scene) {
    if (!scene) return false;
    if (devUnlocked()) return true; // v6.29 開發者測試：切場景時全部當作已解鎖（只影響切換，不算買下來、不扣星幣）
    const u = scene.unlock || { type: 'free' };
    if (u.type === 'free') return true;
    if (u.type === 'event') return isEventActive(scene);
    if (u.type === 'coins') return (state.unlockedScenes || []).includes(scene.id);
    return sceneConditionMet(scene) || (state.unlockedScenes || []).includes(scene.id);
  }
  function sceneUnlockProgress(scene) {
    const u = scene.unlock || { type: 'free' };
    if (u.type === 'tasks') return `還差 ${Math.max(0, u.count - (state.pet.totalDone || 0))} 個任務`;
    if (u.type === 'breathe') return `還差 ${Math.max(0, u.count - (state.pet.breatheTotal || 0))} 次深呼吸`;
    if (u.type === 'days') return `還差 ${Math.max(0, u.count - Object.keys(state.pet.usedDates || {}).length)} 天`;
    if (u.type === 'coins') return `${u.cost}⭐ 就能買`;
    if (u.type === 'event') return u.label || '特殊事件限定';
    return '';
  }
  function checkSceneUnlocks() {
    if (!state.pet) return;
    const newly = [];
    for (const s of (Items.SCENES || [])) {
      const u = s.unlock || { type: 'free' };
      if (u.type === 'free' || u.type === 'event' || u.type === 'coins') continue;
      if ((state.unlockedScenes || []).includes(s.id)) continue;
      if (sceneConditionMet(s)) { state.unlockedScenes.push(s.id); newly.push(s); }
    }
    if (!newly.length) return;
    const policy = getStimulationPolicy();
    // v6.45：B−120 後解鎖照常入帳、小徽章先確認，大慶祝延到早上；B−90 後不自動換場景、不播旅行
    if (policy.deferBigCelebration) {
      newly.forEach((s) => queueBigCelebration('scene', `解鎖新場景「${s.name}」`));
    }
    commitState(true);
    const t = getTimeScene();
    const inWindow = newly.find((s) => t.sceneIds.includes(s.id));
    if (inWindow && policy.canTravel) { state.pet.sceneId = inWindow.id; state.pet.sceneDate = getTodayKey(); commitState(true); }
    if (policy.deferBigCelebration) {
      spawnStarBadge();
      showToast(`🌟 解鎖新場景「${newly.map((s) => `${s.emoji} ${s.name}`).join('、')}」！明天早上我們一起去看看喔。`, 'success');
    } else {
      fireConfetti(true);
      showToast(`🎉 解鎖新場景「${newly.map((s) => `${s.emoji} ${s.name}`).join('、')}」！`, 'success');
    }
    if (inWindow && policy.canTravel) showSceneTravel(inWindow);
  }
  // v6.21：換場景搭交通工具 — 每個場景都有自己的交通工具，換場景時交通工具開過去
  let sceneTravelTimer = null;
  function showSceneTravel(scene) {
    if (!scene || !scene.vehicle) return;
    // v6.26：睡著了不播交通工具、不寫泡泡、不出聲 — 場景靜靜換成溫暖小屋就好
    if (isPetAsleep()) return;
    // v6.45：B−90 後不播交通工具橫越動畫，場景靜靜換過去就好
    if (!getStimulationPolicy().canTravel) return;
    const v = scene.vehicle;
    const travelText = `搭著${v.emoji} ${v.name}去「${scene.emoji} ${scene.name}」囉！`;
    // 孩子正在小屋頁才播小過場；正在做任務或其他頁時只跳通知，不打斷他
    if (activeTab !== 'pet') {
      const t = getTimeScene();
      showToast(`🕐 ${t.period}到了，${travelText}`, 'info');
    } else {
      const ov = $('sceneTravelOverlay');
      const veh = $('sceneTravelVehicle');
      $('sceneTravelText').textContent = travelText;
      veh.textContent = v.emoji;
      // 重新播一次開過去的動畫（先拿掉、再加回去）
      veh.classList.remove('animate-travel');
      void veh.offsetWidth;
      veh.classList.add('animate-travel');
      ov.classList.remove('hidden');
      clearTimeout(sceneTravelTimer);
      sceneTravelTimer = setTimeout(() => { ov.classList.add('hidden'); }, 3000); // v6.43：1.9→3 秒，過場是儀式不是閃爍；點一下也可以先關
    }
    // 到了新場景，星寵的對話泡泡就換成那個場景的台詞（小睡中不吵牠，泡泡留給小睡）
    const bubble = $('petSpeechBubble');
    if (bubble && scene.line && !isNapping()) { bubble.textContent = scene.line; setBubbleOverride(10000); }
    if (!isNapping()) speakTask(travelText, { auto: true }); // v6.45：B−120 後場景旅行不自動播報
  }
  function switchScene(id) {
    // v6.21：換場景的統一入口 — 換背景＋播交通工具小過場（v6.45：B−90 後靜靜換、不播旅行）
    state.pet.sceneId = id;
    state.pet.sceneDate = getTodayKey();
    commitState(true);
    renderPetPane();
    const scene = getSceneById(id);
    if (!getStimulationPolicy().canTravel) {
      showToast(`🌙 換到「${scene.emoji} ${scene.name}」了，我們安安靜靜的。`, 'info');
      const bubble = $('petSpeechBubble');
      if (bubble && scene.line && !isNapping()) { bubble.textContent = scene.line; setBubbleOverride(8000); }
      return;
    }
    showSceneTravel(scene);
  }

  // v6.32：拖著寵物在場景裡換位置 — 位置存在本機 localStorage（fp_pet_scene_pos，按場景分開記），用百分比（換手機／轉方向才不會跑掉）；
  // 不進雲端同步、不進 schema — 只是擺放位置，不值得冒同步／遷移的風險。沒拖過的場景預設正中間。
  const PET_POS_KEY = 'fp_pet_scene_pos';
  function loadPetScenePositions() {
    try { const v = JSON.parse(localStorage.getItem(PET_POS_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; } catch (e) { return {}; }
  }
  function getPetScenePos(sceneId) {
    const p = loadPetScenePositions()[sceneId];
    return (p && typeof p.x === 'number' && typeof p.y === 'number') ? { x: p.x, y: p.y } : { x: 50, y: 50 };
  }
  function savePetScenePos(sceneId, x, y) {
    try {
      const all = loadPetScenePositions();
      all[sceneId] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
      localStorage.setItem(PET_POS_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  // v6.33：場景拖著看（Shi：畫面的場景要能用手指橫幅移動或是上下移動）— 舞台（petMoveArea）是一扇窗，
  // 裡面的場景圖層（sceneWorldLayer）比舞台大，手指拖背景，圖層跟寵物一起移，
  // 寵物就像站在場景的不同地方。手機舞台窄、寵物左右拖不動（v6.32 的限制），改用拖場景解，不用搬擺設位。
  // pan 位置按場景分開記在本機 localStorage（fp_scene_pan，px、相對於置中），不進雲端、不動 schema；沒拖過的場景置中。
  // 寵物位置維持 v6.32 的「舞台百分比」語意（舊存檔不用遷移），pan 位移另外加在寵物的 translate 上：
  // 寵物畫面位置 ＝ 百分比位置 ＋ pan，所以拖場景時寵物跟背景一起動、相對位置不變；拖寵物改的是百分比。
  const SCENE_PAN_KEY = 'fp_scene_pan';
  // v6.58：背景裁切修正（Shi「背景圖還是有問題」）— v6.40 圖層 180%×170% 在手機直式舞台
  // 只看得到 800×500 場景圖中央一小塊：星空的月亮（右上）與地面全被裁掉、還放大到糊。
  // 圖層縮回 116%×116%（cover 貼合接近原圖大小、不糊），pan 範圍同步縮到 ±8%，手指仍可拖著看；
  // 舊存檔 pan 超出新邊界的由 clampScenePan 夾回來，不用遷移。
  const SCENE_PAN_MAX_X_RATIO = 0.20; // v6.76 圖層寬 140%：左右各多 20% 舞台寬可以拖（專家 §4.3A，行程夠慣性滑）
  const SCENE_PAN_MAX_Y_RATIO = 0; // v6.76 Shi 拍板：上下先不允許 scroll 場景，舞台固定、只做橫幅＋寵物拖曳
  // v6.69 小屋寬房間（Shi 真機：「手機版橫的方向左右沒什麼空間拖拉」「是被鎖住，有空間也拖不動」）—
  // 根源有三：(1) 家具只有佈置模式能拖，一般小屋直接拖家具完全沒反應（像被鎖住）；
  // (2) 佈置模式把場景 pan 整個關掉，空白處拖了也不動，家具只能在一個螢幕寬裡擠；
  // (3) 房間畫布就是舞台寬，直式手機左右根本沒空間。
  // 修法：小屋畫布改 170% 舞台寬（場景圖／房間皮／家具層一起寬，CSS .house-wide），
  // 家具 x 存寬畫布百分比（schema 31 遷移把舊佈置縮進中央區）；空白處左右滑 pan 看房間
  // （一般模式＋佈置模式都可以，±35% 舞台寬、上下鎖定讓地板線不漂），
  // 家具本身在一般小屋也能直接拖（點一下照常說話／走過去，拖超過 8px 才算搬家具，
  // 晚間降刺激／睡覺時照舊不搬）。pan 位置沿用 fp_scene_pan 本機存，不進 schema／同步。
  const HOUSE_WIDE_RATIO = 1.7; // 小屋畫布寬＝170% 舞台寬
  const HOUSE_PAN_MAX_X_RATIO = 0.35; // 左右各多 35% 舞台寬可以滑（畫布邊貼齊舞台邊為止，不露空白）
  const HOUSE_PAN_HINT_KEY = 'fp_house_pan_hint_seen';
  // 舊座標（舞台%）→ 寬畫布%：舊畫面中央區等比縮進去，佈置相對位置不變
  function houseStageToWideX(xPct) { return (35 + xPct) / HOUSE_WIDE_RATIO; }
  function houseWideToStageX(xPct) { return xPct * HOUSE_WIDE_RATIO - 35; }
  function updateHousePanHint() {
    const hint = $('housePanHint');
    if (!hint) return;
    let seen = false;
    try { seen = localStorage.getItem(HOUSE_PAN_HINT_KEY) === '1'; } catch (e) {}
    hint.classList.toggle('hidden', !(isHomeScene() && !seen && !tuneAdjusting));
  }
  function markHousePanHintSeen() {
    try { localStorage.setItem(HOUSE_PAN_HINT_KEY, '1'); } catch (e) {}
    updateHousePanHint();
  }
  // v6.58 逐場景焦點（background-position %）：手機舞台窄，cover 仍會裁左右，
  // 焦點決定裁哪邊 — 地標（月亮／星球／太陽／瀑布／床）預設就在畫面裡，地面不被裁掉。
  // 25 場景逐張看過原圖定焦點（合成表 sheet-scenes.jpg 驗證）。
  const SCENE_FOCAL = {
    forest: [35, 68], sakura: [65, 68], waterfall: [62, 68], mushroom: [35, 68],
    valley: [55, 68], flowerfield: [50, 62], cloudisland: [50, 55],
    sky: [22, 45], rainbow: [50, 45], oasis: [42, 68], crystalglacier: [55, 68],
    beach: [68, 62], volcano: [42, 68], coral: [50, 68], warmvolcano: [52, 68],
    coralreef: [50, 68], maple: [40, 68],
    starry: [82, 55], planet: [22, 45], moon: [75, 62], glacier: [40, 62],
    candy: [65, 62], firefly: [55, 62], christmas: [38, 62],
    home: [24, 58] // v6.60：小屋臥室圖 — 圓窗月亮＋床＋圓地毯入鏡（合成表 sheet-house-room.jpg 驗證）
  };
  function loadScenePans() {
    try { const v = JSON.parse(localStorage.getItem(SCENE_PAN_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; } catch (e) { return {}; }
  }
  function getScenePan(sceneId) {
    const p = loadScenePans()[sceneId];
    return (p && typeof p.x === 'number' && typeof p.y === 'number') ? { x: p.x, y: p.y } : { x: 0, y: 0 };
  }
  function saveScenePan(sceneId, x, y) {
    try {
      const all = loadScenePans();
      all[sceneId] = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
      localStorage.setItem(SCENE_PAN_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  // 夾住 pan：圖層邊邊不能露出舞台（不露空白），而且寵物中心不能被拖出舞台外（孩子找不到寵物會慌）。
  function clampScenePan(x, y) {
    const area = $('petMoveArea'), wrap = $('petAvatarWrapper');
    if (!area || !state.pet) return { x, y };
    const a = area.getBoundingClientRect();
    if (!a.width || !a.height) return { x, y: 0 }; // 還沒排版好先不夾 x；y 永遠 0（上下不 scroll）
    const home = isHomeScene();
    const maxX = (home ? HOUSE_PAN_MAX_X_RATIO : SCENE_PAN_MAX_X_RATIO) * a.width;
    const maxY = 0; // v6.76：上下不 scroll 場景（小屋地板線、場景焦點都不漂）
    let cx = Math.min(Math.max(x, -maxX), maxX);
    let cy = Math.min(Math.max(y, -maxY), maxY);
    if (home) return { x: cx, y: 0 }; // 滑去看房間左右邊時寵物可以暫時出畫面，不被寵物位置卡住 pan
    const cur = wrap ? { x: parseFloat(wrap.style.left), y: parseFloat(wrap.style.top) } : {};
    const saved = getPetScenePos(state.pet.sceneId);
    const petCenterX = ((Number.isFinite(cur.x) ? cur.x : saved.x) / 100) * a.width;
    const petCenterY = ((Number.isFinite(cur.y) ? cur.y : saved.y) / 100) * a.height;
    cx = Math.min(Math.max(cx, -petCenterX), a.width - petCenterX);
    return { x: cx, y: 0 };
  }
  let scenePanLive = null; // 拖場景進行中的即時 pan（重繪時不要用存檔的舊值蓋掉正在拖的位置）
  let scenePanDragState = null; // { pointerId, startX, startY, startPanX, startPanY }
  // 現在真正顯示的 pan：拖寵物時凍結在按下那一刻（拖寵物期間背景不要自己動），拖場景時用即時值，其他時候用存檔值夾過
  function effectiveScenePan() {
    if (petDragState && petDragState.pan) return petDragState.pan;
    const raw = scenePanLive || getScenePan(state.pet.sceneId);
    return clampScenePan(raw.x, raw.y);
  }
  // v6.44 UI 遮擋 P1-小屋1：玩具鈕與睡眠徽章移出寵物包裝層（包裝 z-10＋動畫 transform 自成堆疊脈絡，
  // 家具前層 z-[15] 整層蓋過它，玩具鈕被前層家具蓋住就點不到、徽章也看不見）。
  // 現在兩者掛在舞台 #petMoveArea 下 z-30，位置跟著寵物中心（百分比＋pan＋固定偏移）走；
  // 帽子／眼鏡／衣服維持在包裝內（站在家具後面被擋住身體是合理畫面，互動鈕與狀態徽章不行）。
  function positionPetOverlays() {
    const wrap = $('petAvatarWrapper');
    if (!wrap) return;
    const saved = state.pet ? getPetScenePos(state.pet.sceneId) : { x: 50, y: 50 };
    const curX = parseFloat(wrap.style.left), curY = parseFloat(wrap.style.top);
    const cx = Number.isFinite(curX) ? curX : saved.x;
    const cy = Number.isFinite(curY) ? curY : saved.y;
    const pan = effectiveScenePan();
    const w = wrap.offsetWidth || 170; // jsdom／未排版時 offsetWidth=0，用手機包裝寬 170 當基準（v6.68 寵物相對縮小、房間變大）
    const h = wrap.offsetHeight || w;
    // v6.58：玩具鈕／Zzz 夾回舞台內 — pan＋寵物靠邊時原本會跨出卡片邊被 overflow 裁掉一半
    const area = $('petMoveArea');
    const ar = area ? area.getBoundingClientRect() : null;
    const clampOverlay = (dx, dy, half) => {
      if (!ar || !ar.width || !ar.height) return { x: dx, y: dy }; // 未排版（測試）維持 calc 定位
      const px = (cx / 100) * ar.width + dx;
      const py = (cy / 100) * ar.height + dy;
      return {
        x: Math.min(Math.max(px, half), ar.width - half) - (cx / 100) * ar.width,
        y: Math.min(Math.max(py, half), ar.height - half) - (cy / 100) * ar.height
      };
    };
    const toy = $('petSlotToy');
    if (toy) { // 原本在包裝右下角（bottom-1 right-1，48px 圓）— 中心偏移 = 半寬 − 28
      const o = clampOverlay(pan.x + w / 2 - 28, pan.y + h / 2 - 28, 25);
      toy.style.left = `calc(${cx}% + ${Math.round(o.x)}px)`;
      toy.style.top = `calc(${cy}% + ${Math.round(o.y)}px)`;
    }
    const badge = $('petSleepBadge');
    if (badge) { // v6.57：Zzz 浮在頭邊右上（睡覺帽子已收起，不再跟帽子重疊；左上角太邊看不見）
      const o = clampOverlay(pan.x + w * 0.3, pan.y - h * 0.36, 34); // v6.60：Zzz 放大看得清，夾取半寬同步
      badge.style.left = `calc(${cx}% + ${Math.round(o.x)}px)`;
      badge.style.top = `calc(${cy}% + ${Math.round(o.y)}px)`;
    }
  }
  // v6.75 跳動修復：拖曳中 light 模式只寫 transform（圖層／寵物 translate／玩具鈕徽章
  // transform 跟隨），不讀 localStorage（updateHousePanHint）、不做 left/top 版面寫入
  // （positionPetOverlays）— 以前每個 pointermove 都寫版面＋讀 rect 夾取，iOS 上
  // 版面抖動＝拖一下跳一下。放開時全量 apply 一次收尾。
  function applyScenePan(light) {
    const layer = $('sceneWorldLayer'), wrap = $('petAvatarWrapper');
    if (!layer || !state.pet) return;
    const p = light && scenePanLive ? scenePanLive : effectiveScenePan();
    layer.style.transform = `translate(${p.x}px, ${p.y}px)`;
    // v6.69：小屋寬房間 — 房間皮與家具層跟場景圖一起左右移（同一個房間），出小屋歸零
    const houseTx = isHomeScene() ? `translateX(${p.x}px)` : '';
    ['roomSkinLayer', 'furnitureBackLayer', 'furnitureFrontLayer'].forEach((id) => {
      const el = $(id);
      if (el) el.style.transform = houseTx;
    });
    if (!light) updateHousePanHint();
    if (wrap) {
      // translate 置中（-50%）再加上 pan 位移；跟 hop 的 transform 動畫、階段的 scale 各自獨立，不打架
      const fmt = (px) => (px >= 0 ? `calc(-50% + ${px}px)` : `calc(-50% - ${-px}px)`);
      wrap.style.translate = `${fmt(p.x)} ${fmt(p.y)}`;
    }
    if (light) {
      const ddx = p.x - (scenePanDragState ? scenePanDragState.startPanX : p.x);
      const ddy = p.y - (scenePanDragState ? scenePanDragState.startPanY : p.y);
      ['petSlotToy', 'petSleepBadge'].forEach((id) => { const el = $(id); if (el) el.style.transform = `translate(${ddx}px, ${ddy}px)`; });
    } else {
      ['petSlotToy', 'petSleepBadge'].forEach((id) => { const el = $(id); if (el) el.style.transform = ''; });
      positionPetOverlays(); // v6.44：玩具鈕／睡眠徽章跟著寵物中心＋pan 一起移
    }
  }
  // 夾住寵物位置（拖寵物時用）：整隻寵物留在舞台裡，而且不能蓋住兩邊的場景擺設位（擺設位的 ＋ 按鈕被蓋住就點不到了）。
  // v6.33 改在「畫面座標」夾：寵物中心畫面位置 ＝ 百分比位置 ＋ pan，夾完再換回百分比；
  // pan＝0（沒拖過場景）時跟 v6.32 完全一樣。幾何現實不變：手機畫面窄（寵物 208px＋兩個擺設位 112px 就快佔滿舞台寬），
  // 左右常常沒有空間 — 那時水平釘在舞台正中間（畫面上），只留上下可以動；想讓寵物出現在左右，改拖場景。
  function clampPetScenePos(xPct, yPct, geom) {
    // v6.76：取消擺設位避讓硬夾（專家 R6）— y 跨過擺設位高度帶時水平範圍突然收窄，
    // 寵物走 L 形／黏住。擺設位 z-20 在寵物之上，寵物走到後面按鈕照樣點得到；
    // 只夾舞台邊界，超出部分由拖曳顯示橡皮筋、放開彈回存夾後值。
    const area = $('petMoveArea'), wrap = $('petAvatarWrapper');
    if (!area || !wrap) return { x: xPct, y: yPct };
    const a = geom ? geom.a : area.getBoundingClientRect(), w = geom ? geom.w : wrap.getBoundingClientRect();
    if (!a.width || !a.height || !w.width || !w.height) return { x: xPct, y: yPct };
    const pan = geom ? geom.pan : effectiveScenePan();
    const halfW = Math.min(w.width / 2, a.width / 2), halfH = Math.min(w.height / 2, a.height / 2);
    let cx = clampValue((xPct / 100) * a.width + pan.x, halfW, a.width - halfW);
    let cy = clampValue((yPct / 100) * a.height + pan.y, halfH, a.height - halfH);
    return { x: ((cx - pan.x) / a.width) * 100, y: ((cy - pan.y) / a.height) * 100 };
  }
  function applyPetScenePosition() {
    const wrap = $('petAvatarWrapper');
    if (!wrap || !state.pet) return;
    if (petDragState && petDragState.moved) return; // 正在拖寵物：位置歸拖曳管，重繪不要用存檔舊值蓋掉
    if (furnitureVisit) { positionPetOverlays(); return; } // v6.51 H2：正在去用家具／坐在家具上，位置歸互動管，重繪不要把寵物拉回存檔位置
    const p = getPetScenePos(state.pet.sceneId);
    // 還原時只做合理範圍夾（0–100）：寵物中心在不在舞台裡由 pan 的夾住保證（clampScenePan），
    // 這裡再用擺設位夾一次會跟 pan 互相拉扯、讓寵物在重繪間自己漂移；拖寵物當下仍完整夾（clampPetScenePos）
    wrap.style.left = Math.min(Math.max(p.x, 0), 100) + '%';
    wrap.style.top = Math.min(Math.max(p.y, 0), 100) + '%';
    positionPetOverlays(); // v6.44：還原寵物位置時玩具鈕／睡眠徽章一起就位
  }
  // v6.32：拖著寵物在場景裡換位置 — pointer 事件（滑鼠／觸控／觸控筆都走同一條路）；
  // 10px 以內、放開得快＝點一下，照常播隨機動作；真的拖了才移動，放開留在那裡、位置存本機。
  // 調整模式開著時拖曳是調配件（v6.5 的手勢），寵物不動；睡著時可以拖，但不叫醒、不播動作。
  let petDragState = null; // { pointerId, startX, startY, startXPct, startYPct, moved }
  let petDragSuppressUntil = 0; // v6.73 P1-1：同家具，時間戳抑制（見 furnitureTapSuppressUntil）
  // v6.73 QA gestures P1-2：舞台手勢單一仲裁 — 家具拖曳／房間 pan／寵物拖曳任一進行中，
  // 第二根手指（或手掌誤觸）的 pointerdown 一律忽略，不劫持、不並行（座標系不互相漂移）。
  // 微調模式有自己的雙指 Map 仲裁，且與佈置／一般模式互斥，不在此列。
  function stageGestureActive() { return !!(arrangeDrag || petDragState || scenePanDragState); }
  // v6.76 手勢體感重設計（專家報告 focuspet-gesture-feel-review-20261214 + Shi 拍板
  // 「上下可以先不允許 scroll 場景，先把橫幅跟寵物拖曳做好」）：
  // 架構取捨：原生捲動容器要把寵物／家具／overlay 全改世界座標＋巢狀捲動 chaining，
  // 無法真機驗證前遷移風險太高（座標錯＝寵物跳位）；改 JS pan 補齊原生物理：
  // 4px 門檻補償（起手不跳）、速度慣性、邊界橡皮筋、直接寫 transform（不經 rAF 延後一幀）。
  const DRAG_THRESHOLD_PX = 4;
  // 門檻補償：判定拖曳後位移從 0 起算跟手指走，死區距離不補跳（專家 R2）
  function compensatedDragDelta(dx, dy) {
    const dist = Math.hypot(dx, dy);
    if (dist <= DRAG_THRESHOLD_PX) return { x: 0, y: 0, moved: false };
    const k = (dist - DRAG_THRESHOLD_PX) / dist;
    return { x: dx * k, y: dy * k, moved: true };
  }
  // 邊界橡皮筋：超出邊界以 0.35 倍跟隨，放開彈回（專家 R3/R6）
  function rubberBandValue(v, min, max) {
    if (v < min) return min + (v - min) * 0.35;
    if (v > max) return max + (v - max) * 0.35;
    return v;
  }
  function clampValue(v, min, max) { return Math.min(Math.max(v, min), max); }
  // pan 慣性：放開後依速度滑行衰減，撞邊橡皮筋彈回；新 pointerdown 立刻取消
  let panInertiaRaf = null;
  function cancelPanInertia() { if (panInertiaRaf != null) cancelAnimationFrame(panInertiaRaf); panInertiaRaf = null; }
  function startPanInertia(velocityX, minX, maxX, sceneId) {
    cancelPanInertia();
    if (!scenePanLive || Math.abs(velocityX) < 0.08) return false;
    let v = clampValue(velocityX, -2.2, 2.2); // px/ms 上限，防甩太遠找不到寵物
    let last = performance.now();
    const step = (now) => {
      panInertiaRaf = null;
      if (!scenePanLive || stageGestureActive()) return;
      const dt = Math.min(now - last, 50); last = now;
      let x = scenePanLive.x + v * dt;
      const clamped = clampValue(x, minX, maxX);
      if (x !== clamped) { x = clamped + (x - clamped) * 0.35; v *= 0.55; } // 撞邊減速＋橡皮筋
      scenePanLive = { x, y: 0 };
      applyScenePan(true);
      v *= Math.pow(0.95, dt / 16.7); // 每幀衰減 0.95（專家 §4.4）
      if (Math.abs(v) > 0.02) { panInertiaRaf = requestAnimationFrame(step); return; } // 速度停了就彈回存檔（橡皮筋漸近不無限跑）
      // 停穩：彈回邊界內、存檔、全量收尾
      scenePanLive = { x: clampValue(x, minX, maxX), y: 0 };
      saveScenePan(sceneId, scenePanLive.x, 0);
      applyScenePan(); scenePanLive = null; renderFurniture();
    };
    panInertiaRaf = requestAnimationFrame(step);
    return true;
  }
  // v6.75 跳動修復：pointermove 只更新目標值，畫面寫入用 rAF 合併（一幀一次、
  // 只寫 transform）；放開／cancel 先 flush 再收尾，存檔值不落後畫面。
  let dragFrameId = null, dragFrameFn = null;
  function scheduleDragFrame(fn) {
    dragFrameFn = fn;
    if (dragFrameId == null) dragFrameId = requestAnimationFrame(() => { dragFrameId = null; const f = dragFrameFn; dragFrameFn = null; if (f) f(); });
  }
  function flushDragFrame() {
    if (dragFrameId != null) cancelAnimationFrame(dragFrameId);
    dragFrameId = null; const f = dragFrameFn; dragFrameFn = null; if (f) f();
  }
  function setStageDragging(on) { document.body.classList.toggle('stage-dragging', !!on); }
  // v6.75 卡死保險：v6.73 仲裁後若某次 pointerup/cancel 沒送到舞台（iOS 接手捲動、
  // 手指在舞台外放開、切背景），手勢狀態會永遠卡住，之後場景＋小屋全部拖不動。
  // window 層收尾：事件冒泡到 window 時舞台 handler 早已處理完，狀態還在＝漏接，
  // 直接清掉並就地提交目前位置（v6.75：不跳回原位置）。
  function clearStuckStageGestures(e) {
    flushDragFrame(); setStageDragging(false);
    const id = e && e.pointerId;
    if (scenePanDragState && (id === undefined || id === scenePanDragState.pointerId)) {
      const drag = scenePanDragState; scenePanDragState = null;
      if (drag.mode === 'pan' && scenePanLive) saveScenePan(state.pet.sceneId, scenePanLive.x, scenePanLive.y);
      scenePanLive = null; applyScenePan();
    }
    if (arrangeDrag && (id === undefined || id === arrangeDrag.pointerId)) {
      const drag = arrangeDrag; arrangeDrag = null;
      if (drag.moved) { renderFurniture(); commitState(true); } // v6.75 就地提交，不跳回原位
    }
    if (petDragState && (id === undefined || id === petDragState.pointerId)) {
      const drag = petDragState; petDragState = null;
      if (drag.moved) {
        const wrap = $('petAvatarWrapper');
        const fin = drag.cur || { x: drag.startXPct, y: drag.startYPct };
        if (wrap) { wrap.style.transform = ''; wrap.style.left = fin.x + '%'; wrap.style.top = fin.y + '%'; }
        savePetScenePos(state.pet.sceneId, fin.x, fin.y);
        positionPetOverlays(); renderFurniture();
      }
    }
    if (furnitureRestAttempt && (id === undefined || id === furnitureRestAttempt.pointerId)) furnitureRestAttempt = null;
  }
  function setupGestureSafety() {
    window.addEventListener('pointerup', clearStuckStageGestures);
    window.addEventListener('pointercancel', clearStuckStageGestures);
    window.addEventListener('blur', () => clearStuckStageGestures(null));
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearStuckStageGestures(null); });
  }
  let startPetDragFromArbitration = null; // v6.76 命中仲裁（光暈區起手、佈置模式）直接啟動
  function setupPetDrag() {
    const wrap = $('petAvatarWrapper'), area = $('petMoveArea');
    if (!wrap || !area) return;
    const startPetDrag = (e) => {
      petDragSuppressUntil = 0;
      if (tuneAdjusting) return false;
      // v6.76：佈置模式拖寵物＝拖寵物（專家 §7.3，不再判給滑房間）
      if (stageGestureActive()) return false;
      if (e.target && e.target.closest && e.target.closest('button') && !e.__arbitrated) return false;
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      cancelPanInertia(); cancelFurnitureVisit();
      const cur = { x: parseFloat(wrap.style.left), y: parseFloat(wrap.style.top) };
      const saved = getPetScenePos(state.pet.sceneId);
      const pan = effectiveScenePan();
      petDragState = {
        pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        startXPct: Number.isFinite(cur.x) ? cur.x : saved.x,
        startYPct: Number.isFinite(cur.y) ? cur.y : saved.y,
        moved: false, pan, cur: null,
        geom: { a: area.getBoundingClientRect(), w: wrap.getBoundingClientRect(), pan }
      };
      // v6.76：pointerdown 立即 capture＋lift（scale 1.03，CSS .pet-lifted）—
      // 起手就有回饋、圖層提升藏在按下瞬間，不在跨門檻時突變（專家 R5/§7.4）
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      wrap.classList.add('pet-lifted'); setStageDragging(true);
      return true;
    };
    startPetDragFromArbitration = startPetDrag;
    wrap.addEventListener('pointerdown', startPetDrag);
    wrap.addEventListener('pointermove', (e) => {
      if (!petDragState || e.pointerId !== petDragState.pointerId) return;
      const rawDx = e.clientX - petDragState.startX, rawDy = e.clientY - petDragState.startY;
      const d = compensatedDragDelta(rawDx, rawDy); // 4px 門檻補償，起手不跳
      if (!d.moved) return;
      petDragState.moved = true;
      const a = petDragState.geom.a;
      if (!a.width || !a.height) return;
      const rawXPct = petDragState.startXPct + (d.x / a.width) * 100;
      const rawYPct = petDragState.startYPct + (d.y / a.height) * 100;
      const c = clampPetScenePos(rawXPct, rawYPct, petDragState.geom);
      petDragState.cur = c;
      // 顯示位置＝夾後值＋超出量×0.35 橡皮筋；直接寫 transform 不經 rAF（專家 R4）
      const tx = ((c.x - petDragState.startXPct) / 100) * a.width + ((rawXPct - c.x) / 100) * a.width * 0.35;
      const ty = ((c.y - petDragState.startYPct) / 100) * a.height + ((rawYPct - c.y) / 100) * a.height * 0.35;
      wrap.style.transform = `translate(${tx}px, ${ty}px)`;
      ['petSlotToy', 'petSleepBadge'].forEach((id) => { const el = $(id); if (el) el.style.transform = `translate(${tx}px, ${ty}px)`; });
      if (e.cancelable) e.preventDefault();
    });
    const endPetDrag = (e) => {
      if (!petDragState) return;
      if (e.pointerId !== undefined && e.pointerId !== petDragState.pointerId) return;
      const drag = petDragState;
      petDragState = null;
      wrap.classList.remove('pet-lifted'); setStageDragging(false);
      if (!drag.moved) return;
      wrap.style.transform = '';
      ['petSlotToy', 'petSleepBadge'].forEach((id) => { const el = $(id); if (el) el.style.transform = ''; });
      // pointercancel 就地提交（v6.75 保留）；橡皮筋超出量不存，放開彈回夾後值
      const fin = drag.cur || { x: drag.startXPct, y: drag.startYPct };
      wrap.style.left = fin.x + '%'; wrap.style.top = fin.y + '%';
      positionPetOverlays();
      savePetScenePos(state.pet.sceneId, fin.x, fin.y);
      petDragSuppressUntil = Date.now() + DRAG_TAP_SUPPRESS_MS;
      renderFurniture();
    };
    wrap.addEventListener('pointerup', endPetDrag);
    wrap.addEventListener('pointercancel', endPetDrag);
    wrap.addEventListener('lostpointercapture', endPetDrag);
  }
  // v6.33：拖背景＝拖場景 — pointer 事件（滑鼠／觸控／觸控筆同一條路），1:1 跟著手指走，放開留在那裡、位置存本機。
  // 點在寵物身上是拖寵物（setupPetDrag），點在按鈕上照常點；調整模式開著時不 pan（拖曳是調配件）；
  // 睡著時可以拖場景看（只是看風景），不叫醒、不講話、不播動作。
  let startScenePanFromArbitration = null;
  let stagePanSuppress = null; // v6.79：拖場景放開的收尾 click（同位置、350ms 內）不能誤觸寵物／玩具鈕
  function setupScenePan() {
    const area = $('petMoveArea');
    if (!area) return;
    area.addEventListener('click', (e) => {
      // 只擋放開位置冒出的那一下；新的一點（位置不同／先有新 pointerdown）照常
      if (stagePanSuppress && Date.now() < stagePanSuppress.until
        && Math.hypot(e.clientX - stagePanSuppress.x, e.clientY - stagePanSuppress.y) <= 24) {
        stagePanSuppress = null; e.stopPropagation(); e.preventDefault();
      }
    }, true);
    area.addEventListener('pointerdown', () => { stagePanSuppress = null; }, true);
    const startScenePan = (e) => {
      if (tuneAdjusting) return false;
      if (stageGestureActive()) return false;
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      if (!e.__arbitrated && e.target && e.target.closest && e.target.closest('button')) return false;
      if (!e.__arbitrated && e.target && e.target.closest && e.target.closest('#petAvatarWrapper')) return false;
      if (arrangeAdjusting && closeEveningModesIfNeeded({ speak: true })) return false;
      cancelPanInertia();
      const pan = effectiveScenePan();
      const ar = area.getBoundingClientRect();
      const home = isHomeScene();
      const petSaved = getPetScenePos(state.pet.sceneId);
      const wrapEl = $('petAvatarWrapper');
      const petCurX = wrapEl ? parseFloat(wrapEl.style.left) : NaN;
      const petCx = ((Number.isFinite(petCurX) ? petCurX : petSaved.x) / 100) * ar.width;
      const maxAbs = (home ? HOUSE_PAN_MAX_X_RATIO : SCENE_PAN_MAX_X_RATIO) * ar.width;
      // 寵物中心不出舞台（非小屋）；小屋可滑去看左右邊
      const minX = home ? -maxAbs : Math.max(-maxAbs, -petCx);
      const maxX = home ? maxAbs : Math.min(maxAbs, ar.width - petCx);
      scenePanDragState = {
        pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        startPanX: pan.x, startPanY: 0, mode: 'pending', hintMarked: false,
        minX, maxX, samples: [{ t: e.timeStamp || performance.now(), x: e.clientX }]
      };
      scenePanLive = { x: pan.x, y: 0 };
      try { area.setPointerCapture(e.pointerId); } catch (err) {}
      return true;
    };
    startScenePanFromArbitration = startScenePan;
    area.addEventListener('pointerdown', startScenePan);
    area.addEventListener('pointermove', (e) => {
      if (!scenePanDragState || e.pointerId !== scenePanDragState.pointerId) return;
      const drag = scenePanDragState;
      const dx = e.clientX - drag.startX;
      // v6.76 Shi 拍板：上下不 scroll 場景 — 直向位移完全忽略、不捲頁（舞台固定，
      // 頁面捲動從舞台外起手）；只認橫向，4px 門檻補償起手不跳。
      if (Math.abs(dx) <= DRAG_THRESHOLD_PX) return;
      if (drag.mode !== 'pan') { drag.mode = 'pan'; setStageDragging(true); }
      const compDx = dx - Math.sign(dx) * DRAG_THRESHOLD_PX;
      const rawX = drag.startPanX + compDx;
      scenePanLive = { x: rubberBandValue(rawX, drag.minX, drag.maxX), y: 0 };
      applyScenePan(true); // 直接寫 transform，不經 rAF 延後一幀
      const now = e.timeStamp || performance.now();
      drag.samples.push({ t: now, x: e.clientX });
      while (drag.samples.length > 2 && now - drag.samples[0].t > 120) drag.samples.shift();
      if (isHomeScene() && Math.abs(dx) > 24 && !drag.hintMarked) { drag.hintMarked = true; markHousePanHintSeen(); }
      if (e.cancelable) e.preventDefault();
    });
    const endScenePan = (e) => {
      if (!scenePanDragState) return;
      if (e.pointerId !== undefined && e.pointerId !== scenePanDragState.pointerId) return;
      const drag = scenePanDragState;
      scenePanDragState = null;
      setStageDragging(false);
      if (drag.mode !== 'pan' || !scenePanLive) { scenePanLive = null; return; }
      if (e.type === 'pointerup') stagePanSuppress = { until: Date.now() + DRAG_TAP_SUPPRESS_MS, x: e.clientX, y: e.clientY }; // v6.79
      // 速度：最後 120ms 樣本；放開太久沒動（>80ms）不算甩
      let velocity = 0;
      const now = e.timeStamp || performance.now();
      const first = drag.samples[0], lastS = drag.samples[drag.samples.length - 1];
      if (e.type === 'pointerup' && lastS && now - lastS.t <= 80 && lastS.t - first.t >= 30) {
        velocity = (lastS.x - first.x) / (lastS.t - first.t);
      }
      const settledX = clampValue(scenePanLive.x, drag.minX, drag.maxX);
      if (startPanInertia(velocity, drag.minX, drag.maxX, state.pet.sceneId)) return; // 慣性滑行，停穩存檔收尾
      scenePanLive = { x: settledX, y: 0 }; // 橡皮筋超出量彈回，不存超出值
      if (settledX !== drag.startPanX) {
        saveScenePan(state.pet.sceneId, settledX, 0);
        renderFurniture();
      }
      applyScenePan();
      scenePanLive = null;
    };
    area.addEventListener('pointerup', endScenePan);
    area.addEventListener('pointercancel', endScenePan);
    area.addEventListener('lostpointercapture', endScenePan);
  }
  // v6.20：場景變 25 個 — 每個時段有好幾個可以選（睡覺時段只留溫暖小屋）
  const SCENE_WINDOW_META = {
    morning: { period: '🌅 早上', nextLabel: '中午', nextWindow: 'noon' },
    noon: { period: '☀️ 中午', nextLabel: '下午', nextWindow: 'afternoon' },
    afternoon: { period: '🌤️ 下午', nextLabel: '晚上', nextWindow: 'evening' },
    evening: { period: '🌆 晚上', nextLabel: '21:45 睡覺時間', nextWindow: 'night' },
    night: { period: '🌙 睡覺時間', nextLabel: '早上 6:00', nextWindow: 'morning' }
  };
  function getTimeWindow() {
    const m = new Date().getHours() * 60 + new Date().getMinutes();
    if (m >= 6 * 60 && m < 11 * 60) return 'morning';
    if (m >= 11 * 60 && m < 14 * 60) return 'noon';
    if (m >= 14 * 60 && m < 17 * 60) return 'afternoon';
    if (m >= 17 * 60 && m < LIGHTS_OUT_MIN) return 'evening'; // v6.43：晚上場景到 21:45 關燈
    return 'night';
  }
  function getTimeScene() {
    const win = getTimeWindow();
    const meta = SCENE_WINDOW_META[win];
    const list = (Items.SCENES || []).filter((s) => s.window === win);
    const first = list[0] || Items.SCENES[0];
    const nextFirst = (Items.SCENES || []).find((s) => s.window === meta.nextWindow);
    return { period: meta.period, window: win, sceneId: first.id, sceneIds: list.map((s) => s.id), next: `${meta.nextLabel}會換成${nextFirst ? `${nextFirst.emoji} ${nextFirst.name}` : '別的場景'}` };
  }
  function ensureTimeScene() {
    if (!state.pet) return;
    if (!Array.isArray(state.pet.sceneItems)) state.pet.sceneItems = [];
    // v6.58：測試解鎖只解限制、不取消睡覺 — 夜間照常回溫暖小屋睡（以前解鎖開著，
    // 凌晨還站在星空場景戴滿配件，Shi 真機回報睡覺呈現完全沒觸發）。白天測試場景照常留在原地。
    if (devUnlocked() && getTimeWindow() !== 'night') return;
    const t = getTimeScene();
    const prev = state.pet.sceneId;
    const prevScene = getSceneById(prev);
    // v6.20：同一個時段有好幾個場景可以選 — 只要現在的場景還在這個時段裡、而且已經解鎖，就留在原地不換
    // （活動場景過期了也會自動換回來，不會卡在一個打不開的場景）
    if (t.sceneIds.includes(prev) && isSceneUnlocked(prevScene)) {
      state.pet.sceneDate = getTodayKey();
      return;
    }
    // v6.50 H1：家具只在小屋 — 白天孩子主動回家（點溫暖小屋／按佈置房間）就留在家裡，
    // 只停留當下這個時段；下一個時段到，照常自動出門，作息節奏不被回家打亂。
    // 夜間本來就只剩小屋（sceneIds 只有 home），睡前一定回家這條不變。
    if (prev === 'home' && homeVisitActive()) {
      state.pet.sceneDate = getTodayKey();
      return;
    }
    state.pet.sceneId = t.sceneId;
    state.pet.sceneDate = getTodayKey();
    commitState(true);
    if (prev) {
      const s = getSceneById(t.sceneId);
      showSceneTravel(s);
    }
  }
  function updatePetPaneClock() {
    const dateEl = $('petPaneDate');
    const clockEl = $('petPaneClock');
    if (!dateEl || !clockEl) return;
    const d = new Date();
    dateEl.textContent = d.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' });
    clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function renderGrowthCard() {
    const adopted = (state.pet && state.pet.adoptedDate) || getTodayKey();
    const adoptedEl = $('growthAdopted');
    if (!adoptedEl) return;
    adoptedEl.textContent = adopted.replace(/-/g, '/');
    const start = new Date(`${adopted}T00:00:00`);
    const today = new Date(`${getTodayKey()}T00:00:00`);
    const days = Math.max(1, Math.round((today - start) / 86400000) + 1);
    $('growthDays').textContent = `一起 ${days} 天了 💛`;
    $('growthTotalDone').textContent = String(state.pet.totalDone || 0);
    $('growthFocusMin').textContent = String(state.focusMinutesTotal || 0);
    const spec = getCurrentPetSpec();
    const stage = Pets.getEvolutionStage(state.pet.level);
    $('growthEvo').textContent = `階段 ${stage}・${spec.evolutions[stage - 1]}`;
    $('growthEvoNext').textContent = stage >= 3 ? '已經是最高階段啦 👑' : stage === 1 ? `再升 ${3 - state.pet.level} 級進化到第二階段` : `再升 ${5 - state.pet.level} 級進化到第三階段`;
  }
  // v6.38：收起玩具的 ✕ 以前只有 20px、還疊在玩具圓圈的點按區上，手指很容易誤觸玩耍。
  // 現在看得見的圓是 28px、可點範圍 40px，往舞台內側的上角偏出去（左位往右偏、右位往左偏，
  // 不會被舞台邊緣裁掉），跟玩具本身的點按區分開。
  function renderSceneSlots() {
    [0, 1].forEach((i) => {
      const el = $(`sceneSlot${i}`);
      if (!el) return;
      // v6.58：睡覺時場景擺設玩具也收起來（毛線球半夜還擺在舞台邊，跟收配件同一條規則；
      // 白天回來，擺設狀態不動）
      el.classList.toggle('hidden', isPetAsleep());
      if (isPetAsleep()) return;
      const itemId = (state.pet.sceneItems || [])[i];
      const item = itemId ? Items.WARDROBE_ITEMS.find((w) => w.id === itemId) : null;
      if (item) {
        el.innerHTML = `
          <div class="flex flex-col items-center gap-1">
            <button type="button" data-action="play-scene-item" data-slot="${i}" title="點我跟它玩！" class="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/90 border-2 border-amber-200 shadow-md flex items-center justify-center text-3xl transition active:scale-90 animate-float">${wardrobeIconHtml(item, 'w-11 h-11 sm:w-12 sm:h-12 object-contain pointer-events-none')}</button>
            <span class="text-[10px] font-black text-slate-700 bg-white/80 px-1.5 py-0.5 rounded-full whitespace-nowrap">${escapeHtml(item.name)}</span>
          </div>
          <button type="button" data-action="remove-scene-item" data-slot="${i}" title="收起來" aria-label="把玩具收起來" class="absolute -top-4 ${i === 0 ? '-right-4' : '-left-4'} w-10 h-10 flex items-center justify-center z-30"><span class="w-7 h-7 rounded-full bg-slate-700 text-white text-xs font-black flex items-center justify-center shadow border-2 border-white">✕</span></button>`;
      } else {
        el.innerHTML = `
          <div class="flex flex-col items-center gap-1">
            <button type="button" data-action="scene-slot" data-slot="${i}" title="點我放玩具" class="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/50 border-2 border-dashed border-white/80 shadow-xs flex items-center justify-center text-2xl text-slate-500 transition active:scale-90">＋</button>
            <span class="text-[10px] font-black text-slate-700 bg-white/80 px-1.5 py-0.5 rounded-full whitespace-nowrap">放玩具</span>
          </div>`;
      }
    });
  }
  function openSceneItemPicker(slotIdx) {
    // v6.45：B−90 後不再擺新玩具（玩具也休息了，抱著它就好）；收起來照常可以
    if (!getStimulationPolicy().canArrange) { showToast('🌙 玩具也休息了，抱著它就好。', 'info'); return; }
    pendingSceneSlot = slotIdx;
    const picker = $('sceneItemPicker');
    if (!picker) return;
    const owned = (state.pet.ownedItems || [])
      .map((id) => Items.WARDROBE_ITEMS.find((w) => w.id === id))
      .filter((w) => w && w.slot === 'toy');
    if (owned.length === 0) {
      picker.innerHTML = `<div class="text-xs font-bold text-slate-600">還沒有可以擺的玩具，先去下面衣櫥買一個玩具吧！</div>
        <button type="button" data-action="close-scene-picker" class="mt-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black px-3 py-1.5 rounded-full">知道了</button>`;
    } else {
      picker.innerHTML = `<div class="text-xs font-black text-slate-500 mb-1.5">選一個擺到場景裡（點了可以跟它玩）：</div>
        <div class="flex flex-wrap items-center justify-center gap-1.5">` +
        owned.map((w) => `<button type="button" data-action="place-scene-item" data-slot="${slotIdx}" data-id="${w.id}" class="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-black text-slate-700 px-2.5 py-1.5 rounded-full transition active:scale-95">${wardrobeIconHtml(w, 'w-5 h-5 object-contain pointer-events-none')}${w.name}</button>`).join('') +
        `<button type="button" data-action="close-scene-picker" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black px-2.5 py-1.5 rounded-full">取消</button></div>`;
    }
    picker.classList.remove('hidden');
  }
  // v6.3 寵物動作：5 種動作輪流播放（伸懶腰／打哈欠／發呆／轉圈圈／開心蹦跳），每隻寵物有自己的台詞
  const PET_ACTIONS = [
    { id: 'stretch', dur: 1600, cls: 'pet-act-stretch', emoji: '💪' },
    { id: 'yawn', dur: 2000, cls: 'pet-act-yawn', emoji: '💤' },
    { id: 'daydream', dur: 2400, cls: 'pet-act-daydream', emoji: '💭' },
    { id: 'spin', dur: 1200, cls: 'pet-act-spin', emoji: '🌀' },
    { id: 'hop', dur: 900, cls: 'pet-act-hop', emoji: '✨' }
  ];
  let petActionPlaying = false;
  let lastPetActionId = null;
  // v6.43 晚上靜態守衛（Shi 21:58「晚上不要再青蛙跳了 會讓孩子亢奮 晚上越接近睡覺越靜態」
  // ＋22:04 拍板關燈 B＝21:45，依專家晚間梯度錨定 B）：
  // B−120 19:45 起閒置／點寵物排除青蛙跳、轉圈，只剩伸懶腰／打哈欠／發呆，完成任務慶祝改伸懶腰；
  // B−60 20:45 起閒置只剩打哈欠／發呆、間隔拉長、不冒粒子不出聲（孩子主動點還可以伸懶腰）；
  // B−30 21:15 晚安模式：閒置動作停止，點寵物只回打哈欠／發呆，暗膜開啟；
  // B 21:45 入睡（21:45–06:00）。白天完全不變。開發者解鎖也不繞過梯度（這是孩子體驗、不是鎖）。
  // 全站刺激政策（彩帶／音效／商店等所有入口）是下一版，本版守閒置／點寵物／慶祝。
  function minutesOfDay(now = new Date()) { return now.getHours() * 60 + now.getMinutes(); }
  // v6.45：動作池改由全站刺激政策決定（閒置與孩子主動點分開：B−90 後伸懶腰只在孩子主動點時出現，
  // B−60 後閒置只剩偶爾打哈欠，B−30 後不自動做動作、點寵物只回打哈欠／發呆抱抱）
  function eveningActionIds(now = new Date(), idle = false) {
    const policy = getStimulationPolicy(now);
    return idle ? policy.idleActionIds : policy.tapActionIds;
  }
  function isWindDownQuiet(now = new Date()) { return phaseAtLeast(getDayPhase(now), 'ritual'); } // B−60 起粒子／音效降到最低（政策內部處理）
  function celebrationActionId(now = new Date()) {
    return getStimulationPolicy(now).celebrationActionId; // B−120 起慶祝不青蛙跳，B−90 後改打哈欠抱抱
  }
  // v6.35／v6.36：Shi 回報動作換太快 — 閒置動作 90–120 秒隨機一次、一次一個（固定節奏本身也會變成催促）；
  // 專注畫面／冷靜・情境小卡開著時完全暫停；減少動態偏好時不自動做動作、不換台詞、不出聲。
  function nextIdleActionDelayMs() {
    // v6.45：閒置間隔走政策 — 白天 90–120 秒（Shi 拍板）、B−90 起 2.5–3.5 分鐘、B−60 起 3–4 分鐘；
    // B−30 後不自動做動作（回 null，排程改每分鐘靜靜檢查時段變化）
    const range = getStimulationPolicy().idleDelayRange;
    if (!range) return null;
    return range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
  }
  let idleActionTimer = null;
  function scheduleIdleAction() {
    clearTimeout(idleActionTimer);
    const delay = nextIdleActionDelayMs();
    idleActionTimer = setTimeout(() => {
      const focusOpen = $('focusOverlay') && !$('focusOverlay').classList.contains('hidden');
      const sheetOpen = $('calmSheetModal') && !$('calmSheetModal').classList.contains('hidden');
      const policy = getStimulationPolicy();
      if (activeTab === 'pet' && !document.hidden && !isPetAsleep() && !isNapping() && policy.idleActionIds.length > 0 && !focusOpen && !sheetOpen && !petActionPlaying && !prefersReducedMotion()) {
        idleActionCount += 1;
        if (isPetTired() && policy.idleActionIds.includes('yawn')) playPetAction('yawn', { tone: false });
        // v6.51 H2：約每 4 次閒置，寵物自己去一件家具待著（沙發坐、書桌讀、地毯坐），房間是活的；
        // 累了先打哈欠（身體訊號優先），不在小屋／沒家具／4–5 歲就照常閒置動作
        else if (idleActionCount % 4 === 0 && maybeIdleFurnitureVisit()) { /* 已去家具待著 */ }
        else playRandomPetAction({ tone: false, idle: true });
      }
      scheduleIdleAction();
    }, delay === null ? 60000 : delay);
  }
  // v6.35：主畫面寵物動畫 — 以前 GIF 只在專注示範區出現，主畫面永遠是靜態 JPG，Shi 說睡覺沒閉眼睛、吃東西也看不到。
  // 現在睡覺顯示閉眼 sleep.gif；餵食／摸頭／玩玩具／點寵物等動作時刻，短暫換成對應 GIF，時間到回階段圖。
  // GIF 是第一階段造型，進化後的寵物動畫期間會短暫變回小時候的樣子（先這樣，Shi 看了再決定要不要補畫進化版）。
  const PET_ACTION_GIF = { stretch: 'stretch', yawn: 'yawn', daydream: 'think', spin: 'spin', hop: 'jump' };
  let mainPetGif = null; // { action, timer } — 只放記憶體，不進 state／存檔
  const failedPetGifs = new Set();
  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function petGifSrc(action) {
    const spec = getCurrentPetSpec();
    return `assets/pets/gifs/${spec.id}/${action}.gif`;
  }
  // 主圖只有一個決定點：睡著（閉眼 GIF）> 動作 GIF > 階段 JPG。renderPetPane 與動畫計時都走這裡，
  // 重繪不會把正在播的 GIF 蓋回靜態圖；GIF 載入失敗就退回階段圖，絕不破圖；減少動態偏好一律靜態圖。
  function updatePetMainImage() {
    const petImg = $('petMainImg');
    if (!petImg) return;
    // v6.56 紙娃娃：旗標開的寵物×階段走分層渲染（睡覺換閉眼底圖），不播主舞台 GIF；
    // 進化後動作不再變回階段 1 造型（計劃 §1.4 順帶修好的現況缺陷）
    if (renderPaperdoll()) { petImg.dataset.petImageKind = 'paperdoll'; return; }
    const spec = getCurrentPetSpec();
    const stage = Pets.getEvolutionStage(state.pet.level);
    const stageSrc = Pets.getStageImg(spec, stage);
    let src = stageSrc;
    if (!prefersReducedMotion()) {
      if (isPetAsleep() || isNapping()) {
        const sleepSrc = petGifSrc('sleep');
        if (!failedPetGifs.has(sleepSrc)) src = sleepSrc;
      } else if (mainPetGif) {
        const gifSrc = petGifSrc(mainPetGif.action);
        if (!failedPetGifs.has(gifSrc)) src = gifSrc;
      }
    }
    petImg.onerror = () => {
      const failed = petImg.getAttribute('src');
      if (failed && failed.includes('/gifs/')) {
        failedPetGifs.add(failed);
        if (mainPetGif && petGifSrc(mainPetGif.action) === failed) {
          clearTimeout(mainPetGif.timer);
          mainPetGif = null;
        }
        petImg.onerror = null;
        petImg.src = stageSrc;
      }
    };
    if (petImg.getAttribute('src') !== src) petImg.src = src;
    petImg.dataset.petImageKind = src.includes('/gifs/') ? 'gif' : 'stage';
  }
  // v6.45：B−120 後主圖只播安靜／任務相關 GIF（打哈欠／想事情／看書／吃喝／洗澡／睡覺），
  // 不播玩耍／開心／跳躍／轉圈／跳舞／跑步，顯示不超過約 2 秒就回靜態圖
  const EVENING_GIF_ACTIONS = ['yawn', 'think', 'read', 'sleep', 'eat', 'drink', 'bath', 'wash']; // v6.53：洗手是睡前儀式的一部分，晚間保留 wash
  function showMainPetGif(action, durationMs) {
    if (!action || isPetAsleep() || isNapping() || prefersReducedMotion()) return; // 小睡中不播動作 GIF，維持閉眼睡覺圖
    if (phaseAtLeast(getDayPhase(), 'quieting')) {
      if (!EVENING_GIF_ACTIONS.includes(action)) return;
      durationMs = Math.min(durationMs || 2000, 2000);
    }
    // v6.56 紙娃娃：不換 GIF，改整組圖層姿勢變形（配件跟著動）；點寵物五動作包裝 class 已在動，不疊加
    if (paperdollActive()) {
      if (!Object.values(PET_ACTION_GIF).includes(action)) playPaperdollPose(action, durationMs);
      return;
    }
    if (mainPetGif) clearTimeout(mainPetGif.timer);
    const entry = { action, timer: null };
    entry.timer = setTimeout(() => {
      if (mainPetGif === entry) {
        mainPetGif = null;
        updatePetMainImage();
      }
    }, Math.max(600, durationMs || 2200));
    mainPetGif = entry;
    updatePetMainImage();
  }
  function getPetIdleClass() {
    if (isPetTired()) return 'animate-pet-idle-tired'; // v6.30：累了跳得慢一點、輕一點
    const stage = Pets.getEvolutionStage(state.pet.level);
    return stage >= 3 ? 'animate-pet-idle-3' : stage === 2 ? 'animate-pet-idle-2' : 'animate-pet-idle';
  }


  // ==================== v6.56 紙娃娃 P1 引擎（計劃 focuspet-paperdoll-plan-20261212） ====================
  // 分層渲染：身體後件 → 底圖 → 衣服 → 眼鏡 → 帽子 → 玩具，全部在 canonical 1024 畫布座標系，
  // 錨點正規化（0–1）存常數表。動畫走整組 transform（閒置呼吸／動作 class 本來就套在包裝上），
  // 配件自然跟隨、不分離；原本播主舞台 GIF 的時刻改姿勢變形。專注畫面／Now 示範 GIF 不動（計劃 §1.4）。
  // 雙軌切換：家長開關開著（enabledPets 非空，v6.59 起涵蓋全部寵物）、且該階段底圖已量產，才用新造型；
  // 其他寵物／階段照舊圓框 JPG＋GIF。預設全關，家長在家長模式打開試用；開發者解鎖也開（方便驗證）。
  // 錨點表原規劃放 data/paperdoll.js，但本地 script 檔數與 ?v= 版號儀式（×6）不加新檔，先住這裡，
  // 量產錨點變多再拆檔。芽芽階段 2 錨點來自 pilot 量測（anchors.json，cx/cy/w 除以 1024）。
  // v6.56 P2：7 隻×3 階段錨點全量產（眼線程式量測＋合成接觸表目視校準，sheet-anchored.jpg）；
  // 階段自帶造型（巫師帽／花冠／皇冠／領結）保留，帽子錨點坐其上避讓
  const PAPERDOLL_PETS = {
    sprout: { family: 'round', stages: {
      1: { awake: 'assets/pets/paperdoll/sprout1-awake.webp', sleep: 'assets/pets/paperdoll/sprout1-sleep.webp', back: null,
        anchors: { headTop: 0.265, headWidth: 0.368, eyeLine: 0.508, eyeSpan: 0.264, neckLine: 0.6, bodyWidth: 0.52, handSpot: { x: 0.8, y: 0.78 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.265, w: 0.368 }, eyewear: { cx: 0.5, cy: 0.508, w: 0.462 }, outfit: { cx: 0.5, cy: 0.72, w: 0.52 }, toy: { cx: 0.8, cy: 0.78, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/sprout2-awake.webp', sleep: 'assets/pets/paperdoll/sprout2-sleep.webp', back: null,
        anchors: { headTop: 0.205, headWidth: 0.361, eyeLine: 0.539, eyeSpan: 0.275, neckLine: 0.59, bodyWidth: 0.5, handSpot: { x: 0.791, y: 0.771 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.205, w: 0.361 }, eyewear: { cx: 0.5, cy: 0.539, w: 0.481 }, outfit: { cx: 0.5, cy: 0.71, w: 0.5 }, toy: { cx: 0.791, cy: 0.771, w: 0.24 } },
        itemAnchors: { // pilot 8 件逐件量測（P3 家族變形烘焙前先用這組）
          'item-57': { cx: 0.5, cy: 0.262, w: 0.420 }, 'item-66': { cx: 0.5, cy: 0.342, w: 0.469 },
          'item-60': { cx: 0.5, cy: 0.539, w: 0.508 }, 'item-68': { cx: 0.5, cy: 0.539, w: 0.488 },
          'item-59': { cx: 0.5, cy: 0.713, w: 0.566 }, 'item-63': { cx: 0.5, cy: 0.711, w: 0.391 },
          'item-67': { cx: 0.5, cy: 0.760, w: 0.410 }, 'item-58': { cx: 0.791, cy: 0.771, w: 0.244 }
        } },
      3: { awake: 'assets/pets/paperdoll/sprout3-awake.webp', sleep: 'assets/pets/paperdoll/sprout3-sleep.webp', back: null,
        anchors: { headTop: 0.305, headWidth: 0.4, eyeLine: 0.522, eyeSpan: 0.289, neckLine: 0.62, bodyWidth: 0.54, handSpot: { x: 0.81, y: 0.79 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.486, cy: 0.305, w: 0.4 }, eyewear: { cx: 0.486, cy: 0.522, w: 0.506 }, outfit: { cx: 0.486, cy: 0.74, w: 0.54 }, toy: { cx: 0.81, cy: 0.79, w: 0.24 } } },
    } },
    spark: { family: 'round', stages: {
      1: { awake: 'assets/pets/paperdoll/spark1-awake.webp', sleep: 'assets/pets/paperdoll/spark1-sleep.webp', back: null,
        anchors: { headTop: 0.305, headWidth: 0.272, eyeLine: 0.518, eyeSpan: 0.192, neckLine: 0.62, bodyWidth: 0.36, handSpot: { x: 0.79, y: 0.8 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.466, cy: 0.305, w: 0.272 }, eyewear: { cx: 0.466, cy: 0.518, w: 0.336 }, outfit: { cx: 0.466, cy: 0.74, w: 0.36 }, toy: { cx: 0.79, cy: 0.8, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/spark2-awake.webp', sleep: 'assets/pets/paperdoll/spark2-sleep.webp', back: null,
        anchors: { headTop: 0.275, headWidth: 0.256, eyeLine: 0.465, eyeSpan: 0.177, neckLine: 0.6, bodyWidth: 0.36, handSpot: { x: 0.78, y: 0.79 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.464, cy: 0.275, w: 0.256 }, eyewear: { cx: 0.464, cy: 0.465, w: 0.31 }, outfit: { cx: 0.464, cy: 0.72, w: 0.36 }, toy: { cx: 0.78, cy: 0.79, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/spark3-awake.webp', sleep: 'assets/pets/paperdoll/spark3-sleep.webp', back: null,
        anchors: { headTop: 0.265, headWidth: 0.288, eyeLine: 0.465, eyeSpan: 0.206, neckLine: 0.62, bodyWidth: 0.4, handSpot: { x: 0.8, y: 0.8 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.265, w: 0.288 }, eyewear: { cx: 0.5, cy: 0.465, w: 0.36 }, outfit: { cx: 0.5, cy: 0.74, w: 0.4 }, toy: { cx: 0.8, cy: 0.8, w: 0.24 } } },
    } },
    fox: { family: 'muzzle', stages: {
      1: { awake: 'assets/pets/paperdoll/fox1-awake.webp', sleep: 'assets/pets/paperdoll/fox1-sleep.webp', back: null,
        anchors: { headTop: 0.215, headWidth: 0.32, eyeLine: 0.414, eyeSpan: 0.225, neckLine: 0.58, bodyWidth: 0.4, handSpot: { x: 0.84, y: 0.82 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.554, cy: 0.215, w: 0.32 }, eyewear: { cx: 0.554, cy: 0.414, w: 0.394 }, outfit: { cx: 0.554, cy: 0.7, w: 0.4 }, toy: { cx: 0.84, cy: 0.82, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/fox2-awake.webp', sleep: 'assets/pets/paperdoll/fox2-sleep.webp', back: null,
        anchors: { headTop: 0.175, headWidth: 0.288, eyeLine: 0.37, eyeSpan: 0.199, neckLine: 0.56, bodyWidth: 0.34, handSpot: { x: 0.16, y: 0.82 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.439, cy: 0.175, w: 0.288 }, eyewear: { cx: 0.439, cy: 0.37, w: 0.348 }, outfit: { cx: 0.439, cy: 0.68, w: 0.34 }, toy: { cx: 0.16, cy: 0.82, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/fox3-awake.webp', sleep: 'assets/pets/paperdoll/fox3-sleep.webp', back: null,
        anchors: { headTop: 0.265, headWidth: 0.305, eyeLine: 0.463, eyeSpan: 0.2, neckLine: 0.6, bodyWidth: 0.38, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.499, cy: 0.265, w: 0.305 }, eyewear: { cx: 0.499, cy: 0.463, w: 0.35 }, outfit: { cx: 0.499, cy: 0.72, w: 0.38 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
    } },
    owl: { family: 'round', stages: {
      1: { awake: 'assets/pets/paperdoll/owl1-awake.webp', sleep: 'assets/pets/paperdoll/owl1-sleep.webp', back: null,
        anchors: { headTop: 0.165, headWidth: 0.315, eyeLine: 0.39, eyeSpan: 0.283, neckLine: 0.56, bodyWidth: 0.48, handSpot: { x: 0.81, y: 0.79 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.501, cy: 0.165, w: 0.315 }, eyewear: { cx: 0.501, cy: 0.39, w: 0.495 }, outfit: { cx: 0.501, cy: 0.68, w: 0.48 }, toy: { cx: 0.81, cy: 0.79, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/owl2-awake.webp', sleep: 'assets/pets/paperdoll/owl2-sleep.webp', back: null,
        anchors: { headTop: 0.125, headWidth: 0.243, eyeLine: 0.348, eyeSpan: 0.304, neckLine: 0.54, bodyWidth: 0.5, handSpot: { x: 0.81, y: 0.79 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.125, w: 0.243 }, eyewear: { cx: 0.5, cy: 0.348, w: 0.532 }, outfit: { cx: 0.5, cy: 0.66, w: 0.5 }, toy: { cx: 0.81, cy: 0.79, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/owl3-awake.webp', sleep: 'assets/pets/paperdoll/owl3-sleep.webp', back: null,
        anchors: { headTop: 0.205, headWidth: 0.352, eyeLine: 0.419, eyeSpan: 0.233, neckLine: 0.58, bodyWidth: 0.44, handSpot: { x: 0.81, y: 0.8 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.504, cy: 0.205, w: 0.352 }, eyewear: { cx: 0.504, cy: 0.419, w: 0.408 }, outfit: { cx: 0.504, cy: 0.7, w: 0.44 }, toy: { cx: 0.81, cy: 0.8, w: 0.24 } } },
    } },
    otter: { family: 'muzzle', stages: {
      1: { awake: 'assets/pets/paperdoll/otter1-awake.webp', sleep: 'assets/pets/paperdoll/otter1-sleep.webp', back: null,
        anchors: { headTop: 0.125, headWidth: 0.243, eyeLine: 0.313, eyeSpan: 0.189, neckLine: 0.54, bodyWidth: 0.36, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.45, cy: 0.125, w: 0.243 }, eyewear: { cx: 0.45, cy: 0.313, w: 0.331 }, outfit: { cx: 0.45, cy: 0.66, w: 0.36 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/otter2-awake.webp', sleep: 'assets/pets/paperdoll/otter2-sleep.webp', back: null,
        anchors: { headTop: 0.175, headWidth: 0.272, eyeLine: 0.361, eyeSpan: 0.184, neckLine: 0.56, bodyWidth: 0.36, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.431, cy: 0.175, w: 0.272 }, eyewear: { cx: 0.431, cy: 0.361, w: 0.322 }, outfit: { cx: 0.431, cy: 0.68, w: 0.36 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/otter3-awake.webp', sleep: 'assets/pets/paperdoll/otter3-sleep.webp', back: null,
        anchors: { headTop: 0.125, headWidth: 0.243, eyeLine: 0.308, eyeSpan: 0.185, neckLine: 0.54, bodyWidth: 0.36, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.438, cy: 0.125, w: 0.243 }, eyewear: { cx: 0.438, cy: 0.308, w: 0.324 }, outfit: { cx: 0.438, cy: 0.66, w: 0.36 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
    } },
    dragon: { family: 'muzzle', stages: {
      1: { awake: 'assets/pets/paperdoll/dragon1-awake.webp', sleep: 'assets/pets/paperdoll/dragon1-sleep.webp', back: null,
        anchors: { headTop: 0.175, headWidth: 0.333, eyeLine: 0.439, eyeSpan: 0.266, neckLine: 0.6, bodyWidth: 0.4, handSpot: { x: 0.81, y: 0.8 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.499, cy: 0.175, w: 0.333 }, eyewear: { cx: 0.499, cy: 0.439, w: 0.466 }, outfit: { cx: 0.499, cy: 0.72, w: 0.4 }, toy: { cx: 0.81, cy: 0.8, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/dragon2-awake.webp', sleep: 'assets/pets/paperdoll/dragon2-sleep.webp', back: null,
        anchors: { headTop: 0.145, headWidth: 0.279, eyeLine: 0.379, eyeSpan: 0.234, neckLine: 0.58, bodyWidth: 0.38, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.145, w: 0.279 }, eyewear: { cx: 0.5, cy: 0.379, w: 0.41 }, outfit: { cx: 0.5, cy: 0.7, w: 0.38 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/dragon3-awake.webp', sleep: 'assets/pets/paperdoll/dragon3-sleep.webp', back: null,
        anchors: { headTop: 0.145, headWidth: 0.279, eyeLine: 0.38, eyeSpan: 0.262, neckLine: 0.6, bodyWidth: 0.4, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.499, cy: 0.145, w: 0.279 }, eyewear: { cx: 0.499, cy: 0.38, w: 0.459 }, outfit: { cx: 0.499, cy: 0.72, w: 0.4 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
    } },
    mechrex: { family: 'mech', stages: {
      1: { awake: 'assets/pets/paperdoll/mechrex1-awake.webp', sleep: 'assets/pets/paperdoll/mechrex1-sleep.webp', back: null,
        anchors: { headTop: 0.185, headWidth: 0.32, eyeLine: 0.398, eyeSpan: 0.202, neckLine: 0.58, bodyWidth: 0.4, handSpot: { x: 0.81, y: 0.8 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.5, cy: 0.185, w: 0.32 }, eyewear: { cx: 0.5, cy: 0.398, w: 0.354 }, outfit: { cx: 0.5, cy: 0.7, w: 0.4 }, toy: { cx: 0.81, cy: 0.8, w: 0.24 } } },
      2: { awake: 'assets/pets/paperdoll/mechrex2-awake.webp', sleep: 'assets/pets/paperdoll/mechrex2-sleep.webp', back: null,
        anchors: { headTop: 0.145, headWidth: 0.279, eyeLine: 0.362, eyeSpan: 0.216, neckLine: 0.56, bodyWidth: 0.4, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.499, cy: 0.145, w: 0.279 }, eyewear: { cx: 0.499, cy: 0.362, w: 0.378 }, outfit: { cx: 0.499, cy: 0.68, w: 0.4 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
      3: { awake: 'assets/pets/paperdoll/mechrex3-awake.webp', sleep: 'assets/pets/paperdoll/mechrex3-sleep.webp', back: null,
        anchors: { headTop: 0.125, headWidth: 0.243, eyeLine: 0.35, eyeSpan: 0.257, neckLine: 0.56, bodyWidth: 0.42, handSpot: { x: 0.82, y: 0.81 }, footLine: 0.918 },
        slotAnchors: { hat: { cx: 0.498, cy: 0.125, w: 0.243 }, eyewear: { cx: 0.498, cy: 0.35, w: 0.45 }, outfit: { cx: 0.498, cy: 0.68, w: 0.42 }, toy: { cx: 0.82, cy: 0.81, w: 0.24 } } },
    } },
  };
  function ensurePaperdollState() {
    if (!state.pet.paperdoll || typeof state.pet.paperdoll !== 'object') state.pet.paperdoll = { version: 1, enabledPets: [] };
    if (!Array.isArray(state.pet.paperdoll.enabledPets)) state.pet.paperdoll.enabledPets = [];
    return state.pet.paperdoll;
  }
  function paperdollStageSpec(petId, stage) {
    const pet = PAPERDOLL_PETS[petId];
    return (pet && pet.stages && pet.stages[stage]) || null;
  }
  // 家長開關開了（或開發者解鎖）＋這隻這階段底圖已量產 → 用紙娃娃；其餘一律舊渲染。
  // v6.59：開關是單一開關（v6.56 起涵蓋全部 7 隻），enabledPets 非空＝開著、全部寵物都用新造型。
  // 以前逐隻比對清單，v6.55 只開芽芽的存檔（enabledPets=['sprout']）換到暴龍就退回舊圓框圖，
  // 但家長開關顯示開著（Shi 真機截圖：暴龍睡在圓泡泡裡）— 開關顯示與實際渲染必須一致。
  function paperdollEnabledFor(petId, stage) {
    if (!paperdollStageSpec(petId, stage)) return false;
    if (devUnlocked()) return true;
    return ensurePaperdollState().enabledPets.length > 0;
  }
  function paperdollActive() {
    return paperdollEnabledFor(state.pet.typeId, Pets.getEvolutionStage(state.pet.level));
  }
  function paperdollAnchorFor(spec, slot, itemId) {
    const base = (itemId && spec.itemAnchors && spec.itemAnchors[itemId]) || spec.slotAnchors[slot];
    // v6.79 天使髮箍破圖（Shi 真機，調整配件後）：item-24 是整圈髮箍圖（翅膀在上、
    // 箍腳垂到圖底），照一般帽子錨點戴，箍腳會垂下來劃過臉、翅膀又太小。
    // 改寬 1.6 倍＋中心降一點，CSS 再裁掉下半截箍腳（style.css item-24 clip），
    // 只留翅膀＋箍頂坐在頭上，像髮飾不劃臉。已用合成表逐隻看過（mechrex／芽芽／貓頭鷹／狐狸）。
    if (base && slot === 'hat' && itemId === 'item-24') {
      // v6.80：Shi 真機「破圖沒改好」— v6.79 的 1.6 倍太小、箍頂浮在頭上像斷掉。
      // 放大到 1.9 倍讓箍頂真的坐在頭上、翅膀在頭兩側；cy 補償 clip 裁掉下半截
      // 造成的中心偏移（可見部分中心比整圖中心高 0.19×圖高），合成表逐隻看過。
      return { cx: base.cx, cy: base.cy + 0.02 + base.w * 0.274, w: base.w * 1.9 };
    }
    if (!base || slot !== 'outfit' || !itemId) return base;
    const item = Items.WARDROBE_ITEMS.find((w) => w.id === itemId);
    if (!item || item.img) return base; // 圖片衣服照錨點表；emoji 衣服字形是正方形，照圖片寬會蓋到嘴
    if (itemId === 'scarf') {
      // 圍巾 emoji 含垂下來的尾巴：縮小＋中心降到頸線下，嘴巴露出來、尾巴垂在胸前（v6.57，Shi 真機回報）
      return { cx: base.cx, cy: Math.max(base.cy, spec.anchors.neckLine + 0.16), w: base.w * 0.62 };
    }
    return { cx: base.cx, cy: base.cy + 0.03, w: base.w * 0.72 };
  }
  // 把一個槽位元素移到錨點（中心對齊）；微調 dx/dy/scale/rot 照舊套在內層，轉義為圖層偏移（計劃 §4）
  function placePaperdollSlot(el, anchor) {
    if (!el || !anchor) return;
    el.style.left = (anchor.cx * 100) + '%';
    el.style.top = (anchor.cy * 100) + '%';
    el.style.width = (anchor.w * 100) + '%';
  }
  function clearPaperdollSlot(el) {
    if (!el) return;
    el.style.left = ''; el.style.top = ''; el.style.width = '';
  }
  let pdPoseTimer = null;
  // 姿勢變形：原本主舞台播 GIF 的時刻（吃喝／摸頭／家具姿勢／玩玩具），紙娃娃改整組輕輕動；
  // 晚間分級與時長 cap 沿用 showMainPetGif 的政策判斷（呼叫端已過濾），這裡只負責呈現
  function playPaperdollPose(action, durationMs) {
    const stageEl = $('paperdollStage');
    if (!stageEl || prefersReducedMotion()) return;
    const cls = ['happy', 'play'].includes(action) ? 'pd-pose-squeeze' : 'pd-pose-breathe';
    stageEl.classList.remove('pd-pose-breathe', 'pd-pose-squeeze');
    void stageEl.offsetWidth;
    stageEl.classList.add(cls);
    clearTimeout(pdPoseTimer);
    pdPoseTimer = setTimeout(() => stageEl.classList.remove(cls), Math.max(600, durationMs || 2200));
  }
  // 主舞台分層渲染：renderPetPane 每次呼叫，內容沒變不重寫（避免圖片閃爍，跟槽位同一條規則）
  function renderPaperdoll() {
    const wrap = $('petAvatarWrapper');
    const stageEl = $('paperdollStage');
    if (!wrap || !stageEl) return false;
    const stage = Pets.getEvolutionStage(state.pet.level);
    const spec = paperdollStageSpec(state.pet.typeId, stage);
    const on = !!spec && paperdollEnabledFor(state.pet.typeId, stage);
    wrap.classList.toggle('paperdoll-on', on);
    stageEl.classList.toggle('hidden', !on);
    const slotEls = { hat: $('petSlotHat'), eyewear: $('petSlotEyewear'), outfit: $('petSlotOutfit') };
    if (!on) {
      Object.values(slotEls).forEach((el) => { clearPaperdollSlot(el); if (el) el.classList.remove('pd-rest-hidden'); });
      const toyEl = $('pdSlotToy');
      if (toyEl) toyEl.classList.add('hidden');
      return false;
    }
    // 底圖：睡著／小睡用閉眼版（表情變形做不出來，計劃 §1.3），其餘醒著版
    const baseImg = $('pdBaseImg');
    const baseSrc = (isPetAsleep() || isNapping()) ? spec.sleep : spec.awake;
    if (baseImg && baseImg.getAttribute('src') !== baseSrc) baseImg.src = baseSrc;
    const backImg = $('pdBackLayer');
    if (backImg) {
      if (spec.back) {
        if (backImg.getAttribute('src') !== spec.back) backImg.src = spec.back;
        backImg.classList.remove('hidden');
      } else backImg.classList.add('hidden');
    }
    const equipped = state.pet.equipped || {};
    // v6.57 睡覺呈現：睡覺／小睡先收起帽子＋眼鏡（閉眼看得見、也示範睡前把眼鏡帽子放好），
    // 衣服留著（圍巾錨點已避開嘴巴）、被子蓋下半身；穿戴狀態完全不動，醒來自己回來
    const resting = isPetAsleep() || isNapping();
    ['hat', 'eyewear'].forEach((slot) => {
      if (slotEls[slot]) slotEls[slot].classList.toggle('pd-rest-hidden', resting);
    });
    ['hat', 'eyewear', 'outfit'].forEach((slot) => {
      placePaperdollSlot(slotEls[slot], paperdollAnchorFor(spec, slot, equipped[slot]));
    });
    // 接觸影跟著身體中心走（臉不在畫布正中的寵物，影子也不該在正中間）
    const shadowEl = $('pdGroundShadow');
    if (shadowEl) shadowEl.style.left = (spec.slotAnchors.outfit.cx * 100) + '%';
    const blanketEl = $('petSleepBlanket');
    if (blanketEl) blanketEl.style.left = (spec.slotAnchors.outfit.cx * 100) + '%';
    // 玩具層：擺在身旁地面（handSpot）；玩具鈕照舊在舞台層可點（玩耍入口不變）
    const toyEl = $('pdSlotToy'), toyInner = $('pdSlotToyInner');
    const toyItem = equipped.toy ? Items.WARDROBE_ITEMS.find((w) => w.id === equipped.toy) : null;
    if (toyEl && toyInner) {
      if (toyItem && !resting) { // v6.57：睡著玩具先收起來，不壓在身體／腳邊（玩具鈕在 renderPetPane 一起收）
        placePaperdollSlot(toyEl, paperdollAnchorFor(spec, 'toy', toyItem.id));
        toyEl.style.transform = 'translate(-50%, -50%)';
        const html = wardrobeIconHtml(toyItem, 'block w-full object-contain pointer-events-none');
        if (toyInner.dataset.iconId !== toyItem.id) { toyInner.innerHTML = html; toyInner.dataset.iconId = toyItem.id; }
        toyEl.classList.remove('hidden');
      } else {
        if (toyInner.dataset.iconId) { toyInner.innerHTML = ''; delete toyInner.dataset.iconId; }
        toyEl.classList.add('hidden');
      }
    }
    return true;
  }
  // 圖鑑／換寵物預覽：旗標開且該階段有底圖就用分層合成（靜態）；目前這隻疊已穿戴配件，
  // 其他隻只看底圖（配件是現在這隻的穿搭，不借給別人）。回傳 null＝走舊圓框圖。
  function paperdollPreviewHtml(petId, stage, withEquipped) {
    if (!paperdollEnabledFor(petId, stage)) return null;
    const spec = paperdollStageSpec(petId, stage);
    let layers = `<img src="${spec.awake}" alt="" draggable="false" class="absolute inset-0 w-full h-full object-contain" style="z-index:2" />`;
    if (withEquipped) {
      const equipped = state.pet.equipped || {};
      [['outfit', 3], ['eyewear', 4], ['hat', 5], ['toy', 6]].forEach(([slot, z]) => {
        const item = equipped[slot] ? Items.WARDROBE_ITEMS.find((w) => w.id === equipped[slot]) : null;
        if (!item || !item.img) return; // emoji 配件預覽先不疊（P3 補畫後自然有圖）
        const a = paperdollAnchorFor(spec, slot, item.id);
        layers += `<img src="${item.img}" alt="" draggable="false" class="absolute object-contain pointer-events-none" style="left:${a.cx * 100}%;top:${a.cy * 100}%;width:${a.w * 100}%;transform:translate(-50%,-50%);z-index:${z}" />`;
      });
    }
    return `<span class="relative block w-16 h-16 mx-auto mb-1.5" aria-hidden="true">${layers}</span>`;
  }
  function paperdollDexImgSrc(petId, stage) {
    return paperdollEnabledFor(petId, stage) ? paperdollStageSpec(petId, stage).awake : null;
  }

  // v6.26：睡覺時間統一（之前圖片用 22:00、台詞用 21:00，不一致）— 睡著時不跳、不講話、不做動作
  // v6.43：關燈 B＝21:45（Shi 拍板），寵物 21:45–06:00 睡覺，跟睡前任務 21:30／21:45 對齊
  function isPetAsleep() {
    // v6.58：睡覺依時鐘，測試解鎖不取消（跟 v6.45 刺激政策同一條規則：這是孩子體驗、不是鎖）。
    // 以前 devUnlocked() 直接回 false，測試模式開著時凌晨寵物還戴蝴蝶結墨鏡站著玩、
    // 按鈕還是摸摸頭／活動力滿滿，睡覺呈現（收配件／被子／Zzz／晚安鈕）整套沒觸發。
    const m = new Date().getHours() * 60 + new Date().getMinutes();
    return m >= LIGHTS_OUT_MIN || m < 6 * 60;
  }
  // v6.57：大睡＋小睡共用的「休息中」呈現（收帽子眼鏡玩具、蓋被子、安靜按鈕）
  function isPetResting() { return isPetAsleep() || isNapping(); }
  // 輕輕說晚安：孩子主動點的語音永遠有回應（v6.46 規則），睡著也輕聲說，不吵醒
  function sayGoodnight() {
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = `🌙 晚安，${state.pet.name}，好好睡，明天見。`;
    speakTask(`晚安，${state.pet.name}，好好睡，明天見。`, { button: $('btnPetPat') });
    spawnPetParticle('💤');
  }
  // 睡覺泡泡是最高優先：睡著時所有寫泡泡的地方都不寫入，只留這句
  function showSleepBubble() {
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = `💤 ${state.pet.name}睡著了，明天見！`;
  }
  // 睡著時點牠／摸牠的輕聲回應：不做動作、不跳、不出聲
  function showSleepSoftLine() {
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = `💤 噓～${state.pet.name}睡著了，明天再陪你玩喔！`;
  }

  // v6.25：真實天氣 — 台北今明兩天（Open-Meteo，免金鑰）；早上說今天、晚上說明天的天氣
  // 抓不到或離線時，天氣台詞直接跳過，只說沒有天氣的台詞；當天抓過就用 localStorage 快取，不重複抓（不動 schema）
  let weatherToday = null;   // 例：'晴天，最高 28 度、最低 21 度'
  let weatherTomorrow = null;
  function weatherLabel(code) {
    if (code === 0) return '晴天';
    if (code === 1 || code === 2) return '多雲';
    if (code === 3) return '陰天';
    if (code === 45 || code === 48) return '有霧';
    if (code >= 51 && code <= 55) return '毛毛雨';
    if (code >= 61 && code <= 65) return '下雨';
    if (code >= 71 && code <= 77) return '下雪';
    if (code >= 80 && code <= 82) return '陣雨';
    if (code === 85 || code === 86) return '陣雪';
    if (code === 95) return '打雷';
    return '多雲';
  }
  async function fetchTaipeiWeather() {
    try {
      const cached = JSON.parse(localStorage.getItem('fp_weather_cache') || 'null');
      if (cached && cached.date === getTodayKey() && cached.today && cached.tomorrow) {
        weatherToday = cached.today; weatherTomorrow = cached.tomorrow;
        return;
      }
    } catch (e) { /* 快取壞了就重抓 */ }
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=25.03&longitude=121.56&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=Asia%2FTaipei&forecast_days=2');
      if (!res.ok) return;
      const data = await res.json();
      const wc = data.daily && data.daily.weathercode;
      const mx = data.daily && data.daily.temperature_2m_max;
      const mn = data.daily && data.daily.temperature_2m_min;
      if (!wc || wc.length < 2 || !mx || !mn) return;
      const label = (i) => `${weatherLabel(wc[i])}，最高 ${Math.round(mx[i])} 度、最低 ${Math.round(mn[i])} 度`;
      weatherToday = label(0); weatherTomorrow = label(1);
      try { localStorage.setItem('fp_weather_cache', JSON.stringify({ date: getTodayKey(), today: weatherToday, tomorrow: weatherTomorrow })); } catch (e) {}
    } catch (e) { /* 離線或抓不到：天氣台詞跳過就好，不擋 App */ }
  }

  // v6.25：時段對話 — 對話泡泡的平時台詞（現在分寵物：每隻有自己的個性跟台詞，各時段輪流說，不連續重複）
  // 場景台詞、動作台詞、玩玩具、摸摸頭等訊息是「暫時蓋過」：蓋過期間不寫入，平時台詞等它們結束後再回來
  let bubbleOverrideUntil = 0;
  let bubbleRestoreTimer = null;
  let lastTimeLine = '';
  let lastTimeLineIdx = -1;
  let lastTimeLinePeriod = '';
  let lastTimeLinePet = '';
  function setBubbleOverride(ms) {
    // v6.36：泡泡至少停 8 秒讓孩子看完（以前動作台詞只停動作長度 0.9–2.4 秒就被換掉）
    const holdMs = Math.max(8000, Number(ms) || 0);
    bubbleOverrideUntil = Math.max(bubbleOverrideUntil, Date.now() + holdMs);
    clearTimeout(bubbleRestoreTimer);
    bubbleRestoreTimer = setTimeout(() => showIdleTimeLine(), Math.max(0, bubbleOverrideUntil - Date.now()));
  }
  function showIdleTimeLine(force) {
    const bubble = $('petSpeechBubble');
    if (!bubble) return;
    if (isNapping()) { bubble.textContent = napBubbleLine(); return; } // v6.43：小睡中泡泡只說小睡／里程碑台詞
    // v6.45：B−30 晚安模式不輪播台詞，只留一句安靜陪伴（孩子點寵物的回應照常，見 playRandomPetAction）
    if (getStimulationPolicy().idleLines === 'none' && !isPetAsleep()) {
      if (!force && Date.now() < bubbleOverrideUntil) return;
      bubble.textContent = `🌙 我們一起慢慢安靜下來，${state.pet.name}陪你。`;
      lastTimeLine = bubble.textContent;
      return;
    }
    let period = Pets.getTimeLinePeriod ? Pets.getTimeLinePeriod() : null;
    if (!period && devUnlocked()) period = 'evening'; // v6.29 開發者測試：晚上也不睡覺，寵物就講晚上的台詞
    if (!period) return; // 21:45–06:00 睡覺時間不說平時台詞，維持睡覺文字
    if (!force && Date.now() < bubbleOverrideUntil) return;
    const spec = getCurrentPetSpec();
    // v6.27：狀態台詞優先 — 肚子餓 > 累了 > 自己想想 > 平時台詞
    // 順序理由：餓跟累都是身體訊號，先於心情（想想）；餓比累急 — 餓了要先吃東西，累了只是先休息一下
    let lines = (spec.timeLines && spec.timeLines[period]) || [];
    let poolKey = period;
    if (state.pet.hunger < 40 && spec.stateLines && spec.stateLines.hungry && spec.stateLines.hungry.length) {
      lines = spec.stateLines.hungry; poolKey = 'hungry';
    } else if (isPetTired() && spec.stateLines && spec.stateLines.tired && spec.stateLines.tired.length) {
      lines = spec.stateLines.tired; poolKey = 'tired';
    } else if (state.pet.happiness < 40 && spec.stateLines && spec.stateLines.think && spec.stateLines.think.length) {
      lines = spec.stateLines.think; poolKey = 'think';
    } else {
      // v6.28 治療師 review P1：共用方法台詞混進平時台詞池 — 早上加等待＋自我對話，中午加專心小方法＋等待；方法是預防性植入，還沒遇到狀況前先聽過
      if (period === 'morning') lines = lines.concat(Pets.WAITING_LINES || [], Pets.SELF_TALK_LINES || []);
      else if (period === 'noon') lines = lines.concat(getWeeklyFocusTips(), Pets.WAITING_LINES || []); // v6.34 OT P1-8：一次只輪 4 句專心方法，不把 13 句全塞進池子
      else if (period === 'evening') lines = lines.concat(Pets.SLEEP_LINES || []); // v6.48 治療師 P2：睡不著的呼吸句進晚上池，睡前先聽過、躺下才想得起來
    }
    if (!lines.length) return;
    // 沒天氣資料時，跳過帶天氣預留位置的台詞（早上 {todayWeather}、晚上 {tomorrowWeather}）
    const pool = lines.filter((l) => {
      if (l.includes('{todayWeather}')) return !!weatherToday;
      if (l.includes('{tomorrowWeather}')) return !!weatherTomorrow;
      return true;
    });
    let usable = pool.length ? pool : lines;
    // v6.45：B−120 後台詞濾掉高喚醒句（驚嘆號密集、比賽、衝、明天大冒險），身體訊號台詞保留不刪
    if (getStimulationPolicy().idleLines === 'quiet' && poolKey !== 'hungry' && poolKey !== 'tired') {
      const quietPool = usable.filter((l) => !/衝|比賽|大冒險|加油加油/.test(l) && (l.match(/！/g) || []).length < 2);
      if (quietPool.length) usable = quietPool;
    }
    // 已經在顯示「這隻寵物、這個台詞池」的平時台詞就不換，避免每次 render 都跳一句；換了寵物、或狀態變了（餓了／開心回來了），就要換一句新的
    if (!force && bubble.textContent === lastTimeLine && lastTimeLinePeriod === poolKey && lastTimeLinePet === spec.id) return;
    let idx;
    do { idx = Math.floor(Math.random() * usable.length); } while (usable.length > 1 && idx === lastTimeLineIdx && lastTimeLinePeriod === poolKey && lastTimeLinePet === spec.id);
    lastTimeLineIdx = idx; lastTimeLinePeriod = poolKey; lastTimeLinePet = spec.id;
    lastTimeLine = usable[idx].replace('{todayWeather}', weatherToday || '').replace('{tomorrowWeather}', weatherTomorrow || '');
    bubble.textContent = lastTimeLine;
  }
  // v6.34 OT P1-8：專心方法一次只練一小組 — 13 句全塞進中午／專注池，孩子每句都只聽過一次，背不起來。
  // 每週固定 4 句（用週序決定，不用存檔；同一週內中午台詞跟專注加油句是同一組），下週自動換下一組，13 句輪著來、不刪句。
  function getWeeklyFocusTips(now = new Date()) {
    const tips = Pets.FOCUS_TIPS || [];
    if (tips.length <= 4) return tips.slice();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const mondayOffset = (day.getDay() + 6) % 7; // 週一為一週開始
    day.setDate(day.getDate() - mondayOffset);
    const weekIndex = Math.floor(day.getTime() / (7 * 86400000));
    const start = ((weekIndex * 4) % tips.length + tips.length) % tips.length;
    return Array.from({ length: 4 }, (_, i) => tips[(start + i) % tips.length]);
  }
  // v6.28 治療師 review P1：專注模式的加油句 — CHEER_MESSAGES＋本週 4 句專心方法一起輪播，正在做任務時聽到最有用
  function pickFocusCheerText() {
    const pool = Pets.CHEER_MESSAGES.concat(getWeeklyFocusTips());
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function playPetAction(actionId, opts = {}) {
    const wrapper = $('petAvatarWrapper');
    // v6.45：所有動作入口（點寵物／慶祝／換裝轉圈／冷靜法跳／練習方法／動一動）都先過政策 —
    // 晚間叫到青蛙跳／轉圈就自動換成該段的安靜動作，呼叫端不用各自判斷
    const policy = getStimulationPolicy();
    if (!policy.tapActionIds.includes(actionId)) {
      actionId = policy.celebrationActionId;
    }
    const act = PET_ACTIONS.find((a) => a.id === actionId);
    if (!wrapper || !act || petActionPlaying) return;
    if (isPetAsleep()) return; // v6.26：睡著了不做動作、不講話（開機打哈欠、閒置隨機動作、點寵物、換裝轉圈都走這裡）
    if (isNapping()) return; // v6.43：小睡中不做動作、不吵醒（慶祝跳也走這裡，小睡中完成任務不跳）
    if (prefersReducedMotion()) {
      // v6.36：減少動態偏好 — 不播動畫／粒子／音效，只把台詞安靜放進泡泡停 8 秒
      const spec0 = getCurrentPetSpec();
      const line0 = (spec0.actionLines && spec0.actionLines[actionId]) || '';
      if (line0 && opts.speak !== false) {
        const bubble0 = $('petSpeechBubble');
        if (bubble0) bubble0.textContent = line0;
        setBubbleOverride(8000);
      }
      return;
    }
    // v6.30：孩子主動叫的動作才扣活動力（opts.energyCost：點寵物 −3、換裝轉圈 −3、做完任務慶祝 −5）；
    // 閒置自動動作、開機打招呼、動畫示意、移動休息的跳不扣 — 寵物自己可愛不會讓自己變累
    if (typeof opts.energyCost === 'number' && opts.energyCost > 0) drainEnergy(opts.energyCost);
    petActionPlaying = true;
    lastPetActionId = actionId;
    showMainPetGif(PET_ACTION_GIF[actionId], Math.max(act.dur, 1800)); // v6.35：動作時刻主圖換成對應 GIF，看得完再回階段圖
    wrapper.classList.remove('animate-pet-idle', 'animate-pet-idle-2', 'animate-pet-idle-3', 'animate-pet-idle-tired', 'pet-act-stretch', 'pet-act-yawn', 'pet-act-daydream', 'pet-act-spin', 'pet-act-hop');
    void wrapper.offsetWidth;
    wrapper.classList.add(act.cls);
    const spec = getCurrentPetSpec();
    const line = (spec.actionLines && spec.actionLines[actionId]) || '';
    if (line && opts.speak !== false) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = line;
      setBubbleOverride(8000); // v6.36：動作台詞停滿 8 秒，孩子看得完
    }
    spawnPetParticle(act.emoji); // v6.45：粒子走政策（B−120 減量、B−90 一顆、B−60 後不冒）
    if (opts.tone !== false) playTone([659, 784], 0.1); // 音量／音數走政策
    setTimeout(() => {
      wrapper.classList.remove(act.cls);
      wrapper.classList.add(getPetIdleClass());
      petActionPlaying = false;
      showIdleTimeLine(); // 泡泡還在 8 秒保護期就先不換，保護期到由 setBubbleOverride 的計時器換回平時台詞
    }, act.dur);
  }
  function playRandomPetAction(opts = {}) {
    // v6.45：閒置與點寵物動作池走全站刺激政策（B−120 後沒有青蛙跳／轉圈，越晚越靜）
    const allowed = eveningActionIds(new Date(), !!opts.idle);
    let pool = PET_ACTIONS.filter((a) => allowed.includes(a.id) && a.id !== lastPetActionId);
    if (!pool.length) pool = PET_ACTIONS.filter((a) => allowed.includes(a.id));
    const act = pool[Math.floor(Math.random() * pool.length)];
    playPetAction(act.id, opts);
  }

  // v6.4 配件微調：打開調整模式（檢查時段＋次數）、每排按鈕、儲存／取消
  function openTuneMode() {
    if (arrangeAdjusting) { showToast('先按「完成」結束佈置房間，再調整配件喔！', 'info'); return; }
    // v6.45：B−90 後配件微調收起（高選擇量活動不適合睡前），已穿戴的不拿掉
    if (!getStimulationPolicy().canTune) { showToast('🌙 配件調整休息了，明天再一起調。穿著的都還在喔！', 'info'); return; }
    let win = getTuneWindow();
    if (devUnlocked() && !win) win = { id: 'dev', label: '測試', nextLabel: '' }; // v6.29 開發者測試：晚上也能調，不用等時段
    if (!win) {
      showToast('🌙 現在是睡覺時間，配件調整休息中，明天早上 6:00 再來吧！', 'info');
      return;
    }
    ensureTuneDay();
    if (!devUnlocked() && state.pet.tuneUsed[win.id]) { // v6.29 開發者測試：次數不限，調幾次都可以
      showToast(`⏰ ${win.label}已經調整過一次囉，${win.nextLabel}再來吧！`, 'info');
      return;
    }
    const equippedSlots = ['hat', 'eyewear', 'outfit', 'toy'].filter((k) => state.pet.equipped[k]);
    if (equippedSlots.length === 0) {
      showToast('還沒穿上任何配件，先去下面衣櫥穿上再來調整吧！', 'info');
      return;
    }
    tuneAdjusting = true;
    tuneDraft = {};
    ['hat', 'eyewear', 'outfit', 'toy'].forEach((k) => { tuneDraft[k] = { ...getTune(k) }; });
    tuneSelectedSlot = equippedSlots[0];
    // v6.38：打開微調就進入一屏模式 — 收起舞台與面板之間的泡泡／互動按鈕／獎勵文字／場景選擇列，
    // 藏起深呼吸浮動按鈕（CSS body.tune-mode），再把舞台卡捲到畫面最上面，
    // 舞台＋控制＋取消／完成同時看得見，不用上下捲一整屏（Shi：調整的時候 UI 被遮住）
    // v6.62：專用固定調整場景（Shi：拉到一個固定場景、寵物置中不動、不要往上滾動拉寵物）—
    // 舞台卡變全屏固定（CSS body.tune-mode），素色背景、寵物釘在正中間，頁面捲動鎖住，
    // 不再 scrollIntoView 捲頁面；離開時還原捲動位置與原場景／寵物位置（存檔位置從沒被改）。
    tuneScrollY = window.scrollY || 0;
    document.body.classList.add('tune-mode');
    document.documentElement.classList.add('tune-scroll-lock');
    renderTuneRows();
    $('tuneWindowInfo').textContent = `👆 一隻手指拖著移動；✌️ 兩隻手指在畫面上捏合改大小、轉動改角度。${win.label}的 1 次機會，調完等${win.nextLabel}。`;
    const panel = $('tunePanel');
    if (panel) panel.classList.remove('hidden');
    // 調整中才讓配件可以被拖曳（平常是 pointer-events-none）
    ['petSlotHat', 'petSlotEyewear', 'petSlotOutfit'].forEach((id) => $(id).classList.remove('pointer-events-none'));
    applyTuneToSlots();
  }
  // v6.38：面板改成分頁籤（只列有穿的配件）＋選中那一個的一排控制，
  // 以前每個配件一整排、3 個配件疊起來比一屏還高，控制跟寵物永遠看不到同一個畫面。
  // 點寵物身上的配件也會切到那個分頁（手勢 pointerdown 會呼叫 selectTuneSlot）。
  function tuneEquippedSlots() {
    return ['hat', 'eyewear', 'outfit', 'toy'].filter((k) => state.pet.equipped[k]);
  }
  function selectTuneSlot(slot) {
    if (!tuneAdjusting || !tuneDraft) return;
    if (!tuneEquippedSlots().includes(slot)) return;
    if (tuneSelectedSlot === slot) { applyTuneSelection(); return; }
    tuneSelectedSlot = slot;
    renderTuneRows();
  }
  function applyTuneSelection() {
    const ids = { hat: 'petSlotHat', eyewear: 'petSlotEyewear', outfit: 'petSlotOutfit', toy: 'petSlotToy' };
    Object.entries(ids).forEach(([slot, id]) => {
      const el = $(id);
      if (el) el.classList.toggle('tune-selected', tuneAdjusting && tuneSelectedSlot === slot);
    });
    const pdToy = $('pdSlotToy');
    if (pdToy) pdToy.classList.toggle('tune-selected', tuneAdjusting && tuneSelectedSlot === 'toy');
  }
  function renderTuneRows() {
    const rows = $('tuneSlotRows');
    if (!rows || !tuneDraft) return;
    const equippedSlots = tuneEquippedSlots();
    if (!equippedSlots.includes(tuneSelectedSlot)) tuneSelectedSlot = equippedSlots[0] || null;
    const slot = tuneSelectedSlot;
    const item = slot ? Items.WARDROBE_ITEMS.find((w) => w.id === state.pet.equipped[slot]) : null;
    const readout = $('tuneReadout');
    if (readout && slot) {
      const t = tuneDraft[slot];
      readout.textContent = `${Math.round(t.scale * 100)}% ・ ${t.rot > 0 ? '+' : ''}${t.rot}°`;
    }
    if (!slot || !item) { rows.innerHTML = ''; applyTuneSelection(); return; }
    const tabs = equippedSlots.map((k) => {
      const it = Items.WARDROBE_ITEMS.find((w) => w.id === state.pet.equipped[k]);
      const active = k === slot;
      return `<button type="button" data-action="tune-select" data-slot="${k}" aria-pressed="${active}" class="flex-1 min-h-[48px] rounded-xl border text-xs font-black transition ${active ? 'bg-violet-500 border-violet-500 text-white shadow-xs' : 'bg-white border-violet-200 text-slate-700'}"><span class="inline-flex items-center justify-center gap-1">${TUNE_SLOT_LABELS[k]} ${it ? wardrobeIconHtml(it, 'w-6 h-6 object-contain pointer-events-none') : ''}</span></button>`;
    }).join('');
    rows.innerHTML = `
      <div class="flex items-stretch gap-1.5" role="tablist" aria-label="選要調整的配件">${tabs}</div>
      <p class="text-[11px] font-bold text-slate-500 mt-1.5 flex items-center gap-1">正在調：${wardrobeIconHtml(item, 'w-5 h-5 object-contain pointer-events-none')}${item.name}（點寵物身上的配件也可以換）</p>
      <div class="flex items-stretch gap-1.5 mt-1">
        <button type="button" data-action="tune-op" data-slot="${slot}" data-op="scaleDown" class="flex-1 min-h-[48px] bg-white border border-violet-200 rounded-xl text-sm font-black text-slate-700">－ 縮小</button>
        <button type="button" data-action="tune-op" data-slot="${slot}" data-op="scaleUp" class="flex-1 min-h-[48px] bg-white border border-violet-200 rounded-xl text-sm font-black text-slate-700">放大 ＋</button>
        <button type="button" data-action="tune-op" data-slot="${slot}" data-op="rotLeft" class="flex-1 min-h-[48px] bg-white border border-violet-200 rounded-xl text-sm font-black text-slate-700">↺ 左轉</button>
        <button type="button" data-action="tune-op" data-slot="${slot}" data-op="rotRight" class="flex-1 min-h-[48px] bg-white border border-violet-200 rounded-xl text-sm font-black text-slate-700">右轉 ↻</button>
        <button type="button" data-action="tune-op" data-slot="${slot}" data-op="reset" class="flex-1 min-h-[48px] bg-white border border-violet-200 rounded-xl text-sm font-black text-slate-700">↺ 還原</button>
      </div>`;
    applyTuneSelection();
  }
  function applyTuneOp(slot, op) {
    if (!tuneAdjusting || !tuneDraft || !tuneDraft[slot]) return;
    const t = tuneDraft[slot];
    if (op === 'scaleDown') t.scale = Math.max(TUNE_LIMITS.scaleMin, +(t.scale - 0.1).toFixed(2));
    if (op === 'scaleUp') t.scale = Math.min(TUNE_LIMITS.scaleMax, +(t.scale + 0.1).toFixed(2));
    if (op === 'rotLeft') t.rot = Math.max(TUNE_LIMITS.rotMin, t.rot - 5);
    if (op === 'rotRight') t.rot = Math.min(TUNE_LIMITS.rotMax, t.rot + 5);
    if (op === 'reset') { t.dx = 0; t.dy = 0; t.scale = 1; t.rot = 0; }
    applyTuneToSlots();
    renderTuneRows();
  }
  function closeTuneMode(save, opts = {}) {
    // v6.73 QA gestures P1-3：晚間交界自動關閉（opts.evening）— 未存的草稿捨棄、
    // 不扣調整次數（save=false 本來就不記次數），已穿戴的不拿掉，溫和說明不責備。
    if (save) {
      const win = getTuneWindow();
      if (win && !devUnlocked()) { ensureTuneDay(); state.pet.tuneUsed[win.id] = true; } // v6.29 開發者測試：測試時不記次數，關掉開關就回到原本的次數
      if (!state.pet.tune) state.pet.tune = {};
      state.pet.tune[state.pet.typeId] = tuneDraft;
      commitState(true);
      showToast('✅ 配件調整完成！每個時段只有 1 次機會，下一個時段再來吧！', 'success');
    }
    tuneAdjusting = false;
    tuneDraft = null;
    tuneDrag = null;
    tuneGestureSnapshot = null; // v6.73 P2-3（宣告在微調手勢段，呼叫時已初始化）
    tuneSelectedSlot = null;
    tunePointers.clear();
    tuneGesture = null;
    // v6.62：離開固定調整場景 — 解鎖捲動、還原進來時的捲動位置；原場景與寵物位置照舊（CSS 還原）
    document.body.classList.remove('tune-mode');
    document.documentElement.classList.remove('tune-scroll-lock');
    if (typeof tuneScrollY === 'number') window.scrollTo(0, tuneScrollY);
    tuneScrollY = null;
    applyTuneSelection();
    const panel = $('tunePanel');
    if (panel) panel.classList.add('hidden');
    ['petSlotHat', 'petSlotEyewear', 'petSlotOutfit'].forEach((id) => $(id).classList.add('pointer-events-none'));
    renderPetPane();
    if (opts.evening) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = '💤 配件調整休息了，明天再一起調。穿著的都還在喔！';
      setBubbleOverride(6000);
      spawnPetParticle('💤'); // 💤 是晚間政策允許的圖示，不會看字也看得懂
      showToast('🌙 配件調整休息了，明天再一起調。穿著的都還在喔！', 'info');
      if (opts.speak) speakTask('配件調整休息了，明天再一起調。穿著的都還在喔！'); // 孩子自己觸發的回應才出聲；自動關閉不出聲（晚間 autoSpeech 關）
    }
  }

  function playSceneItem(slotIdx) {
    const itemId = (state.pet.sceneItems || [])[slotIdx];
    const item = itemId ? Items.WARDROBE_ITEMS.find((w) => w.id === itemId) : null;
    if (!item) return;
    if (isPetAsleep()) { showSleepSoftLine(); return; }
    if (isNapping()) { showNapQuietLine(); return; } // v6.43：小睡中不玩場景玩具
    drainEnergy(4); // v6.43：場景玩具跟裝備玩具統一 −4（以前場景玩具不扣，規則不一致孩子學不到因果）
    bouncePet(); // v6.45：B−120 後 bouncePet 自己依政策不彈跳，改抱著陪伴
    playToySound(item); // v6.79：場景玩具同樣有自己的音效
    const eveningSceneToy = phaseAtLeast(getDayPhase(), 'quieting');
    if (eveningSceneToy) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = `抱著${item.name}，我們一起安靜陪著。`;
      setBubbleOverride(8000);
    }
    // v6.0：玩耍獎勵每天最多 3 次，超過只能玩、沒有開心度
    if (usePlayReward()) {
      state.pet.happiness = Math.min(100, state.pet.happiness + 2);
      commitState(true);
      showToast(eveningSceneToy ? `🌙 抱著「${item.name}」陪${state.pet.name}，開心度 +2` : (item.playMsg ? `🎉 ${item.playMsg}` : `🎉 跟「${item.name}」玩得好開心！開心度 +2`), 'success');
    } else {
      commitState(true);
      showToast(eveningSceneToy ? `🌙 抱著「${item.name}」陪${state.pet.name}。` : (item.playMsg ? `🎉 ${item.playMsg}` : `🎉 跟「${item.name}」玩得好開心！`), 'success');
      showToast(eveningSceneToy ? '今天的玩耍獎勵已經拿滿 3 次了，明天再一起玩。' : '今天的玩耍獎勵已經拿滿 3 次了，想拿開心度要去做任務喔 💪', 'info');
    }
  }

  // v6.0：玩耍獎勵預算 — 摸摸頭、玩玩具、場景玩具共用，每天最多 3 次有數值獎勵
  const DAILY_PLAY_LIMIT = 3;
  function playBudgetLeft() {
    if (!state.pet) return DAILY_PLAY_LIMIT;
    if (devUnlocked()) return DAILY_PLAY_LIMIT; // v6.29 開發者測試：畫面照樣顯示 3 次，不讓測試中的數字嚇到孩子
    if (state.pet.playDate !== getTodayKey()) return DAILY_PLAY_LIMIT;
    return Math.max(0, DAILY_PLAY_LIMIT - (Number(state.pet.playCount) || 0));
  }
  function usePlayReward() {
    if (!state.pet) return false;
    if (devUnlocked()) return true; // v6.29 開發者測試：超過 3 次也有獎勵，而且不記次數（關掉開關就回到原本的次數）
    if (state.pet.playDate !== getTodayKey()) {
      state.pet.playDate = getTodayKey();
      state.pet.playCount = 0;
    }
    if ((Number(state.pet.playCount) || 0) >= DAILY_PLAY_LIMIT) return false;
    state.pet.playCount = (Number(state.pet.playCount) || 0) + 1;
    return true;
  }

  // v6.4：配件微調 — 每隻寵物大小不一樣，帽子／眼鏡／衣服的位置、大小、角度分開記；
  // 一天 3 次調整機會：早上 06:00–11:00、中午 11:00–17:00、晚上 17:00–21:00 各 1 次
  const TUNE_LIMITS = { scaleMin: 0.7, scaleMax: 1.4, rotMin: -30, rotMax: 30, dxMax: 40, dyMax: 40 };
  const TUNE_SLOT_LABELS = { hat: '🎀 帽子', eyewear: '👓 眼鏡', outfit: '🧣 衣服', toy: '🧸 玩具' };
  const TUNE_SLOT_INNERS = { hat: 'petSlotHatInner', eyewear: 'petSlotEyewearInner', outfit: 'petSlotOutfitInner', toy: 'petSlotToyInner' };
  function getTuneWindow(now = new Date()) {
    const h = now.getHours();
    if (h >= 6 && h < 11) return { id: 'morning', label: '早上', nextLabel: '中午 11:00' };
    if (h >= 11 && h < 17) return { id: 'noon', label: '中午', nextLabel: '晚上 17:00' };
    if (h >= 17 && h < 21) return { id: 'evening', label: '晚上', nextLabel: '明天早上 6:00' };
    return null;
  }
  function ensureTuneDay() {
    const today = getTodayKey();
    if (!state.pet.tuneUsed || state.pet.tuneUsed.date !== today) {
      state.pet.tuneUsed = { date: today, morning: false, noon: false, evening: false };
    }
  }
  function tuneLeftToday() {
    if (devUnlocked()) return 3; // v6.29 開發者測試：按鈕不顯示「今天已用完」
    ensureTuneDay();
    const u = state.pet.tuneUsed;
    return ['morning', 'noon', 'evening'].filter((k) => !u[k]).length;
  }
  function getTune(slot) {
    const all = state.pet.tune || {};
    const pet = all[state.pet.typeId] || {};
    return pet[slot] || { dx: 0, dy: 0, scale: 1, rot: 0 };
  }
  function tuneTransform(t) {
    return `translate(${t.dx}px, ${t.dy}px) rotate(${t.rot}deg) scale(${t.scale})`;
  }
  // 調整中用草稿，取消不存檔；沒在調整就直接讀已存的微調
  let tuneAdjusting = false;
  let tuneDraft = null;
  let tuneDrag = null;
  let tuneSelectedSlot = null; // v6.38：面板分頁籤現在選的是哪個配件（只放記憶體，不進存檔）
  let tuneScrollY = null; // v6.62：進固定調整場景前的頁面捲動位置，離開還原（只放記憶體）
  function applyTuneToSlots() {
    ['hat', 'eyewear', 'outfit', 'toy'].forEach((slot) => {
      const t = tuneAdjusting && tuneDraft ? tuneDraft[slot] : getTune(slot);
      const tf = tuneTransform(t || { dx: 0, dy: 0, scale: 1, rot: 0 });
      const inner = $(TUNE_SLOT_INNERS[slot]);
      if (inner) inner.style.transform = tf;
      if (slot === 'toy') { const pd = $('pdSlotToyInner'); if (pd) pd.style.transform = tf; } // v6.62：紙娃娃玩具層同步微調
    });
  }
  function updateTuneButton() {
    const leftEl = $('tuneLeftText');
    if (leftEl) leftEl.textContent = String(tuneLeftToday());
    const btnEl = $('tuneButtonText');
    if (btnEl) btnEl.textContent = tuneLeftToday() > 0 ? '調整配件' : '調整配件（今天已用完）';
  }

  // v6.6 Quick wins：具體讚美輪換 — 說出孩子做了什麼，而不是只說「好棒」；每次隨機一句，不連續重複
  const PRAISE_LINES = [
    '你自己把「{title}」完成了，好厲害！',
    '你聽完就自己開始第一步了，好厲害！',
    '你沒有放棄，自己做到了！',
    '你把「{title}」一步一步做完了，我都看見了！',
    '你專心做「{title}」的時候，我陪著你一起完成了！',
    '一步一步來，你真的做到了！',
    '你一步一步把「{title}」做完了，這就是你的方法！',
    '你自己動手，媽媽一定很開心！',
    '這個「{title}」本來有點難，你還是完成了！',
    '你自己選了方法、自己做到了，這就是你的本事！'
  ];
  // v6.45／v6.74：讚美綁方法、不綁速度，白天與晚間都不用高喚醒的征服／稱號句
  const EVENING_PRAISE_LINES = [
    '你把「{title}」一步一步做完了，我們安靜下來了。',
    '你慢慢做完「{title}」了，我陪著你。',
    '「{title}」完成了，我們一起慢慢休息。'
  ];
  let lastPraiseIdx = -1;
  function pickPraise(title) {
    const pool = phaseAtLeast(getDayPhase(), 'quieting') ? EVENING_PRAISE_LINES : PRAISE_LINES;
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === lastPraiseIdx) idx = (idx + 1) % pool.length;
    lastPraiseIdx = idx;
    return pool[idx].replace('{title}', title);
  }

  // v6.6 Quick wins：任務量年齡模式 — 每天主線只留幾項核心，其他的自動變成加分任務
  const AGE_CORE_COUNT = { '45': 3, '67': 4, '89': 5, 'all': 99 };
  const AGE_BAND_LABELS = { '45': '4–5 歲・每天 3 項核心', '67': '6–7 歲・每天 4 項核心', '89': '8–9 歲・每天 5 項核心' };
  // v6.13：「不限制」的項數要跟著任務表動態算，才不會像之前一樣寫死 14 項、任務變 15 項了還顯示 14
  function getAgeBandLabel(band) {
    if (band === 'all') {
      const n = (window.FocusPetItems && Array.isArray(window.FocusPetItems.DEFAULT_QUESTS)) ? window.FocusPetItems.DEFAULT_QUESTS.length : state.quests.length;
      return `不限制・全部 ${n} 項都是主線`;
    }
    return AGE_BAND_LABELS[band] || AGE_BAND_LABELS['all'];
  }

  // v6.12 Gemini P4：家長一鍵情境模板 — 點一下就只顯示這個情境的任務，時間到了自動回到全部任務
  const SCENARIOS = {
    morning40: { id: 'morning40', icon: '🌅', name: '上學前黃金 40 分鐘', desc: '起床 → 刷牙 → 上廁所 → 早餐，一口氣做完就出門！', windowMin: 40, taskIds: ['q_wakeup', 'q_brush', 'q_toilet', 'q_breakfast'] },
    afterschool: { id: 'afterschool', icon: '🏠', name: '放學後收心', desc: '洗手 → 收書本 → 收紙屑 → 收桌面 → 晚餐，回到家先收心。', windowMin: 60, taskIds: ['q_washhands', 'q_books', 'q_craft', 'q_desk', 'q_eat'] },
    bedtime: { id: 'bedtime', icon: '🌙', name: '睡前放鬆儀式', desc: '洗澡 → 收玩具 → 尿尿 → 睡覺，慢慢安靜下來。', windowMin: 45, taskIds: ['q_bath', 'q_toys', 'q_pee', 'q_sleep'] }
  };
  const SCENARIO_VOICE_KEY = 'focuspet_scenario_voices'; // 家長錄音只放本機，不進雲端同步
  let recordingScenarioId = null;
  let scenarioRecorder = null;
  let scenarioRecordChunks = [];
  let scenarioRecordTimer = null;
  function getAgeBand() { return state.profile.ageBand || 'all'; }
  function splitCoreExtra(quests) {
    const n = AGE_CORE_COUNT[getAgeBand()] ?? 99;
    if (quests.length <= n) return { core: quests, extra: [] };
    const byRoutine = { morning: [], noon: [], afterschool: [], bedtime: [] };
    [...quests].sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999))
      .forEach((q) => (byRoutine[q.routine] || byRoutine.morning).push(q));
    const core = [];
    const order = ['morning', 'bedtime', 'noon', 'afterschool']; // v6.32 QA P1-5：頭尾時段優先 — 4–5 歲只取 3 項核心也要輪到睡前，不然 4 個睡前任務全進加分區，Now 永遠不帶孩子做睡前事
    let i = 0;
    while (core.length < n && i < 30) {
      const q = byRoutine[order[i % 4]].shift();
      if (q) core.push(q);
      i++;
      if (!byRoutine.morning.length && !byRoutine.noon.length && !byRoutine.afterschool.length && !byRoutine.bedtime.length) break;
    }
    core.sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999));
    const coreIds = new Set(core.map((q) => q.id));
    return { core, extra: quests.filter((q) => !coreIds.has(q.id)) };
  }

  // v6.45：暖暗膜與降飽和走政策分段慢慢變（B−120 8% → B−90 12% → B−60 16% → B−30 18% → 入睡 20%；v6.58 降濃度＋只罩內容區，header／導覽不被蓋），
  // 不再 21:15 啪一聲全暗；body 帶 phase 給 CSS 停裝飾動畫、放慢呼吸。家長模式不套飽和，重要按鈕看得清。
  let lastAppliedPhase = null;
  // v6.73 QA gestures P1-3：晚間交界關閉「交界前已打開」的佈置／微調 — 以前入口擋得住、
  // 已開著的模式跨過 20:15（B−90）甚至熄燈後照常能拖，晚間政策有漏口。
  // 現在 30 秒政策 tick、以及模式內的下一次觸碰／按鈕，都會溫和關閉：
  // 佈置已擺好的保留（每件放開就已存檔）、微調未存草稿捨棄不扣次數。
  // 回傳 true 表示有模式被關閉（呼叫端不要再處理這次觸碰／按鈕）。
  function closeEveningModesIfNeeded(opts = {}) {
    const policy = getStimulationPolicy();
    let closed = false;
    if (arrangeAdjusting && !policy.canArrange) { closeArrangeMode({ evening: true, speak: !!opts.speak }); closed = true; }
    if (tuneAdjusting && !policy.canTune) { closeTuneMode(false, { evening: true, speak: !!opts.speak }); closed = true; }
    return closed;
  }
  function applyStimulationPolicyUI() {
    const policy = getStimulationPolicy();
    document.body.dataset.eveningPhase = policy.phase;
    const overlay = $('windDownOverlay');
    if (overlay) {
      overlay.classList.toggle('hidden', !(policy.overlayOpacity > 0));
      overlay.style.backgroundColor = `rgba(69, 26, 3, ${policy.overlayOpacity})`;
    }
    const kidView = $('kidView');
    if (kidView) kidView.style.filter = policy.saturation < 1 ? `saturate(${policy.saturation})` : '';
    const focusOverlay = $('focusOverlay');
    if (focusOverlay) focusOverlay.style.filter = policy.saturation < 1 ? `saturate(${policy.saturation})` : '';
    // v6.73 P1-3：交界前打開的佈置／微調，交界後由 tick 溫和關閉（自動關閉不出聲）
    closeEveningModesIfNeeded();
    // 時段交界：重畫一次讓商店／練習卡／場景列照新政策收起或回來
    if (lastAppliedPhase !== null && lastAppliedPhase !== policy.phase && !tuneAdjusting && !arrangeAdjusting) {
      if (activeTab === 'wishlist' && !policy.canWish) activeTab = 'quests';
      renderAll();
    }
    lastAppliedPhase = policy.phase;
  }
  function updateWindDownOverlay() { applyStimulationPolicyUI(); }

  // v6.7 家長每週總結：輕量事件紀錄 — 每次完成任務、蓋章加碼、深呼吸都記一筆，只留近 14 天
  function logWeeklyEvent(ev) {
    if (!Array.isArray(state.weeklyLogs)) state.weeklyLogs = [];
    state.weeklyLogs.push({ d: getTodayKey(), ts: Date.now(), ...ev });
    // 只留近 14 天，避免越長越大
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    state.weeklyLogs = state.weeklyLogs.filter((e) => (e.ts || 0) >= cutoff);
    if (state.weeklyLogs.length > 300) state.weeklyLogs = state.weeklyLogs.slice(-300);
  }
  function lateMinutesFor(task) {
    if (!task.time) return null;
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const sched = timeToMinutes(task.time);
    if (sched == null) return null;
    return Math.max(0, nowMin - sched);
  }
  function dateKeyDaysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // v6.7 家長每週總結 — 只給觀察、不打分數：先肯定努力，再給一個可執行的調整線索
  function renderWeeklySummary() {
    const card = $('weeklySummaryCard');
    if (!card) return;
    const logs = Array.isArray(state.weeklyLogs) ? state.weeklyLogs : [];
    const thisWeekKeys = new Set(Array.from({ length: 7 }, (_, i) => dateKeyDaysAgo(i)));
    const lastWeekKeys = new Set(Array.from({ length: 7 }, (_, i) => dateKeyDaysAgo(i + 7)));
    const thisWeek = logs.filter((e) => thisWeekKeys.has(e.d));
    const lastWeek = logs.filter((e) => lastWeekKeys.has(e.d));
    const doneThis = thisWeek.filter((e) => e.kind === 'done');
    const doneLast = lastWeek.filter((e) => e.kind === 'done');
    const calmThis = thisWeek.filter((e) => e.kind === 'calm').length;
    const calmLast = lastWeek.filter((e) => e.kind === 'calm').length;
    const calmPressThis = thisWeek.filter((e) => e.kind === 'calm-press').length; // v6.48：生氣時自己選方法，跟深呼吸完成分開量
    const stampsThis = thisWeek.filter((e) => e.kind === 'stamp').length;
    const helpThis = thisWeek.filter((e) => e.kind === 'help').length;
    const coinsThis = doneThis.reduce((s, e) => s + (e.coins || 0), 0);
    const avgLate = (list) => {
      const lates = list.filter((e) => typeof e.lateMin === 'number').map((e) => e.lateMin);
      return lates.length ? lates.reduce((a, b) => a + b, 0) / lates.length : null;
    };
    const avgLateThis = avgLate(doneThis);
    const avgLateLast = avgLate(doneLast);

    if (thisWeek.length === 0) {
      card.innerHTML = `
        <h3 class="text-base font-black text-slate-800">📊 本週總結（家長）</h3>
        <p class="text-xs text-slate-500 mt-1">還沒有本週的紀錄。從今天開始，做任務、按深呼吸都會悄悄記下來，一週後這裡就會告訴你：哪個時段最順、哪個任務最常卡住、孩子進步了多少。只給觀察，不打分數。</p>`;
      return;
    }

    // ① 溫暖肯定卡：先肯定親子雙方的努力，不要一打開就看到問題
    const highlightParts = [
      `完成 <b class="text-amber-700">${doneThis.length}</b> 個任務`,
      `賺到 <b class="text-amber-700">${coinsThis}</b> 顆星幣`,
      `家長蓋章加碼 <b class="text-amber-700">${stampsThis}</b> 次`,
      `深呼吸做完 <b class="text-amber-700">${calmThis}</b> 次`
    ];
    if (calmPressThis > 0) highlightParts.push(`生氣時自己選方法 <b class="text-amber-700">${calmPressThis}</b> 次`);
    // v6.49 圖鑑：這週有朋友長大一階段，總結裡溫暖提一句（成長檔案，不打分數）
    ensureDexSeen();
    const dexGrown = [];
    (Pets.PET_CATALOG || []).forEach((p) => {
      const dates = (state.dexSeen[p.id] && state.dexSeen[p.id].dates) || {};
      [2, 3].forEach((n) => { if (dates[n] && thisWeekKeys.has(dates[n])) dexGrown.push(`${getPetName(p.id)}長到第${['一', '二', '三'][n - 1]}階段了`); });
    });
    if (dexGrown.length) highlightParts.push(`🐾 ${escapeHtml(dexGrown.join('、'))}`);
    if (helpThis > 0) highlightParts.push(`主動求助 <b class="text-amber-700">${helpThis}</b> 次`);
    const highlight = `
      <div class="bg-gradient-to-r from-amber-100 to-rose-100 border border-amber-200 rounded-2xl p-3">
        <div class="text-sm font-black text-slate-800">💛 本週你們一起努力了！</div>
        <div class="text-xs font-bold text-slate-600 mt-1">${highlightParts.join('・')}</div>
        ${helpThis > 0 ? `<div class="text-xs font-bold text-slate-600 mt-1">孩子卡住時會自己按求助，代表他在想辦法克服，不是逃避，值得肯定！</div>` : ''}
      </div>`;

    // ② 最順暢時段：平均拖最少的那個時段（只看 60 分鐘內完成的；隔了半天才補做的任務不算「順」，不然早上任務晚上做也會被說最順）
    const routineStats = {};
    doneThis.forEach((e) => {
      if (!e.routine || typeof e.lateMin !== 'number' || e.lateMin > 60) return;
      (routineStats[e.routine] = routineStats[e.routine] || { count: 0, lateSum: 0 }).count += 1;
      routineStats[e.routine].lateSum += e.lateMin;
    });
    const routineEntries = Object.entries(routineStats).map(([r, s]) => ({ r, count: s.count, avg: s.lateSum / s.count }));
    routineEntries.sort((a, b) => a.avg - b.avg);
    const best = routineEntries[0];
    const smoothHtml = best
      ? `<div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
          <div class="text-sm font-black text-slate-800">🌟 最順暢的時段：${escapeHtml((Items.ROUTINE_META[best.r] || {}).label || best.r)}</div>
          <div class="text-xs font-bold text-slate-600 mt-1">這個時段完成了 ${best.count} 個任務，${best.avg <= 0 ? '幾乎都在表定時間完成！' : `平均在表定時間後 ${Math.round(best.avg)} 分鐘完成。`}可以把比較難的任務排在這個時段試試。</div>
        </div>`
      : `<div class="bg-slate-50 border border-slate-200 rounded-2xl p-3">
          <div class="text-sm font-black text-slate-800">🌟 最順暢的時段</div>
          <div class="text-xs font-bold text-slate-500 mt-1">還沒有在表定時間附近完成的時段，再做幾天就會看出哪個時段最順。</div>
        </div>`;

    // ③ 最常卡住的任務：晚 10 分鐘以上完成次數最多的那一個，給一鍵修復（超過 2 小時才補做的不算卡住，那是換了時段補做）
    const stuckCount = {};
    doneThis.forEach((e) => {
      if (e.kind === 'done' && typeof e.lateMin === 'number' && e.lateMin >= 10 && e.lateMin <= 120 && e.taskId) {
        stuckCount[e.taskId] = stuckCount[e.taskId] || { count: 0, title: e.title };
        stuckCount[e.taskId].count += 1;
      }
    });
    const stuckEntries = Object.entries(stuckCount).map(([id, s]) => ({ id, ...s })).sort((a, b) => b.count - a.count);
    const stuck = stuckEntries[0];
    const stuckHtml = stuck
      ? `<div class="bg-orange-50 border border-orange-200 rounded-2xl p-3">
          <div class="text-sm font-black text-slate-800">🧩 最常卡住的任務：「${escapeHtml(stuck.title)}」</div>
          <div class="text-xs font-bold text-slate-600 mt-1">本週有 ${stuck.count} 次是在表定時間之後才完成。不是孩子不乖，可能是步驟太多，或陪伴時間給得太少，下週只改這一件事就好：</div>
          <div class="flex flex-wrap gap-1.5 mt-2">
            <button type="button" data-action="weekly-split" data-id="${escapeHtml(stuck.id)}" class="bg-sky-600 hover:bg-sky-700 text-white text-xs font-black px-3 py-2 rounded-full transition active:scale-95">✂️ 幫我切更小</button>
            <button type="button" data-action="weekly-add-time" data-id="${escapeHtml(stuck.id)}" class="bg-amber-500 hover:bg-amber-600 text-white text-xs font-black px-3 py-2 rounded-full transition active:scale-95">🌿 給多一點時間（+3 分鐘）</button>
          </div>
        </div>`
      : `<div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
          <div class="text-sm font-black text-slate-800">🧩 最常卡住的任務</div>
          <div class="text-xs font-bold text-slate-600 mt-1">本週沒有卡住的任務，每個都順順完成了，繼續保持！</div>
        </div>`;

    // ④ 進步亮點：挑一個比上週好的正向指標（只講進步，不講退步）
    let progressText = '每天都在練習，繼續保持，進步會慢慢看得見！';
    if (calmThis > calmLast && calmThis > 0) {
      progressText = `本週把深呼吸做完了 ${calmThis} 次${calmLast > 0 ? `，比上週多 ${calmThis - calmLast} 次` : ''}，越來越懂得自己調節情緒了！`;
    } else if (doneThis.length > doneLast.length && doneLast.length > 0) {
      progressText = `本週完成了 ${doneThis.length} 個任務，比上週多了 ${doneThis.length - doneLast.length} 個！`;
    } else if (avgLateThis != null && avgLateLast != null && avgLateThis < avgLateLast - 1) {
      progressText = `從表定時間到完成，平均從 ${Math.round(avgLateLast)} 分鐘變成 ${Math.round(avgLateThis)} 分鐘，啟動越來越順了！`;
    }
    const progressHtml = `
      <div class="bg-violet-50 border border-violet-200 rounded-2xl p-3">
        <div class="text-sm font-black text-slate-800">📈 本週的進步亮點</div>
        <div class="text-xs font-bold text-slate-600 mt-1">${escapeHtml(progressText)}</div>
      </div>`;

    card.innerHTML = `
      <h3 class="text-base font-black text-slate-800">📊 本週總結（家長）</h3>
      <p class="text-xs text-slate-500 mt-0.5">只給觀察、不打分數。數據來自這台裝置近 7 天的完成與深呼吸紀錄。</p>
      <div class="space-y-2.5 mt-3">${highlight}${smoothHtml}${stuckHtml}${progressHtml}</div>`;
  }

  function openDailyChest() {
    const today = getTodayKey();
    const doneCount = countDoneDefaultQuests(); // v6.24 P0-2：寶箱只數 15 個預設任務，自訂任務不算
    // v6.34 兒童 P1-7：寶箱永遠按得下去 — 還不能開就說清楚差什麼，不留死按鈕
    // v6.45：已解鎖的寶箱晚間仍可安靜領取（獎勵不扣到明天才入帳），呈現走政策降級
    if (state.dailyChestOpenedDate === today) { showToast('今天的寶箱已經開過囉，明天再完成 3 個任務就能再開！', 'info'); return; }
    if (doneCount < 3) {
      showToast(`再完成 ${3 - doneCount} 個日常任務，寶箱就會打開囉！`, 'info');
      const icon = $('chestIcon');
      if (icon) { icon.classList.remove('animate-chest-nudge'); void icon.offsetWidth; icon.classList.add('animate-chest-nudge'); }
      return;
    }
    const bonusCoins = 40; // v6.23：固定 40 顆，孩子算得出來
    state.dailyChestOpenedDate = today;
    state.coins += bonusCoins;
    // v6.34 OT P1-9：寶箱開心 +15 → +5 — 以前光寶箱就抵掉一整天 −15，開心永遠滿格、想想台詞永遠不出現；
    // 現在 3 個任務（+6）＋寶箱（+5）＝+11 < 每天 −15，正常遊玩開心會慢慢有起伏；星幣／經驗不動，零經濟影響
    state.pet.happiness = Math.min(100, state.pet.happiness + 5);
    addPetXp(20);
    playTone([523, 659, 784, 1046], 0.22);
    fireConfetti(true); // v6.45：彩帶走政策（B−120 小彩帶、B−90 星星徽章、B−60 後無）
    commitState(true);
    showToast(phaseAtLeast(getDayPhase(), 'quieting')
      ? `🌙 安安靜靜打開寶箱，獲得 +${bonusCoins} ⭐ 與 +20 經驗值！`
      : `🎁 打開每日神秘寶箱！驚喜獲得 +${bonusCoins} ⭐ 與 +20 經驗值！`, 'success');
  }

  // v6.43 照顧數字漸進到帳：3 秒內從舊值長到新值（跟吃東西 GIF 同長），bar 跟著動；
  // 中途反悔（reverseShopPurchase）會取消 tween 並還原買之前的值；再買一份前先把上一份補滿。
  function cancelCareTween() {
    if (careTween) { clearInterval(careTween.timer); careTween = null; }
  }
  function finishCareTween() {
    if (!careTween) return;
    const t = careTween;
    cancelCareTween();
    state.pet.hunger = t.toHunger;
    state.pet.happiness = t.toHappy;
  }
  function startCareTween(t) {
    cancelCareTween();
    const startedAt = Date.now();
    const DURATION_MS = 3000;
    careTween = { ...t, timer: null };
    const step = () => {
      if (!careTween) return;
      const ratio = Math.min(1, (Date.now() - startedAt) / DURATION_MS);
      state.pet.hunger = Math.round(t.fromHunger + (t.toHunger - t.fromHunger) * ratio);
      state.pet.happiness = Math.round(t.fromHappy + (t.toHappy - t.fromHappy) * ratio);
      const hungerBar = $('petHungerBar'); if (hungerBar) hungerBar.style.width = `${state.pet.hunger}%`;
      const happyBar = $('petHappyBar'); if (happyBar) happyBar.style.width = `${state.pet.happiness}%`;
      Sync.saveLocalState(state, false); // 只存本機不推雲端：中途關 App 也停在已到帳的值
      if (ratio >= 1) {
        cancelCareTween();
        state.pet.hunger = t.toHunger;
        state.pet.happiness = t.toHappy;
        commitState(true);
      }
    };
    careTween.timer = setInterval(step, 250);
    step();
  }

  // v6.24 P1-1：食物的經驗只在寵物真的餓、而且這份食物真的會餵飽牠時才給。
  // 泡泡洗澡不加飢餓度，所以永遠不給經驗 — 不然一直洗澡也能無限買等級。
  function buyCareItem(item) {
    if (!item) return;
    if (isPetAsleep()) { showToast('🌙 星寵睡著了，明天早上再餵牠吃東西吧！', 'info'); showSleepSoftLine(); return; } // v6.26：睡著了不餵食、不扣星幣
    // v6.74 P2-2：照顧商店晚間跟衣櫥同一政策（20:15 後休息）— 函式層也擋，
    // 不是只有畫面收起（舊畫面殘留按鈕也買不到、不扣星幣）。
    if (!getStimulationPolicy().canShop) { shopRestingToast(); return; }
    if (state.coins < item.cost) {
      showToast(`星幣不夠喔，還差 ${item.cost - state.coins} ⭐！去完成一個小任務吧！`, 'warn');
      return;
    }
    // v6.32 兒童 UI #3 P0-1：買東西要點兩下才算數（沿用場景購買／任務完成的兩段確認模式）— 第一次點只問，20 秒內再點才扣錢
    if (shopBuyArm.key !== 'care:' + item.id) {
      shopBuyArm.key = 'care:' + item.id;
      clearTimeout(shopBuyArm.timer);
      shopBuyArm.timer = setTimeout(() => { shopBuyArm.key = null; renderPetPane(); }, CONFIRM_ARM_MS);
      showToast(`「${item.name}」要 ${item.cost} 顆星星，你現在有 ${state.coins} 顆。再點一次就買下來喔！`, 'info');
      renderPetPane();
      return;
    }
    clearTimeout(shopBuyArm.timer);
    shopBuyArm.key = null;
    finishCareTween(); // 上一份還在漸進到帳就先補滿，再算這一份（收據的「買之前」才正確）
    if (isNapping()) endNap('care'); // v6.43：聞到香味醒來吃東西 — 已回的活動力保留，不扣不責備
    const givesXp = item.hunger > 0 && state.pet.hunger < 100;
    const prevHunger = state.pet.hunger, prevHappiness = state.pet.happiness, prevXp = state.pet.xp, prevLevel = state.pet.level;
    state.coins -= item.cost;
    if (givesXp) addPetXp(item.xp);
    // v6.43：飢餓／開心在 3 秒吃東西動畫期間漸進到帳（以前按下瞬間跳滿，照顧沒有過程）
    startCareTween({
      fromHunger: prevHunger, toHunger: Math.min(100, prevHunger + item.hunger),
      fromHappy: prevHappiness, toHappy: Math.min(100, prevHappiness + item.happy)
    });
    recordShopPurchase({ kind: 'care', id: item.id, cost: item.cost, label: item.name, prevHunger, prevHappiness, prevXp, prevLevel });
    playTone([523, 659], 0.14);
    bouncePet();
    // v6.35：Shi 想看寵物吃東西 — 餵食播 eat，熱牛奶播 drink，泡泡洗澡播 bath，約 3 秒後回階段圖
    showMainPetGif(item.id === 'milk' ? 'drink' : item.id === 'bath' ? 'bath' : 'eat', 3000);
    spawnPetParticle(item.emoji);
    $('petSpeechBubble').textContent = item.msg;
    setBubbleOverride(8000); // v6.25：餵食物的訊息先留著，平時台詞 8 秒後再回來
    commitState(true);
    renderAll(); // v6.32：買完立刻重畫 — 星幣數字、照顧商店、反悔按鈕都要馬上看得到（以前買完不重畫，星幣看起來沒扣）
    showToast(givesXp
      ? `${item.emoji} ${state.pet.name}超喜歡！經驗 +${item.xp}（買錯了 120 秒內可以去小屋按「買錯了？退回」）`
      : `${item.emoji} ${state.pet.name}超喜歡！已經吃得飽飽了，這次沒有經驗喔（買錯了 120 秒內可以去小屋按「買錯了？退回」）`, 'success');
  }

  // ==================== FOCUS TIMER ====================
  // v6.74 P1-2 專注畫面降噪到 ≤3 個焦點：三態由 data-focus-state 驅動 CSS。
  // preview：示範圖＋開始列（陪伴圈縮小、完成／卡住降噪、延長／加油句收起）。
  // running：①示範圖或步驟（二選一）②陪伴圈 ③完成鈕；tip／加油句收起、
  //   先試一小步藏起且開始鈕填滿整列（暫停降噪）、延長／卡住安靜小藥丸。
  // paused：回到預覽式呈現（tip 回來、先試一小步回來），不催促。
  function updateFocusDeclutter() {
    const overlay = $('focusOverlay');
    if (!overlay) return;
    overlay.dataset.focusState = timerRunning ? 'running' : (focusStarted ? 'paused' : 'preview');
    const demoWrap = $('focusDemoWrap');
    const stepsBox = $('focusStepsContainer');
    const demoAvail = !!(demoWrap && demoWrap.dataset.available === '1');
    const stepsAvail = !!(stepsBox && stepsBox.dataset.available === '1');
    if (demoWrap) demoWrap.classList.toggle('hidden', !(demoAvail && !focusStepsShown));
    if (stepsBox) stepsBox.classList.toggle('hidden', !(stepsAvail && (focusStepsShown || !demoAvail)));
    const toggleBtn = $('btnFocusStepsToggle');
    if (toggleBtn) {
      toggleBtn.classList.toggle('hidden', !(demoAvail && stepsAvail));
      toggleBtn.textContent = focusStepsShown ? '🐾 看示範' : '🪜 一步一步';
      toggleBtn.setAttribute('aria-label', focusStepsShown ? '換看寵物示範' : '換看一步一步');
    }
    const micro = $('btnMicroStart');
    if (micro) micro.classList.toggle('hidden', timerRunning);
  }
  function openFocusTimer(kind, taskId) {
    const list = kind === 'bonus' ? state.bonusQuests : state.quests;
    const task = list.find((q) => q.id === taskId);
    if (!task) return;
    // v6.78：清晨任務未開張，專注畫面也不開（跟 awardTaskCompletion 同一道門）
    if (tasksSleeping() && !parentModeOn()) { showToast('🌙 星寵還在睡覺，太陽出來我們再一起開始喔。', 'info'); speakSleepTasksLine(); return; } // 家長模式不受清晨限制

    currentFocusTask = { kind, id: taskId };
    timerTargetSec = Math.max(1, Number(task.minutes) || 5) * 60;
    timerElapsedSec = 0;
    timerAccumulatedSec = 0;
    timerStartedAt = null;
    timerRunning = false;
    clearInterval(timerInterval);
    focusStepsShown = false; // v6.74：每次打開先看示範圖
    focusStarted = false;

    const spec = getCurrentPetSpec();
    $('focusQuestIcon').textContent = task.icon || '⭐';
    $('focusQuestTitle').textContent = task.title;
    $('focusQuestTip').textContent = task.tip || '一次只專心做這一件事情，你可以的！';
    $('focusMomBadge').classList.toggle('hidden', !task.withMom);
    $('focusPetImg').src = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
    updateFocusDemo(task, spec); // v6.27：任務動畫示意（內建任務才有，自加任務不顯示）
    $('focusCheerText').textContent = pickFocusCheerText();

    // Render step checklist if available
    renderFocusSteps(task);

    $('btnMicroStart').classList.remove('hidden');
    updateTimerDisplay();
    { const b=$('btnStartPauseTimer'); b.innerHTML='<span class="now-action-label fill-4">▶ 開始做</span>'; }
    stepsCelebrated = false;
    $('btnCompleteFocus').classList.remove('ring-4', 'ring-emerald-300');
    updateFocusDeclutter();
    $('focusOverlay').classList.remove('hidden');
  }

  // v6.27／v6.34：任務動畫示意 — 專注畫面裡顯示當前寵物做這個任務的 GIF 示範（assets/pets/gifs/{petId}/{action}.gif，
  // 168 張已到貨）。只有內建任務（15 個每日 + 4 個獎勵）有對照表；家長／孩子自加任務沒有示意，整區不出現，
  // 不需要、也不用設定。GIF 載入失敗時改顯示任務 emoji，絕不破圖；減少動態偏好時只顯示 emoji。
  // v6.37 Shi 決定（2026-12-12「改成一直循環播，不要停」）：示範 GIF 一直循環、一直看得見，
  // 不再播幾圈就藏起來換 emoji（v6.36 的 3.6 秒停播讓孩子／家長根本來不及看到動畫）。
  // emoji 只在 GIF 真的載入失敗時出現；點示範區可以從頭再看一次，但不用點也一直在動。
  function focusDemoGifFallback() {
    const gif = $('focusDemoGif');
    const emoji = $('focusDemoEmoji');
    if (gif) gif.classList.add('hidden');
    if (emoji) { emoji.classList.remove('hidden'); emoji.classList.add('flex'); }
  }
  function playFocusDemoGif(src) {
    const gif = $('focusDemoGif');
    const emoji = $('focusDemoEmoji');
    if (!gif || !src || prefersReducedMotion()) return;
    gif.dataset.demoSrc = src;
    gif.onerror = () => focusDemoGifFallback();
    gif.onload = () => { gif.classList.remove('hidden'); if (emoji) emoji.classList.add('hidden'); };
    gif.src = '';
    gif.src = src; // 重新指定 src 讓 GIF 從頭播；GIF 本身循環播放，不設停播計時器
    if (gif.complete && gif.naturalWidth > 0) { gif.classList.remove('hidden'); if (emoji) emoji.classList.add('hidden'); }
  }
  function updateFocusDemo(task, spec) {
    const wrap = $('focusDemoWrap');
    const gif = $('focusDemoGif');
    const emoji = $('focusDemoEmoji');
    const label = $('focusDemoLabel');
    if (!wrap || !gif || !emoji || !label) return;
    const actionId = Items.TASK_DEMO_ACTIONS ? Items.TASK_DEMO_ACTIONS[task.id] : null;
    const action = actionId && Items.GIF_DEMO_ACTIONS ? Items.GIF_DEMO_ACTIONS.find((a) => a.id === actionId) : null;
    // v6.45：B−60 後專注示範只留睡前儀式（洗澡／刷牙／上廁所／睡覺），其他任務用步驟文字與語音就好；示範照常一直循環
    const RITUAL_DEMO_TASKS = ['q_bath', 'q_brush', 'q_toilet', 'q_pee', 'q_sleep'];
    if (!action || (phaseAtLeast(getDayPhase(), 'ritual') && !RITUAL_DEMO_TASKS.includes(task.id))) {
      wrap.dataset.available = ''; wrap.classList.add('hidden'); updateFocusDeclutter(); return;
    }
    gif.style.filter = getStimulationPolicy().demoWarmFilter ? 'sepia(0.35) saturate(0.75) brightness(0.92)' : '';
    wrap.dataset.available = '1';
    wrap.classList.remove('hidden');
    label.textContent = `🐾 ${state.pet.name}示範：${action.name}`; // v6.34 兒童 P1-1：用孩子取的名字，不用圖鑑原名
    emoji.textContent = task.icon || '⭐';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gif.classList.add('hidden');
      emoji.classList.remove('hidden');
      updateFocusDeclutter();
      return;
    }
    label.textContent = `🐾 ${state.pet.name}示範：${action.name}（點我再看一次）`;
    emoji.classList.remove('hidden'); // 載入前先顯示 emoji，載好再換成 GIF
    playFocusDemoGif(`assets/pets/gifs/${spec.id}/${action.id}.gif`);
    updateFocusDeclutter();
  }

  // v6.8：專注模式的步驟清單（求助切更小後也要重畫）
  function renderFocusSteps(task) {
    const stepsBox = $('focusStepsContainer');
    if (Array.isArray(task.steps) && task.steps.length > 0) {
      stepsBox.dataset.available = '1';
      stepsBox.classList.remove('hidden');
      stepsBox.innerHTML = `<div class="text-xs font-black text-slate-500 mb-1">🪜 一步一步來：</div>` +
        task.steps.map((s, idx) => `
          <label class="flex items-center gap-2.5 text-base font-bold text-slate-700 cursor-pointer py-3.5">
            <input type="checkbox" class="w-7 h-7 shrink-0 accent-teal-600 rounded" />
            <span>${idx + 1}. ${escapeHtml(s)}</span>
          </label>
        `).join('');
    } else {
      stepsBox.dataset.available = '';
      stepsBox.classList.add('hidden');
      stepsBox.innerHTML = '';
    }
    updateFocusDeclutter(); // v6.74：示範／步驟二選一在這裡定案（切更小後也一樣）
  }

  // v6.8 Gemini P1：「我卡住了」求助抽屜 — 卡住不是做錯，是大腦在找第一步
  function openHelpSheet(kind, taskId) {
    pendingHelpTask = { kind, id: taskId };
    $('helpModal').classList.remove('hidden');
    speakTask('沒關係，遇到大石頭了嗎？選一個小幫手來幫你！');
  }
  // v6.28 治療師 review P0＋Shi 補充：生氣時選方法 — 孩子幫寵物選一個冷靜方法；選方法本身就是在學調節
  // 選項＝這隻寵物的兩個 calmLines 方法＋通用方法補滿 3 個（深呼吸 → 喝水 → 抱抱，取還沒出現的第一個）
  function getCalmOptions() {
    // v6.74 P1-1：冷靜工具永遠可用，包含 21:45 後 — 夜裡只給安安靜靜的三招
    // （深呼吸／抱抱／推牆），沒有跳、沒有熱鬧動作，不吵醒睡著的星寵。
    if (isPetAsleep()) return ['breathe', 'hug', 'pushwall'];
    const spec = getCurrentPetSpec();
    // v6.45：B−120 後「跳三下」自動換成「推牆五秒」（按鈕、台詞、動作三者一致），
    // 冷靜工具永遠可用，只是換成安靜版，不把孩子唯一的冷靜工具拿走
    const eveningCalm = phaseAtLeast(getDayPhase(), 'quieting');
    const methods = (spec.calmLines || []).map((c) => (eveningCalm && c.method === 'jump' ? 'pushwall' : c.method));
    const options = [...new Set(methods)];
    for (const fb of ['breathe', 'water', 'hug']) {
      if (options.length >= 3) break;
      if (!options.includes(fb)) options.push(fb);
    }
    return options.slice(0, 3);
  }
  function openCalmSheet() {
    // v6.74 P1-1：21:45 後也開得起來（以前睡著直接 return，跟政策註解
    // 「冷靜工具永遠可用」矛盾）。夜裡換安靜呈現：深藍卡、大圖示、只給三招安靜法，
    // 星寵照睡不被吵醒；孩子半夜生氣／做惡夢醒來，工具還在。
    const night = isPetAsleep();
    choiceSheetMode = 'calm'; // v6.29：同一張小卡，冷靜法跟情境練習共用 — 開冷靜法時模式切回來
    choiceSheetScenarioId = null;
    const modal = $('calmSheetModal');
    if (modal) modal.dataset.calmNight = night ? '1' : '';
    const card = $('calmSheetCard');
    if (card) card.classList.toggle('calm-night-card', night);
    $('calmSheetTitle').textContent = night
      ? `🌙 夜裡也沒關係，選一個安安靜靜的方法`
      : `😤 選一個方法，幫${state.pet.name}冷靜下來`; // v6.34 兒童 P1-1：用孩子取的名字
    const subEl = $('calmSheetSub');
    if (subEl) subEl.textContent = night
      ? `${state.pet.name}還在睡，我們小小聲、慢慢來。選一個方法，我陪你。`
      : '他生氣了，你來幫他選一個好方法，一起做做看！';
    $('calmSheetOptions').innerHTML = getCalmOptions().map((m) => {
      const def = Pets.CALM_METHODS[m] || { icon: '🌬️', label: '深呼吸三次', sub: '' };
      return `<button type="button" data-action="calm-pick" data-method="${m}" class="w-full flex items-center gap-3 ${night ? 'calm-night-option' : 'bg-rose-50 hover:bg-rose-100 border border-rose-200'} rounded-2xl p-4 text-left transition active:scale-95">
        <span class="text-5xl shrink-0" aria-hidden="true">${def.icon}</span>
        <span><span class="block text-lg font-black ${night ? '' : 'text-slate-800'}">${def.label}</span><span class="block text-sm font-bold ${night ? 'opacity-80' : 'text-slate-500'}">${def.sub}</span></span>
      </button>`;
    }).join('');
    modal.classList.remove('hidden');
  }
  function pickCalmMethod(method) {
    $('calmSheetModal').classList.add('hidden');
    // v6.48 治療師 P2：生氣時自己選方法要記一筆（跟「深呼吸做完」分開量）—
    // 家長在每週總結看到孩子會自己按冷靜選方法，本身就是進步證據
    logWeeklyEvent({ kind: 'calm-press', method });
    commitState(true); // 立刻存檔 — 之後呼吸視窗還沒開就關 App，這筆也不能丟
    const spec = getCurrentPetSpec();
    const lines = spec.calmLines || [];
    // v6.32 OT P0-2：按鈕寫什麼方法，寵物就要說那個方法的台詞 — 先找自己的，再去全部寵物的 calmLines 找同方法的；
    // 備援必須對得上要求的方法，絕對不用別的方法的台詞頂替（以前 fallback 用 lines[0]，選喝水卻聽到深呼吸）。
    // 9 個方法在圖鑑裡都有至少一句同方法台詞；萬一真的沒有，就只做動作、不說錯話。
    let line = lines.find((c) => c.method === method);
    if (!line) {
      for (const p of (Pets.PET_CATALOG || [])) {
        line = (p.calmLines || []).find((c) => c.method === method);
        if (line) break;
      }
    }
    // v6.45：推牆是晚間替換法，台詞跟按鈕一致（不說跳三下）
    if (!line && method === 'pushwall') {
      line = { method: 'pushwall', text: '氣在身體裡跑來跑去的時候，我就推牆五秒、握緊放開，再深呼吸，氣慢慢變小了。' };
    }
    if (line) {
      // v6.74 P1-1：夜裡語音照常輕聲說（語速走睡眠政策 0.82），但不寫睡覺泡泡 —
      // 泡泡維持「睡著了」，星寵呈現不被叫醒。
      if (!isPetAsleep()) {
        const bubble = $('petSpeechBubble');
        if (bubble) bubble.textContent = line.text;
        setBubbleOverride(8000);
      }
      speakTask(line.text);
    }
    // v6.34 OT P1-3：冷靜小卡的副標一直承諾「先停下來、深呼吸三次，再慢慢說」，但以前 9 個方法只有 breathe／bubble 真的開呼吸視窗。
    // 現在每個方法都先做自己的動作（跳一下、抱抱、喝水……），第二步一律接短版深呼吸（3 下），腳本才完整。
    // v6.34 OT P1-5／兒童 P1-5：光是點開／選方法不封鎖練習（好奇點一下不該取消今天的小練習）；
    // 真的把冷靜呼吸做完，才在 closeBreathe 裡暫停練習 2.5 小時（v6.74 起手動也受約束，家長二次確認才破例）。
    const action = { breathe: 'breathe', bubble: 'breathe', jump: 'hop', pushwall: 'stretch', hug: 'particle:🧸', water: 'particle:💧', think: 'none', count: 'none', speak: 'none', pause: 'none' }[method] || 'none';
    if (calmBreatheTimer) { clearTimeout(calmBreatheTimer); calmBreatheTimer = null; }
    if (action === 'breathe') {
      openBreathe('short', { origin: 'calm' });
    } else {
      performChoiceAction(action);
      calmBreatheTimer = setTimeout(() => {
        calmBreatheTimer = null;
        // v6.74 P1-1：夜裡第二步深呼吸照常接（安靜版），不再因睡著就斷掉
        const modal = $('breatheModal');
        if (modal && !modal.classList.contains('hidden')) return; // 已經在呼吸了，不重開
        openBreathe('short', { origin: 'calm' });
      }, 1600);
    }
  }

  // v6.29 情緒小練習：選完方法後寵物做的事（冷靜法跟練習情境共用這一張行動表）
  function performChoiceAction(action, opts = {}) {
    if (!action || action === 'none') return;
    if (action === 'breathe') { openBreathe(opts.breatheMode || 'long', { origin: opts.origin || null }); return; }
    // v6.74 P1-1：夜裡不做寵物動作、不冒粒子、不播 GIF（推牆／抱抱是孩子自己做，
    // 星寵照睡）；白天照舊。跳／轉這類熱鬧動作在夜間選項裡根本不會出現。
    if (isPetAsleep()) return;
    // 方法台詞已先放進泡泡，動作本身不再用自己的台詞蓋掉（按鈕／台詞／動作三者一致）
    if (action === 'hop') { playPetAction('hop', { speak: false }); return; }
    if (action === 'stretch') { playPetAction('stretch', { speak: false }); return; }
    if (action === 'spin') { playPetAction('spin', { speak: false }); return; }
    if (action.startsWith('particle:')) {
      const emoji = action.slice('particle:'.length);
      spawnPetParticle(emoji);
      if (emoji === '🧸') showMainPetGif('happy', 2200); // v6.35：抱抱不只是冒泡泡，主圖也開心一下
      if (emoji === '💧') showMainPetGif('drink', 2200); // v6.35：喝一口水，主圖真的喝給孩子看
      return;
    }
  }
  // v6.34／v6.47：練習進度欄位防呆 — 舊存檔／雲端舊資料可能缺新欄位，讀寫前先補齊（只加欄位，不動任何獎勵）
  function ensurePracticeState() {
    if (!state.practice || typeof state.practice !== 'object') state.practice = {};
    const p = state.practice;
    if (typeof p.currentId === 'undefined') p.currentId = null;
    if (typeof p.lastCompletedDate === 'undefined') p.lastCompletedDate = null;
    if (typeof p.calmDate === 'undefined') p.calmDate = null;
    if (typeof p.calmUntil === 'undefined') p.calmUntil = null;
    if (!p.done || typeof p.done !== 'object') p.done = {};
    if (!p.methodCounts || typeof p.methodCounts !== 'object') p.methodCounts = {};
    if (!p.completionCounts || typeof p.completionCounts !== 'object') p.completionCounts = {};
    if (typeof p.methodStreak === 'undefined') p.methodStreak = null;
    // v6.47 排程器欄位（schema 26）：plan＝本週主練／維護／窗口／暫停；progress＝每情境階段與分散紀錄
    if (!p.plan || typeof p.plan !== 'object') p.plan = {};
    const planDefaults = { focusId: null, maintenanceId: null, weekKey: null, sessionDates: [], window: 'afterschool', pausedUntil: null, manualOnly: false, priorityTheme: null, skipDate: null, skipStreak: 0, weeklyCap: 3, nextWeekCap: null };
    Object.keys(planDefaults).forEach((k) => { if (typeof p.plan[k] === 'undefined') p.plan[k] = planDefaults[k]; });
    if (!Array.isArray(p.plan.sessionDates)) p.plan.sessionDates = [];
    if (!p.progress || typeof p.progress !== 'object') p.progress = {};
    return p;
  }
  // v6.29：日期差（天數）
  function dateKeyDiff(a, b) {
    if (!a || !b) return 999;
    const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    const da = new Date(pa[0], pa[1] - 1, pa[2]), db = new Date(pb[0], pb[1] - 1, pb[2]);
    return Math.round((db - da) / 86400000);
  }
  function dateKeyAdd(key, days) {
    const pa = key.split('-').map(Number);
    const d = new Date(pa[0], pa[1] - 1, pa[2] + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // v6.47：週一為一週開始（排程器每週上限用）；回傳該週週一的日期 key
  function practiceWeekKey(key) {
    const pa = key.split('-').map(Number);
    const d = new Date(pa[0], pa[1] - 1, pa[2]);
    const dow = (d.getDay() + 6) % 7; // 週一=0
    return dateKeyAdd(key, -dow);
  }
  function practiceProgress(p, id) {
    if (!p.progress[id] || typeof p.progress[id] !== 'object') {
      p.progress[id] = { stage: 'new', exposures: [], nextDueDate: null, variantLevel: 0, lastPromptLevel: null, legacyCount: 0 };
    }
    const pr = p.progress[id];
    if (!Array.isArray(pr.exposures)) pr.exposures = [];
    return pr;
  }
  // v6.47 熟悉標準（專家報告 §3.7）：看分散間隔與遷移，不只看次數。
  // 分散完成＝跟上一次「算數」的完成至少隔 2 天；同一天連叫 3 次只算 1 次。
  function practiceSpacedStats(pr) {
    const dates = (pr.exposures || []).map((e) => e && e.date).filter(Boolean).sort();
    let spaced = 0, lastCounted = null, firstCounted = null;
    for (const d of dates) {
      if (!lastCounted || dateKeyDiff(lastCounted, d) >= 2) {
        spaced += 1;
        if (!firstCounted) firstCounted = d;
        lastCounted = d;
      }
    }
    const variantDone = (pr.exposures || []).some((e) => e && e.variant);
    const span = (firstCounted && lastCounted) ? dateKeyDiff(firstCounted, lastCounted) : 0;
    return { spaced, span, variantDone, lastCounted };
  }
  function practiceMethodsTried(p, id) {
    const mc = p.methodCounts[id] || {};
    return Object.keys(mc).filter((k) => Number(mc[k]) > 0).length;
  }
  // 階段：new 剛認識／familiar 越來越熟／recall 可以自己想起來（進維護期，45–60 天加強一次）
  // 舊存檔沒有日期間隔證據，最高只算 familiar，不直接判 recall。
  function practiceStage(p, id) {
    const pr = practiceProgress(p, id);
    const st = practiceSpacedStats(pr);
    if (st.spaced >= 4 && st.span >= 21 && practiceMethodsTried(p, id) >= 2 && st.variantDone) return 'recall';
    if (st.spaced >= 2 || (Number(pr.legacyCount) || 0) >= 2) return 'familiar';
    return 'new';
  }
  const PRACTICE_STAGE_LABELS = { new: '🌱 剛認識', familiar: '🌿 越來越熟', recall: '🌳 可以自己想起來' };
  // v6.47 練習窗口：早上趕時間不出現（09:30 前不自動出現）、B−90（20:15）後不開始新練習；
  // 預設放學後窗口（平日 16:00 起、週末 09:30 起），家長可在家長模式改成白天平靜時段。
  // 窗口刻意比報告範例錨點寬：卡片只安靜放在小屋頁、不推播，劑量由每週上限＋間隔把關，
  // 太窄的窗口只會讓練習永遠看不到。真的生氣／難過時走冷靜工具（calmUntil 暫停），不上課。
  function isPracticeWindow(now, plan) {
    const m = now.getHours() * 60 + now.getMinutes();
    if (m < 9 * 60 + 30) return false; // 起床後／上學前不出現
    if (m >= 20 * 60 + 15) return false; // B−90 後不開始（與 v6.45 晚間政策一致）
    if (plan && plan.window === 'afterschool') {
      const dow = now.getDay();
      const weekend = dow === 0 || dow === 6;
      if (!weekend && m < 16 * 60) return false;
    }
    return true;
  }
  function practiceWeekSessions(p, today) {
    const wk = practiceWeekKey(today);
    return (p.plan.sessionDates || []).filter((e) => e && e.date && practiceWeekKey(e.date) === wk);
  }
  function practiceWeeklyCap(p, today) {
    // 上週手動用了第 4 次，這週自動減為 2 次（不連續加碼）；連續跳過 2 次也降為 2 次
    if (p.plan.nextWeekCap && p.plan.weekKey && practiceWeekKey(today) > p.plan.weekKey) return p.plan.nextWeekCap;
    return Number(p.plan.weeklyCap) || 3;
  }
  // v6.74 P1-4 練習劑量守門（自動＋家長手動同一道）：以前手動叫出在所有檢查之前
  // 直接 return，每週上限／同日一次／冷靜暫停／跳過全被繞過，間隔太近雖不計數，
  // 孩子卻能同日無限重演。現在手動也受劑量約束；家長真的要破例（每週／同日／
  // 冷靜暫停／休息日）要在家長頁再點一次確認（triggerPracticeManually 的兩段確認，
  // 破例只放記憶體 30 分鐘、重開就失效，安全方向）。晚間（20:15 後）與孩子今天
  // 說了「先不要」不破例：晚間排明天、跳過尊重孩子，卡片一致收起不給看得到點不了。
  let practiceDoseOverride = null; // { id, until } 家長二次確認的破例，只放記憶體不進存檔
  let practiceManualArm = { id: null, until: 0 }; // 家長頁破例兩段確認的第一下
  function practiceDoseBlock(p, now = new Date()) {
    const today = getTodayKey(now);
    if (isPetAsleep() || !getStimulationPolicy(now).canPractice) {
      return { code: 'evening', overridable: false, msg: '今晚先休息，明天再一起練習喔' };
    }
    if (p.plan.skipDate === today) {
      return { code: 'skip', overridable: false, msg: '孩子今天說先不要了，尊重他，明天再說' };
    }
    if (p.calmUntil && now.getTime() < Number(p.calmUntil)) {
      return { code: 'calm', overridable: true, msg: '剛剛真的難過過，冷靜工具先陪他，練習先暫停一下' };
    }
    const weekSessions = practiceWeekSessions(p, today);
    if (weekSessions.some((e) => e.date === today)) {
      return { code: 'daily', overridable: true, msg: '今天已經練過 1 次了，一天一次就好' };
    }
    if (weekSessions.length >= practiceWeeklyCap(p, today)) {
      return { code: 'weekly', overridable: true, msg: `本週已經練滿 ${practiceWeeklyCap(p, today)} 次了，劑量到頂` };
    }
    if (p.lastCompletedDate && dateKeyDiff(p.lastCompletedDate, today) < 2) {
      return { code: 'cooldown', overridable: true, msg: '昨天才練過，今天休息一天，間隔開才記得住' };
    }
    return null;
  }
  function practiceOverrideActive(id) {
    return !!(practiceDoseOverride && practiceDoseOverride.id === id && Date.now() < practiceDoseOverride.until);
  }
  // v6.47 排程器（專家報告 §3.4）：每週最多 3 次（主練 2＋維護／家長重演 1）、兩次至少隔 1 天、
  // 同一天最多 1 次；跳過不補做、不扣分、不追趕催促。主練通常連續練到熟悉才換下一個。
  // 順序：劑量守門（v6.74：晚間／跳過／冷靜暫停／同日／每週／休息日，自動手動一致）→
  // 家長手動叫出（可選任一情境、練熟也行，但劑量照守；二次確認破例除外）→
  // 家長暫停／只手動 → 不在窗口 → 主練／維護輪替。
  // 注意：這裡只決定、不寫 state（ensurePracticeState 只補缺欄位）；練完才寫進度。
  function getPracticeScenario(now = new Date()) {
    const list = Pets.PRACTICE_SCENARIOS || [];
    if (!list.length) return null;
    if (isPetAsleep(now)) return null;
    const p = ensurePracticeState();
    const today = getTodayKey(now);
    const doseBlock = practiceDoseBlock(p, now);
    if (p.currentId) {
      const manual = list.find((s) => s.id === p.currentId);
      if (manual) {
        // v6.74 P1-4：手動也守劑量 — 被擋就安靜不出現（排好的意圖保留，合適時間自己出現），
        // 不 fall through 換自動情境繞過去。家長二次確認的破例（記憶體）才放行，
        // 晚間／跳過永遠不放行。
        if (!doseBlock) return manual;
        if (doseBlock.overridable && practiceOverrideActive(manual.id)) return manual;
        return null;
      }
    }
    if (doseBlock) return null;
    if (p.plan.pausedUntil && today < p.plan.pausedUntil) return null;
    if (p.plan.manualOnly) return null;
    if (!isPracticeWindow(now, p.plan)) return null; // 窗口只管自動出現；手動在上面已處理
    const weekSessions = practiceWeekSessions(p, today);
    const stageOf = (sc) => practiceStage(p, sc.id);
    const dueOf = (sc) => practiceProgress(p, sc.id).nextDueDate;
    const isDue = (sc) => !dueOf(sc) || dueOf(sc) <= today;
    // 主練：家長指定的優先；不然挑還沒練熟、已到期的第一個（家長選了優先主題就先排該主題）
    const pickFocus = () => {
      if (p.plan.focusId) {
        const f = list.find((s) => s.id === p.plan.focusId);
        if (f && stageOf(f) !== 'recall') return f;
      }
      const candidates = list.filter((sc) => stageOf(sc) !== 'recall' && isDue(sc));
      if (p.plan.priorityTheme) {
        const themed = candidates.find((sc) => sc.theme === p.plan.priorityTheme);
        if (themed) return themed;
      }
      return candidates[0] || null;
    };
    // 維護：已練熟／越來越熟且到複習時間的舊情境，等最久的先（順延不追趕）
    const pickMaintenance = (excludeId) => {
      const candidates = list.filter((sc) => sc.id !== excludeId && stageOf(sc) !== 'new' && isDue(sc));
      candidates.sort((a, b) => String(dueOf(a) || '').localeCompare(String(dueOf(b) || '')));
      return candidates[0] || null;
    };
    const focus = pickFocus();
    // 一週節奏：第 1 次主練、第 2 次維護、第 3 次主練（變式／回想）；維護沒到期就用主練，不硬湊
    if (weekSessions.length === 1) {
      const maint = pickMaintenance(focus ? focus.id : null);
      if (maint) return maint;
    }
    if (focus && isDue(focus)) return focus;
    const maint = pickMaintenance(focus ? focus.id : null);
    if (maint) return maint;
    return null; // 都還沒到期 — 安靜休息，不追趕、不追趕催促
  }
  // v6.47 變式：基礎情境分散練過 2 次後，換個地方再練一次（方法不變）；練過變式就回到基礎情境
  function getPracticeSetup(scenario, p) {
    const pr = practiceProgress(p, scenario.id);
    const st = practiceSpacedStats(pr);
    if (scenario.variantSetup && st.spaced >= 2 && !st.variantDone) {
      return { text: scenario.variantSetup, variant: true };
    }
    return { text: scenario.setup, variant: false };
  }
  // v6.29／v6.47：小屋頁「今天的小練習」卡片（寵物扮演、孩子幫忙選方法；只在小屋頁、不進 Now／Next、不擋任務）
  // 孩子畫面只看今天一張，不顯示未完成清單與催促；「先不要」跳過不補做、不扣任何東西。
  function renderPracticeCard() {
    const card = $('practiceCard');
    if (!card) return;
    // v6.74 P1-4：20:15 後卡片一併收起（以前 B−90～B−60 卡還看得到卻不能開始，
    // 孩子點了被拒；手動卡也一樣）。看得到＝點得開，收起＝今晚休息，呈現一致。
    if (!getStimulationPolicy().canPractice || !getStimulationPolicy().practiceCardVisible) { card.classList.add('hidden'); return; }
    const scenario = getPracticeScenario();
    if (!scenario) { card.classList.add('hidden'); return; }
    const p = ensurePracticeState();
    const petName = state.pet ? state.pet.name : '';
    const setupEl = $('practiceCardSetup');
    if (setupEl) setupEl.textContent = getPracticeSetup(scenario, p).text.replaceAll('{pet}', petName);
    const countEl = $('practiceCardCount');
    if (countEl) {
      const n = practiceWeekSessions(p, getTodayKey()).length;
      countEl.textContent = n > 0 ? `🌱 本週陪寵物練了 ${n} 次` : '🌱 今天陪寵物想一個辦法';
    }
    const btn = $('practiceCardBtn');
    if (btn) btn.textContent = `幫${petName}想想辦法`;
    card.classList.remove('hidden');
  }
  // v6.47：孩子說先不要 — 卡片安靜消失，今天不再出現；連續跳過 2 次自動降為每週 2 次（家長模式會看到）
  function skipPracticeToday() {
    const p = ensurePracticeState();
    const today = getTodayKey();
    if (p.currentId) p.currentId = null; // 家長叫出的也尊重孩子先不要
    practiceDoseOverride = null; // v6.74：孩子說先不要，家長破例也一併取消
    p.plan.skipDate = today;
    p.plan.skipStreak = (Number(p.plan.skipStreak) || 0) + 1;
    if (p.plan.skipStreak >= 2) p.plan.weeklyCap = 2;
    commitState(true);
    renderPracticeCard();
    showToast('🌿 好，先不要沒關係。想練的時候再一起陪寵物想辦法。', 'info');
  }
  // v6.32 QA P0-1：openScenarioSheet／pickScenarioMethod 呼叫的 openModal／closeModal 在全 repo 從未定義，
  // 孩子點「幫星寵想想辦法」毫無反應 — 補上兩個函式（跟 v6.28 冷靜小卡同一寫法：classList 開關 hidden），
  // 不另開一套系統。之前只驗卡片出現、沒走完整流程，才讓整個 v6.29 主功能壞著上線（見方法論第 1 條）。
  function openModal(id) { const el = $(id); if (el) el.classList.remove('hidden'); }
  function closeModal(id) { const el = $(id); if (el) el.classList.add('hidden'); }
  // v6.29：情境練習的選方法小卡 — 借用 v6.28 冷靜小卡（同一個 #calmSheetModal），不另開一套系統
  let choiceSheetMode = 'calm'; // 'calm'＝冷靜法、'scenario'＝情境練習
  let choiceSheetScenarioId = null;
  let scenarioClosingTimer = null;
  function practiceMethodButtons(scenario) {
    return scenario.methods.map((m) => `<button type="button" data-action="scenario-pick" data-id="${scenario.id}" data-method="${m.key}" class="w-full bg-white hover:bg-violet-50 border-2 border-violet-200 rounded-2xl px-4 py-3.5 text-left text-base font-black text-slate-700 transition active:scale-95">${m.icon} ${m.label}</button>`).join('');
  }
  function openScenarioSheet(scenario) {
    if (!scenario) return;
    if (isPetAsleep()) { showToast('🌙 現在是睡覺時間，星寵睡著了，明天再一起練習喔！', 'info'); return; }
    // v6.45：B−90 後不開始新練習（自動與家長手動都一樣），今晚先休息、明天再練；冷靜工具照常可用
    if (!getStimulationPolicy().canPractice) { showToast('🌙 今晚先休息，明天再一起練習喔！', 'info'); return; }
    const p = ensurePracticeState();
    // v6.74 P1-4 第二道守門：劑量被擋（同日／每週／冷靜暫停／休息日／跳過）就不開始，
    // 舊畫面殘留的卡片也繞不過去；家長二次確認破例的才放行。
    const doseBlock = practiceDoseBlock(p);
    if (doseBlock && !(doseBlock.overridable && practiceOverrideActive(scenario.id))) {
      showToast(`🌿 ${doseBlock.msg}。`, 'info');
      renderPracticeCard();
      return;
    }
    const calmModal = $('calmSheetModal');
    if (calmModal) calmModal.dataset.calmNight = '';
    const calmCard = $('calmSheetCard');
    if (calmCard) calmCard.classList.remove('calm-night-card');
    choiceSheetMode = 'scenario';
    choiceSheetScenarioId = scenario.id;
    const titleEl = $('calmSheetTitle');
    if (titleEl) titleEl.textContent = `🎭 ${scenario.title} — 幫${state.pet ? state.pet.name : '星寵'}選一個方法`;
    const subEl = $('calmSheetSub');
    if (subEl) subEl.textContent = getPracticeSetup(scenario, p).text.replaceAll('{pet}', state.pet ? state.pet.name : '星寵');
    const box = $('calmSheetOptions');
    if (box) {
      // v6.47 回想提示（專家報告 §3.3）：6–9 歲先想想看，點「給我一點提示」才看選項；想不起來不算錯。
      // 4–5 歲直接顯示選項。年齡分段是粗的（6–7／8–9），提示鈕永遠在，不會卡住孩子。
      const recallAge = ['67', '89'].includes(getAgeBand());
      const spaced = practiceSpacedStats(practiceProgress(p, scenario.id)).spaced;
      if (recallAge && spaced >= 1) {
        practiceProgress(p, scenario.id).lastPromptLevel = 'recall';
        box.innerHTML = `<p class="text-sm font-bold text-slate-600 text-center py-1">你記得可以怎麼做嗎？先想一想，再選一個方法。</p>
          <button type="button" data-action="practice-hint" data-id="${scenario.id}" class="w-full bg-violet-100 hover:bg-violet-200 border-2 border-violet-200 rounded-2xl px-4 py-3.5 text-base font-black text-violet-800 transition active:scale-95">💡 給我一點提示</button>`;
      } else {
        practiceProgress(p, scenario.id).lastPromptLevel = 'direct';
        box.innerHTML = practiceMethodButtons(scenario);
      }
    }
    openModal('calmSheetModal');
  }
  function showPracticeHint(scenarioId) {
    const scenario = (Pets.PRACTICE_SCENARIOS || []).find((s) => s.id === scenarioId);
    const box = $('calmSheetOptions');
    if (!scenario || !box) return;
    box.innerHTML = practiceMethodButtons(scenario);
  }
  // v6.34 OT P1-2：收尾讚美不插話 — 深呼吸視窗開著就先欠著，呼吸結束（closeBreathe）才說；睡著了就不說
  function speakScenarioClosing(text) {
    const modal = $('breatheModal');
    if (modal && !modal.classList.contains('hidden')) { pendingScenarioClosing = text; return; }
    if (isPetAsleep()) return;
    const bubble = $('petSpeechBubble');
    if (bubble) { bubble.textContent = text; setBubbleOverride(6000); }
    speakTask(text);
  }
  // v6.29／v6.34／v6.47：孩子選了一個方法 — 寵物說那句話＋做那個小動作；選完記進度，再用收尾讚美綁住「選擇」。
  // 練習不給星幣／經驗（專家報告：回報是寵物感謝與方法本身，經濟影響為零）。
  // 間隔曲線：第 0 天學 → 2–4 天回想 → 9–12 天再練 → 23–30 天變式 → 維護期 45–60 天加強；
  // 間隔太近的重演只算陪伴重播，不推進階段、不灌水進度。
  function pickScenarioMethod(scenarioId, methodKey) {
    const scenario = (Pets.PRACTICE_SCENARIOS || []).find((s) => s.id === scenarioId);
    if (!scenario) return;
    const method = scenario.methods.find((m) => m.key === methodKey) || scenario.methods[0];
    if (!method) return;
    if (scenarioClosingTimer) { clearTimeout(scenarioClosingTimer); scenarioClosingTimer = null; }
    pendingScenarioClosing = null;
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = method.line;
    setBubbleOverride(8000);
    speakTask(method.line);
    performChoiceAction(method.action);
    const p = ensurePracticeState();
    const today = getTodayKey();
    const wasManual = p.currentId === scenarioId;
    const setup = getPracticeSetup(scenario, p); // 記錄前先判斷這次是不是變式
    const pr = practiceProgress(p, scenarioId);
    const before = practiceSpacedStats(pr);
    const counted = !before.lastCounted || dateKeyDiff(before.lastCounted, today) >= 2;
    p.done[scenarioId] = today;
    p.completionCounts[scenarioId] = (Number(p.completionCounts[scenarioId]) || 0) + 1;
    if (!p.methodCounts[scenarioId] || typeof p.methodCounts[scenarioId] !== 'object') p.methodCounts[scenarioId] = {};
    p.methodCounts[scenarioId][method.key] = (Number(p.methodCounts[scenarioId][method.key]) || 0) + 1;
    if (p.methodStreak && p.methodStreak.scenarioId === scenarioId && p.methodStreak.methodKey === method.key) {
      p.methodStreak = { scenarioId, methodKey: method.key, count: (Number(p.methodStreak.count) || 1) + 1 };
    } else {
      p.methodStreak = { scenarioId, methodKey: method.key, count: 1 };
    }
    pr.exposures.push({ date: today, source: counted ? (wasManual ? 'manual' : 'auto') : 'replay', variant: !!setup.variant });
    if (setup.variant) pr.variantLevel = Math.max(Number(pr.variantLevel) || 0, 1);
    if (counted) {
      p.lastCompletedDate = today;
      p.plan.skipStreak = 0;
      // 本週次數：自動＋手動合併計算；手動用到第 4 次，下週自動減為 2 次
      p.plan.sessionDates = (p.plan.sessionDates || []).filter((e) => e && e.date && dateKeyDiff(e.date, today) <= 14);
      p.plan.sessionDates.push({ date: today, source: wasManual ? 'manual' : 'auto' });
      if (practiceWeekSessions(p, today).length > 3) p.plan.nextWeekCap = 2;
      else if (practiceWeekKey(today) !== p.plan.weekKey) p.plan.nextWeekCap = null;
      p.plan.weekKey = practiceWeekKey(today);
      if (!p.plan.focusId && practiceStage(p, scenarioId) !== 'recall') p.plan.focusId = scenarioId;
      const after = practiceSpacedStats(pr);
      const stage = practiceStage(p, scenarioId);
      pr.stage = stage;
      if (stage === 'recall') pr.nextDueDate = dateKeyAdd(today, 52); // 維護期 45–60 天加強一次
      else pr.nextDueDate = dateKeyAdd(today, [3, 10, 26, 75][Math.min(after.spaced, 4) - 1] || 3);
    }
    let closing = Pets.SCENARIO_CLOSING;
    if (p.methodStreak.count >= 3) {
      const untried = scenario.methods.find((m) => !(Number(p.methodCounts[scenarioId][m.key]) > 0));
      if (untried) closing = `${Pets.SCENARIO_CLOSING}下次也可以試試「${untried.label}」喔。`;
    }
    if (p.currentId === scenarioId) p.currentId = null;
    if (practiceDoseOverride && practiceDoseOverride.id === scenarioId) practiceDoseOverride = null; // v6.74：破例用完就收，不留著連練
    commitState(true);
    closeModal('calmSheetModal');
    scenarioClosingTimer = setTimeout(() => {
      scenarioClosingTimer = null;
      speakScenarioClosing(closing);
    }, 4500);
  }
  // v6.29／v6.74：家長手動叫出指定情境 — 劑量照守（P1-4）。
  // 沒被擋：馬上放上小屋頁。晚間／孩子今天跳過：排好、合適時間出現，不破例。
  // 每週／同日／冷靜暫停／休息日被擋：第一下只說明＋武裝，再點一次才破例
  // （破例只放記憶體 30 分鐘；同日重演不計數、每週破例下週自動減量，照舊規則）。
  function triggerPracticeManually(scenarioId) {
    const scenario = (Pets.PRACTICE_SCENARIOS || []).find((s) => s.id === scenarioId);
    if (!scenario) return;
    const p = ensurePracticeState();
    const block = practiceDoseBlock(p);
    if (block && block.overridable) {
      const armed = practiceManualArm.id === scenarioId && Date.now() < practiceManualArm.until;
      if (!armed) {
        practiceManualArm = { id: scenarioId, until: Date.now() + 20000 };
        showToast(`🌿 ${block.msg}。真的要破例，再點一次「練習這個」確認。`, 'info');
        return;
      }
      practiceManualArm = { id: null, until: 0 };
      practiceDoseOverride = { id: scenarioId, until: Date.now() + 30 * 60 * 1000 };
      p.currentId = scenarioId;
      commitState(true);
      showToast(`🎭 家長確認破例：「${scenario.title}」已經放到小屋頁了，陪他慢慢練一次就好。`, 'success');
      return;
    }
    practiceManualArm = { id: null, until: 0 };
    p.currentId = scenarioId;
    commitState(true);
    if (block) {
      showToast(`🌙 「${scenario.title}」排好了，${block.msg}。`, 'info');
    } else {
      showToast(`🎭 「${scenario.title}」已經放到小屋頁了，現在就可以一起練習！`, 'success');
    }
  }
  // v6.47 家長控制：設主練／暫停一週／只手動／換窗口（關閉不影響冷靜工具、任務與獎勵）
  function setPracticeFocus(scenarioId) {
    const p = ensurePracticeState();
    p.plan.focusId = scenarioId;
    commitState(true);
    const sc = (Pets.PRACTICE_SCENARIOS || []).find((s) => s.id === scenarioId);
    showToast(`🌱 本週主練改成「${sc ? sc.title : scenarioId}」，會在合適的時段安靜出現。`, 'success');
  }
  function togglePracticePause() {
    const p = ensurePracticeState();
    const today = getTodayKey();
    if (p.plan.pausedUntil && today < p.plan.pausedUntil) {
      p.plan.pausedUntil = null;
      showToast('🌱 自動練習恢復了，會在合適的時段安靜出現。', 'success');
    } else {
      p.plan.pausedUntil = dateKeyAdd(today, 7);
      showToast('🌿 自動練習先休息一週，冷靜工具照常可用；手動練習照守劑量。', 'info');
    }
    commitState(true);
  }
  function togglePracticeManualOnly() {
    const p = ensurePracticeState();
    p.plan.manualOnly = !p.plan.manualOnly;
    commitState(true);
    showToast(p.plan.manualOnly ? '🎭 改成只由家長叫出練習，不會自己出現。' : '🌱 自動練習恢復，會在合適的時段安靜出現。', 'info');
  }
  function cyclePracticeWindow() {
    const p = ensurePracticeState();
    p.plan.window = p.plan.window === 'afterschool' ? 'anytime' : 'afterschool';
    commitState(true);
    showToast(p.plan.window === 'afterschool' ? '🕐 練習窗口：放學後（平日 16:00 起、週末 09:30 起，20:15 前）。' : '🕐 練習窗口：白天平靜時段（09:30–20:15）。', 'info');
  }
  // v6.29／v6.47：家長模式練習總覽 — 本週主練／維護／窗口／控制＋每情境階段、上次日期、試過的方法、下次建議日。
  // 課程全貌是給家長的；孩子只看到今天一張卡。家長看的是觀察，不是完成率或分數。
  function renderParentPracticeList() {
    const box = $('parentPracticeList');
    if (!box) return;
    const p = ensurePracticeState();
    const done = p.done || {};
    const counts = p.completionCounts || {};
    const currentId = p.currentId;
    const today = getTodayKey();
    const titleOf = (id) => { const sc = (Pets.PRACTICE_SCENARIOS || []).find((s) => s.id === id); return sc ? sc.title : '（還沒選）'; };
    const weekN = practiceWeekSessions(p, today).length;
    const cap = practiceWeeklyCap(p, today);
    const paused = p.plan.pausedUntil && today < p.plan.pausedUntil;
    const planBox = `<div class="bg-violet-50 border border-violet-200 rounded-2xl px-3 py-2.5">
        <div class="text-sm font-black text-violet-900">🌱 本週練習計畫（每週最多 ${cap} 次、每次 1–2 分鐘）</div>
        <div class="text-xs font-bold text-violet-800 mt-1 leading-relaxed">
          主練：${escapeHtml(titleOf(p.plan.focusId))}・本週已練 ${weekN} 次<br>
          窗口：${p.plan.window === 'afterschool' ? '放學後（平日 16:00 起、週末 09:30 起）' : '白天平靜時段（09:30 起）'}，20:15 後不開始；早上趕時間不出現<br>
          ${paused ? `⏸️ 自動練習暫停到 ${p.plan.pausedUntil}<br>` : ''}${p.plan.manualOnly ? '🎭 目前只由家長叫出<br>' : ''}${(Number(p.plan.skipStreak) || 0) >= 2 ? '🌿 孩子連續說先不要，已自動降為每週 2 次 — 可以換個時段或主題<br>' : ''}
          跳過不補做、不扣分；真的生氣時只用冷靜工具，不上課。
        </div>
        <div class="flex flex-wrap gap-1.5 mt-2">
          <button type="button" data-action="practice-pause" class="bg-white border border-violet-300 text-violet-800 text-xs font-black px-3 py-2 min-h-[44px] rounded-full">${paused ? '▶ 恢復自動練習' : '⏸️ 暫停自動練習一週'}</button>
          <button type="button" data-action="practice-manualonly" class="bg-white border border-violet-300 text-violet-800 text-xs font-black px-3 py-2 min-h-[44px] rounded-full">${p.plan.manualOnly ? '🌱 改回自動出現' : '🎭 只由家長叫出'}</button>
          <button type="button" data-action="practice-window" class="bg-white border border-violet-300 text-violet-800 text-xs font-black px-3 py-2 min-h-[44px] rounded-full">🕐 換練習窗口</button>
        </div>
      </div>`;
    const weekly = `<div class="bg-teal-50 border border-teal-200 rounded-2xl px-3 py-2.5">
        <div class="text-sm font-black text-teal-900">🌱 本週專心方法（寵物這週只會說這 4 句）</div>
        <div class="text-xs font-bold text-teal-800 mt-1 leading-relaxed">${getWeeklyFocusTips().map((t) => `・${escapeHtml(t)}`).join('<br>')}</div>
      </div>`;
    box.innerHTML = planBox + weekly + (Pets.PRACTICE_SCENARIOS || []).map((s) => {
      const n = Number(counts[s.id]) || 0;
      const stage = practiceStage(p, s.id);
      const pr = practiceProgress(p, s.id);
      const isCurrent = currentId === s.id;
      const isFocus = p.plan.focusId === s.id;
      const status = n > 0
        ? `${PRACTICE_STAGE_LABELS[stage]}・完成 ${n} 次（上次 ${done[s.id] || '—'}）・試過 ${practiceMethodsTried(p, s.id)} 個方法${pr.nextDueDate ? `・下次建議 ${pr.nextDueDate}` : ''}`
        : '還沒練過';
      return `<div class="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2.5">
        <span class="text-lg">${s.methods[0].icon}</span>
        <div class="flex-1 min-w-0">
          <div class="text-sm font-black text-slate-800">${s.title}${isFocus ? ' <span class="text-[11px] text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">本週主練</span>' : ''}</div>
          <div class="text-[11px] font-bold text-slate-500">${status}${isCurrent ? (practiceDoseBlock(p) && !practiceOverrideActive(s.id) ? '・🎭 已排好，等合適的時間（劑量守門中）' : '・🎭 正在小屋頁等著練') : ''}</div>
        </div>
        <button type="button" data-action="practice-focus" data-id="${s.id}" class="shrink-0 bg-white border border-violet-300 text-violet-800 text-xs font-black px-3 py-2 min-h-[48px] rounded-full">🌱 主練</button>
        <button type="button" data-action="practice-manual" data-id="${s.id}" class="shrink-0 ${practiceManualArm.id === s.id && Date.now() < practiceManualArm.until ? 'bg-amber-500 hover:bg-amber-600' : 'bg-violet-500 hover:bg-violet-600'} text-white text-xs font-black px-3 py-2 min-h-[48px] rounded-full">${practiceManualArm.id === s.id && Date.now() < practiceManualArm.until ? '⚠️ 再點一次破例' : '▶ 練習這個'}</button>
      </div>`;
    }).join('');
  }
  // 孩子版切更小：只切現在這個任務的第一步，不講家長的規則
  function splitTaskStepForKid(taskId) {
    const t = state.quests.find((q) => q.id === taskId);
    // v6.8.1：孩子選了「步驟太難了」就是在求助 — 不管最後有沒有切成功，都要記一筆（不然家長看不到他卡過）
    logWeeklyEvent({ kind: 'help', taskId, title: t ? t.title : '', helpType: 'split' });
    // v6.28 治療師 review P1：先接住想法再切步 — 歸因重訓：失敗＝這一步太大了，不是孩子笨；先說一句，之後才切
    const frustLines = Pets.FRUSTRATION_LINES || [];
    if (frustLines.length) {
      // v6.48 治療師 P2：第一次卡住必說歸因句（做不出來不是你笨），之後才隨機 — 預防習得無助最直接的一句不能靠運氣
      let fIdx;
      if (lastFrustrationIdx === -1 && frustLines.length > 1) fIdx = 1;
      else do { fIdx = Math.floor(Math.random() * frustLines.length); } while (frustLines.length > 1 && fIdx === lastFrustrationIdx);
      lastFrustrationIdx = fIdx;
      const frustLine = frustLines[fIdx];
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = frustLine;
      setBubbleOverride(8000);
      speakTask(frustLine);
    }
    if (!t || !Array.isArray(t.steps) || t.steps.length === 0) {
      showToast('這個任務沒有分步，試試「再聽一次怎麼做」喔！', 'info');
      commitState(true);
      return;
    }
    if (t.steps.length >= 4) {
      showToast('已經夠小了，試試「再聽一次怎麼做」喔！', 'info');
      commitState(true);
      return;
    }
    const idx = t.steps.findIndex((s) => s.includes('、'));
    if (idx === -1) {
      showToast('這幾步都是一個動作，已經夠小了，試試「再聽一次怎麼做」喔！', 'info');
      commitState(true);
      return;
    }
    const parts = splitStepText(t.steps[idx], 4, t.steps.length);
    if (parts.length < 2) {
      showToast('這幾步都是一個動作，已經夠小了，試試「再聽一次怎麼做」喔！', 'info');
      commitState(true);
      return;
    }
    t.steps.splice(idx, 1, ...parts);
    commitState(true);
    // 如果正在專注模式裡做這個任務，步驟清單要重畫（打勾狀態會重設，因為步驟變了）
    if (currentFocusTask && currentFocusTask.id === taskId && !$('focusOverlay').classList.contains('hidden')) {
      focusStepsShown = true; // v6.74：切小了就換看步驟（示範／步驟二選一），孩子馬上看到第一小步
      renderFocusSteps(t);
      stepsCelebrated = false;
      $('btnCompleteFocus').classList.remove('ring-4', 'ring-emerald-300');
    }
    $('helpModal').classList.add('hidden');
    showToast('✂️ 幫你切小了！先做第一小步就好 💪', 'success');
    speakTask(`幫你切小了！先做第一小步：${t.steps[0]}`);
  }
  // 孩子版再聽一次：唸第一個還沒打勾的步驟（不在專注模式就唸第一步）
  function helpListenForKid(task) {
    let text = task.tip || task.title;
    const overlay = $('focusOverlay');
    if (overlay && !overlay.classList.contains('hidden') && Array.isArray(task.steps) && task.steps.length > 0) {
      const boxes = $('focusStepsContainer').querySelectorAll('input[type="checkbox"]');
      let idx = task.steps.length - 1;
      for (let i = 0; i < boxes.length; i++) {
        if (!boxes[i].checked) { idx = i; break; }
      }
      text = task.steps[Math.min(idx, task.steps.length - 1)];
    } else if (Array.isArray(task.steps) && task.steps.length > 0) {
      text = task.steps[0];
    }
    speakTask(`第一步是，${text}。慢慢來，你可以的！`);
  }

  function getTimerStyle() {
    const style = state.profile && state.profile.timerStyle;
    return ['companion', 'hourglass', 'soft'].includes(style) ? style : 'companion';
  }
  function updateTimerDisplay() {
    timerElapsedSec = currentTimerElapsedSec(); // v6.72：每次畫面更新都用時間戳重算（背景回來不少算）
    // v6.36 陪伴計時：圓圈只長大、固定薄荷綠、永遠不顯示秒。
    // 4–5 歲不顯示任何數字；軟數字（家長選的）也只顯示「已經一起做幾分鐘」。
    const ratio = timerTargetSec > 0 ? Math.min(1, timerElapsedSec / timerTargetSec) : 0;
    const pie = $('timerPie');
    if (pie) {
      pie.style.background = `conic-gradient(#34D399 ${Math.round(ratio * 100)}%, #F1F5F9 0)`;
      pie.dataset.ratio = String(ratio);
    }
    const display = $('timerDisplay');
    const sub = $('timerSubLabel');
    if (!display || !sub) return;
    display.dataset.elapsedSec = String(timerElapsedSec);
    display.dataset.targetSec = String(timerTargetSec);
    const style = getTimerStyle();
    const noNumbers = getAgeBand() === '45';
    if (style === 'soft' && !noNumbers) {
      display.textContent = timerElapsedSec < 60 ? '剛開始' : `已經一起做 ${Math.floor(timerElapsedSec / 60)} 分鐘了`;
    } else if (style === 'hourglass') {
      display.textContent = '沙漏陪你';
    } else {
      display.textContent = '我陪你慢慢做';
    }
    // v6.48 任務頁 P2-5（陪伴計時版）：陪伴時間走滿時，完成鈕亮一圈柔和光圈提示可以收尾 — 不閃、不響、不催
    const completeBtn = $('btnCompleteFocus');
    if (completeBtn) completeBtn.classList.toggle('ring-4', timerRunning && timerTargetSec > 0 && timerElapsedSec >= timerTargetSec);
    if (completeBtn) completeBtn.classList.toggle('ring-emerald-300', timerRunning && timerTargetSec > 0 && timerElapsedSec >= timerTargetSec);
    if (!timerRunning && timerElapsedSec === 0) sub.textContent = '準備好了就開始';
    else if (!timerRunning) sub.textContent = '休息一下也可以';
    else if (timerElapsedSec >= timerTargetSec) sub.textContent = '我們還在這裡，慢慢做完這一步';
    else sub.textContent = '一步一步來';
  }

  function toggleTimer() {
    if (timerRunning) {
      timerAccumulatedSec = currentTimerElapsedSec(); // v6.72：暫停時把時間戳差凍結成累積秒數
      timerElapsedSec = timerAccumulatedSec;
      timerRunning = false;
      timerStartedAt = null;
      clearInterval(timerInterval);
      $('btnStartPauseTimer').textContent = '▶ 繼續做';
      $('btnMicroStart').classList.remove('hidden');
      updateTimerDisplay();
      updateFocusDeclutter(); // v6.74：暫停回預覽式呈現
    } else {
      timerRunning = true;
      focusStarted = true;
      timerStartedAt = Date.now(); // v6.72：從這一刻起用時間戳算，interval 只負責重畫
      { const b=$('btnStartPauseTimer'); b.innerHTML='<span class="now-action-label fill-5">⏸ 暫停一下</span>'; }
      $('btnMicroStart').classList.add('hidden');
      playTone([440, 554], 0.1);
      updateTimerDisplay();
      updateFocusDeclutter(); // v6.74：開始後收斂到三個焦點，先試一小步藏起
      clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        // v6.36：只往上陪，不倒數、不警告、到了目標不停不停表、不慶祝、不出聲；
        // 加油句也不自動換（孩子正在做事，畫面不要自己變）。
        updateTimerDisplay(); // v6.72：elapsed 由時間戳差算，背景節流也不少算
      }, 1000);
    }
  }

  // v6.1 P0-4：行程換檔預告 — 下一個任務 5 分鐘／2 分鐘前各提醒一次（每 30 秒檢查一次）
  function checkTransitionWarnings() {
    // v6.36：專注中不播換檔預告（孩子正在做事，聲音插進來就是催促）；預告本身也不報分鐘數
    const focusOpen = $('focusOverlay') && !$('focusOverlay').classList.contains('hidden');
    if (focusOpen) return;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const upcoming = state.quests
      .filter((q) => q.status !== 'done' && q.time && timeToMinutes(q.time) != null && timeToMinutes(q.time) >= nowMin)
      .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
    if (upcoming.length === 0) return;
    const n = upcoming[0];
    const diff = timeToMinutes(n.time) - nowMin;
    if (diff !== 5 && diff !== 2) return;
    const key = `${getTodayKey()}_${n.id}_${diff}`;
    if (lastTransitionWarn === key) return;
    lastTransitionWarn = key;
    if (phaseAtLeast(getDayPhase(), 'ritual')) return; // v6.45：睡前儀式只看下一步，不跳換檔預告打斷
    const msg = `等一下要換成「${n.title}」囉，我先跟你說一聲。先把手邊這一步慢慢做完就好。`; // v6.48 治療師 P2 轉換預告句（不報分鐘數，照 v6.36 陪伴原則）
    showToast(`⏰ ${msg}`, 'info');
    speakTask(msg, { auto: true }); // v6.45：B−120 後換檔預告不自動出聲
  }

  function closeFocusOverlay() {
    timerAccumulatedSec = currentTimerElapsedSec();
    timerElapsedSec = timerAccumulatedSec;
    clearInterval(timerInterval);
    timerRunning = false;
    timerStartedAt = null;
    $('btnMicroStart').classList.remove('hidden');
    focusStepsShown = false;
    focusStarted = false;
    updateFocusDeclutter();
    $('focusOverlay').classList.add('hidden');
    updateScenarioBanner(); // v6.34 兒童 P1-6：專注中到期的情境，等孩子離開專注頁才結束，不中途踢人
  }

  // ==================== VOICE INPUT (zh-TW) ====================
  function startVoiceRecognition(inputId, btnId) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('這個瀏覽器暫不支援語音輸入，請直接點上方圖示範本喔！', 'warn');
      return;
    }
    const btn = $(btnId);
    const input = $(inputId);
    const rec = new SpeechRec();
    rec.lang = 'zh-TW';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    btn.classList.add('mic-recording');
    btn.textContent = '🎙️ 聽你說...';
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      input.value = text;
      showToast(`🎤 聽到了：「${text}」`, 'success');
    };
    rec.onerror = () => {
      showToast('沒有聽到聲音，可以再按一次麥克風試試看喔！', 'warn');
    };
    rec.onend = () => {
      btn.classList.remove('mic-recording');
      btn.textContent = '🎤 用說的';
    };
    rec.start();
  }

  // ==================== RENDERING ====================
  function renderHeader() {
    $('headerChildAvatar').textContent = state.profile.avatar || '🧑‍🚀';
    $('headerChildName').textContent = state.profile.childName || '小冒險家';
    $('coinDisplay').textContent = state.coins;
    // v6.18.2：主畫面頂端顯示版本號，方便除錯（手機畫面是不是最新版一眼就知道）
    const verEl = $('appVersionLabel');
    if (verEl && window.FocusPetSync) verEl.textContent = window.FocusPetSync.APP_VERSION;

    const pendingApprovals = state.quests.filter((q) => q.status === 'pending').length +
      state.bonusQuests.filter((q) => q.status === 'pending').length;
    const pendingWishes = state.wishlist.filter((w) => w.status === 'pending_price').length;
    const totalPending = pendingApprovals + pendingWishes;
    const badge = $('parentPendingBadge');
    if (totalPending > 0) {
      badge.textContent = totalPending;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    const soundBtn = $('btnSoundToggle');
    // v6.74 P2-1：靜音標示要誠實 — 關的只有音效，語音照常（Shi 決定）。
    // 手機上也看得到 🔇＋🗣️ 兩個圖，不再只剩 volume-x 讓人以為全部沒聲音。
    soundBtn.innerHTML = state.soundOn
      ? '<span aria-hidden="true">🔊</span><span class="hidden sm:inline text-xs font-bold">音效開</span>'
      : '<span aria-hidden="true">🔇🗣️</span><span class="hidden sm:inline text-xs font-bold">音效關・語音照常</span>';
    soundBtn.title = state.soundOn ? '音效開著；點我關音效（語音照常）' : '音效關了，語音照常會說話；點我開音效';
    soundBtn.setAttribute('aria-label', soundBtn.title);
  }

  const paneScrollY = {}; // v6.48 任務頁 P2-9：記住各分頁捲動位置，切回來不用重新找 Now 卡
  function renderTabs() {
    document.querySelectorAll('.kid-tab-btn').forEach((btn) => {
      const isCurrent = btn.dataset.tab === activeTab;
      if (btn.closest('#mobileBottomNav')) {
        btn.className = `kid-tab-btn flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold transition ${isCurrent ? 'bg-amber-100 text-amber-900' : 'text-slate-500'}`;
      } else {
        btn.className = `kid-tab-btn flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-sm transition ${isCurrent ? 'bg-amber-400 text-slate-900 shadow-xs' : 'text-slate-600 hover:bg-amber-50'}`;
      }
    });
    ['quests', 'pet', 'schedule', 'wishlist'].forEach((t) => {
      const pane = $(`kid${t.charAt(0).toUpperCase() + t.slice(1)}Pane`);
      if (pane) pane.classList.toggle('hidden', t !== activeTab);
    });
  }

  // v6.6 Quick wins：年齡模式 — 主線只留核心任務，其他的自動變成加分任務（做好一樣有星幣）
  // v6.36 Shi：時間過了／順序跳過了都能補做 — 未完成任務整天都做得完、星幣經驗照給、不罵人不扣分。
  // Now 卡先帶孩子做接下來的任務；已經過了表定時間還沒做的，另外用一張溫柔小卡浮出來，一次一個。
  function isMakeupTask(q, nowMin) {
    if (!q || q.status === 'done' || !q.time) return false;
    const t = timeToMinutes(q.time);
    const now = typeof nowMin === 'number' ? nowMin : new Date().getHours() * 60 + new Date().getMinutes();
    return t != null && t < now;
  }
  function makeupBadgeHtml(q) {
    if (!isMakeupTask(q)) return '';
    // v6.78：過了收起時間改安靜說法（想做也可以），不標過期、不催促
    return makeupQuietNow()
      ? '<span class="text-sm font-black px-3 py-1.5 rounded-full bg-slate-100 text-slate-600">🌿 想做也可以</span>'
      : '<span class="text-sm font-black px-3 py-1.5 rounded-full bg-teal-100 text-teal-800">🌿 補做也可以喔</span>';
  }
  // v6.77 Shi：補做語音要唸「當前補做」— 選法只有一份（最早的補做、排除 Now 卡那個），
  // 渲染補做小條跟點朗讀鈕共用；朗讀時重算，不信渲染當下寫死的 data-id
  // （畫面停留期間 Now／補做換人，舊 id 會唸到別的任務）。
  function getCurrentMakeupTask(nowMin, excludeId) {
    const skipId = excludeId !== undefined ? excludeId : (getCurrentNowTask() || {}).id;
    return state.quests
      .filter((q) => isMakeupTask(q, nowMin) && q.id !== skipId)
      .sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999))[0] || null;
  }
  // v6.78（Shi 2026-12-14 提案＋專家評估乙案，報告 focuspet-makeup-breathing-eval-20261214）：
  // (1) 00:00–06:00 任務不開張：任務頁改星寵睡覺大圖，不出現任務清單／鎖頭／倒數，
  //     點了輕聲回應，冷靜／呼吸照常可用，家長模式不受限（家長頁照常看得到任務）。
  //     防半夜刷星幣、切斷「夜醒＝有獎勵」連結；六點後全額照常，不因太早開 App 扣任何東西。
  // (2) 補做過午軟收起：收起時間後補做小條不再浮出催促，任務安靜留在「看全部」，
  //     想做仍可做、星幣全額（降提醒不降獎勵）；晚間降溫（20:15）後補做入口全收，
  //     隔天每日重置自然翻頁、不累積欠債；不預告倒數。家長可改全天浮出／收起時間。
  function tasksSleeping(now = new Date()) {
    return minutesOfDay(now) < 6 * 60;
  }
  function parentModeOn() {
    const el = $('parentView');
    return !!el && !el.classList.contains('hidden');
  }
  function makeupMode() {
    return state.profile && state.profile.makeupMode === 'all-day' ? 'all-day' : 'quiet';
  }
  function makeupQuietMin() {
    const v = state.profile && Number(state.profile.makeupQuietMin);
    return [12 * 60, 17 * 60].includes(v) ? v : 12 * 60;
  }
  // 補做小條現在能不能浮出（Now 流程主動提醒）：清晨未開張／晚間降溫後一律收起；
  // 軟收起模式過了收起時間就安靜下來，全天模式白天照常浮出。
  function makeupStripVisible(now = new Date()) {
    if (tasksSleeping(now)) return false;
    if (phaseAtLeast(getDayPhase(now), 'companionship')) return false;
    if (makeupMode() === 'all-day') return true;
    return minutesOfDay(now) < makeupQuietMin();
  }
  // 過了收起時間的補做任務在「看全部」裡的安靜樣式（想做也可以、不標過期）
  function makeupQuietNow(now = new Date()) {
    return makeupMode() !== 'all-day' && minutesOfDay(now) >= makeupQuietMin()
      && !phaseAtLeast(getDayPhase(now), 'companionship');
  }
  function breatheVoiceOn() {
    return !state.profile || state.profile.breatheVoiceOn !== false;
  }
  const SLEEP_TASKS_LINES = [
    '星寵還在睡覺，太陽出來我們再一起開始喔。',
    '現在是休息時間，你也躺回去抱抱枕頭吧。'
  ];
  let sleepTasksLineIdx = 0;
  function speakSleepTasksLine(button) {
    const line = SLEEP_TASKS_LINES[sleepTasksLineIdx % SLEEP_TASKS_LINES.length];
    sleepTasksLineIdx += 1;
    speakTask(line, { button: button || null, rate: 0.8 });
    return line;
  }
  function extraQuestCards(extraList) {
    if (!extraList || extraList.length === 0) return '';
    // v6.48 任務頁 P1-2：非核心任務有自己的標題列，不跟真正的加分任務混在同一區
    const header = `<div class="sm:col-span-2 flex items-center gap-2 px-1 pt-1"><span class="text-base">🌱</span><span class="text-sm font-black text-teal-800">今天先不用（${extraList.length} 個）</span><span class="text-[11px] font-bold bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">做好也有星幣</span></div>`;
    return header + extraList.map((q) => {
      const meta = Items.ROUTINE_META[q.routine] || Items.ROUTINE_META.morning;
      const isDone = q.status === 'done';
      return `
        <div class="bg-gradient-to-br from-teal-50/60 to-white border ${isDone ? 'border-emerald-200' : 'border-teal-200/70'} rounded-3xl p-4 shadow-xs flex flex-col justify-between gap-3">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 rounded-2xl bg-teal-100 flex items-center justify-center text-2xl shrink-0">${escapeHtml(q.icon)}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap mb-0.5"><span class="text-xs font-black bg-teal-200/80 text-teal-900 px-2 py-0.5 rounded-full">🌱 今天先不用・做好也有星幣</span>${makeupBadgeHtml(q)}</div>
              <h4 class="text-sm sm:text-base font-black ${isDone ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(q.title)}</h4>
              <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(q.tip || '')}</p>
            </div>
          </div>
          <div class="flex items-center justify-between pt-2 border-t border-teal-100">
            <span class="text-xs font-black text-amber-700 bg-white px-2.5 py-0.5 rounded-full border border-amber-200">${questCoinLabel(q, ' 星幣')}</span>
            ${isDone
              ? `<div class="flex items-center gap-1.5"><span class="text-xs font-black text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full">✅ 已完成</span>${canUndoTask(q) ? `<button type="button" data-action="undo-complete" data-kind="daily" data-id="${escapeHtml(q.id)}" class="text-xs font-black text-slate-500 bg-white border border-slate-200 px-3.5 py-2.5 min-h-[48px] rounded-full">↩ 按錯了，改回來</button>` : ''}</div>`
              : `<div class="flex items-center gap-2.5">
                  <button type="button" data-action="focus-daily" data-id="${escapeHtml(q.id)}" class="bg-teal-600 hover:bg-teal-700 text-white text-sm font-black px-4 min-h-[56px] rounded-full shadow-xs transition active:scale-95">▶ 開始做</button>
                  <button type="button" data-action="quick-daily-arm" data-id="${escapeHtml(q.id)}" title="直接完成" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-sm font-black px-3.5 min-h-[48px] rounded-full transition active:scale-95">✓ 完成</button>
                </div>`
            }
          </div>
        </div>`;
    }).join('');
  }

  function renderQuestsPane() {
    const spec = getCurrentPetSpec();
    updateNowClock();
    updateScenarioBanner();
    // v6.78：00:00–06:00 任務不開張（專家溫柔版）— 任務頁只剩睡覺中的星寵大圖＋一句話，
    // 不出現任務清單／鎖頭／倒數／寶箱／篩選；點大圖輕聲回應，深呼吸與冷靜入口保留。
    // 家長模式是另一個 view，不受影響；06:00 後政策 tick 換 phase 會自動重畫開張。
    if (tasksSleeping()) {
      ['miniPetBanner', 'dailyChestBanner', 'routineFilterRow', 'routineLegend', 'petNeedHelpBanner', 'bonusQuestSection', 'scenarioBanner', 'windDownBanner']
        .forEach((id) => { const el = $(id); if (el) el.classList.add('hidden'); });
      const sleepImg = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
      $('questListContainer').innerHTML = `
        <div class="sm:col-span-2 bg-gradient-to-b from-indigo-950 via-slate-900 to-indigo-900 border border-indigo-800 rounded-3xl p-6 text-center space-y-4 shadow-md">
          <div class="text-4xl" aria-hidden="true">🌙 ✨ ⭐</div>
          <button type="button" data-action="speak-sleep-tasks" aria-label="星寵還在睡覺，點我聽一句話" class="block mx-auto rounded-full active:scale-95 transition">
            <img src="${sleepImg}" alt="${escapeHtml(state.pet.name)}睡著了" class="w-56 h-56 max-w-[70vw] aspect-square rounded-full object-cover border-4 border-indigo-200/60 shadow-lg opacity-90" />
          </button>
          <div class="text-3xl" aria-hidden="true">💤</div>
          <p class="text-xl font-black text-indigo-50 leading-relaxed">星寵還在睡覺，<br />太陽出來我們再一起開始喔。</p>
          <div class="flex gap-2.5 justify-center flex-wrap pt-1">
            <button type="button" data-action="speak-sleep-tasks" class="bg-indigo-100 hover:bg-white text-indigo-900 text-lg font-black px-5 min-h-[56px] rounded-full">🔊 聽一句話</button>
            <button type="button" data-action="open-breathe-sleep" class="bg-sky-600 hover:bg-sky-500 text-white text-lg font-black px-5 min-h-[56px] rounded-full">🫧 深呼吸</button>
            <button type="button" data-action="open-calm-sleep" class="bg-teal-600 hover:bg-teal-500 text-white text-lg font-black px-5 min-h-[56px] rounded-full">🧸 我需要幫忙</button>
          </div>
        </div>`;
      return;
    }
    // 白天把清晨藏起來的區塊還原（各自的顯示邏輯在下面會再決定藏不藏）
    ['miniPetBanner', 'dailyChestBanner', 'routineFilterRow', 'routineLegend'].forEach((id) => { const el = $(id); if (el) el.classList.remove('hidden'); });
    // v6.22 專家 review P0-2：一次只看一步時，星寵＋寶箱橫幅變細、移到 Now 卡下面，篩選＋圖例也移到 Now 卡下面 — 手機首屏先看到「開始做」
    const qp = $('kidQuestsPane');
    const bs = $('bonusQuestSection');
    // v6.34 兒童 P1-2：寵物需要幫忙橫條也跟著搬到 Now 卡下面 — 它幾乎天天出現，不能把「開始做」擠出手機首屏
    const slimEls = [$('miniPetBanner'), $('dailyChestBanner'), $('routineFilterRow'), $('routineLegend'), $('petNeedHelpBanner')].filter(Boolean);
    if (qp && bs && slimEls.length === 5) {
      if (nowNextMode) {
        qp.classList.add('tasks-now-mode');
        slimEls.forEach((el) => bs.before(el));
      } else {
        qp.classList.remove('tasks-now-mode');
        const wd = $('windDownBanner');
        const sb = $('scenarioBanner');
        if (wd) wd.after($('miniPetBanner'), $('dailyChestBanner'), $('routineFilterRow'));
        if (sb) sb.after($('routineLegend'));
        const list = $('questListContainer');
        if (list && $('petNeedHelpBanner')) list.before($('petNeedHelpBanner'));
      }
    }
    // v6.74 P1-3：加分區預設收合（照舊）＋20:15 後整區收起，不跟睡前任務搶注意力；
    // 白天照常出現，選做不強迫。補做卡不收（溫柔可及，見下方小條）。
    if (bs) bs.classList.toggle('hidden', phaseAtLeast(getDayPhase(), 'companionship'));
    $('miniPetImg').src = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
    $('miniPetName').textContent = state.pet.name;
    $('miniPetLv').textContent = `Lv.${state.pet.level}`;
    $('miniPetSpeech').textContent = spec.greeting;

    // Daily Treasure Chest
    const today = getTodayKey();
    const doneDaily = countDoneDefaultQuests(); // v6.24 P0-2：寶箱進度只數 15 個預設任務
    const openedToday = state.dailyChestOpenedDate === today;
    const progressPct = Math.min(100, Math.round((doneDaily / 3) * 100));
    $('chestProgressText').textContent = `${Math.min(doneDaily, 3)} / 3`;
    $('chestProgressBar').style.width = `${progressPct}%`;
    const chestBtn = $('btnOpenDailyChest');
    const chestIcon = $('chestIcon');

    if (openedToday) {
      chestIcon.textContent = '✨';
      chestIcon.classList.remove('animate-chest-ready');
      $('chestStatusTitle').textContent = '今日神秘寶箱已開啟！';
      $('chestStatusDesc').textContent = '明天再完成 3 個日常任務就能再領一次驚喜喔！';
      chestBtn.disabled = false; // v6.34 兒童 P1-7：永遠按得下去，按了會說明（死按鈕孩子只會一直戳）
      chestBtn.textContent = '已領取';
      chestBtn.className = 'shrink-0 px-3.5 py-2.5 min-h-[52px] rounded-2xl font-black text-xs sm:text-sm bg-emerald-100 text-emerald-700 cursor-default';
    } else if (doneDaily >= 3) {
      chestIcon.textContent = '🎁';
      chestIcon.classList.add('animate-chest-ready');
      $('chestStatusTitle').textContent = '神秘寶箱解鎖啦！';
      $('chestStatusDesc').textContent = '快點右邊按鈕打開今日驚喜星幣！';
      chestBtn.disabled = false;
      chestBtn.textContent = '打開寶箱 🎉';
      chestBtn.className = 'shrink-0 px-4 py-2.5 min-h-[52px] rounded-2xl font-black text-xs sm:text-sm bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-md transition active:scale-95';
    } else {
      chestIcon.textContent = '🎁';
      chestIcon.classList.remove('animate-chest-ready');
      $('chestStatusTitle').textContent = '每日神秘寶箱';
      $('chestStatusDesc').textContent = `再完成 ${3 - doneDaily} 個日常任務就能打開寶箱領驚喜！`;
      chestBtn.disabled = false; // v6.34 兒童 P1-7：按了會說還差幾個任務
      chestBtn.textContent = '尚未解鎖';
      chestBtn.className = 'shrink-0 px-3.5 py-2.5 min-h-[52px] rounded-2xl font-black text-xs sm:text-sm bg-amber-200/70 text-amber-700 cursor-not-allowed';
    }

    // Filter Chips
    document.querySelectorAll('.routine-filter-btn').forEach((btn) => {
      const active = btn.dataset.routine === activeRoutineFilter;
      btn.className = `routine-filter-btn px-3 py-2.5 min-h-[48px] rounded-full text-xs font-bold border transition whitespace-nowrap ${
        active ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'
      }`;
    });

    // v6.45：睡前儀式橫幅 B−60 起顯示；寶箱已解鎖仍可安靜領取，不扣到明天
    const windDownEl = $('windDownBanner');
    if (windDownEl) {
      if (isWindDownTime()) {
        windDownEl.classList.remove('hidden');
        const titleEl = $('windDownBannerTitle');
        const descEl = $('windDownBannerDesc');
        if (titleEl) titleEl.textContent = '我們一起慢慢安靜下來 🌙';
        if (descEl) descEl.textContent = '只剩睡前任務、呼吸和晚安句。寶箱如果解鎖了，可以安安靜靜領取喔。';
        if (!openedToday && doneDaily >= 3) chestBtn.textContent = '安靜領取 🌙';
      } else {
        windDownEl.classList.add('hidden');
      }
    }
    // v6.45 黃昏收心：寶箱解鎖了也不催，提醒明天也可以
    if (getDayPhase() === 'dusk' && !openedToday && doneDaily >= 3) {
      $('chestStatusDesc').textContent = '寶箱解鎖了，現在開或明天開都可以喔！';
    }
    if (phaseAtLeast(getDayPhase(), 'quieting') && !openedToday && doneDaily >= 3) {
      $('chestStatusDesc').textContent = '寶箱解鎖了，可以安安靜靜領取喔！';
      chestBtn.textContent = '安靜領取 🌙';
    }

    // v6.28：寵物需要幫忙 — 肚子餓／開心低時在任務主頁出現，點一下切去小屋；睡著了不打擾；狀態恢復後下次重畫就消失（不給星幣、不是任務）
    const needHelpEl = $('petNeedHelpBanner');
    if (needHelpEl) {
      if (isPetAsleep()) {
        needHelpEl.classList.add('hidden');
      } else if (state.pet.hunger < 40) {
        needHelpEl.classList.remove('hidden');
        $('petNeedHelpText').textContent = `🐾 ${state.pet.name}肚子餓了，需要你幫忙！去看看他`;
      } else if (state.pet.happiness < 40) {
        needHelpEl.classList.remove('hidden');
        $('petNeedHelpText').textContent = `🐾 ${state.pet.name}想找點事做，去陪陪他`;
      } else {
        needHelpEl.classList.add('hidden');
      }
    }

    // Daily Quests Cards — v6.6：年齡模式先把主線切成核心／加分，畫面只顯示核心
    // v6.12：情境進行中時，只顯示情境的任務（不受年齡核心限制）
    const scActive = getActiveScenario();
    // v6.34 兒童 P1-9：「看全部任務」就要真的全部 — 年齡核心只影響 Now 模式選哪一步與小點點，
    // 不能讓孩子點了「看全部」還看不到被收起來的任務（以前非核心被丟到下面「今天先不用」）
    const { core: coreQuests, extra: extraQuests } = scActive
      ? { core: state.quests.filter((q) => scActive.taskIds.includes(q.id)), extra: [] }
      : nowNextMode ? splitCoreExtra(state.quests) : { core: state.quests, extra: [] };
    const filtered = coreQuests.filter((q) => activeRoutineFilter === 'all' || q.routine === activeRoutineFilter);
    const filteredExtra = extraQuests.filter((q) => activeRoutineFilter === 'all' || q.routine === activeRoutineFilter);
    const bonusCountEl = $('bonusCountLabel');
    if (bonusCountEl) bonusCountEl.textContent = `（${state.bonusQuests.length} 個）`; // v6.48 任務頁 P2-10：收合時也看得出裡面有幾個
    const listEl = $('questListContainer');
    // v5.3 P0-2 Now/Next：一次只看一步，現在＋下一步，其餘收成小點點
    // v6.48 任務頁 P2-7：Now 永遠是全天接下來該做的事 — 時段篩選只影響「看全部」清單，不無聲換掉 Now 卡
    const nowPool = nowNextMode ? coreQuests : filtered;
    const todos = nowPool.filter((q) => q.status !== 'done');
    const dones = nowPool.filter((q) => q.status === 'done');
    if (nowNextMode && coreQuests.length > 0) {
      // v6.0.1：Now 要選「現在這個時段該做的」，不是清單第一個 — 先找時間 >= 現在的第一個未完成任務，全部都過期了才拿最早的那個
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      const sortedTodos = [...todos].sort((a, b) => (timeToMinutes(a.time) ?? 9999) - (timeToMinutes(b.time) ?? 9999));
      const upcomingIdx = sortedTodos.findIndex((q) => (timeToMinutes(q.time) ?? 9999) >= nowMin);
      const nowQ = upcomingIdx >= 0 ? sortedTodos[upcomingIdx] : (sortedTodos[0] || null);
      const nextQ = upcomingIdx >= 0 ? (sortedTodos[upcomingIdx + 1] || null) : (sortedTodos[1] || null);
      // v6.36 補做：表定時間過了還沒做的任務（看全部任務，不受時段篩選／情境限制），最早的一個浮出來；
      // Now 卡本身就是補做任務時不重複顯示。做完這個，下一個補做會自己浮出來。
      // v6.78 軟收起：過了收起時間（預設 12:00）／晚間降溫後，小條不再浮出催促；
      // 任務安靜留在「看全部」，想做仍可做、星幣全額。不預告倒數。
      const makeupQ = makeupStripVisible() ? getCurrentMakeupTask(nowMin, nowQ ? nowQ.id : null) : null;
      // v6.44 UI 遮擋 P1-任務1：補做卡改兩列 — 單列時 360px 標題被擠到只剩約 37px（約 2 個字），
      // 孩子讀不出要補做什麼；第一列圖示＋完整標題（可換行）＋星幣＋朗讀，第二列兩顆大按鈕各佔一半。
      // v6.74 P1-3：補做降為溫柔小條（不跟 Now 卡搶焦點），但圖示／朗讀／兩顆鈕都還在、
      // 一次一個、星幣一樣有、不羞辱 — 降噪不是藏起來。
      const makeupHtml = makeupQ ? `
          <div class="border border-teal-200/70 bg-teal-50/50 rounded-3xl p-3 space-y-2.5 opacity-95">
            <div class="flex items-center gap-2.5">
              <span class="text-5xl shrink-0 w-16 h-16 rounded-3xl bg-white/70 flex items-center justify-center">${escapeHtml(makeupQ.icon || '⭐')}</span>
              <div class="flex-1 min-w-0">
                <div class="text-xs font-black text-teal-700">🌿 補做也可以喔・星幣一樣有</div>
                <div class="text-xl font-black text-slate-800 break-words">${escapeHtml(makeupQ.title)}</div>
              </div>
              <span class="text-base font-black text-amber-700 shrink-0">${questCoinLabel(makeupQ)}</span>
              <button type="button" data-action="speak-makeup" data-id="${escapeHtml(makeupQ.id)}" aria-label="唸給我聽" class="bg-sky-100 hover:bg-sky-200 text-sky-800 text-2xl font-black w-14 h-14 shrink-0 rounded-full flex items-center justify-center">🔊</button>
            </div>
            <div class="flex gap-2.5">
              <button type="button" data-action="focus-daily" data-id="${escapeHtml(makeupQ.id)}" class="flex-1 bg-teal-600/90 hover:bg-teal-700 text-white text-lg font-black px-4 min-h-[56px] rounded-full">▶ 補做</button>
              <button type="button" data-action="quick-daily-arm" data-id="${escapeHtml(makeupQ.id)}" class="flex-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-lg font-black px-3.5 min-h-[56px] rounded-full">✓ 完成</button>
            </div>
          </div>` : '';
      // v6.16：Now/Next 卡片也跟著時段上色
      const nowMeta = nowQ ? (Items.ROUTINE_META[nowQ.routine] || Items.ROUTINE_META.morning) : null;
      const nextMeta = nextQ ? (Items.ROUTINE_META[nextQ.routine] || Items.ROUTINE_META.morning) : null;
      // v6.19 專家 review P2-2：卡片上半部不要空空的 — 星寵坐在任務圖示旁邊陪孩子做
      const nowSpec = getCurrentPetSpec();
      const nowStage = Pets.getEvolutionStage(state.pet.level);
      const nowPetImg = Pets.getStageImg(nowSpec, nowStage);
      // v6.35：Shi 說任務示意圖都還沒看到 — 示範以前只藏在專注畫面，孩子還沒按開始做就看不到。
      // Now 卡直接放小示範圖（取代原本靜態陪做圖，卡片高度幾乎不變，360px 手機開始鈕不被擠走）；
      // 自加任務沒有對照就維持原本陪做圖；載入失敗／減少動態偏好退回任務 emoji＋標籤。
      const nowDemoActionId = nowQ && Items.TASK_DEMO_ACTIONS ? Items.TASK_DEMO_ACTIONS[nowQ.id] : null;
      // v6.45：B−90 後 Now 卡只顯示睡前任務示範（非睡前補做改到專注畫面看），示範套暖暗濾鏡、照常一直循環
      const demoPolicy = getStimulationPolicy();
      const nowDemoAllowed = !demoPolicy.demoBedtimeOnly || (nowQ && nowQ.routine === 'bedtime');
      const nowDemoAction = nowDemoAllowed && nowDemoActionId && Items.GIF_DEMO_ACTIONS ? Items.GIF_DEMO_ACTIONS.find((a) => a.id === nowDemoActionId) : null;
      const demoFilter = demoPolicy.demoWarmFilter ? ' style="filter:sepia(0.35) saturate(0.75) brightness(0.92)"' : '';
      const nowDemoHtml = nowQ && nowDemoAction ? `
              <div class="flex flex-col items-center gap-1.5 w-[62%] shrink-0">
                ${prefersReducedMotion()
                  ? `<span class="now-demo-emoji w-full aspect-square max-h-[240px] rounded-3xl bg-amber-50 flex items-center justify-center text-[120px] leading-none" aria-hidden="true">${escapeHtml(nowQ.icon || '⭐')}</span>`
                  : `<img src="assets/pets/gifs/${nowSpec.id}/${nowDemoAction.id}.gif" alt="${escapeHtml(state.pet.name)}示範${escapeHtml(nowDemoAction.name)}"${demoFilter} class="now-demo-gif w-full aspect-square max-h-[240px] rounded-3xl object-cover bg-amber-50 border-4 border-white shadow" /><span class="now-demo-emoji hidden w-full aspect-square max-h-[240px] rounded-3xl bg-amber-50 items-center justify-center text-[120px] leading-none" aria-hidden="true">${escapeHtml(nowQ.icon || '⭐')}</span>`}
                <span class="now-demo-label max-w-full truncate text-sm font-black text-teal-700 bg-teal-50 px-3 py-1 rounded-full text-center leading-tight">🐾 ${escapeHtml(state.pet.name)}示範：${escapeHtml(nowDemoAction.name)}</span>
              </div>`
        : `<img src="${nowPetImg}" alt="星寵陪你做" class="w-[62%] aspect-square max-h-[240px] rounded-3xl object-cover border-4 border-white shadow shrink-0" />`;
      // v6.74 P1-3：切換鈕不再是頂部整排純文字（不會看字的孩子看不懂、還搶首屏）—
      // 降為 Now 卡下方的小圖示藥丸 📋，觸控仍 ≥48px，想看全部的大人／大孩子找得到。
      const toggleBtn = `<div class="flex justify-center sm:col-span-2"><button type="button" data-action="toggle-now-next" aria-label="看全部任務" class="bg-white/80 hover:bg-white border border-teal-200 text-teal-800 text-sm font-black px-4 min-h-[48px] rounded-full shadow-xs">📋 看全部</button></div>`;
      if (!nowQ) {
        listEl.innerHTML = `<div class="text-center py-8 bg-emerald-50 rounded-3xl border border-emerald-200 text-sm font-bold text-emerald-800">🎉 這個時段的任務都做完啦！好厲害！</div>` + toggleBtn;
      } else {
        const dots = coreQuests.map((q) => `<span class="w-3.5 h-3.5 rounded-full inline-block ${q.status === 'done' ? 'bg-emerald-400' : 'bg-slate-300'}"></span>`).join('');
        listEl.innerHTML = `
          <div class="bg-gradient-to-br ${nowMeta.nowClass} border-2 rounded-3xl p-5 shadow-md text-center space-y-3">
            <div class="text-sm font-black text-teal-700 tracking-wide">👉 現在只要做這一步就好</div>
            <div class="flex items-stretch justify-center gap-3 w-full">
              ${nowDemoHtml}
              <div class="flex-1 min-w-0 rounded-3xl bg-white/60 flex items-center justify-center text-[96px] leading-none" aria-hidden="true">${escapeHtml(nowQ.icon || '⭐')}</div>
            </div>
            <h3 class="text-4xl font-black text-slate-800 leading-tight">${escapeHtml(nowQ.title)}</h3>
            <p class="text-base font-bold text-slate-500">${escapeHtml(nowQ.tip || '')}</p>
            <div class="flex items-center justify-center gap-2.5 text-base font-black">
              <span class="text-amber-700 bg-amber-50 px-4 py-2 rounded-full text-xl">${questCoinLabel(nowQ)}</span>
              ${makeupBadgeHtml(nowQ)}
            </div>
            <div class="flex w-full gap-2.5 pt-1">
              <button type="button" data-action="speak-now" data-id="${escapeHtml(nowQ.id)}" class="now-action-btn flex-1 bg-sky-100 hover:bg-sky-200 text-sky-800 font-black px-1 py-3 min-h-[80px] rounded-full"><span class="now-action-label fill-5">🔊 再聽一次</span></button>
              <button type="button" data-action="focus-daily" data-id="${escapeHtml(nowQ.id)}" class="now-action-btn flex-[1.3] bg-teal-600 hover:bg-teal-700 text-white font-black px-1 py-3 min-h-[80px] rounded-full shadow"><span class="now-action-label fill-4">▶ 開始做</span></button>
            </div>
            <div class="flex w-full gap-2.5 pt-1">
              <button type="button" data-action="quick-daily-arm" data-id="${escapeHtml(nowQ.id)}" class="now-action-btn flex-1 bg-white hover:bg-emerald-50 text-emerald-700 border-2 border-emerald-300 font-black px-1 py-3 min-h-[80px] rounded-full shadow-sm"><span class="now-action-label fill-6">✅ 我完成了！</span></button>
              <button type="button" data-action="open-help" data-kind="daily" data-id="${escapeHtml(nowQ.id)}" class="now-action-btn flex-1 bg-sky-100 hover:bg-sky-200 text-sky-800 font-black px-1 py-3 min-h-[80px] rounded-full"><span class="now-action-label fill-5">🧸 我卡住了</span></button>
            </div>
            <div class="flex items-center justify-center gap-1.5 pt-1" role="img" aria-label="今天的任務進度">${dots}</div>
          </div>
          ${nextQ ? `
          <div class="border ${nextMeta.cardClass} rounded-3xl px-3 py-2 flex items-center gap-2.5 opacity-70">
            <span class="text-4xl w-12 h-12 rounded-2xl bg-white/70 flex items-center justify-center shrink-0">${escapeHtml(nextQ.icon || '⭐')}</span>
            <div class="flex-1 min-w-0">
              <div class="text-xs font-black text-slate-400">下一步</div>
              <div class="text-base font-black text-slate-600 truncate">${escapeHtml(nextQ.title)}</div>
            </div>
          </div>` : ''}
          ${makeupHtml}
          ${toggleBtn}
        `;
        const nowDemoGif = listEl.querySelector('.now-demo-gif');
        if (nowDemoGif) {
          // v6.37 Shi 決定：Now 卡示範也一直循環播、不要停；只有載入失敗才退回任務 emoji
          nowDemoGif.onerror = () => {
            nowDemoGif.classList.add('hidden');
            const fallback = listEl.querySelector('.now-demo-emoji');
            if (fallback) { fallback.classList.remove('hidden'); fallback.classList.add('flex'); }
          };
        }
      }
      // Now/Next 模式下不顯示完整清單，直接回傳（加分任務仍在下方顯示）
      // 繼續往下渲染加分任務，跳過原本的完整清單渲染
      const bonusEl2 = $('bonusQuestListContainer');
      if (bonusEl2) {
        // 讓下方加分任務照常渲染（共用下方程式碼會重複，先在這裡簡單處理後 return 會跳過加分任務，所以改為不 return，改用旗標）
      }
      // 為了不重複渲染，設定一個旗標讓後面的完整清單跳過
      listEl.dataset.nowNextRendered = '1';
    } else {
      listEl.dataset.nowNextRendered = '';
    }
    if (listEl.dataset.nowNextRendered === '1') {
      // Now/Next 已渲染，跳過完整清單，但仍要渲染加分任務（在函式尾端）
      // 直接跳到加分任務渲染
      const _bonusEl = $('bonusQuestListContainer');
      _bonusEl.innerHTML = state.bonusQuests.map((b) => {
        const isDoneB = b.status === 'done';
        return `
        <div class="bg-gradient-to-br from-amber-50/70 to-white border ${isDoneB ? 'border-emerald-200 opacity-60' : 'border-amber-200/80'} rounded-3xl p-4 shadow-xs flex flex-col justify-between gap-3">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 rounded-2xl bg-amber-100 flex items-center justify-center text-2xl shrink-0">${escapeHtml(b.icon)}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 mb-0.5"><span class="text-xs font-black bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full">🌟 加分任務</span></div>
              <h4 class="text-sm sm:text-base font-black ${isDoneB ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(b.title)}</h4>
              <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(b.tip || '')}</p>
            </div>
          </div>
          <div class="flex items-center justify-between pt-2 border-t border-amber-100">
            <span class="text-xs font-black text-amber-700 bg-white px-2.5 py-0.5 rounded-full border border-amber-200">⭐ +${b.coins} 星幣</span>
            ${isDoneB ? `<div class="flex items-center gap-1.5"><span class="text-xs font-black text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full">🌟 已加分</span>${canUndoTask(b) ? `<button type="button" data-action="undo-complete" data-kind="bonus" data-id="${escapeHtml(b.id)}" class="text-xs font-black text-slate-500 bg-white border border-slate-200 px-3.5 py-2.5 min-h-[48px] rounded-full">↩ 按錯了，改回來</button>` : ''}</div>` : `<div class="flex items-center gap-2.5"><button type="button" data-action="focus-bonus" data-id="${escapeHtml(b.id)}" class="bg-amber-500 hover:bg-amber-600 text-white text-sm font-black px-4 min-h-[56px] rounded-full">▶ 開始做</button><button type="button" data-action="quick-bonus-arm" data-id="${escapeHtml(b.id)}" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-sm font-black px-3.5 min-h-[48px] rounded-full">✓ 完成</button></div>`}
          </div>
        </div>`;
      }).join('') + extraQuestCards(filteredExtra);
      return;
    }
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="flex justify-center sm:col-span-2"><button type="button" data-action="toggle-now-next" aria-label="回到一次只看一步" class="bg-teal-600 hover:bg-teal-700 text-white text-base font-black px-5 min-h-[52px] rounded-full shadow">👀 一步就好</button></div><div class="sm:col-span-2 text-center py-8 bg-white rounded-3xl border border-dashed border-slate-200 text-sm text-slate-500 font-bold">這個時段還沒有任務，可以點右上角自己加一個喔！</div>`;
    } else {
      listEl.innerHTML = `<div class="flex justify-center sm:col-span-2"><button type="button" data-action="toggle-now-next" aria-label="回到一次只看一步" class="bg-teal-600 hover:bg-teal-700 text-white text-base font-black px-5 min-h-[52px] rounded-full shadow">👀 一步就好</button></div>` + filtered.map((q) => {
        const meta = Items.ROUTINE_META[q.routine] || Items.ROUTINE_META.morning;
        const isDone = q.status === 'done';
        const isPending = q.status === 'pending';
        return `
          <div class="border ${isDone ? 'border-emerald-200 bg-emerald-50/40 opacity-60' : meta.cardClass} rounded-3xl p-4 shadow-xs flex flex-col justify-between gap-3 transition">
            <div class="flex items-start gap-3">
              <div class="w-12 h-12 rounded-2xl ${isDone ? 'bg-emerald-100' : meta.iconClass} flex items-center justify-center text-2xl shrink-0">${escapeHtml(q.icon)}</div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap mb-1">
                  <span class="text-xs font-bold px-2 py-0.5 rounded-full ${meta.badgeClass}">${q.time ? `${escapeHtml(q.time)} ` : ''}${isMakeupTask(q) ? (makeupQuietNow() ? '🌿 想做也可以' : '🌿 補做也可以喔') : (meta.label.split(' ')[1] || '')}</span>
                  ${q.withMom ? `<span class="text-xs font-bold px-2 py-0.5 rounded-full bg-pink-100 text-pink-700">🤝 ${escapeHtml(state.profile.helperName || '媽媽')}陪做</span>` : ''}
                </div>
                <h4 class="text-base font-black ${isDone ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(q.title)}</h4>
                <p class="text-xs text-slate-500 mt-0.5 line-clamp-2">${escapeHtml(q.tip || '')}${q.rescheduled ? '（時間往後挪了，慢慢來）' : ''}</p>
              </div>
            </div>
            <div class="flex items-center justify-between pt-2 border-t border-slate-100">
              <div class="flex items-center gap-2 text-xs font-bold">
                <span class="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">${questCoinLabel(q)}</span>
                <span class="text-slate-500">🌿 陪伴 ${q.minutes} 分鐘</span>
              </div>
              ${isDone
                ? `<div class="flex items-center gap-1.5"><span class="text-xs font-black text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full">✅ 已完成</span>${canUndoTask(q) ? `<button type="button" data-action="undo-complete" data-kind="daily" data-id="${escapeHtml(q.id)}" class="text-xs font-black text-slate-500 bg-white border border-slate-200 px-3.5 py-2.5 min-h-[48px] rounded-full">↩ 按錯了，改回來</button>` : ''}</div>`
                : isPending
                  ? `<span class="text-xs font-black text-amber-700 bg-amber-100 px-3 py-1.5 rounded-full">⏳ 等家長蓋章</span>`
                  : `<div class="flex items-center gap-2.5">
                      ${isMakeupTask(q) && makeupQuietNow() ? `<button type="button" data-action="speak-makeup-quiet" data-id="${escapeHtml(q.id)}" aria-label="唸給我聽" class="bg-sky-100 hover:bg-sky-200 text-sky-800 text-xl font-black w-12 h-12 shrink-0 rounded-full flex items-center justify-center">🔊</button>` : ''}
                      <button type="button" data-action="focus-daily" data-id="${escapeHtml(q.id)}" class="bg-teal-600 hover:bg-teal-700 text-white text-sm font-black px-4 min-h-[56px] rounded-full shadow-xs transition active:scale-95">▶ 開始做</button>
                      <button type="button" data-action="quick-daily-arm" data-id="${escapeHtml(q.id)}" title="直接完成" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-sm font-black px-3.5 min-h-[48px] rounded-full transition active:scale-95">✓ 完成</button>
                    </div>`
              }
            </div>
          </div>
        `;
      }).join('');
    }

    // Bonus Quests Cards
    const bonusEl = $('bonusQuestListContainer');
    bonusEl.innerHTML = state.bonusQuests.map((b) => {
      const isDone = b.status === 'done';
      const isPending = b.status === 'pending';
      return `
        <div class="bg-gradient-to-br from-amber-50/70 to-white border ${isDone ? 'border-emerald-200 opacity-60' : 'border-amber-200/80'} rounded-3xl p-4 shadow-xs flex flex-col justify-between gap-3">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 rounded-2xl bg-amber-100 flex items-center justify-center text-2xl shrink-0">${escapeHtml(b.icon)}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 mb-0.5">
                <span class="text-xs font-black bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full">🌟 加分任務</span>
                ${b.withMom ? `<span class="text-xs font-bold bg-pink-100 text-pink-700 px-2 py-0.5 rounded-full">🤝 親子加分</span>` : ''}
              </div>
              <h4 class="text-sm sm:text-base font-black ${isDone ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(b.title)}</h4>
              <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(b.tip || '')}</p>
            </div>
          </div>
          <div class="flex items-center justify-between pt-2 border-t border-amber-100">
            <span class="text-xs font-black text-amber-700 bg-white px-2.5 py-0.5 rounded-full border border-amber-200">⭐ +${b.coins} 星幣</span>
            ${isDone
              ? `<div class="flex items-center gap-1.5"><span class="text-xs font-black text-emerald-600 bg-emerald-100 px-3 py-1.5 rounded-full">🌟 已加分</span>${canUndoTask(b) ? `<button type="button" data-action="undo-complete" data-kind="bonus" data-id="${escapeHtml(b.id)}" class="text-xs font-black text-slate-500 bg-white border border-slate-200 px-3.5 py-2.5 min-h-[48px] rounded-full">↩ 按錯了，改回來</button>` : ''}</div>`
              : isPending
                ? `<span class="text-xs font-black text-amber-700 bg-amber-100 px-3 py-1.5 rounded-full">⏳ 等家長蓋章</span>`
                : `<div class="flex items-center gap-2.5">
                    <button type="button" data-action="focus-bonus" data-id="${escapeHtml(b.id)}" class="bg-amber-500 hover:bg-amber-600 text-white text-sm font-black px-4 min-h-[56px] rounded-full transition active:scale-95">▶ 開始做</button>
                    <button type="button" data-action="quick-bonus-arm" data-id="${escapeHtml(b.id)}" class="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-sm font-black px-3.5 min-h-[48px] rounded-full transition active:scale-95">✓ 完成</button>
                  </div>`
            }
          </div>
        </div>
      `;
    }).join('') + extraQuestCards(filteredExtra);
  }

  // v6.25：場景橫捲提示＋左右箭頭（滑過一次就不提示，用 localStorage 記，不動 schema）
  function updateSceneScrollHint() {
    const hint = $('sceneScrollHint');
    const row = $('scenePickerRow');
    if (hint) {
      const seen = localStorage.getItem('fp_scene_scroll_hint_seen') === '1';
      const canScroll = !!row && row.scrollWidth > row.clientWidth + 8;
      hint.classList.toggle('hidden', seen || !canScroll);
    }
    const prev = $('btnScenePrev');
    const next = $('btnSceneNext');
    if (row && prev && next) {
      prev.classList.toggle('opacity-40', row.scrollLeft <= 4);
      next.classList.toggle('opacity-40', row.scrollLeft + row.clientWidth >= row.scrollWidth - 4);
    }
  }

  function renderPetPane() {
    const spec = getCurrentPetSpec();
    const stage = Pets.getEvolutionStage(state.pet.level);
    const xpNeed = Pets.getXpNeeded(state.pet.level);
    const equipped = state.pet.equipped || { hat: null, eyewear: null, outfit: null, toy: null };

    $('petDisplayName').textContent = state.pet.name;
    const elemBadge = $('petElementBadge');
    elemBadge.textContent = spec.element;
    elemBadge.className = `text-xs font-bold px-2.5 py-0.5 rounded-full ${spec.elementClass}`;
    $('petEvoBadge').textContent = `階段 ${stage}・${spec.evolutions[stage - 1]}`;
    $('petLevelBadge').textContent = `Lv.${state.pet.level}`;

    const petImg = $('petMainImg');
    // v6.2 進化外觀：換階段就換圖；v6.35 主圖改走 updatePetMainImage（睡覺閉眼 GIF／動作 GIF／階段圖）
    updatePetMainImage();
    petImg.classList.remove('evo-stage-2', 'evo-stage-3');
    if (stage === 2) petImg.classList.add('evo-stage-2');
    if (stage >= 3) petImg.classList.add('evo-stage-3');
    // v6.2 進化體型＋動作：階段越高寵物越大隻、跳得越高越快（動作播放中不打斷）
    const petWrapper = $('petAvatarWrapper');
    if (petWrapper && !petActionPlaying) {
      petWrapper.classList.remove('animate-pet-idle', 'animate-pet-idle-2', 'animate-pet-idle-3', 'animate-pet-idle-tired', 'pet-scale-2', 'pet-scale-3');
      // v6.26：睡著了不跳 — 閒置跳躍不加回去（.pet-sleeping 的 CSS 也會把浮動動畫停住）
      // v6.30：累了跳得慢（getPetIdleClass 會挑累了專用的慢跳躍）
      if (!isPetAsleep()) {
        petWrapper.classList.add(getPetIdleClass());
      }
      if (stage === 2) petWrapper.classList.add('pet-scale-2');
      if (stage >= 3) petWrapper.classList.add('pet-scale-3');
    }

    // v5.9 時間場景：場景跟著時間走，固定不能亂切
    ensureTimeScene();
    if (furnitureVisit && !isHomeScene()) cancelFurnitureVisit(); // v6.51 H2：離開小屋，家具互動收尾（出門玩不帶家具）
    const timeScene = getTimeScene();
    const scene = getSceneById(state.pet.sceneId);
    const stageCard = $('petStageCard');
    if (stageCard) {
      // v6.20：場景做大一點 — 卡片加高
      stageCard.className = `bg-gradient-to-b ${scene.gradient} border ${scene.border} rounded-3xl p-5 shadow-xs relative overflow-hidden min-h-[400px] sm:min-h-[460px]`;
      // v6.33：場景圖搬進舞台窗戶裡的圖層（sceneWorldLayer，可以拖著看），卡片只留場景漸層當底色
      stageCard.style.backgroundImage = '';
    }
    const moveArea = $('petMoveArea');
    if (moveArea) moveArea.classList.toggle('house-wide', isHomeScene()); // v6.69：小屋畫布 170% 寬、左右滑著看；出門場景照舊 116%
    const sceneLayer = $('sceneWorldLayer');
    if (sceneLayer) {
      sceneLayer.style.backgroundImage = scene.img ? `url(${scene.img})` : '';
      // v6.66：背景圖載入驗證 — 圖失敗時不要只剩空白米色（Shi 手機小屋背景全空）：
      // 先用 Image() 探測，失敗自動 cache-bust 重試一次，再失敗就顯示場景 emoji 裝飾當 fallback。
      if (scene.img && sceneLayer.dataset.bgFor !== scene.img) {
        sceneLayer.dataset.bgFor = scene.img;
        const probe = new Image();
        probe.onerror = () => {
          if (sceneLayer.dataset.bgFor !== scene.img) return;
          const retry = new Image();
          retry.onload = () => { if (sceneLayer.dataset.bgFor === scene.img) sceneLayer.style.backgroundImage = `url(${scene.img}?retry=${Date.now()})`; };
          retry.onerror = () => {
            if (sceneLayer.dataset.bgFor !== scene.img) return;
            sceneLayer.style.backgroundImage = '';
            const dl = $('sceneDecorLayer');
            if (dl) dl.innerHTML = (scene.decor || ['🏠', '🌙', '⭐']).map((d, i) => `<span class="${['absolute bottom-2 left-3 text-4xl opacity-70', 'absolute bottom-2 right-4 text-4xl opacity-70', 'absolute top-20 left-2 text-4xl opacity-70'][i % 3]}">${d}</span>`).join('');
          };
          retry.src = `${scene.img}?retry=${Date.now()}`;
        };
        probe.src = scene.img;
      }
      // v6.58：逐場景焦點讓地標入鏡；睡覺時段場景圖壓成夜裡（星空／晚間場景不再白天粉彩）
      const focal = SCENE_FOCAL[scene.id] || [50, 62];
      sceneLayer.style.backgroundPosition = `${focal[0]}% ${focal[1]}%`;
      // v6.76：夜色只靠 overlay 膜，世界圖層不帶 filter
    }
    const decorLayer = $('sceneDecorLayer');
    if (decorLayer) {
      // 有場景圖時圖本身就有花草樹木，不再疊 emoji，避免遮住按鈕
      decorLayer.innerHTML = scene.img ? '' : (scene.decor || []).map((d, i) => {
        const spots = ['absolute bottom-2 left-3 text-2xl opacity-60', 'absolute bottom-2 right-4 text-2xl opacity-60', 'absolute top-20 left-2 text-2xl opacity-60'];
        return `<span class="${spots[i % spots.length]}">${d}</span>`;
      }).join('');
    }
    const sceneNameEl = $('todaySceneName');
    if (sceneNameEl) sceneNameEl.textContent = `${timeScene.period}・${scene.emoji} ${scene.name}`;
    const pickerWrap = $('scenePickerWrap');
    // v6.80：Shi 真機「換場景的被鎖住看不到」— 晚間把選擇列整列藏起來，看起來像壞掉。
    // 不藏了：留一列看得懂的安靜說明（場景休息、明天再去），狀態看得見不是默默消失。
    if (pickerWrap) pickerWrap.classList.remove('hidden');
    const pickerRow = $('scenePickerRow');
    if (pickerRow && !getStimulationPolicy().scenePickerVisible) {
      pickerRow.innerHTML = '<div class="flex items-center gap-2 bg-white/80 rounded-2xl px-3 py-2 text-sm font-black text-slate-600">🌙 場景休息了，明天再一起去別的地方玩</div>';
    } else if (pickerRow) {
      // v6.25：重畫縮圖會把捲動位置歸零 — 先記住，畫完再還回去，不然拉到一半會被彈回開頭
      const savedScrollLeft = pickerRow.scrollLeft;
      // v6.20：25 個場景橫向捲軸＋小縮圖 — 沒解鎖的顯示進度，解鎖了但不是這個時段的上鎖（v6.80 縮圖不灰階，圖要看得見）
      const curWin = timeScene.window;
      // v6.45：B−120 後只提供安靜晚間場景（星空／月球／螢火蟲）；已在熱鬧場景不搶走，當前場景照常顯示
      const QUIET_EVENING_SCENES = ['starry', 'moon', 'firefly', 'home'];
      const quietOnly = getStimulationPolicy().quietScenesOnly;
      const sceneList = (Items.SCENES || []).filter((s) => !quietOnly || s.window !== 'evening' || QUIET_EVENING_SCENES.includes(s.id) || s.id === scene.id);
      pickerRow.innerHTML = sceneList.map((s) => {
        const unlocked = isSceneUnlocked(s);
        const inWindow = s.window === curWin;
        const active = s.id === scene.id;
        const buying = sceneBuyArm.id === s.id;
        const progress = unlocked ? '' : sceneUnlockProgress(s);
        return `
        <button type="button" data-action="select-scene" data-id="${s.id}" class="shrink-0 w-[112px] rounded-2xl border-2 overflow-hidden transition text-left snap-start ${buying ? 'border-amber-500 ring-2 ring-amber-400' : active ? 'border-slate-800 shadow-md' : 'border-white/80 hover:border-white'} ${unlocked ? '' : 'opacity-80'}">
          <img src="${s.img}" alt="${s.name}" class="w-full h-12 object-cover" loading="lazy" />
          <span class="block bg-white/95 px-1.5 pt-1 text-[11px] font-black text-slate-700 leading-tight">${s.emoji} ${s.name}${!unlocked || (!inWindow && s.id !== 'home') ? ' 🔒' : ''}</span>
          <span class="block bg-white/95 px-1.5 pb-1 text-[11px] font-bold ${buying ? 'text-amber-700' : 'text-slate-500'} leading-tight">${buying ? '再點一次就買' : (progress || s.time)}</span>
        </button>`;
      }).join('');
      pickerRow.scrollLeft = savedScrollLeft;
      updateSceneScrollHint();
    }
    renderSceneSlots();
    renderRoomSkin(); // v6.53 H3：房間皮只在小屋（壁紙／地板在場景圖之上、家具後層之下）
    renderFurniture(); // v6.50 H1：家具只在小屋出現（出門玩不帶家具，房間才成立）
    updateArrangeButton(); // v6.50 H1：不在小屋時按鈕變「回小屋佈置房間」，家長暫停時收起
    updatePetPaneClock();
    renderGrowthCard();
    const budgetEl = $('playBudgetText');
    if (budgetEl) budgetEl.textContent = String(playBudgetLeft());

    // Render 4 Simultaneous Wardrobe/Toy Slots
    // v6.4：帽子／眼鏡／衣服的 emoji 放在內層 span，微調（拖曳／大小／角度）只動內層，不影響外層定位
    // v6.39：有圖的新品內層放圖片（尺寸跟原本 emoji 相近，微調的 dx/dy/scale/rot 與抓取墊照常套在內層上）；
    // 圖片 pointer-events-none，拖曳手勢落在內層 span 上，不被圖片原生拖曳搶走
    const slotMap = [
      { key: 'hat', el: $('petSlotHat'), inner: $('petSlotHatInner'), imgCls: 'block w-12 h-12 sm:w-14 sm:h-14 object-contain pointer-events-none' },
      { key: 'eyewear', el: $('petSlotEyewear'), inner: $('petSlotEyewearInner'), imgCls: 'block w-14 h-14 sm:w-16 sm:h-16 object-contain pointer-events-none' },
      { key: 'outfit', el: $('petSlotOutfit'), inner: $('petSlotOutfitInner'), imgCls: 'block w-16 h-16 sm:w-20 sm:h-20 object-contain pointer-events-none' },
      { key: 'toy', el: $('petSlotToy'), inner: $('petSlotToyInner'), imgCls: 'w-9 h-9 object-contain pointer-events-none' }
    ];
    slotMap.forEach(({ key, el, inner, imgCls }) => {
      const itemId = equipped[key];
      const item = itemId ? Items.WARDROBE_ITEMS.find((w) => w.id === itemId) : null;
      const target = inner || el;
      // v6.57：休息中收起帽子／眼鏡／玩具鈕（紙娃娃與舊造型同一條規則），衣服留著；穿戴不動
      const restHidden = isPetResting() && ['hat', 'eyewear', 'toy'].includes(key);
      if (item && !restHidden) {
        // 內容沒變就不重寫 innerHTML：renderPetPane 每次 commit 都跑，重寫會讓圖片重新載入閃一下
        const html = wardrobeIconHtml(item, imgCls);
        if (target.dataset.iconId !== item.id) { target.innerHTML = html; target.dataset.iconId = item.id; }
        el.classList.remove('hidden');
      } else {
        if (target.dataset.iconId) { target.innerHTML = ''; delete target.dataset.iconId; }
        el.classList.add('hidden');
      }
    });
    applyTuneToSlots();
    updateTuneButton();

    // v6.26：睡覺時間統一（v6.43 起 21:45–06:00）— 圖片變暗＋💤 徽章，泡泡鎖定睡覺文字
    const isSleepTime = isPetAsleep();
    // v6.35：睡覺圖本身已閉眼，不再灰階＋壓到 60%（會把閉眼圖弄糊）；只輕輕降到 80%，夜晚感還在、臉看得清
    petImg.classList.remove('grayscale', 'opacity-60');
    petImg.classList.toggle('opacity-80', isSleepTime);
    const pdStageEl = $('paperdollStage');
    if (pdStageEl) pdStageEl.classList.toggle('opacity-80', isSleepTime); // v6.56：紙娃娃睡覺同樣輕輕變暗
    const petWrapperEl = $('petAvatarWrapper');
    if (petWrapperEl) {
      petWrapperEl.classList.toggle('pet-sleeping', isSleepTime);
      petWrapperEl.classList.toggle('pet-napping', isNapping()); // v6.43：小睡呼吸起伏（CSS）
    }
    const sleepBadge = $('petSleepBadge');
    if (sleepBadge) sleepBadge.classList.toggle('hidden', !(isSleepTime || isNapping()));
    // v6.57 睡覺呈現：舞台夜色膜（入睡藍夜色＋月亮、小睡淺淺一層）＋小被子，
    // 場景圖再亮也看得出是夜裡；被子只在休息中出現，醒來收走
    const nightOverlay = $('petNightOverlay');
    if (nightOverlay) {
      nightOverlay.classList.toggle('hidden', !(isSleepTime || isNapping()));
      nightOverlay.classList.toggle('pd-nap-dim', !isSleepTime && isNapping());
    }
    const blanket = $('petSleepBlanket');
    if (blanket) blanket.classList.toggle('hidden', !(isSleepTime || isNapping()));
    // v6.57 夜間互動按鈕：睡著不再叫孩子摸頭玩玩具 — 換成輕輕說晚安，玩具鈕收起；
    // 小睡是輕輕陪著＋叫醒牠（叫醒在休息鈕）。生氣幫忙鈕照留（冷靜工具永遠可用）
    const patIcon = $('btnPetPatIcon'), patText = $('btnPetPatText');
    if (patIcon && patText) {
      patIcon.textContent = isSleepTime ? '🌙' : isNapping() ? '🤫' : '💖';
      patText.textContent = isSleepTime ? '輕輕說晚安' : isNapping() ? '輕輕陪著牠' : '摸摸頭';
    }
    const playToyBtn = $('btnPlayToy');
    if (playToyBtn) playToyBtn.classList.toggle('hidden', isSleepTime || isNapping());
    const budgetLine = $('playBudgetLine');
    if (budgetLine) budgetLine.classList.toggle('hidden', isSleepTime);
    const tuneBtn = $('btnTuneAccessories');
    if (tuneBtn) tuneBtn.classList.toggle('hidden', isSleepTime);
    const tuneLine = $('tuneLeftLine');
    if (tuneLine) tuneLine.classList.toggle('hidden', isSleepTime);
    const arrangeBtn = $('btnArrangeRoom');
    if (arrangeBtn && isSleepTime) arrangeBtn.classList.add('hidden'); // 白天由 updateArrangeButton 還原顯示
    if (isSleepTime) {
      showSleepBubble();
    } else if (isNapping()) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = napBubbleLine();
    } else {
      showIdleTimeLine(); // v6.25：沒睡著時，對話泡泡平時就說該時段的台詞
    }

    // Update interactive toy button label
    const activeToy = equipped.toy ? Items.WARDROBE_ITEMS.find((w) => w.id === equipped.toy) : null;
    $('btnPlayToyText').textContent = activeToy ? `玩${activeToy.name}` : '跟玩具玩耍';

    // Bars — v6.18 專家 review P1-10：數字改成孩子聽得懂的話（再做幾個任務就進化、吃得飽不飽、開不開心）
    const xpEl = $('petXpText');
    if (stage >= 3) {
      // v6.24 滿級溢出：多餘經驗每滿 100 換 20 星幣，進度條改看溢出進度
      xpEl.textContent = `已經最厲害了！多餘的經驗變成星幣囉（${state.pet.xp}／100）`;
    } else {
      // v6.23：分母改成 7（平均一個任務約 6.7 經驗）；只有下一級就是進化（Lv.3／Lv.5）才說「進化」，不然說「升級」
      const tasksToEvo = Math.max(1, Math.ceil((xpNeed - state.pet.xp) / 7));
      const nextIsEvo = Pets.getEvolutionStage(state.pet.level + 1) > stage;
      // v6.24 追趕加成：正在追趕就講清楚，經驗是雙倍
      xpEl.textContent = (nextIsEvo ? `再做 ${tasksToEvo} 個任務就進化！` : `再做 ${tasksToEvo} 個任務就升級！`) + (isCatchingUp() ? ' 🏃 追趕中！經驗 ×2' : '');
    }
    $('petXpBar').style.width = `${Math.min(100, Math.round(((stage >= 3 ? state.pet.xp / 100 : state.pet.xp / xpNeed)) * 100))}%`;
    $('petHungerText').textContent = state.pet.hunger >= 70 ? '吃得飽飽' : state.pet.hunger >= 40 ? '有點餓' : '肚子餓了';
    $('petHungerBar').style.width = `${state.pet.hunger}%`;
    $('petHappyText').textContent = state.pet.happiness >= 70 ? '超開心' : state.pet.happiness >= 40 ? '還不錯' : '想找點事做';
    $('petHappyBar').style.width = `${state.pet.happiness}%`;
    // v6.30／v6.34 兒童 P1-4：活動力用文字不用百分比（4–9 歲看不懂 100%）；休息按鈕永遠都在，
    // 滿的時候按下去會說明不用休息 — 孩子才學得會這個按鈕存在（以前滿格就藏起來，新孩子根本不知道）
    const energyNow = getPetEnergy();
    $('petEnergyText').textContent = isSleepTime ? '睡覺中，明天精神滿滿' : isNapping() ? '小睡中，活動力慢慢回來…' : energyNow >= 70 ? '精神滿滿' : energyNow >= 30 ? '有點累了' : '好累，想休息';
    $('petEnergyBar').style.width = `${energyNow}%`;
    const restBtn = $('btnPetRest');
    if (restBtn) {
      restBtn.classList.remove('hidden');
      const restText = $('btnPetRestText');
      // v6.57：夜裡不出現「活動力滿滿，不用休息喔！」— 牠正在睡覺
      if (restText) restText.textContent = isSleepTime ? '🌙 牠睡著了，明天見' : isNapping() ? '☀️ 叫醒牠' : energyNow >= 100 ? '活動力滿滿，不用休息喔！' : '讓寵物休息一下';
    }

    // Care Shop — v6.74 P2-2：晚間商店休息就整排收起、只留 🌙 說明（跟衣櫥一致），
    // 不再食物整排看得到、點了才被拒（以前甚至買得到，跟政策不一致）。
    if (!getStimulationPolicy().canShop) {
      $('careShopGrid').innerHTML = '<div class="col-span-full text-center text-sm font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3">🌙 照顧商店休息了，明天早上再一起餵牠。你的星星都還在。</div>';
    } else $('careShopGrid').innerHTML = Items.CARE_ITEMS.map((c) => {
      const armed = shopBuyArm.key === 'care:' + c.id;
      return `
      <button type="button" data-action="buy-care" data-id="${c.id}" class="rounded-2xl p-3 text-center transition active:scale-95 border ${armed ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400' : 'bg-amber-50/60 hover:bg-amber-100/80 border-amber-200/70'}">
        <div class="text-3xl mb-1">${c.emoji}</div>
        <div class="text-xs font-black text-slate-800">${c.name}</div>
        <div class="text-[11px] font-bold text-amber-700 mt-1">${armed ? '再點一次就買！' : `⭐ ${c.cost}`}</div>
      </button>`;
    }).join('');

    // v6.32：買錯了 120 秒內可以退回 — 最近一筆購買的反悔按鈕（照顧商店下面，買完立刻看得到；衣櫥／場景／願望也用同一顆）
    renderShopUndoRow();

    renderWardrobe();
    applyPetScenePosition(); // v6.32：換場景時把那個場景存過的寵物位置還原（沒拖過就是正中間）
    applyScenePan(); // v6.33：換場景時把那個場景拖過的場景位置還原（沒拖過就是置中）
  }


  // v6.49 每週新品頂卡（長尾評估 §三）：商店最上方「這週的新朋友」。
  // 家長暫停、晚間商店休息（v6.45 canShop）、季前季後 → 整卡不出現，不催促、不倒數。
  // 卡片明寫「慢慢存，牠會一直等你」；買／換上走跟衣櫥格子同一條兩段確認＋反悔路。
  function renderWeeklySpotlight() {
    const card = $('weeklySpotlightCard');
    if (!card) return;
    const spot = syncSpotlightRecord();
    const shopOpen = getStimulationPolicy().canShop;
    const isFurn = isFurnitureSpotlight(spot);
    // 家具聚光週：家長暫停家具時頂卡也收起（跟家具分類同一開關）；暫停不累積欠件，過週進分類
    if (!spot || !shopOpen || !weeklyItemsOn() || (isFurn && !furnitureOn())) {
      card.classList.add('hidden');
      card.innerHTML = '';
      return;
    }
    const furnState = isFurn ? ensureFurnitureState() : null;
    const owned = isFurn ? furnState.owned : (state.pet.ownedItems || []);
    const equipped = state.pet.equipped || {};
    const isOwned = owned.includes(spot.id);
    const isEquipped = !isFurn && equipped[spot.slot] === spot.id;
    const isPlaced = isFurn && furnState.placed.some((pl) => pl.id === spot.id);
    const armed = !isOwned && shopBuyArm.key === (isFurn ? 'furniture:' : 'wardrobe:') + spot.id;
    const stateLine = armed ? '再點一次就買！'
      : isPlaced ? (isWallDecor(spot) ? '✅ 掛在牆上（點收起來）' : '✅ 在房間裡（點收起來）')
      : isEquipped ? '✅ 穿戴中（點卸下）'
      : isOwned ? (isFurn ? (isWallDecor(spot) ? '🖼️ 已擁有・點我掛上牆' : '🛋️ 已擁有・點我擺出來') : '👕 點擊換上')
      : `⭐ ${spot.cost} 購買`;
    card.classList.remove('hidden');
    card.innerHTML = `
      <div class="rounded-3xl border-2 ${armed ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400' : 'border-amber-200 bg-gradient-to-r from-amber-50 to-rose-50'} p-3 flex items-center gap-3">
        <button type="button" data-action="${isFurn ? 'furniture-item' : 'wardrobe-item'}" data-id="${spot.id}" class="flex items-center gap-3 flex-1 min-w-0 text-left transition active:scale-95">
          <span class="w-16 h-16 shrink-0 flex items-center justify-center text-4xl leading-none">${wardrobeIconHtml(spot, 'w-16 h-16 object-contain pointer-events-none')}</span>
          <span class="min-w-0">
            <span class="block text-[11px] font-black text-amber-700">🌿 這週的新朋友${isFurn ? '・房間家具（擺在小屋裡）' : ''}</span>
            <span class="block text-sm font-black text-slate-800">${escapeHtml(spot.name)}</span>
            <span class="block text-[11px] font-bold text-slate-500 leading-snug">${escapeHtml(spot.desc || '')}</span>
            <span class="block text-[11px] font-black ${armed ? 'text-amber-700' : (isEquipped || isPlaced) ? 'text-teal-700' : 'text-amber-700'} mt-0.5">${stateLine}・慢慢存，牠會一直等你。${dexShowsNumbers() && hasNextSpotlight() ? '下週還會有新朋友。' : ''}</span>
          </span>
        </button>
        <button type="button" data-action="speak-weekly" data-id="${spot.id}" aria-label="聽聽看這週的新朋友" class="w-11 h-11 shrink-0 rounded-full bg-white border border-amber-200 text-lg transition active:scale-90">🔊</button>
      </div>`;
  }

  function renderWardrobe() {
    renderWeeklySpotlight(); // v6.49：頂卡跟著商店開關走（晚間／家長暫停自動收起），家具分類也看得到
    const owned = state.pet.ownedItems || [];
    const equipped = state.pet.equipped || { hat: null, eyewear: null, outfit: null, toy: null };

    // v6.38：分類改 2×2 格（手機）— 以前橫捲列右邊被切掉（🧸 互動玩具只剩「互動玩」），還沒有捲動提示
    // v6.41：多一個「房間家具」分類 — 手機家具那顆佔一整排（2×2＋1），桌機五個一排，標籤都不被切
    // v6.50 H1 家長暫停：家具分類整個收起（已擺的家具留在小屋當背景，擁有不沒收）
    if (!furnitureOn() && activeWardrobeSlot === 'furniture') activeWardrobeSlot = 'hat';
    $('wardrobeTabs').innerHTML = Items.WARDROBE_CATEGORIES.filter((cat) => furnitureOn() || cat.id !== 'furniture').map((cat) => {
      const active = cat.id === activeWardrobeSlot;
      return `
        <button type="button" data-wardrobe-slot="${cat.id}" class="w-full px-2 py-2.5 min-h-[44px] rounded-full text-xs font-black whitespace-nowrap border transition ${cat.id === 'furniture' ? 'col-span-2 sm:col-span-1' : ''} ${
          active ? 'bg-slate-800 text-white border-slate-800 shadow-xs' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
        }">${cat.label}</button>
      `;
    }).join('');

    if (activeWardrobeSlot === 'furniture') {
      renderFurnitureShop();
      renderPracticeCard();
      return;
    }

    const shopOpen = getStimulationPolicy().canShop;
    // v6.45：B−90 後購買入口收起，只留已擁有的可以換上／卸下（不拿走孩子已有的東西）
    const slotItems = Items.WARDROBE_ITEMS.filter((i) => i.slot === activeWardrobeSlot && (shopOpen || owned.includes(i.id)) && wardrobeItemVisible(i, owned)); // v6.49：未聚光的每週新品先保密、聚光當週只在頂卡
    const restingNote = shopOpen ? '' : '<div class="col-span-full text-center text-sm font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3">🌙 商店休息了，明天再一起看。你的星星都還在，已有的東西照常可以換上。</div>';
    $('wardrobeGrid').innerHTML = restingNote + slotItems.map((item) => {
      const isOwned = owned.includes(item.id);
      const isEquipped = equipped[item.slot] === item.id;
      const armed = !isOwned && shopBuyArm.key === 'wardrobe:' + item.id; // v6.32：兩段確認第一下，琥珀色＋問一句
      return `
        <button type="button" data-action="wardrobe-item" data-id="${item.id}" class="rounded-2xl p-3 border-2 text-center transition active:scale-95 ${
          armed
            ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
            : isEquipped
              ? 'border-teal-500 bg-teal-50/70 shadow-xs'
              : isOwned
                ? 'border-slate-200 bg-white hover:border-teal-300'
                : 'border-dashed border-amber-200 bg-amber-50/30 hover:bg-amber-50'
        }">
          <div class="h-14 mb-1 flex items-center justify-center text-3xl leading-none">${wardrobeIconHtml(item, 'w-14 h-14 object-contain pointer-events-none')}</div>
          <div class="text-xs font-black text-slate-800">${item.name}</div>
          <div class="mt-1.5 text-[11px] font-black ${
            armed ? 'text-amber-700' : isEquipped ? 'text-teal-700' : isOwned ? 'text-slate-600' : 'text-amber-700'
          }">
            ${armed ? '再點一次就買！' : isEquipped ? '✅ 穿戴中（點卸下）' : isOwned ? '👕 點擊換上' : `⭐ ${item.cost} 購買`}
          </div>
        </button>
      `;
    }).join('');

    // v6.29 情緒小練習卡片（小屋頁：今天的小練習）
    renderPracticeCard();
  }

  // ==================== v6.41 房間家具／v6.50 H1 佈置安全感包 ====================
  // Shi 2026-12-12 21:00：房間先擴大（v6.40），家具用星幣買、手指拖著擺位置。
  // 擁有／擺放位置在 state.pet.furniture（跟著家庭資料同步，換手機同一個房間）；
  // 佈置模式本身只放記憶體。
  // v6.50 H1（小屋評估 Part A，Shi 23:33 批准）：家具只在溫暖小屋出現（出門玩不帶家具，
  // 海邊不再出現小床）；白天隨時可以回家（溫暖小屋永遠可選、佈置鈕直接帶回家），
  // 回家只停留當下時段、下一時段自動出門。自動擺放避讓、佈置快照還原、
  // front 層依 y 排序＋寵物前後分組、翻轉＋大小兩檔、家長暫停開關。
  const FURNITURE_MAX_PLACED = 8; // 地上最多擺 8 件家具，太多會擠、孩子也找不到寵物（Shi 定案維持 8）
  const WALL_MAX_PLACED = 3; // v6.53 H3：牆上獨立掛 3 件牆飾，不計入家具 8 件（地上擺 8、牆上掛 3）
  // v6.73 QA gestures P2-4：牆飾中心最低 y（渲染與拖曳夾取共用）— 手機標題／場景列
  // 半透明浮層壓在舞台上緣，牆飾貼到最頂會被浮層蓋住抓不到；中心保底 10% 且至少
  // 離舞台頂 64px（渲染 top 用 max(%,64px)），抓取墊中心永遠在浮層下方。
  const WALL_DECOR_MIN_Y_PCT = 10;
  // v6.68：家具視覺再縮（Shi 真機：v6.67 還是太小、家具放不下）— 舞台近全屏（390×694）
  // ＋家具在 v6.67 的 ×0.78 上再 ×0.72（總 ×0.5616）：床 104→58px（佔舞台寬 15%，
  // v6.66 前是 32%）、書桌 49、椅子 36、書架／衣櫃 45、地毯 74、掛畫 36、彩旗 54。
  // 視覺尺寸不再有 48 下限撐大（小家具就是小）；抓取墊另外保底 48×48px
  // （furnitureHitSize，渲染時按鈕用墊子大小、圖示用視覺大小置中），手指照樣抓得住。
  // 「大一點」×1.25 照舊（床 73px）。自動擺放避讓仍用舊尺寸算間距，留白只會更多。
  const FURNITURE_STAGE_SCALE = 0.5616;
  function furniturePieceSize(item, big) {
    const s = FURNITURE_STAGE_SCALE * (big ? 1.25 : 1);
    return {
      w: Math.round(((item && (item.w || item.size)) || 64) * s),
      h: Math.round(((item && (item.h || item.size)) || 64) * s)
    };
  }
  function furnitureHitSize(item, big) {
    const v = furniturePieceSize(item, big);
    return { w: Math.max(v.w, 48), h: Math.max(v.h, 48) };
  }
  function isWallDecor(item) { return !!(item && item.wall); }
  function placedCounts(furn) {
    const f = furn || ensureFurnitureState();
    let floor = 0, wall = 0;
    f.placed.forEach((pl) => { if (isWallDecor(furnitureItem(pl.id))) wall++; else floor++; });
    return { floor, wall };
  }
  function ensureFurnitureState() {
    if (!state.pet.furniture || typeof state.pet.furniture !== 'object') state.pet.furniture = {};
    const furn = state.pet.furniture;
    if (!Array.isArray(furn.owned)) furn.owned = [];
    if (!Array.isArray(furn.placed)) furn.placed = [];
    // 只留目錄裡真的有的家具、位置夾在合理範圍（舊存檔／手改存檔也不會畫出怪東西）
    const known = new Set((Items.FURNITURE_ITEMS || []).map((f) => f.id));
    furn.owned = furn.owned.filter((id) => known.has(id));
    // 上限分計：地上家具 8 件＋牆飾 3 件（既有 back 層家具地毯／時鐘／窗簾照舊計入家具 8，不追溯改規則）
    let keptFloor = 0, keptWall = 0;
    furn.placed = furn.placed
      .filter((pl) => pl && known.has(pl.id) && furn.owned.includes(pl.id))
      .filter((pl) => {
        if (isWallDecor(furnitureItem(pl.id))) { keptWall++; return keptWall <= WALL_MAX_PLACED; }
        keptFloor++; return keptFloor <= FURNITURE_MAX_PLACED;
      })
      .map((pl) => ({
        id: pl.id,
        x: Math.min(Math.max(Number.isFinite(Number(pl.x)) ? Number(pl.x) : 50, 0), 100), // v6.69：x=0 是合法位置，不能用 ||50 吃掉
        y: Math.min(Math.max(Number.isFinite(Number(pl.y)) ? Number(pl.y) : 50, 0), 100),
        flip: !!pl.flip, // v6.50 H1：左右翻面（舊存檔沒有＝不翻）
        big: !!pl.big // v6.50 H1：大小兩檔（正常／大一點 ×1.25），不做自由縮放
      }));
    return furn;
  }
  function furnitureItem(id) {
    return (Items.FURNITURE_ITEMS || []).find((f) => f.id === id) || null;
  }
  function isFurniturePlaced(id) {
    return ensureFurnitureState().placed.some((pl) => pl.id === id);
  }
  // v6.50 H1：家長暫停商店與佈置（比照每週新品開關，預設開；暫停不沒收已擁有／已擺的）
  function furnitureOn() { return !state.profile || state.profile.furnitureOn !== false; }

  // ==================== v6.53 H3 房間的皮（壁紙／地板／身高尺） ====================
  // 壁紙／地板各選一槽位換皮、不是擺放件、不計入任何上限；預設款開局即擁有（房間不能沒有牆和地板），
  // 已擁有的免費切換、買斷永久，只在溫暖小屋顯示。家長暫停家具（furnitureOn）連房間皮商店一起收起，
  // 已換的皮留著當背景、不沒收。晚間 B−90 後商店與換皮收起（canShop），皮留著、吃暖暗膜與降飽和。
  function roomSkinCatalog(kind) {
    return (kind === 'wallpaper' ? Items.ROOM_WALLPAPERS : Items.ROOM_FLOORS) || [];
  }
  function roomSkinItem(kind, id) {
    return roomSkinCatalog(kind).find((x) => x.id === id) || null;
  }
  function ensureRoomState() {
    if (!state.pet.room || typeof state.pet.room !== 'object') state.pet.room = {};
    const room = state.pet.room;
    const wallIds = new Set(roomSkinCatalog('wallpaper').map((x) => x.id));
    const floorIds = new Set(roomSkinCatalog('floor').map((x) => x.id));
    if (!Array.isArray(room.ownedWallpapers)) room.ownedWallpapers = [];
    if (!Array.isArray(room.ownedFloors)) room.ownedFloors = [];
    room.ownedWallpapers = room.ownedWallpapers.filter((id) => wallIds.has(id));
    room.ownedFloors = room.ownedFloors.filter((id) => floorIds.has(id));
    if (!room.ownedWallpapers.includes('room-wall-01')) room.ownedWallpapers.push('room-wall-01'); // 預設牆永遠擁有、不可賣
    if (!room.ownedFloors.includes('room-floor-01')) room.ownedFloors.push('room-floor-01'); // 預設地板永遠擁有、不可賣
    if (!room.ownedWallpapers.includes(room.wallpaper)) room.wallpaper = 'room-wall-01';
    if (!room.ownedFloors.includes(room.floor)) room.floor = 'room-floor-01';
    if (!Array.isArray(room.heightMarks)) room.heightMarks = [];
    const seenStages = new Set();
    room.heightMarks = room.heightMarks
      .filter((mk) => mk && [1, 2, 3].includes(Number(mk.stage)) && !seenStages.has(Number(mk.stage)) && seenStages.add(Number(mk.stage)))
      .map((mk) => ({ stage: Number(mk.stage), date: mk.date || null, backfilled: !!mk.backfilled, seen: !!mk.seen }))
      .sort((a, b) => a.stage - b.stage);
    return room;
  }
  // 舞台上的房間皮：只在溫暖小屋；壁紙牆面區（上 68%）、地板地面區（下 32%），在場景圖之上、家具後層之下
  // v6.60：預設牆／地板＝小屋場景圖本身（home.jpg 圓窗月亮＋床＋地毯＋書架），不再用不透明 CSS
  // 米白牆＋方磚格地板把整張臥室圖蓋掉（Shi 看合成表：灰米空白牆＋浴室磁磚地板，像壞掉）。
  // 預設槽位透明、露出場景圖；買來的壁紙／地板照常覆蓋自己那一區（換了哪區就變哪區，
  // 沒換的那區還是臥室圖），兩區都預設時整層收起。
  const ROOM_SKIN_DEFAULTS = { wallpaper: 'room-wall-01', floor: 'room-floor-01' };
  function renderRoomSkin() {
    const layer = $('roomSkinLayer');
    if (!layer || !state.pet) return;
    if (!isHomeScene()) { layer.classList.add('hidden'); return; }
    const room = ensureRoomState();
    const wall = roomSkinItem('wallpaper', room.wallpaper);
    const floor = roomSkinItem('floor', room.floor);
    const wallEl = $('roomWallpaper'), floorEl = $('roomFloor');
    const wallOverride = !!(wall && room.wallpaper !== ROOM_SKIN_DEFAULTS.wallpaper);
    const floorOverride = !!(floor && room.floor !== ROOM_SKIN_DEFAULTS.floor);
    if (wallEl) wallEl.style.cssText = wallOverride ? 'height:68%;' + wall.css : 'height:68%;background:transparent;';
    if (floorEl) floorEl.style.cssText = floorOverride ? 'height:32%;' + floor.css : 'height:32%;background:transparent;';
    layer.classList.toggle('hidden', !wallOverride && !floorOverride);
  }
  // 買／換房間皮：跟家具同一模式 — 兩段確認＋120 秒整筆退回；已擁有的免費切換（換皮不扣星幣）。
  // 家長暫停與晚間商店休息都擋（換皮入口收起），已換的皮留著。
  function buyOrEquipRoomSkin(kind, id) {
    const item = roomSkinItem(kind, id);
    if (!item) return;
    if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再換。', 'info'); return; }
    if (!getStimulationPolicy().canShop) { shopRestingToast(); return; }
    const room = ensureRoomState();
    const ownedList = kind === 'wallpaper' ? room.ownedWallpapers : room.ownedFloors;
    const slotKey = kind === 'wallpaper' ? 'wallpaper' : 'floor';
    if (ownedList.includes(id)) {
      if (room[slotKey] === id) { showToast(`「${item.name}」已經在房間裡了喔！`, 'info'); return; }
      room[slotKey] = id; // 免費切換已擁有的
      commitState(true);
      renderRoomSkin();
      renderWardrobe();
      showToast(kind === 'wallpaper' ? `🧱 牆壁換成「${item.name}」了，房間變了個樣子！` : `🪵 地板換成「${item.name}」了，踩上去感覺不一樣！`, 'success');
      return;
    }
    if (state.coins < item.cost) {
      showToast(`星幣還差 ${item.cost - state.coins} ⭐ 才能買「${item.name}」喔！`, 'warn');
      return;
    }
    const armKey = 'room:' + kind + ':' + id;
    if (shopBuyArm.key !== armKey) {
      shopBuyArm.key = armKey;
      clearTimeout(shopBuyArm.timer);
      shopBuyArm.timer = setTimeout(() => { shopBuyArm.key = null; renderWardrobe(); }, CONFIRM_ARM_MS);
      showToast(`「${item.name}」要 ${item.cost} 顆星星，你現在有 ${state.coins} 顆。再點一次就買下來喔！`, 'info');
      renderWardrobe();
      return;
    }
    clearTimeout(shopBuyArm.timer);
    shopBuyArm.key = null;
    const prevEquipped = room[slotKey];
    state.coins -= item.cost;
    ownedList.push(id);
    room[slotKey] = id; // 買下就換上，孩子馬上看得到房間變了
    recordShopPurchase({ kind: 'room-skin', skinKind: kind, id, cost: item.cost, label: item.name, prevEquipped });
    playTone([523, 659, 784], 0.16);
    fireConfetti(false);
    bouncePet();
    spawnPetParticle(item.emoji);
    if (!isPetAsleep() && !isNapping()) $('petSpeechBubble').textContent = phaseAtLeast(getDayPhase(), 'quieting') ? `房間換了「${item.name}」，變得更舒服了。` : `哇！房間換了「${item.name}」，變得更舒服了！`;
    commitState(true);
    renderAll();
    showToast(`🎉 買下「${item.name}」並換上了！買錯了可以在 120 秒內按「買錯了？退回」。`, 'success');
  }
  // 身高尺記號：進化一階段多一個小葉子記號＋日期，永久保留（反悔還原等級不消失，比照圖鑑）。
  // 不顯示公分、不跟誰比高矮、孩子本人身高不輸入。沒買尺時進化不記，買尺當下依目前階段回填
  // （日期用購買日、標記 backfilled，台詞不假裝是當天長的）。
  function ownsHeightChart() { return ensureFurnitureState().owned.includes('furn-18'); }
  function addHeightMark(stage) {
    if (!ownsHeightChart()) return false;
    const room = ensureRoomState();
    const stg = Math.min(Math.max(Number(stage) || 1, 1), 3);
    if (room.heightMarks.some((mk) => mk.stage === stg)) return false;
    room.heightMarks.push({ stage: stg, date: getTodayKey(), backfilled: false, seen: false });
    room.heightMarks.sort((a, b) => a.stage - b.stage);
    return true;
  }
  function backfillHeightMarks() {
    const room = ensureRoomState();
    const stg = Pets.getEvolutionStage(state.pet.level || 1);
    let added = false;
    for (let sIdx = 1; sIdx <= stg; sIdx++) {
      if (!room.heightMarks.some((mk) => mk.stage === sIdx)) {
        room.heightMarks.push({ stage: sIdx, date: getTodayKey(), backfilled: true, seen: true });
        added = true;
      }
    }
    if (added) room.heightMarks.sort((a, b) => a.stage - b.stage);
    return added;
  }
  // 點身高尺的台詞：依記號數；新記號出現後第一次點說「新的記號」（看過就標 seen，之後照記號數說）
  function heightChartLine() {
    const room = ensureRoomState();
    if (!room.heightMarks.length) backfillHeightMarks();
    const marks = room.heightMarks;
    const fresh = marks.find((mk) => !mk.seen && !mk.backfilled);
    if (fresh) {
      fresh.seen = true;
      commitState(true);
      return getAgeBand() === '45' ? '我長高了，你看。' : '我長高了一點，你看，這裡有新的記號。';
    }
    if (getAgeBand() === '45') return '我長高了，你看。';
    if (marks.length >= 3) return '三個記號都在，我陪你好久了。';
    return '這是我的記號，我慢慢長大了。';
  }
  function isHomeScene() { return !!(state.pet && state.pet.sceneId === 'home'); }
  // 白天回家停留：記下「今天＋這個時段」在本機；時段換了就失效，ensureTimeScene 自動帶出門
  function markHomeVisit() {
    try { localStorage.setItem(HOME_VISIT_KEY, `${getTodayKey()}:${getTimeWindow()}`); } catch (e) {}
  }
  function homeVisitActive() {
    try { return localStorage.getItem(HOME_VISIT_KEY) === `${getTodayKey()}:${getTimeWindow()}`; } catch (e) { return false; }
  }
  // 回家（不播旅行過場：孩子是為了佈置／看房間回來的，意圖很清楚，直接到家就好）
  function goHomeScene() {
    markHomeVisit();
    if (isHomeScene()) return;
    state.pet.sceneId = 'home';
    state.pet.sceneDate = getTodayKey();
    commitState(true);
    renderPetPane();
  }
  // 佈置鈕跟著狀態走：家長暫停就收起；不在小屋變「回小屋佈置房間」（不是死按鈕，按了真的回家）
  function updateArrangeButton() {
    const btn = $('btnArrangeRoom');
    if (!btn) return;
    btn.classList.toggle('hidden', !furnitureOn());
    const emojiEl = $('arrangeRoomEmoji'), textEl = $('arrangeRoomText');
    if (emojiEl) emojiEl.textContent = isHomeScene() ? '🛋️' : '🏠';
    if (textEl) textEl.textContent = isHomeScene() ? '佈置房間' : '回小屋佈置房間';
  }
  // v6.50 H1 自動擺放避讓：新家具找空位，不跟已擺的疊成一團、不壓在寵物身上、不擋左右玩具位。
  // v6.69 座標是寬畫布百分比（畫布 170% 舞台寬）；尺寸用參考畫布 612×440（360×1.7）換算。
  // 先試目錄預設位（設計過的位置），不行就掃格子找第一個零重疊的；全滿就挑重疊最少的。
  function findFurnitureSpot(item) {
    const furn = ensureFurnitureState();
    const rectOf = (x, y, sizePx) => {
      const w = (sizePx / (360 * HOUSE_WIDE_RATIO)) * 100, h = (sizePx / 440) * 100;
      return { l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 };
    };
    const overlapArea = (a, b) => {
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      return (w > 0 && h > 0) ? w * h : 0;
    };
    const size = Math.max(item.size || 64, 56);
    const blockers = furn.placed.map((pl) => {
      const it = furnitureItem(pl.id);
      return rectOf(pl.x, pl.y, Math.max((it && it.size) || 64, 56) * (pl.big ? 1.25 : 1));
    });
    // v6.53 H3：牆飾只找牆面區的空位（y 14–30%，身高尺預設位 y 38% 先試），不掛到地板區
    // 寵物本體與左右玩具位是軟障礙：盡量不壓，但寵物會自己走動，權重低於家具互疊
    // （家具疊家具是第一印象，絕對優先避開；寵物障礙算太重會把家具擠去跟別件重疊）
    const petPos = getPetScenePos(state.pet.sceneId);
    // 寵物／玩具位是舞台座標，換成寬畫布座標再避讓（pan 置中時近似，軟障礙夠用）
    const softBlockers = [rectOf(houseStageToWideX(petPos.x), petPos.y, 150), rectOf(houseStageToWideX(9), 68, 64), rectOf(houseStageToWideX(91), 68, 64)];
    const score = (x, y) => {
      const r = rectOf(x, y, size);
      return blockers.reduce((sum, b) => sum + overlapArea(r, b), 0) * 10
        + softBlockers.reduce((sum, b) => sum + overlapArea(r, b), 0);
    };
    const candidates = [{ x: houseStageToWideX(item.x || 50), y: item.y || 50 }]; // 目錄預設位是舊舞台座標，換算進中央區
    const yRange = isWallDecor(item) ? [16, 22, 28] : item.layer === 'back' ? [14, 22, 30, 38, 46] : [58, 66, 74, 82, 90];
    for (const y of yRange) for (let x = 7; x <= 93; x += 7.2) candidates.push({ x: Math.round(x * 10) / 10, y }); // v6.69：整個寬房間都找得到空位
    let best = candidates[0], bestScore = Infinity;
    for (const c of candidates) {
      const sc = score(c.x, c.y);
      if (sc < bestScore) { best = c; bestScore = sc; }
      if (sc === 0) break;
    }
    return { x: best.x, y: best.y };
  }
  // 舞台上的家具：只在溫暖小屋出現（v6.50 H1，出門玩不帶家具）。
  // 後層（地毯／牆上）永遠在寵物後面；前層（地板家具）依 y 跟寵物中心分前後：
  // 家具中心比寵物高（y 小）＝站在寵物後面，低（y 大）＝在寵物前面，拖動位置就自然換層，
  // 孩子不用學圖層概念，房間自己有深度。同一層內依 y 由小到大畫（越下面越前面，透視直覺）。
  // 平常是按鈕（點一下寵物說一句話）；佈置模式改用手指拖（setupFurnitureDrag）。
  function renderFurniture() {
    const back = $('furnitureBackLayer'), front = $('furnitureFrontLayer');
    if (!back || !front || !state.pet) return;
    if (!isHomeScene()) { back.innerHTML = ''; front.innerHTML = ''; return; }
    if (arrangeDrag && arrangeDrag.moved) return; // 正在拖家具：位置歸拖曳管，重繪不要把正在拖的那件換掉
    const furn = ensureFurnitureState();
    // 寵物畫面中心 y（百分比＋pan 偏移）：家具跟「看得到的寵物」比前後，不是跟存檔位置比
    const area = $('petMoveArea');
    const areaH = (area && area.getBoundingClientRect().height) || 440;
    const wrapTop = parseFloat(($('petAvatarWrapper') || {}).style && $('petAvatarWrapper').style.top);
    const petY = (Number.isFinite(wrapTop) ? wrapTop : getPetScenePos(state.pet.sceneId).y) + (effectiveScenePan().y / areaH) * 100; // v6.51 H2：用寵物當下位置分前後（去用家具時前後層跟著換）
    const pieceHtml = (pl) => {
      const item = furnitureItem(pl.id);
      if (!item) return '';
      const { w, h } = furniturePieceSize(item, pl.big); // v6.68：視覺尺寸（總 ×0.5616）；按鈕本體＝抓取墊 ≥48×48px
      const hit = furnitureHitSize(item, pl.big);
      const selected = arrangeAdjusting && arrangeSelectedId === item.id;
      const icon = wardrobeIconHtml(item, 'w-full h-full object-contain pointer-events-none');
      let inner = `<span class="furniture-visual" style="width:${w}px; height:${h}px${pl.flip ? '; transform:scaleX(-1)' : ''}">${icon}</span>`;
      if (item.id === 'furn-18') {
        // v6.53 H3 身高尺記號：小葉子由低到高固定三格（階段 1／2／3），日期只給 7–9 歲看（比照圖鑑年齡分段）
        const marks = ensureRoomState().heightMarks;
        const slotBottom = { 1: 20, 2: 46, 3: 72 };
        inner += marks.map((mk) => `<span class="absolute pointer-events-none" style="left:58%; bottom:${slotBottom[mk.stage]}%; font-size:14px; line-height:1">🍃${dexShowsNumbers() && mk.date ? `<span class="ml-0.5 align-middle text-[9px] font-black text-emerald-800 bg-white/85 rounded-full px-1 py-px whitespace-nowrap">${dexDateLabel(mk.date).replace('長大', '')}</span>` : ''}</span>`).join('');
      }
      const topCss = isWallDecor(item) ? `max(${Math.max(pl.y, WALL_DECOR_MIN_Y_PCT)}%, 64px)` : `${pl.y}%`; // v6.73 P2-4：舊存檔貼頂牆飾顯示也保底，抓得到（存檔位置不改）
      return `<button type="button" data-action="furniture-tap" data-id="${item.id}" aria-label="${escapeHtml(item.name)}" title="${escapeHtml(item.name)}" class="furniture-piece${selected ? ' arrange-selected' : ''}" style="left:${pl.x}%; top:${topCss}; width:${hit.w}px; height:${hit.h}px; font-size:${Math.round(Math.min(w, h) * 0.78)}px">${inner}</button>`;
    };
    const byY = (a, b) => a.y - b.y;
    const isBack = (pl) => (furnitureItem(pl.id) || {}).layer === 'back';
    back.innerHTML = furn.placed.filter((pl) => isBack(pl) || pl.y < petY).sort(byY).map(pieceHtml).join('');
    front.innerHTML = furn.placed.filter((pl) => !isBack(pl) && pl.y >= petY).sort(byY).map(pieceHtml).join('');
  }
  // 家具商店卡片（衣櫥第五個分類）：沒買＝兩段確認購買；買了沒擺＝擺出來；擺著＝點收起來。
  // v6.53 H3：分類頂部先放房間牆面／房間地板兩個槽位區（換皮卡，預覽直接用紋理），下面才是家具與牆飾；
  // 晚間商店休息時換皮區整個收起（B−90 後不換皮），已換的皮留著當背景。
  function renderRoomSkinShopSection(kind, title) {
    const room = ensureRoomState();
    const ownedList = kind === 'wallpaper' ? room.ownedWallpapers : room.ownedFloors;
    const equippedId = kind === 'wallpaper' ? room.wallpaper : room.floor;
    const cards = roomSkinCatalog(kind).map((item) => {
      const isOwned = ownedList.includes(item.id);
      const isEquipped = equippedId === item.id;
      const armed = !isOwned && shopBuyArm.key === 'room:' + kind + ':' + item.id;
      return `
        <button type="button" data-action="room-skin" data-kind="${kind}" data-id="${item.id}" class="rounded-2xl p-3 border-2 text-center transition active:scale-95 ${
          armed
            ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
            : isEquipped
              ? 'border-teal-500 bg-teal-50/70 shadow-xs'
              : isOwned
                ? 'border-slate-200 bg-white hover:border-teal-300'
                : 'border-dashed border-amber-200 bg-amber-50/30 hover:bg-amber-50'
        }">
          <div class="h-14 mb-1 rounded-xl border border-slate-200/70 flex items-center justify-center text-2xl leading-none" style="${item.id === ROOM_SKIN_DEFAULTS[kind] ? 'background-image:url(assets/scenes/home.jpg);background-size:cover;background-position:24% 58%;' : item.css}"><span class="drop-shadow">${item.emoji}</span></div>
          <div class="text-xs font-black text-slate-800">${item.name}</div>
          <div class="mt-1 text-[11px] font-bold text-slate-500 leading-snug">${escapeHtml(item.desc || '')}</div>
          <div class="mt-1.5 text-[11px] font-black ${armed ? 'text-amber-700' : isEquipped ? 'text-teal-700' : isOwned ? 'text-slate-600' : 'text-amber-700'}">
            ${armed ? '再點一次就買！' : isEquipped ? '✅ 房間裡用著' : isOwned ? '🎨 已擁有・點我換上（不用星星）' : `⭐ ${item.cost} 購買`}
          </div>
        </button>`;
    }).join('');
    return `<div class="col-span-full text-sm font-black text-slate-700 mt-1">${title}</div>` + cards;
  }
  function renderFurnitureShop() {
    const furn = ensureFurnitureState();
    const shopOpen = getStimulationPolicy().canShop;
    const furnItems = (Items.FURNITURE_ITEMS || []).filter((item) => (shopOpen || furn.owned.includes(item.id)) && furnitureItemVisible(item, furn.owned)); // v6.53：未聚光的家具先保密、聚光當週只在頂卡
    const restingNote = shopOpen ? '' : '<div class="col-span-full text-center text-sm font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3">🌙 商店休息了，明天再一起看。家具都還在房間裡。</div>';
    const skinSections = shopOpen
      ? renderRoomSkinShopSection('wallpaper', '🧱 房間牆面（換壁紙）')
        + renderRoomSkinShopSection('floor', '🪵 房間地板（換地板）')
        + '<div class="col-span-full text-sm font-black text-slate-700 mt-1">🛋️ 家具與牆飾（地上擺 8 件、牆上掛 3 件）</div>'
      : '';
    $('wardrobeGrid').innerHTML = restingNote + skinSections + furnItems.map((item) => {
      const isOwned = furn.owned.includes(item.id);
      const isPlaced = furn.placed.some((pl) => pl.id === item.id);
      const armed = !isOwned && shopBuyArm.key === 'furniture:' + item.id;
      return `
        <button type="button" data-action="furniture-item" data-id="${item.id}" class="rounded-2xl p-3 border-2 text-center transition active:scale-95 ${
          armed
            ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
            : isPlaced
              ? 'border-teal-500 bg-teal-50/70 shadow-xs'
              : isOwned
                ? 'border-slate-200 bg-white hover:border-teal-300'
                : 'border-dashed border-amber-200 bg-amber-50/30 hover:bg-amber-50'
        }">
          <div class="h-14 mb-1 flex items-center justify-center text-3xl leading-none">${wardrobeIconHtml(item, 'w-14 h-14 object-contain pointer-events-none')}</div>
          <div class="text-xs font-black text-slate-800">${item.name}</div>
          <div class="mt-1 text-[11px] font-bold text-slate-500 leading-snug">${escapeHtml(item.desc || '')}</div>
          <div class="mt-1.5 text-[11px] font-black ${
            armed ? 'text-amber-700' : isPlaced ? 'text-teal-700' : isOwned ? 'text-slate-600' : 'text-amber-700'
          }">
            ${armed ? '再點一次就買！' : isPlaced ? (isWallDecor(item) ? '✅ 掛在牆上（點收起來）' : '✅ 在房間裡（點收起來）') : isOwned ? (isWallDecor(item) ? '🖼️ 已擁有・點我掛上牆' : '🛋️ 已擁有・點我擺出來') : `⭐ ${item.cost} 購買`}
          </div>
        </button>
      `;
    }).join('');
  }
  // 擺一件家具出來（商店卡片／佈置面板小卡共用）。滿了就溫柔說一聲，不扣任何東西。
  function placeFurniture(id) {
    const item = furnitureItem(id);
    if (!item) return false;
    if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再擺。', 'info'); return false; }
    const furn = ensureFurnitureState();
    if (!furn.owned.includes(id) || furn.placed.some((pl) => pl.id === id)) return false;
    const counts = placedCounts(furn);
    if (isWallDecor(item) && counts.wall >= WALL_MAX_PLACED) {
      showToast('牆上掛滿了，先拿下一件再掛新的喔。', 'info');
      return false;
    }
    if (!isWallDecor(item) && counts.floor >= FURNITURE_MAX_PLACED) {
      showToast(`房間已經擺滿 ${FURNITURE_MAX_PLACED} 件家具囉，先收起一件，再擺新的好嗎？`, 'info');
      return false;
    }
    const spot = findFurnitureSpot(item); // v6.50 H1：找空位擺，不跟其他家具疊成一團
    furn.placed.push({ id, x: spot.x, y: spot.y, flip: false, big: false });
    if (arrangeAdjusting) arrangeSelectedId = id;
    commitState(true);
    renderFurniture();
    renderWardrobe();
    if (arrangeAdjusting) renderArrangePanel();
    showToast(isHomeScene()
      ? (isWallDecor(item) ? `🖼️ 把「${item.name}」掛上牆了！按「佈置房間」可以拖著換位置。` : `🛋️ 把「${item.name}」擺出來了！按「佈置房間」可以拖著換位置。`)
      : `🛋️ 把「${item.name}」${isWallDecor(item) ? '掛在小屋牆上' : '擺在小屋裡'}了！按「回小屋佈置房間」回家看看。`, 'success');
    return true;
  }
  function removePlacedFurniture(id) {
    if (furnitureVisit && furnitureVisit.id === id) cancelFurnitureVisit(); // v6.51 H2：正在用的家具被收起來，互動收尾不留半截
    const item = furnitureItem(id);
    const furn = ensureFurnitureState();
    furn.placed = furn.placed.filter((pl) => pl.id !== id);
    if (arrangeSelectedId === id) arrangeSelectedId = null;
    commitState(true);
    renderFurniture();
    renderWardrobe();
    if (arrangeAdjusting) renderArrangePanel();
    if (item) showToast(`已經把「${item.name}」收回櫃子了，想擺再拿出來就好。`, 'info');
  }
  // 買家具：跟衣櫥同一模式 — 兩段確認（第一次點只問，20 秒內再點才扣錢）＋120 秒整筆退回收據。
  // 開發者解鎖跟衣櫥一樣：只解限制、不送星幣，買家具照樣扣星幣。
  function buyFurniture(item) {
    if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再買。', 'info'); return; }
    // v6.45：B−90 後家具商店收起
    if (!getStimulationPolicy().canShop) { shopRestingToast(); return; }
    const furn = ensureFurnitureState();
    if (state.coins < item.cost) {
      showToast(`星幣還差 ${item.cost - state.coins} ⭐ 才能買「${item.name}」喔！`, 'warn');
      return;
    }
    if (shopBuyArm.key !== 'furniture:' + item.id) {
      shopBuyArm.key = 'furniture:' + item.id;
      clearTimeout(shopBuyArm.timer);
      shopBuyArm.timer = setTimeout(() => { shopBuyArm.key = null; renderWardrobe(); }, CONFIRM_ARM_MS);
      showToast(`「${item.name}」要 ${item.cost} 顆星星，你現在有 ${state.coins} 顆。再點一次就買下來喔！`, 'info');
      renderWardrobe();
      return;
    }
    clearTimeout(shopBuyArm.timer);
    shopBuyArm.key = null;
    state.coins -= item.cost;
    furn.owned.push(item.id);
    if (item.id === 'furn-18') backfillHeightMarks(); // v6.53 H3：買身高尺依目前階段回填記號（日期用購買日、標記回填）
    const buyCounts = placedCounts(furn);
    const autoPlaced = isWallDecor(item) ? buyCounts.wall < WALL_MAX_PLACED : buyCounts.floor < FURNITURE_MAX_PLACED;
    if (autoPlaced) { const spot = findFurnitureSpot(item); furn.placed.push({ id: item.id, x: spot.x, y: spot.y, flip: false, big: false }); }
    recordShopPurchase({ kind: 'furniture', id: item.id, cost: item.cost, label: item.name });
    playTone([523, 659, 784], 0.16);
    fireConfetti(false);
    bouncePet();
    spawnPetParticle(item.emoji);
    if (!isPetAsleep() && !isNapping()) $('petSpeechBubble').textContent = phaseAtLeast(getDayPhase(), 'quieting') ? `房間裡多了「${item.name}」，變得更舒服了。` : `哇！房間裡多了「${item.name}」，變得更舒服了！`;
    commitState(true);
    renderAll();
    showToast(autoPlaced
      ? (isHomeScene()
        ? `🎉 買下「${item.name}」並擺好了！買錯了可以在 120 秒內按「買錯了？退回」。`
        : `🎉 買下「${item.name}」並擺在小屋裡了！按「回小屋佈置房間」回家看看。買錯了可以在 120 秒內按「買錯了？退回」。`)
      : `🎉 買下「${item.name}」了！${isWallDecor(item) ? '牆上掛滿了，先拿下一件再掛它。' : '房間擺滿了，先收起一件再擺它。'}買錯了可以在 120 秒內按「買錯了？退回」。`, 'success');
  }
  // 佈置模式：跟微調同一種一屏模式。晚上跟微調一樣休息（寵物睡覺，房間明天再佈置），看家具不受影響。
  function openArrangeMode() {
    if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再佈置。', 'info'); return; }
    if (tuneAdjusting) { showToast('先完成配件調整，再佈置房間喔！', 'info'); return; }
    // v6.45：B−90 後不進佈置模式，家具只作背景與安慰（點床／檯燈照常有溫暖回應）
    if (!getStimulationPolicy().canArrange) { showToast('🌙 房間佈置休息了，明天再一起擺。家具都還在原地喔！', 'info'); return; }
    if (isPetAsleep()) {
      showToast('🌙 現在是睡覺時間，佈置房間休息中，明天早上 6:00 再來吧！', 'info');
      return;
    }
    // v6.50 H1：家具只在小屋 — 不在小屋按佈置，先帶孩子回家（不是死按鈕、也不是只跳一句話）
    if (!isHomeScene()) {
      goHomeScene();
      showToast('🏠 我們回家佈置房間囉！家具都在小屋裡等你。', 'info');
    }
    const furn = ensureFurnitureState();
    if (furn.owned.length === 0) {
      showToast('還沒有家具喔，先去下面衣櫥的「房間家具」買一件，再回來佈置吧！', 'info');
      activeWardrobeSlot = 'furniture';
      renderWardrobe();
      return;
    }
    cancelFurnitureVisit(); // v6.51 H2：佈置模式與互動互斥，進佈置先讓寵物站好
    // v6.50 H1 快照：記下進來時的樣子，佈置到一半不喜歡，按「還原」一鍵變回去
    // v6.54 H5：快照連壁紙／地板一起記 — 一鍵主題換了皮，按「還原」整間一起變回去
    const roomNow = ensureRoomState();
    arrangeSnapshot = { placed: JSON.parse(JSON.stringify(furn.placed)), wallpaper: roomNow.wallpaper, floor: roomNow.floor };
    arrangeAdjusting = true;
    arrangeSelectedId = furn.placed.length ? furn.placed[0].id : null;
    // v6.67：全屏固定佈置場景（CSS body.arrange-mode）— 舞台吃滿面板以上全部高度、一屏不捲，
    // 不再 scrollIntoView 捲頁面找舞台；離開還原捲動位置（比照 v6.62 微調場景）
    arrangeScrollY = window.scrollY || 0;
    document.body.classList.add('arrange-mode');
    document.documentElement.classList.add('arrange-scroll-lock');
    const panel = $('arrangePanel');
    if (panel) panel.classList.remove('hidden');
    renderArrangePanel();
    renderFurniture();
  }
  function closeArrangeMode(opts = {}) {
    // v6.73 P1-3：晚間交界關閉時，正在拖的那件還原到按下前（未放開＝未存檔，不留半路位置）；
    // 先前已放開擺好的都已存檔，照常保留。
    if (opts.evening && arrangeDrag && arrangeDrag.moved) {
      const pl = ensureFurnitureState().placed.find((x) => x.id === arrangeDrag.id);
      if (pl) { pl.x = arrangeDrag.startXPct; pl.y = arrangeDrag.startStateYPct; }
    }
    arrangeAdjusting = false;
    arrangeSelectedId = null;
    arrangeDrag = null;
    arrangeSnapshot = null; // 按了完成就是接受新佈置，快照功成身退
    document.body.classList.remove('arrange-mode');
    document.documentElement.classList.remove('arrange-scroll-lock'); // v6.67：離開全屏佈置，解鎖捲動、還原位置
    if (typeof arrangeScrollY === 'number') window.scrollTo(0, arrangeScrollY);
    arrangeScrollY = null;
    const panel = $('arrangePanel');
    if (panel) panel.classList.add('hidden');
    renderPetPane();
    if (opts.evening) {
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = '💤 房間佈置休息了，明天再一起擺。家具都還在原地喔！';
      setBubbleOverride(6000);
      spawnPetParticle('💤');
      showToast('🌙 房間佈置休息了，明天再一起擺。家具都還在原地喔！', 'info');
      if (opts.speak) speakTask('房間佈置休息了，明天再一起擺。家具都還在原地喔！');
    } else {
      showToast('🛋️ 房間佈置好了，看起來好舒服！', 'success');
    }
  }
  // v6.50 H1 還原：回到進佈置模式那一刻的樣子（擁有不動、只還原擺放；還原後可以繼續佈置）
  function restoreArrangeSnapshot() {
    if (!arrangeAdjusting || !arrangeSnapshot) { showToast('現在就是剛進來時的樣子喔，慢慢擺就好。', 'info'); return; }
    { // v6.72 P2-3：還沒改過就點還原 — 說明現在就是原來的樣子（按鈕永遠有回應）
      const furn0 = ensureFurnitureState();
      const room0 = ensureRoomState();
      const unchanged = Array.isArray(arrangeSnapshot)
        ? JSON.stringify(arrangeSnapshot) === JSON.stringify(furn0.placed)
        : JSON.stringify(arrangeSnapshot.placed) === JSON.stringify(furn0.placed)
          && arrangeSnapshot.wallpaper === room0.wallpaper && arrangeSnapshot.floor === room0.floor;
      if (unchanged) { showToast('現在就是剛進來時的樣子喔，慢慢擺就好。', 'info'); return; }
    }
    const furn = ensureFurnitureState();
    // v6.54 H5：快照含壁紙／地板（舊形狀純陣列也相容，只還原擺放）
    const snapPlaced = Array.isArray(arrangeSnapshot) ? arrangeSnapshot : arrangeSnapshot.placed;
    furn.placed = JSON.parse(JSON.stringify(snapPlaced || []));
    if (!Array.isArray(arrangeSnapshot)) {
      const room = ensureRoomState();
      if (room.ownedWallpapers.includes(arrangeSnapshot.wallpaper)) room.wallpaper = arrangeSnapshot.wallpaper;
      if (room.ownedFloors.includes(arrangeSnapshot.floor)) room.floor = arrangeSnapshot.floor;
    }
    arrangeSelectedId = furn.placed.length ? furn.placed[0].id : null;
    commitState(true);
    renderRoomSkin();
    renderFurniture();
    renderWardrobe();
    renderArrangePanel();
    showToast('🛋️ 變回剛進來時的樣子了。慢慢來，想怎麼擺都可以。', 'info');
  }
  // v6.50 H1 翻轉／大小兩檔：選中那件左右翻面、或變大一點／變回正常（不做旋轉、不做自由縮放）
  function toggleArrangeFlip() {
    const pl = ensureFurnitureState().placed.find((x) => x.id === arrangeSelectedId);
    if (!pl) { showToast('先點一件家具選它，再按翻面喔！', 'info'); return; }
    pl.flip = !pl.flip;
    commitState(true);
    renderFurniture();
    renderArrangePanel();
  }
  function toggleArrangeBig() {
    const pl = ensureFurnitureState().placed.find((x) => x.id === arrangeSelectedId);
    if (!pl) { showToast('先點一件家具選它，再按大小喔！', 'info'); return; }
    pl.big = !pl.big;
    commitState(true);
    renderFurniture();
    renderArrangePanel();
  }
  // ==================== v6.54 H5 主題一鍵佈置 ====================
  // 小屋評估 Part A1.5（Shi 批准專家版）：主題標籤＋一鍵佈置建議，給不會佈置的孩子一個起點。
  // 紅線：不是套裝收集 — 不做集滿獎勵、不顯示還差幾件、缺的件先空著不點名不催買；
  // 只用已經擁有的家具／壁紙／地板，永遠不自動購買、不扣星幣、不給獎勵。
  // 同主題已擁有 ≥3 件（家具＋牆紙＋地板一起算）佈置面板才出現按鈕；套用前有 H1 快照，
  // 不喜歡按「還原」整間（擺放＋壁紙＋地板）一起變回去。家長暫停／晚間 B−90 後跟佈置一起收起。
  function roomTheme(id) { return (Items.ROOM_THEMES || []).find((t) => t.id === id) || null; }
  function roomThemeOwnedCount(theme) {
    const furn = ensureFurnitureState();
    const room = ensureRoomState();
    let n = theme.pieces.filter((pc) => furn.owned.includes(pc.id)).length;
    if (room.ownedWallpapers.includes(theme.wallpaper)) n++;
    if (room.ownedFloors.includes(theme.floor)) n++;
    return n;
  }
  function applyRoomTheme(id) {
    const theme = roomTheme(id);
    if (!theme || !arrangeAdjusting) return false;
    if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再佈置。', 'info'); return false; }
    if (!getStimulationPolicy().canArrange) { showToast('🌙 房間佈置休息了，明天再一起擺。家具都還在原地喔！', 'info'); return false; }
    if (isPetAsleep() || isNapping()) { showToast('🌙 寵物在休息，我們小聲一點，明天再一起佈置。', 'info'); return false; }
    const furn = ensureFurnitureState();
    const room = ensureRoomState();
    // 只擺已經擁有的；缺的先空著。牆飾／地上照既有上限分計，超出的不硬塞。
    let floorN = 0, wallN = 0;
    const placed = [];
    for (const pc of theme.pieces) {
      const item = furnitureItem(pc.id);
      if (!item || !furn.owned.includes(pc.id)) continue;
      if (isWallDecor(item)) { if (wallN >= WALL_MAX_PLACED) continue; wallN++; }
      else { if (floorN >= FURNITURE_MAX_PLACED) continue; floorN++; }
      placed.push({ id: pc.id, x: Math.round(houseStageToWideX(pc.x) * 10) / 10, y: pc.y, flip: !!pc.flip, big: !!pc.big }); // v6.69：主題座標是舊舞台%，換算進寬畫布中央區
    }
    if (!placed.length) { showToast('這個主題的家具還沒有喔，先用我們有的慢慢擺就好。', 'info'); return false; }
    const missingSkin = !room.ownedWallpapers.includes(theme.wallpaper) || !room.ownedFloors.includes(theme.floor);
    const missingPieces = placed.length < theme.pieces.length;
    furn.placed = placed;
    if (room.ownedWallpapers.includes(theme.wallpaper)) room.wallpaper = theme.wallpaper;
    if (room.ownedFloors.includes(theme.floor)) room.floor = theme.floor;
    arrangeSelectedId = placed[0].id;
    commitState(true);
    renderRoomSkin();
    renderFurniture();
    renderWardrobe();
    renderArrangePanel();
    const bubble = $('petSpeechBubble');
    if (bubble) bubble.textContent = getAgeBand() === '45' && theme.lineYoung ? theme.lineYoung : theme.line;
    setBubbleOverride(8000);
    playTone([587, 784], 0.1); // 音量走晚間政策；不放彩帶、不給獎勵，這只是換個擺法
    showToast((missingPieces || missingSkin)
      ? `${theme.emoji} 擺成「${theme.name}」了，先用我們有的擺，缺的先空著，慢慢來。不喜歡按「還原」就變回去。`
      : `${theme.emoji} 擺成「${theme.name}」了！不喜歡按「還原」就變回去。`, 'success');
    return true;
  }
  function renderArrangePanel() {
    const furn = ensureFurnitureState();
    const countEl = $('arrangeCount');
    if (countEl) { const c = placedCounts(furn); countEl.textContent = `房間裡有 ${c.floor}/${FURNITURE_MAX_PLACED} 件家具・牆上掛了 ${c.wall}/${WALL_MAX_PLACED} 件`; }
    const chips = $('arrangeChips');
    if (!chips) return;
    const notPlaced = furn.owned.filter((id) => !furn.placed.some((pl) => pl.id === id));
    const selected = arrangeSelectedId ? furnitureItem(arrangeSelectedId) : null;
    const selectedPlaced = selected ? furn.placed.find((pl) => pl.id === selected.id) : null;
    // v6.50 H1：翻面／大小給 6 歲以上（4–5 歲佈置只有拖與收起，操作越少越好）
    const showFlipBig = getAgeBand() !== '45';
    const restoreBtn = $('arrangeRestoreBtn');
    if (restoreBtn) {
      const roomCur = ensureRoomState();
      const changed = !!arrangeSnapshot && (Array.isArray(arrangeSnapshot)
        ? JSON.stringify(arrangeSnapshot) !== JSON.stringify(furn.placed)
        : JSON.stringify(arrangeSnapshot.placed) !== JSON.stringify(furn.placed)
          || arrangeSnapshot.wallpaper !== roomCur.wallpaper || arrangeSnapshot.floor !== roomCur.floor);
      restoreBtn.disabled = false; // v6.72 P2-3：永遠可點（方法論第 34 條）；沒改過點了會說明，不裝死
      restoreBtn.classList.toggle('opacity-40', !changed);
    }
    chips.innerHTML = `
      <p class="text-[11px] font-bold text-slate-500">${selected ? `選中：${selected.emoji} ${selected.name}（拖著它換位置，或按「收起來」）` : '點一件家具選它，再拖著換位置。'}</p>
      ${selectedPlaced && showFlipBig ? `<div class="flex flex-wrap gap-1.5 mt-1.5">
        <button type="button" data-action="arrange-flip" class="inline-flex items-center gap-1 bg-white hover:bg-amber-100 border border-amber-200 text-xs font-black text-slate-700 px-3 py-1.5 min-h-[44px] rounded-full transition active:scale-95">↔️ 左右翻面</button>
        <button type="button" data-action="arrange-big" class="inline-flex items-center gap-1 bg-white hover:bg-amber-100 border border-amber-200 text-xs font-black text-slate-700 px-3 py-1.5 min-h-[44px] rounded-full transition active:scale-95">${selectedPlaced.big ? '🔎 變回正常大小' : '🔍 大一點'}</button>
      </div>` : ''}
      ${notPlaced.length ? `<div class="flex flex-wrap gap-1.5 mt-1.5">${notPlaced.map((id) => {
        const it = furnitureItem(id);
        return it ? `<button type="button" data-action="furniture-place" data-id="${it.id}" class="inline-flex items-center gap-1 bg-white hover:bg-amber-100 border border-amber-200 text-xs font-black text-slate-700 px-3 py-1.5 min-h-[44px] rounded-full transition active:scale-95">${wardrobeIconHtml(it, 'w-5 h-5 object-contain pointer-events-none')}擺出${it.name}</button>` : '';
      }).join('')}</div>` : ''}
      ${(() => {
        const themes = (Items.ROOM_THEMES || []).filter((t) => roomThemeOwnedCount(t) >= 3);
        if (!themes.length) return '';
        return `<div class="mt-2.5 pt-2 border-t border-amber-200/70">
          <p class="text-[11px] font-bold text-slate-500">🎨 一鍵擺成一個主題房間（只用已經有的，缺的先空著；不喜歡按「還原」）</p>
          <div class="flex flex-wrap gap-1.5 mt-1.5">${themes.map((t) =>
            `<button type="button" data-action="arrange-theme" data-id="${t.id}" class="inline-flex items-center gap-1 bg-teal-50 hover:bg-teal-100 border border-teal-200 text-xs font-black text-slate-700 px-3 py-1.5 min-h-[44px] rounded-full transition active:scale-95">${t.emoji} 幫我擺成${t.name}</button>`).join('')}</div>
        </div>`;
      })()}`;
  }
  // 拖家具（v6.41 佈置模式；v6.69 一般小屋也能直接拖 — Shi 真機「被鎖住拖不動」根源之一：
  // 以前一般模式拖家具完全沒反應，只有進佈置模式才能拖，孩子／家長在小屋直接拖只會覺得鎖住）。
  // 點一下（移動 <8px）照常：一般模式走 dispatcher 的 furniture-tap（寵物說話／走過去），
  // 佈置模式選中那件；拖超過 8px 才算搬家具，放開存進家庭資料。
  // 晚間降刺激（canArrange 關）／睡覺／小睡時一般模式不搬家具，點按的安慰回應照舊。
  // iOS Safari 防鎖：pointer capture 跨過門檻就掛舞台（比照 v6.62 微調手勢修法，
  // 不抓小小的家具元素本身）；pointerdown 不 preventDefault（免得把點按的
  // click 一起吃掉），捲動由 CSS touch-action:none＋touchmove 非 passive 擋下。
  let furnitureRestAttempt = null; // v6.70：晚間拖家具的嘗試（給安慰回應用，不存檔）
  let furnitureRestLineAt = 0;
  let startFurnitureDragFromArbitration = null;
  function setupFurnitureDrag() {
    const area = $('petMoveArea');
    if (!area) return;
    const startFurnitureDrag = (e, pieceArg) => {
      if (tuneAdjusting) return false;
      const piece = pieceArg || (e.target && e.target.closest ? e.target.closest('.furniture-piece') : null);
      if (!piece) return false;
      furnitureTapSuppressUntil = 0; // v6.73 P1-1：新的按下＝真的再點，先清抑制
      // v6.73 P1-3：佈置模式跨過晚間交界，下一次觸碰就溫和關閉（不等 30 秒 tick），這次拖曳不成立
      if (arrangeAdjusting && closeEveningModesIfNeeded({ speak: true })) return false;
      if (stageGestureActive()) return false; // v6.73 P1-2：已有手勢進行中，第二指落在家具上不劫持／不並行
      if (!arrangeAdjusting) {
        // 一般小屋：只在小屋、白天可佈置時段、寵物醒著才搬家具；其餘時候點按照舊
        if (!isHomeScene() || !getStimulationPolicy().canArrange || isPetAsleep() || isNapping()) {
          // v6.70：晚間／睡覺時拖家具不要裝死（Shi 21:45「上下拉動壞掉了」有一半是這個）—
          // 記下嘗試，真的拖動時給一句安慰話（節流 4 秒），點按照舊走 furniture-tap
          // v6.73 P1-2：第一指的嘗試進行中，第二指不覆寫（安慰回應只認第一指）
          if (isHomeScene() && !furnitureRestAttempt) furnitureRestAttempt = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
          return false; // v6.76：晚間命中家具原地回答，仲裁已擋 pan，房間不捲
        }
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      const id = piece.dataset.id;
      const placed = ensureFurnitureState().placed.find((pl) => pl.id === id);
      if (!placed) return false;
      e.stopPropagation(); // 家具自己接手，不要同時滑房間／拖寵物
      if (arrangeAdjusting) arrangeSelectedId = id;
      // v6.73 P2-4：牆飾渲染 top 有保底（max(10%,64px)），拖曳起點用看得到的位置算，
      // 不從存檔的貼頂 y 跳一下；startStateYPct 記存檔原值，cancel／晚間關閉還原用。
      const areaH = area.getBoundingClientRect().height;
      const renderStartYPct = isWallDecor(furnitureItem(id))
        ? Math.max(placed.y, WALL_DECOR_MIN_Y_PCT, areaH ? (64 / areaH) * 100 : 0)
        : placed.y;
      const areaRect = area.getBoundingClientRect();
      arrangeDrag = {
        pointerId: e.pointerId, id,
        startX: e.clientX, startY: e.clientY,
        startXPct: placed.x, startYPct: renderStartYPct, startStateYPct: placed.y,
        moved: false,
        geom: { w: areaRect.width, h: areaRect.height, item: furnitureItem(id), size: furnitureHitSize(furnitureItem(id), placed.big), piece }
      };
      // 不在 pointerdown 就抓 capture：抓了 click 會改送到舞台，一般模式點家具說話就沒了；
      // 跨過拖曳門檻才抓（見 pointermove），點按與拖曳兩條路都保住
      // 只切換選中圈、不重建家具元素 — 重建會讓正在拖的那件換一個 DOM，手指事件就接不上了；
      // 面板重繪也延到放開（pointerdown 當下重排面板會讓舞台高度跳一下、家具在手指下漂移）
      if (arrangeAdjusting) {
        area.querySelectorAll('.furniture-piece').forEach((el) => {
          el.classList.toggle('arrange-selected', el.dataset.id === id);
        });
      }
      // v6.76：pointerdown 立即 capture＋lift 回饋（同寵物）；click 抑制靠 350ms 時間戳，
      // 一般模式點家具說話由 dispatcher 在 click 時判斷 suppress，不受 capture 改送影響
      cancelPanInertia();
      try { piece.setPointerCapture(e.pointerId); } catch (err) {} // capture 本體：click 仍送家具，點按說話不被吃
      piece.classList.add('furniture-lifted'); setStageDragging(true);
      return true;
    };
    startFurnitureDragFromArbitration = startFurnitureDrag;
    area.addEventListener('pointerdown', (e) => { startFurnitureDrag(e); });
    area.addEventListener('pointermove', (e) => {
      if (!arrangeDrag || e.pointerId !== arrangeDrag.pointerId) return;
      const d = compensatedDragDelta(e.clientX - arrangeDrag.startX, e.clientY - arrangeDrag.startY);
      if (!d.moved) return; // 4px 門檻補償，起手不跳
      if (!arrangeDrag.moved) { arrangeDrag.moved = true; cancelFurnitureVisit(); }
      const a = arrangeDrag.geom;
      if (!a.w || !a.h) return;
      const item = a.item;
      const dragSize = a.size;
      const canvasW = a.w * HOUSE_WIDE_RATIO;
      const halfXPct = Math.min((dragSize.w / 2 / canvasW) * 100, 40);
      const halfYPct = Math.min((dragSize.h / 2 / a.h) * 100, 40);
      const placed = ensureFurnitureState().placed.find((pl) => pl.id === arrangeDrag.id);
      if (!placed) return;
      const rawX = arrangeDrag.startXPct + (d.x / canvasW) * 100;
      const rawY = arrangeDrag.startYPct + (d.y / a.h) * 100;
      placed.x = clampValue(rawX, halfXPct, 100 - halfXPct);
      const minYPct = isWallDecor(item) ? Math.max(halfYPct, WALL_DECOR_MIN_Y_PCT, (64 / a.h) * 100) : halfYPct;
      const maxYPct = isWallDecor(item) ? 48 : 100 - halfYPct;
      placed.y = clampValue(rawY, minYPct, Math.max(maxYPct, minYPct));
      const piece = (a.piece && a.piece.isConnected) ? a.piece : area.querySelector(`.furniture-piece[data-id="${arrangeDrag.id}"]`);
      // 顯示含橡皮筋超出量，直接寫 transform 不經 rAF
      const tx = ((placed.x - arrangeDrag.startXPct) / 100) * canvasW + ((rawX - placed.x) / 100) * canvasW * 0.35;
      const ty = ((placed.y - arrangeDrag.startYPct) / 100) * a.h + ((rawY - placed.y) / 100) * a.h * 0.35;
      if (piece) piece.style.transform = `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px))`;
      if (e.cancelable) e.preventDefault();
    });
    const endArrangeDrag = (e) => {
      if (!arrangeDrag) return;
      if (e.pointerId !== undefined && e.pointerId !== arrangeDrag.pointerId) return;
      const drag = arrangeDrag;
      arrangeDrag = null;
      setStageDragging(false);
      if (drag.geom && drag.geom.piece) drag.geom.piece.classList.remove('furniture-lifted');
      if (drag.moved) {
        // v6.75（Shi 真機「拖完回到原位置」）：pointercancel／lostpointercapture 不再還原 —
        // iOS Safari 拖曳中常因捲動接手／系統手勢送 cancel，v6.73 的還原等於孩子拖好的
        // 位置被系統吃掉跳回原地。cancel＝就地放下：提交目前位置存檔，跟正常放開一樣。
        const pl = ensureFurnitureState().placed.find((x) => x.id === drag.id);
        const piece = area.querySelector(`.furniture-piece[data-id="${drag.id}"]`);
        if (piece && pl) {
          piece.style.transform = '';
          piece.style.left = pl.x + '%';
          piece.style.top = isWallDecor(furnitureItem(drag.id)) ? `max(${Math.max(pl.y, WALL_DECOR_MIN_Y_PCT)}%, 64px)` : pl.y + '%';
        }
        commitState(true); // 位置存進家庭資料，換手機同一個房間（cancel 也存）
        if (e.type === 'pointerup') furnitureTapSuppressUntil = Date.now() + DRAG_TAP_SUPPRESS_MS; // 拖完放開的收尾 click 只擋 350ms；cancel 後沒有 click，不抑制下一次點
      }
      if (arrangeAdjusting) renderArrangePanel(); // 選中／還原鈕狀態放開再更新，不在拖曳中重排
    };
    area.addEventListener('pointerup', endArrangeDrag);
    area.addEventListener('pointercancel', endArrangeDrag);
    area.addEventListener('lostpointercapture', endArrangeDrag);
    // iOS Safari：拖家具／滑房間時擋下 touchmove 捲頁（touch-action:none 之外再加一道，
    // 比照 v6.62 微調場景）；只在真的拖曳中擋，一般點按與頁面捲動不受影響
    area.addEventListener('touchmove', (e) => {
      // v6.75：舞台 touch-action:none 後瀏覽器本來就不捲；touchmove 再擋一道防 iOS
      // 橡皮筋／下拉刷新。手勢進行中（pending／pan／scroll／拖家具）全擋 —
      // 直向捲頁由 JS scrollBy 做，不靠瀏覽器（pan-y 就是被 iOS 搶手勢的根源）。
      if ((arrangeDrag || scenePanDragState || petDragState || furnitureRestAttempt) && e.cancelable) e.preventDefault();
    }, { passive: false });
    // v6.70：晚間／睡覺時真的拖了家具（>10px）→ 說一句為什麼不動，不裝死、不扣東西
    area.addEventListener('pointermove', (e) => {
      if (!furnitureRestAttempt || e.pointerId !== furnitureRestAttempt.pointerId) return;
      if (Math.hypot(e.clientX - furnitureRestAttempt.startX, e.clientY - furnitureRestAttempt.startY) < 10) return;
      furnitureRestAttempt = null;
      const now = Date.now();
      if (now - furnitureRestLineAt < 4000) return;
      furnitureRestLineAt = now;
      // v6.73 QA gestures P2-6：安慰回應圖像＋語音優先 — 孩子還不會看字，
      // 只有泡泡文字等於沒反應。💤 圖示（晚間政策允許）＋輕聲語音一句
      // （孩子自己拖觸發的回應，不是自動播報；語速走晚間政策放慢）。
      const restLine = (isPetAsleep() || isNapping())
        ? '寵物睡著了，家具明天再一起擺。'
        : '房間佈置休息了，明天再一起擺。家具都還在原地喔！';
      const bubble = $('petSpeechBubble');
      if (bubble) bubble.textContent = '💤 ' + restLine;
      setBubbleOverride(6000);
      spawnPetParticle('💤');
      speakTask(restLine);
    });
    const clearRestAttempt = (e) => {
      if (furnitureRestAttempt && (e.pointerId === undefined || e.pointerId === furnitureRestAttempt.pointerId)) furnitureRestAttempt = null;
    };
    area.addEventListener('pointerup', clearRestAttempt);
    area.addEventListener('pointercancel', clearRestAttempt);
  }

  // v6.76 命中仲裁（專家 §7.4，Shi：「背景圖太大，拖的時候都被當作 scroll 背景」）：
  // 不靠 z 序，capture phase 統一判定 — 寵物光暈半徑 max(95px, 包裝半寬+28)、
  // 家具墊外加 14px、重疊時離中心近（正規化距離小）者贏、其餘才是背景 pan。
  function setupStageHitArbitration() {
    const area = $('petMoveArea');
    if (!area) return;
    area.addEventListener('pointerdown', (e) => {
      if (tuneAdjusting || stageGestureActive()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const targetPiece = e.target && e.target.closest ? e.target.closest('.furniture-piece') : null;
      const targetBtn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (targetBtn && !targetPiece) return; // 玩具鈕／擺設位按鈕照常
      const ar = area.getBoundingClientRect();
      if (!ar.width || !ar.height) return;
      const px = e.clientX - ar.left, py = e.clientY - ar.top;
      const pan = effectiveScenePan();
      const wrap = $('petAvatarWrapper');
      const petSaved = getPetScenePos(state.pet.sceneId);
      const petCurX = wrap ? parseFloat(wrap.style.left) : NaN;
      const petCurY = wrap ? parseFloat(wrap.style.top) : NaN;
      const petCx = ((Number.isFinite(petCurX) ? petCurX : petSaved.x) / 100) * ar.width + pan.x;
      const petCy = ((Number.isFinite(petCurY) ? petCurY : petSaved.y) / 100) * ar.height + pan.y;
      const wrapW = (wrap && wrap.offsetWidth) || 170;
      const petRadius = Math.max(95, wrapW / 2 + 28);
      const petScore = Math.hypot(px - petCx, py - petCy) / petRadius;
      let best = petScore <= 1 ? { kind: 'pet', score: petScore } : null;
      if (isHomeScene() || arrangeAdjusting) {
        ensureFurnitureState().placed.forEach((pl) => {
          const item = furnitureItem(pl.id);
          if (!item) return;
          const hit = furnitureHitSize(item, pl.big);
          const cx = (houseWideToStageX(pl.x) / 100) * ar.width + pan.x;
          const renderY = isWallDecor(item) ? Math.max((pl.y / 100) * ar.height, 64) : (pl.y / 100) * ar.height;
          const score = Math.hypot(px - cx, py - renderY) / (Math.max(hit.w, hit.h) / 2 + 14);
          if (score <= 1 && (!best || score < best.score || (targetPiece && targetPiece.dataset.id === pl.id && score <= best.score))) best = { kind: 'furniture', id: pl.id, score }; // 同分時手指正壓著的那件贏
        });
      }
      const targetInWrap = !!(e.target && e.target.closest && e.target.closest('#petAvatarWrapper'));
      if (!best) {
        // 真空白（或寵物包裝透明角落）：背景 pan 贏，擋掉寵物／家具 handler 搶
        if (targetInWrap || targetPiece) { e.stopPropagation(); e.__arbitrated = true; if (startScenePanFromArbitration) startScenePanFromArbitration(e); }
        return;
      }
      if (best.kind === 'pet') {
        if (targetInWrap) return; // 本來就命中寵物，現行 handler 接手
        e.stopPropagation(); e.__arbitrated = true;
        if (startPetDragFromArbitration) startPetDragFromArbitration(e);
      } else {
        if (targetPiece && targetPiece.dataset.id === best.id) return;
        e.stopPropagation(); e.__arbitrated = true;
        const pieceEl = area.querySelector(`.furniture-piece[data-id="${best.id}"]`);
        if (pieceEl && startFurnitureDragFromArbitration) startFurnitureDragFromArbitration(e, pieceEl);
      }
    }, true); // capture：比所有 bubble handler 先判定
  }

  // ==================== v6.51 H2 寵物住進去：去用家具 ====================
  // 小屋評估 Part A1（Shi 批准）：家具從「買來看」變「陪寵物過日子」— 點家具，寵物走過去
  // 坐／躺／站在旁邊用它（床躺、書桌坐著寫、沙發靠著休息、椅子坐、地毯坐、書架拿書…），
  // 閒置時偶爾自己去一件家具待著。行為示範是重點：坐書桌＝坐下來慢慢寫、躺床＝睡前儀式錨點。
  // 規則：不給星幣／經驗／開心度、不扣活動力（陪伴不是玩耍預算，刷不到也不焦慮）；
  // 19:45 後只剩安靜姿勢（睡／讀書／想事情），20:45 後只有點床會走過去（睡前儀式），
  // 其餘家具只說話不移動；佈置模式互斥；孩子拖／點寵物、摸頭、玩玩具、小睡都立刻讓路。
  // 位置走舞台百分比＋pan 同一座標系（家具固定在舞台、寵物百分比位置＋pan 顯示），
  // 到達後存進 fp_pet_scene_pos 的 home 位置（本機、不進 schema／同步，跟拖寵物同一個家）。
  function furnitureUseTarget(item, pl) {
    // 坐／躺上去：寵物中心對家具中心、稍微往上（家具前層蓋住下半身，像坐在裡面）；
    // 站旁邊：往房間中間那一側站，不貼牆、不擋左右玩具位。目標夾在舞台內，寵物不被裁掉。
    // v6.69：家具 x 是寬畫布%，寵物位置是舞台%＋pan 位移 — 先換成舞台座標再扣 pan，
    // 寵物才會站在看得到的那件家具旁邊（pan 過房間也不會站錯地方）。
    const stageX = houseWideToStageX(pl.x);
    const area = $('petMoveArea');
    const areaW = (area && area.getBoundingClientRect().width) || 390;
    const panPct = (effectiveScenePan().x / areaW) * 100;
    const dx = item.useSit ? 0 : (stageX < 50 ? 17 : -17);
    return {
      x: Math.min(Math.max(stageX - panPct + dx, 24), 76),
      y: Math.min(Math.max(pl.y + (item.useDy || 0), 32), 80)
    };
  }
  // v6.69：點的家具在畫面外（寬房間左右邊）時，先把房間滑過去讓它入鏡，寵物再走過去
  function panHouseToFurniture(pl) {
    if (!isHomeScene() || !pl) return;
    const area = $('petMoveArea');
    if (!area) return;
    const a = area.getBoundingClientRect();
    if (!a.width) return;
    const screenPct = houseWideToStageX(pl.x) + (effectiveScenePan().x / a.width) * 100;
    if (screenPct >= 8 && screenPct <= 92) return; // 看得到就不用滑
    const targetPan = clampScenePan(((50 - houseWideToStageX(pl.x)) / 100) * a.width, 0);
    saveScenePan('home', targetPan.x, 0);
    applyScenePan();
  }
  function cancelFurnitureVisit() {
    if (!furnitureVisit) return;
    if (furnitureVisit.raf) cancelAnimationFrame(furnitureVisit.raf);
    clearTimeout(furnitureVisit.timer);
    furnitureVisit = null;
    const wrap = $('petAvatarWrapper');
    if (wrap) wrap.classList.remove('pet-on-furniture');
  }
  function interactWithFurniture(item, opts = {}) {
    if (!item || arrangeAdjusting || tuneAdjusting) return false; // 佈置／微調模式與互動互斥
    if (isPetAsleep() || isNapping()) return false; // 睡著／小睡中呼叫端已給安靜回應，這裡不吵牠
    if (!isHomeScene()) return false; // 家具只在小屋，互動也只在小屋
    const pl = ensureFurnitureState().placed.find((x) => x.id === item.id);
    if (!pl) return false;
    const phase = getDayPhase();
    const bubble = $('petSpeechBubble');
    // 20:45 睡前儀式起：只有床還會走過去躺，其餘家具只說話不移動（房間慢慢安靜下來）
    if (phaseAtLeast(phase, 'ritual') && item.id !== 'furn-01') {
      cancelFurnitureVisit();
      if (bubble) bubble.textContent = item.id === 'furn-18' ? heightChartLine() : item.line;
      setBubbleOverride(8000);
      spawnPetParticle(item.emoji); // 粒子走政策，儀式段自動不冒
      if (opts.tone !== false) playTone([587, 784], 0.1);
      return true;
    }
    const quiet = phaseAtLeast(phase, 'quieting'); // 19:45 後只剩安靜姿勢
    const pose = quiet ? (item.useQuietPose || 'think') : (item.usePose || 'think');
    const ritualBed = phaseAtLeast(phase, 'ritual') && item.id === 'furn-01';
    const line = ritualBed
      ? '我躺進被窩，慢慢吸氣、慢慢吐氣，身體慢慢安靜下來。'
      : item.id === 'furn-18' && !opts.idle
        ? heightChartLine() // v6.53 H3：站到尺旁邊，台詞依記號數（新記號第一次「點」才說出來，閒置自己去看不消耗）
        : (getAgeBand() === '45' && item.useLineYoung ? item.useLineYoung : (item.useLine || item.line));
    if (bubble) bubble.textContent = line;
    setBubbleOverride(8000);
    spawnPetParticle(item.id === 'furn-01' ? '💤' : item.emoji);
    if (opts.tone !== false) playTone([587, 784], 0.1); // 音量／音數走晚間政策
    panHouseToFurniture(pl); // v6.69：家具在寬房間畫面外先滑過去
    movePetToFurniture(item, furnitureUseTarget(item, pl), pose);
    return true;
  }
  function movePetToFurniture(item, target, pose) {
    const wrap = $('petAvatarWrapper');
    if (!wrap) return;
    cancelFurnitureVisit(); // 連點另一件家具：從當下位置改去新的，不跳回原地
    const saved = getPetScenePos(state.pet.sceneId);
    const curX = parseFloat(wrap.style.left), curY = parseFloat(wrap.style.top);
    const from = { x: Number.isFinite(curX) ? curX : saved.x, y: Number.isFinite(curY) ? curY : saved.y };
    const visit = { id: item.id, raf: null, timer: null, target };
    furnitureVisit = visit;
    const arrive = () => {
      if (furnitureVisit !== visit) return;
      wrap.style.left = target.x + '%';
      wrap.style.top = target.y + '%';
      wrap.classList.toggle('pet-on-furniture', !!item.useSit); // 坐／躺上去稍微縮小，配合家具大小
      savePetScenePos('home', target.x, target.y); // 留在家具旁邊，不自動走回去（房間是牠的家）
      positionPetOverlays();
      renderFurniture(); // 到了新位置，前後層依當下 y 重分（坐在床裡、站在書桌後）
      showMainPetGif(pose, 4500); // 姿勢 GIF（晚間 showMainPetGif 自己 cap 2 秒、只播安靜動作）
      // 在家具上待一會兒就站好（縮小還原），位置不動；孩子隨時點別的都會先讓路
      visit.timer = setTimeout(() => { if (furnitureVisit === visit) cancelFurnitureVisit(); }, 12000);
    };
    const dist = Math.hypot(target.x - from.x, target.y - from.y);
    if (prefersReducedMotion() || dist < 2) { arrive(); return; } // 減少動態：直接到位，不滑動
    if (!phaseAtLeast(getDayPhase(), 'quieting') && dist > 8) showMainPetGif('run', 1400); // 白天走過去的樣子；晚間不跑
    const duration = Math.min(Math.max(dist * 20, 650), 1400); // 慢慢走，不衝（速度不是示範重點）
    const startedAt = performance.now();
    const step = (now) => {
      if (furnitureVisit !== visit) return;
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOut，起步停下都輕
      wrap.style.left = (from.x + (target.x - from.x) * eased) + '%';
      wrap.style.top = (from.y + (target.y - from.y) * eased) + '%';
      positionPetOverlays(); // 玩具鈕／睡眠徽章跟著走
      if (t < 1) visit.raf = requestAnimationFrame(step);
      else { visit.raf = null; arrive(); }
    };
    visit.raf = requestAnimationFrame(step);
  }
  // 閒置自己去家具待著（低頻）：7–9 歲（年齡段非 4–5）才自己選，4–6 歲一鍵點家具就去；
  // 晚間只去安靜家具（床／書桌／椅子／地毯／沙發／書架／檯燈），儀式段只去床。
  function maybeIdleFurnitureVisit() {
    if (!isHomeScene() || arrangeAdjusting || tuneAdjusting || furnitureVisit) return false;
    if (getAgeBand() === '45') return false;
    const phase = getDayPhase();
    const QUIET_IDLE = ['furn-01', 'furn-02', 'furn-03', 'furn-04', 'furn-06', 'furn-07', 'furn-09'];
    const placed = ensureFurnitureState().placed
      .map((pl) => furnitureItem(pl.id))
      .filter(Boolean)
      .filter((item) => {
        if (phaseAtLeast(phase, 'ritual')) return item.id === 'furn-01';
        if (phaseAtLeast(phase, 'quieting')) return QUIET_IDLE.includes(item.id);
        return true;
      });
    if (!placed.length) return false;
    let pool = placed.filter((item) => item.id !== lastIdleFurnitureId);
    if (!pool.length) pool = placed;
    const item = pool[Math.floor(Math.random() * pool.length)];
    lastIdleFurnitureId = item.id;
    return interactWithFurniture(item, { idle: true, tone: false }); // 自己去待著不出聲，不打斷孩子
  }

  function renderSchedulePane() {
    const doneDaily = state.quests.filter((q) => q.status === 'done').length;
    $('statTodayDone').textContent = `${doneDaily} / ${state.quests.length}`;
    $('statTotalFocusMin').textContent = `${state.focusMinutesTotal || 0} 分鐘`;

    // Last 7 days check-in
    const days = [];
    const dayNames = ['日', '一', '二', '三', '四', '五', '六'];
    let streakCount = 0;
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const log = state.dailyLog[key];
      const active = log && log.doneCount > 0;
      if (active) streakCount += 1;
      days.push({ label: dayNames[d.getDay()], dateNum: d.getDate(), active, count: log ? log.doneCount : 0, isToday: i === 0 });
    }
    $('statStreakDays').textContent = `${streakCount} 天`;

    $('weeklyCheckinGrid').innerHTML = days.map((d) => `
      <div class="rounded-2xl p-2 text-center border ${d.isToday ? 'border-teal-400 bg-teal-50/60' : 'border-slate-100 bg-slate-50/60'}">
        <div class="text-xs font-bold text-slate-600">週${d.label}</div>
        <div class="text-lg my-0.5">${d.active ? '⭐' : '⚪'}</div>
        <div class="text-xs font-black ${d.active ? 'text-amber-700' : 'text-slate-500'}">${d.active ? `${d.count} 項` : `${d.dateNum}日`}</div>
      </div>
    `).join('');

    // Chronological Daily Timeline
    const groups = ['morning', 'noon', 'afterschool', 'bedtime'];
    $('dailyTimelineContainer').innerHTML = groups.map((g) => {
      const meta = Items.ROUTINE_META[g];
      const items = state.quests.filter((q) => q.routine === g).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      if (items.length === 0) return '';
      return `
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black px-2.5 py-1 rounded-full ${meta.badgeClass}">${meta.label}</span>
            <span class="text-xs font-semibold text-slate-500">${meta.range}</span>
          </div>
          <div class="pl-3 border-l-2 border-amber-200 space-y-2">
            ${items.map((q) => `
              <div class="flex items-center justify-between bg-slate-50/80 rounded-2xl px-3.5 py-2.5">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="text-sm font-black text-slate-500 tabular-nums w-12 shrink-0">${escapeHtml(q.time || '--:--')}</span>
                  <span class="text-lg shrink-0">${escapeHtml(q.icon)}</span>
                  <span class="text-sm font-bold truncate ${q.status === 'done' ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(q.title)}</span>
                </div>
                <span class="text-sm font-black shrink-0 ${q.status === 'done' ? 'text-emerald-600' : q.status === 'pending' ? 'text-amber-600' : 'text-slate-400'}">
                  ${q.status === 'done' ? '✅ 完成' : q.status === 'pending' ? '⏳ 待審' : '⬜ 未完成'}
                </span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  const IDEA_CAT_META = {
    pet: { label: '🐾 幻想寵物', badge: 'bg-sky-100 text-sky-800' },
    toy: { label: '🧸 新玩具', badge: 'bg-amber-100 text-amber-800' },
    outfit: { label: '👗 新服飾', badge: 'bg-pink-100 text-pink-800' }
  };

  function renderWishlistPane() {
    // v6.18 專家 review P1-4：公開許願池收在爸爸媽媽後面 — 孩子畫面只看到一把鎖
    const parentModeOn = !$('parentView').classList.contains('hidden');
    document.querySelectorAll('.wish-subtab-btn').forEach((btn) => {
      const isAct = btn.dataset.wishTab === activeWishSubtab;
      btn.className = `wish-subtab-btn py-2 px-3 rounded-xl text-xs sm:text-sm font-black transition ${
        isAct ? 'bg-violet-600 text-white shadow-xs' : 'text-slate-600 hover:bg-violet-50'
      }`;
      if (btn.dataset.wishTab === 'designer') btn.textContent = parentModeOn ? '🪄 許願新寵物／新玩具' : '🔒 許願新寵物／新玩具';
    });
    $('wishFamilySubpane').classList.toggle('hidden', activeWishSubtab !== 'family');
    $('wishDesignerSubpane').classList.toggle('hidden', activeWishSubtab !== 'designer');
    const wishLocked = activeWishSubtab === 'designer' && !parentModeOn && !devUnlocked(); // v6.29 開發者測試：全部限制打開時，孩子也能開許願池
    const lockEl = $('wishDesignerLock');
    if (lockEl) lockEl.classList.toggle('hidden', !wishLocked);
    const contentEl = $('wishDesignerContent');
    if (contentEl) contentEl.classList.toggle('hidden', wishLocked);

    const approved = state.wishlist.filter((w) => w.status === 'approved');
    const pending = state.wishlist.filter((w) => w.status === 'pending_price');
    const redeemed = state.wishlist.filter((w) => w.status === 'redeemed');

    $('approvedWishList').innerHTML = approved.length === 0
      ? `<div class="sm:col-span-2 text-center py-6 bg-white rounded-2xl border border-dashed border-slate-200 text-xs font-bold text-slate-500">目前還沒有可兌換的願望，快許一個吧！</div>`
      : approved.map((w) => {
        // v6.71 QA core P1-2：cost 缺失／非有限數時不算可兌換（舊版 coins < undefined 為 false 會扣成 NaN）
        const costOk = Number.isFinite(Number(w.cost)) && Number(w.cost) > 0;
        const cost = costOk ? Number(w.cost) : 0;
        const coinsNow = Number.isFinite(Number(state.coins)) ? Number(state.coins) : 0;
        const canAfford = costOk && coinsNow >= cost;
        const armed = canAfford && shopBuyArm.key === 'wish:' + w.id; // v6.71：兩段確認第一下，琥珀色＋問一句（沿用商店模式）
        // v6.19 專家 review P2-7：進度用孩子聽得懂的話說（再做幾個任務就能換）＋一條進度條
        const tasksNeeded = Math.max(1, Math.ceil((cost - coinsNow) / 15)); // v6.23：平均一個任務約 14.3 顆星幣
        const progressPct = costOk ? Math.min(100, Math.round((coinsNow / cost) * 100)) : 0;
        return `
          <div class="bg-white border border-violet-100 rounded-3xl p-4 shadow-xs space-y-2.5">
            <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <span class="text-3xl shrink-0">${escapeHtml(w.icon || '🎁')}</span>
              <div class="min-w-0">
                <h4 class="text-sm font-black text-slate-800 truncate">${escapeHtml(w.title)}</h4>
                <div class="text-xs font-bold text-amber-700 mt-0.5">${costOk ? `需要 ⭐ ${cost} 星幣` : '價格還沒設定好，請媽媽幫忙看一下'}</div>
              </div>
            </div>
            <button type="button" data-action="redeem-wish" data-id="${escapeHtml(w.id)}" class="shrink-0 px-3.5 py-2 rounded-full text-sm font-black transition ${
              armed ? 'bg-amber-400 hover:bg-amber-500 text-amber-950 shadow-xs active:scale-95' : canAfford ? 'bg-violet-600 hover:bg-violet-700 text-white shadow-xs active:scale-95' : 'bg-slate-100 text-slate-500 active:scale-95'
            }">${armed ? `再點一次兌換 ⭐ ${cost}` : canAfford ? '立即兌換' : costOk ? `再做 ${tasksNeeded} 個任務就能換！` : '請媽媽設定價格'}</button>
            </div>
            <div class="h-2.5 bg-violet-100 rounded-full overflow-hidden"><div class="h-full bg-violet-500 rounded-full transition-all" style="width: ${progressPct}%"></div></div>
          </div>
        `;
      }).join('');

    $('pendingWishSection').classList.toggle('hidden', pending.length === 0);
    $('pendingWishList').innerHTML = pending.map((w) => `
      <div class="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 flex items-center gap-3">
        <span class="text-2xl">${escapeHtml(w.icon || '🌟')}</span>
        <div class="flex-1">
          <div class="text-sm font-black text-slate-800">${escapeHtml(w.title)}</div>
          <div class="text-[11px] font-bold text-amber-700">等待媽媽到家長模式設定星幣價格中...</div>
        </div>
      </div>
    `).join('');

    $('redeemedWishSection').classList.toggle('hidden', redeemed.length === 0);
    $('redeemedWishList').innerHTML = redeemed.map((w) => `
      <div class="bg-emerald-50 border-2 border-dashed border-emerald-300 rounded-2xl p-3.5 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <span class="text-2xl">${escapeHtml(w.icon || '🎟️')}</span>
          <div>
            <div class="text-sm font-black text-emerald-900">${escapeHtml(w.title)}</div>
            <div class="text-[11px] font-bold text-emerald-700">🎟️ 已兌換獎勵券・出示給媽媽使用</div>
          </div>
        </div>
      </div>
    `).join('');

    renderShopUndoRow(); // v6.71：願望頁也有反悔按鈕（不用跨頁去小屋找）
    const ideas = state.gameIdeas || [];
    updatePublicUI();
    $('gameIdeasList').innerHTML = ideas.length === 0
      ? `<div class="sm:col-span-2 text-center py-8 bg-white rounded-3xl border border-dashed border-sky-200 text-xs sm:text-sm font-bold text-slate-500">還沒有許願新寵物或新玩具喔！點上方按鈕用說的告訴設計師吧～<br><span class="text-[11px] text-slate-400">這是公開許願池，不用家庭碼，大家都能看到你的點子 ✨</span></div>`
      : ideas.map((idea) => {
        const meta = IDEA_CAT_META[idea.category] || IDEA_CAT_META.pet;
        const liked = !!idea.liked;
        const likes = Number(idea.likes) || 0;
        return `
          <div class="bg-white border ${idea.done ? 'border-emerald-200 bg-emerald-50/40' : 'border-sky-100'} rounded-3xl p-4 shadow-xs flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <span class="text-3xl shrink-0">${escapeHtml(idea.icon || '🦄')}</span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 mb-0.5">
                  <span class="text-[10px] font-black px-2 py-0.5 rounded-full ${meta.badge}">${meta.label}</span>
                  ${idea.done ? `<span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">✨ 已實現！</span>` : ''}
                </div>
                <div class="text-sm font-black text-slate-800">${escapeHtml(idea.title)}</div>
                <div class="text-[11px] font-bold text-slate-400 mt-0.5">🌍 公開許願池・大家都看得到</div>
              </div>
            </div>
            <button type="button" data-action="like-idea" data-id="${escapeHtml(idea.id)}" class="shrink-0 flex flex-col items-center px-2.5 py-1.5 rounded-2xl ${liked ? 'bg-rose-100 text-rose-600' : 'bg-slate-50 text-slate-500 hover:bg-rose-50'} transition active:scale-95">
              <span class="text-lg leading-none">${liked ? '❤️' : '🤍'}</span>
              <span class="text-[11px] font-black mt-0.5">${likes}</span>
            </button>
          </div>
        `;
      }).join('');
  }

  // v6.15 報告 Medium：家長 30 秒教學卡 — 每張一個做法、一句可以直接說的話（家長專用）
  const PARENT_TEACHING_CARDS = [
    { id: 'one-thing', icon: '☝️', title: '一次只說一件事', principle: '孩子一次只能記住一個指令，說多了等於沒說。', script: '先走到他面前，蹲下來，看著他的眼睛說：先把鞋子放好。等他做完，再說下一件。' },
    { id: 'approach-first', icon: '👣', title: '先靠近，再說話', principle: '隔著房間喊是聽不進去的，先讓他看到你。', script: '走過去，輕輕碰一下他的肩膀，等他看你，再說：現在去刷牙。' },
    { id: 'when-then', icon: '🔀', title: '先…再…，不要用威脅', principle: '把要求變成順序，孩子知道做完就能得到想要的。', script: '先把玩具收好，再去玩水槍。先做到的事，再得到想要的。' },
    { id: 'specific-praise', icon: '💬', title: '讚美要具體，不要只說好棒', principle: '說出他做了什麼，他才知道下次怎麼做。', script: '你自己把鞋子排整齊了，好仔細！說出具體行為，比說一百次好棒還有用。' },
    { id: 'stuck-emotion', icon: '💛', title: '卡住時先接住情緒，再解決問題', principle: '情緒平靜了，大腦才能找第一步。', script: '看起來有點難對不對？沒關係，我們一起切小一點，先做第一步就好。' },
    { id: 'transition-warning', icon: '⏰', title: '轉換前先預告', principle: '給大腦煞車的距離，停下來才不會那麼難。', script: '再玩五分鐘，我們就要去洗澡了。五分鐘後再提醒一次：時間到囉，去洗澡。' },
    { id: 'two-choices', icon: '✌️', title: '選擇不要超過兩個', principle: '選擇太多會讓孩子卡住，兩個剛剛好。', script: '你想先刷牙還是先換睡衣？選一個，我們就開始。' },
    { id: 'fixed-routine', icon: '🔁', title: '每天固定順序', principle: '順序固定，大腦就不用每次重新想下一步。', script: '每天回家都一樣：鞋子、洗手、喝水。順序固定了，他就不用一直問接下來要做什麼。' },
    { id: 'move-first', icon: '🏃', title: '先動一動，再坐下來', principle: '身體動過了，比較坐得住。', script: '先跳十下、跑一圈，再坐下來寫功課。身體動過了，腦袋比較能專心。' },
    { id: 'visual-reminder', icon: '🖼️', title: '用圖卡代替一直提醒', principle: '一直催會變成背景音，看到的提示才會被記住。', script: '把步驟貼在牆上，他做完一項就打勾。媽媽不用一直催，他自己看得到進度。' },
    { id: 'finish-before-correct', icon: '✏️', title: '先讓他做完，再糾正', principle: '一直打斷會讓他不想做，做完再一起看。', script: '他寫錯字先不要急著擦，等他寫完再說：這裡我們一起看一下。' },
    { id: 'bedtime-ritual', icon: '🌙', title: '睡前固定儀式', principle: '每天一樣的睡前流程，大腦就知道要睡覺了。', script: '洗澡、收玩具、尿尿、刷牙、聽故事。每天一樣，他會自己走到下一步。' },
    { id: 'body-double', icon: '👨‍👩‍👧', title: '陪他做，不要只在旁邊看', principle: '大人坐在旁邊做自己的事，孩子就比較不會分心。', script: '你坐在旁邊看書或工作，他寫功課就比較坐得住。陪著，就是幫忙。' },
    { id: 'consequence-first', icon: '⚖️', title: '後果先講好，不要事後大聲', principle: '先說清楚，事後就不用靠生氣來執行。', script: '先說好：玩具不收，明天就不能玩。說到做到，事後不用大聲，他也會記得。' },
    { id: 'daily-win', icon: '🏅', title: '每天留一件「我做到了」', principle: '每天都有一件成功的事，孩子才願意繼續挑戰。', script: '每天找一件他做得到的小事，讓他完成，再具體稱讚他。今天，你做到了什麼？' },
    { id: 'parent-calm', icon: '🫁', title: '自己快生氣了，先冷靜', principle: '家長先穩住，孩子才穩得住。', script: '覺得快要生氣了，先離開現場三十秒，深呼吸，再回來跟他說話。' },
    { id: 'name-feeling', icon: '🏷️', title: '幫情緒取名字', principle: '先幫感覺說出名字，情緒才會慢慢變小。', script: '你現在臉紅紅、手握得緊緊的，看起來很生氣，是因為積木倒了嗎？生氣沒關係，我們先深呼吸，等心情平靜一點，再一起想辦法。' },
    { id: 'ask-first', icon: '🤝', title: '先問他的想法，再一起想辦法', principle: '孩子拒絕時先聽他的困難，再說大人的擔心，最後一起想辦法。', script: '我注意到你不想寫功課，可以先告訴我，是太難了，還是你很累呢？我也有點擔心功課寫不完，我們一起想一個都好過的辦法吧。' },
    { id: 'homework-chunks', icon: '⏱️', title: '功課切成小塊，計時器來幫忙', principle: '功課切小段、每段用看得見的計時器，中間起來動一動。', script: '我們先看今天的功課有哪幾樣，我把計時器放在這裡，寫十到十五分鐘就休息一下，動一動再回來，寫完一樣就自己打勾。' },
    { id: 'self-check', icon: '✅', title: '讓孩子自己打勾', principle: '早上照圖卡順序做，做完一項孩子自己打勾。', script: '早上我們照著圖卡，一樣一樣來，穿衣服、吃早餐、刷牙，你做完一樣就自己打勾，打勾完我們就出門，不用媽媽一直提醒你。' },
    { id: 'timer-bad-guy', icon: '📺', title: '關螢幕，讓計時器當壞人', principle: '螢幕時間到之前先約好結束方式，讓計時器響了就關。', script: '再看五分鐘，計時器響了我們就關掉平板，先選好等一下要玩什麼，關掉以後我們就去玩積木，你可以自己按掉開關。' },
    { id: 'sibling-mediate', icon: '👫', title: '吵架時不當裁判，先聽兩邊', principle: '手足吵架先分開冷靜，不急著判誰對誰錯。', script: '我看到你們兩個都很生氣，先分開冷靜一下，等一下再慢慢說。你先說你想要什麼，再聽聽弟弟想要什麼，我們一起想辦法。' },
    { id: 'teacher-team', icon: '🏫', title: '跟老師當隊友，先說孩子的好', principle: '開學早就跟老師說孩子擅長什麼、什麼方法有用。', script: '明天去學校，我會先跟老師說你很會幫忙，也會說你需要多一點時間，我們一起讓老師更了解你。' },
    { id: 'stop-brake', icon: '🛑', title: '等一等，練習踩煞車', principle: '想衝動做的時候，先停一下、數到十、深呼吸，再說或再做。', script: '我知道你很想馬上玩，我們先數到十，吸一口氣，再慢慢說你想要什麼。等一等不是不可以玩，是讓我們先想一想再做。' },
    { id: 'think-aloud', icon: '🗣️', title: '把心裡的話說出來', principle: '大人先把步驟大聲說出來示範，孩子再小聲說給自己聽。', script: '媽媽先說給你聽，我先把書拿出來，再把鉛筆放好，然後寫第一題。你也可以小聲說給自己聽，一步一步慢慢做。' },
    { id: 'fade-rewards', icon: '🌱', title: '獎勵慢慢變少，成就感留下來', principle: '貼紙、點數一開始可以幫忙，但要慢慢減少，同時多用口頭肯定。', script: '這個星期你自己記得收書包，貼紙我們慢慢不用了，因為你已經會自己做了。媽媽看到你長大了，這比貼紙更厲害。' },
    { id: 'daily-exercise', icon: '⚽', title: '每天固定放電，運動不是獎勵', principle: '每天固定時間讓身體動夠、玩夠，運動是每天的需要。', script: '吃完點心，我們先去公園跑一跑、騎腳踏車，等身體動夠了，頭腦會比較清楚，回家寫功課也會比較容易專心。' },
    { id: 'screen-free-hour', icon: '😴', title: '睡前一小時，關掉所有螢幕', principle: '睡前一小時不看螢幕、不玩太刺激的遊戲，讓頭腦慢慢安靜下來。', script: '再過一個小時就要睡覺了，我們現在就把平板收起來，關掉螢幕，讓眼睛和頭腦休息，明天早上起床才會有精神。' },
    { id: 'public-meltdown', icon: '🛟', title: '在外面發脾氣，先帶到安靜角落', principle: '在外面情緒爆發時，先顧安全、移到安靜處、少說話、慢慢陪。', script: '這裡人很多，我知道你很不舒服，我們先走到旁邊安靜的地方，媽媽陪著你，等你呼吸慢下來，我們再慢慢說。' },
    { id: 'praise-effort', icon: '💪', title: '讚美他怎麼努力，不是聰不聰明', principle: '讚美孩子用的方法、花的力氣和不放棄的過程。', script: '你剛才那一題想了很久都沒有放棄，還試了另外一個方法，這種一直試試看的精神，真的很厲害，媽媽都看到了。' },
    { id: 'repair-apology', icon: '🩹', title: '媽媽剛剛太大聲了，對不起', principle: '發完脾氣冷靜後，主動回去道歉，不加「但是」。', script: '對不起，媽媽剛剛太大聲了，嚇到你了，那是媽媽沒有控制好，不是你的錯。下次我生氣的時候，我會先去喝一口水，我們重新開始，好嗎？' },
    { id: 'child-led-time', icon: '🎨', title: '每天留十分鐘，孩子說了算', principle: '每天留十分鐘由孩子主導遊戲，家長跟著玩、不指揮、不糾正。', script: '現在這十分鐘是你的時間，你想玩什麼就玩什麼，媽媽跟著你玩，不會一直教你，你只要開心玩，媽媽在旁邊陪你。' },
    // v6.19 專家 review P2-7：每天至少留一個伸手就換得到的獎勵，不然星幣只會越存越遠
    { id: 'one-reachable-reward', icon: '🍦', title: '每天留一個換得到的獎勵', principle: '獎勵清單裡每天至少要有一個孩子做一、兩個任務就換得到的，不然星幣只會越存越遠，孩子就不想存了。', script: '你看，冰淇淋只要 40 顆星星，你今天做兩個任務就能換到！先換一個小獎勵開心一下，大獎勵我們慢慢存。' }
  ];

  function renderParentView() {
    // v6.7：家長每週總結在最上面
    renderWeeklySummary();
    // v6.12 Gemini P4：情境模板 — 一鍵套用 + 家長 10 秒錄音
    const scenarioVoices = getScenarioVoices();
    $('parentScenarioList').innerHTML = Object.values(SCENARIOS).map((sc) => {
      const hasVoice = !!scenarioVoices[sc.id];
      const isActive = !!(state.activeScenario && state.activeScenario.id === sc.id);
      const isRecording = recordingScenarioId === sc.id;
      return `
        <div class="bg-slate-50/70 border border-slate-200 rounded-2xl p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-sm font-black text-slate-800">${sc.icon} ${sc.name}</div>
            <span class="text-[11px] font-black bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">${sc.windowMin} 分鐘</span>
          </div>
          <div class="text-xs font-bold text-slate-500 mt-1">${sc.desc}</div>
          <div class="flex flex-wrap items-center gap-1.5 mt-2">
            <button type="button" data-action="apply-scenario" data-id="${sc.id}" class="bg-teal-600 hover:bg-teal-700 text-white text-xs font-black px-3 py-1.5 rounded-full">${isActive ? '✅ 使用中' : '▶ 套用'}</button>
            ${isRecording
              ? `<button type="button" data-action="stop-scenario-record" data-id="${sc.id}" class="bg-rose-500 text-white text-xs font-black px-3 py-1.5 rounded-full">🔴 錄音中…點我停止</button>`
              : `<button type="button" data-action="record-scenario" data-id="${sc.id}" class="bg-sky-100 hover:bg-sky-200 text-sky-800 text-xs font-black px-3 py-1.5 rounded-full">🎙️ 錄一段話（10 秒）</button>`}
            ${hasVoice ? `<button type="button" data-action="play-scenario-voice" data-id="${sc.id}" class="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-black px-3 py-1.5 rounded-full">▶ 試聽</button>
            <button type="button" data-action="delete-scenario-voice" data-id="${sc.id}" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black px-3 py-1.5 rounded-full">🗑️ 刪除錄音</button>` : ''}
          </div>
        </div>`;
    }).join('');
    // v6.15 報告 Medium：家長 30 秒教學卡
    $('parentTeachingCards').innerHTML = PARENT_TEACHING_CARDS.map((c) => `
      <div class="bg-amber-50/70 border border-amber-200 rounded-2xl p-3">
        <div class="text-sm font-black text-slate-800">${c.icon} ${c.title}</div>
        <div class="text-xs font-bold text-slate-500 mt-0.5">${c.principle}</div>
        <div class="text-xs font-bold text-slate-700 mt-1.5 bg-white/70 rounded-xl p-2 leading-relaxed">「${c.script}」</div>
        <button type="button" data-action="speak-teaching-card" data-id="${c.id}" class="mt-2 bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-black px-3 py-1.5 rounded-full">🔊 聽一次（約 30 秒）</button>
      </div>`).join('');
    // 1. v5.2 P0-1：不再是「待審核才發幣」，而是「已完成、等加碼讚美」
    // 孩子完成當下星幣已經立刻給了，這裡只是家長補一個 +2 ⭐ 讚美，晚蓋也沒關係。
    const pendingDaily = state.quests.filter((q) => q.status === 'done' && (q.requiresApproval || q.withMom) && !q.stampBonusGiven).map((q) => ({ ...q, _kind: 'daily' }));
    const pendingBonus = state.bonusQuests.filter((q) => q.status === 'done' && (q.requiresApproval || q.withMom) && !q.stampBonusGiven).map((q) => ({ ...q, _kind: 'bonus' }));
    const allPending = [...pendingDaily, ...pendingBonus];
    $('parentApprovalCount').textContent = allPending.length;
    $('parentApprovalList').innerHTML = allPending.length === 0
      ? `<div class="text-xs text-slate-400 font-bold py-4 text-center">目前沒有等加碼的任務 ✨ 孩子完成時星幣已經立刻給了</div>`
      : allPending.map((item) => `
        <div class="flex items-center justify-between gap-2 bg-rose-50/60 border border-rose-100 rounded-2xl p-3">
          <div class="min-w-0">
            <div class="text-sm font-black text-slate-800 truncate">${escapeHtml(item.icon)} ${escapeHtml(item.title)}</div>
            <div class="text-[11px] font-bold text-amber-700">已完成，星幣 +${item.coins} 已立刻給・蓋章再加碼 +2 ⭐</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-action="approve-task" data-kind="${item._kind}" data-id="${escapeHtml(item.id)}" class="bg-emerald-600 text-white text-xs font-black px-3 py-1.5 rounded-full">💜 蓋章加碼 +2</button>
            <button type="button" data-action="reject-task" data-kind="${item._kind}" data-id="${escapeHtml(item.id)}" class="bg-slate-200 text-slate-700 text-xs font-bold px-2.5 py-1.5 rounded-full">不用加碼</button>
          </div>
        </div>
      `).join('');

    // 4. v6.6 Quick wins：任務量年齡模式 — 家長選年齡，主線自動留幾項核心
    document.querySelectorAll('.age-band-btn').forEach((btn) => {
      const active = btn.dataset.band === getAgeBand();
      btn.className = `age-band-btn px-3.5 py-2 rounded-full text-xs font-black border transition ${active ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    });
    const ageStatus = $('ageBandStatus');
    if (ageStatus) ageStatus.textContent = `目前：${getAgeBandLabel(getAgeBand())}。換了年齡立刻生效，主線以外的任務會移到加分區，做好一樣有星幣。`;
    document.querySelectorAll('.timer-style-btn').forEach((btn) => {
      const active = btn.dataset.style === getTimerStyle();
      btn.className = `timer-style-btn px-3.5 py-2 rounded-full text-xs font-black border transition ${active ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    });
    const timerStyleStatus = $('timerStyleStatus');
    if (timerStyleStatus) timerStyleStatus.textContent = `目前：${{ companion: '🌿 陪伴', hourglass: '⏳ 沙漏', soft: '🔢 軟數字' }[getTimerStyle()]}。不管哪一種，都不會倒數、不會停下來催、星幣都一樣。`;
    // v6.78 家長覆寫狀態（開關自己顯示目前設定，方法論第 17 條）
    document.querySelectorAll('.makeup-mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === makeupMode();
      btn.className = `makeup-mode-btn px-3.5 py-2 rounded-full text-xs font-black border transition ${active ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    });
    document.querySelectorAll('.makeup-quiet-btn').forEach((btn) => {
      const active = Number(btn.dataset.min) === makeupQuietMin();
      btn.className = `makeup-quiet-btn px-3.5 py-2 rounded-full text-xs font-black border transition ${active ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    });
    const makeupStatus = $('makeupModeStatus');
    if (makeupStatus) makeupStatus.textContent = makeupMode() === 'all-day'
      ? '目前：全天浮出。補做小條白天一直提醒，晚間降溫後收起；星幣全額。'
      : `目前：過 ${makeupQuietMin() === 1020 ? '17:00' : '12:00'} 安靜收起。小條不再催，任務留在「看全部」想做仍可做、星幣全額；不預告倒數。`;
    const breatheVoiceBtn = $('btnToggleBreatheVoice');
    if (breatheVoiceBtn) {
      const on = breatheVoiceOn();
      breatheVoiceBtn.textContent = on ? '🫧 呼吸語音：開著（點我關閉）' : '🫧 呼吸語音：關著（點我打開）';
      breatheVoiceBtn.className = `px-3.5 py-2 rounded-full text-xs font-black border transition ${on ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    }
    const breatheVoiceStatus = $('breatheVoiceStatus');
    if (breatheVoiceStatus) breatheVoiceStatus.textContent = breatheVoiceOn()
      ? '深呼吸會用聲音帶著吸氣、吐氣，晚間自動換晚安版；呼吸視窗裡的喇叭也能開關。'
      : '深呼吸只看圓圈縮放，不出聲；任務朗讀不受影響。';

    // v6.49 家長圖鑑完整清單＋每週新品開關狀態（開關自己顯示開／關，方法論第 17 條）
    ensureDexSeen();
    const dexList = $('parentDexList');
    if (dexList) {
      dexList.innerHTML = (Pets.PET_CATALOG || []).map((p) => {
        const stg = dexStageOf(p.id);
        const dates = (state.dexSeen[p.id] && state.dexSeen[p.id].dates) || {};
        const dateText = [1, 2, 3].filter((n) => dates[n]).map((n) => `第${['一', '二', '三'][n - 1]}階段 ${dates[n]}`).join('・');
        return `<div class="flex items-center justify-between gap-2 bg-slate-50/70 border border-slate-200 rounded-xl px-3 py-2">
          <span class="text-xs font-black text-slate-800">${escapeHtml(getPetName(p.id))}</span>
          <span class="text-[11px] font-bold text-slate-500 text-right">${stg === 0 ? '還沒一起玩過' : `亮了 ${stg} 格${dateText ? '・' + escapeHtml(dateText) : '（舊紀錄回填，無日期）'}`}</span>
        </div>`;
      }).join('');
    }
    const weeklyBtn = $('btnToggleWeeklyItems');
    if (weeklyBtn) {
      const on = weeklyItemsOn();
      weeklyBtn.textContent = on ? '🌿 每週新品：開著（點我暫停）' : '🌿 每週新品：暫停中（點我打開）';
      weeklyBtn.className = `px-3.5 py-2 rounded-full text-xs font-black border transition ${on ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    }
    const weeklyStatus = $('weeklyItemsStatus');
    if (weeklyStatus) {
      const spot = currentSpotlightItem();
      weeklyStatus.textContent = !weeklyItemsOn()
        ? '暫停中：商店不出現新朋友卡，已經買的都還在；恢復後從本週的接續，不會一次倒出好幾件。'
        : spot ? `本週的新朋友是「${spot.name}」（⭐ ${spot.cost}），之後永久可買、永不下架。`
        : '現在沒有聚光中的新品，下一件會在週一安靜出現在商店最上方。';
    }

    // v6.50 H1 家長家具開關狀態（開關自己顯示開／關）
    const furnBtn = $('btnToggleFurniture');
    if (furnBtn) {
      const on = furnitureOn();
      furnBtn.textContent = on ? '🛋️ 家具商店與佈置：開著（點我暫停）' : '🛋️ 家具商店與佈置：暫停中（點我打開）';
      furnBtn.className = `px-3.5 py-2 rounded-full text-xs font-black border transition ${on ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    }
    const furnStatus = $('furnitureStatus');
    if (furnStatus) {
      const furn = ensureFurnitureState();
      furnStatus.textContent = !furnitureOn()
        ? `暫停中：孩子看不到家具商店與佈置按鈕；已擁有的 ${furn.owned.length} 件、已擺的 ${furn.placed.length} 件都還在小屋裡。`
        : `家具只在溫暖小屋出現（出門玩不帶家具）。已擁有 ${furn.owned.length} 件、地上擺了 ${placedCounts(furn).floor}/${FURNITURE_MAX_PLACED} 件、牆上掛了 ${placedCounts(furn).wall}/${WALL_MAX_PLACED} 件。暫停會連房間牆面／地板商店一起收起，已換的皮留著。`;
    }

    // v6.56 紙娃娃家長開關狀態（開關自己顯示開／關）
    const pdBtn = $('btnTogglePaperdoll');
    if (pdBtn) {
      const pdOn = ensurePaperdollState().enabledPets.length > 0; // v6.56：開關涵蓋全部 7 隻
      pdBtn.textContent = pdOn ? '🌱 紙娃娃新造型：開著（點我關閉）' : '🌱 紙娃娃新造型：關著（點我打開試用）';
      pdBtn.className = `px-3.5 py-2 rounded-full text-xs font-black border transition ${pdOn ? 'bg-teal-600 text-white border-teal-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-teal-50'}`;
    }
    const pdStatus = $('paperdollStatus');
    if (pdStatus) {
      pdStatus.textContent = ensurePaperdollState().enabledPets.length > 0
        ? '全部 7 位朋友、每個階段都用分層新造型，帽子眼鏡衣服戴得更準，睡覺會閉眼睛。已買的配件與微調都還在。'
        : '關著：全部朋友照舊造型。打開後 7 位朋友都換新造型，不喜歡隨時關回來，東西一樣不少。';
    }

    // 2. Pending Wish Pricing
    const pendingWishes = state.wishlist.filter((w) => w.status === 'pending_price');
    $('parentWishPricingCount').textContent = pendingWishes.length;
    $('parentWishPricingList').innerHTML = pendingWishes.length === 0
      ? `<div class="text-xs text-slate-400 font-bold py-4 text-center">沒有待定價的新願望 🎁</div>`
      : pendingWishes.map((w) => `
        <div class="bg-violet-50/70 border border-violet-200 rounded-2xl p-3 space-y-2">
          <div class="text-sm font-black text-slate-800">${escapeHtml(w.icon || '🎁')} ${escapeHtml(w.title)}</div>
          <div class="flex items-center gap-2">
            <input type="number" min="10" max="1000" step="10" value="80" id="priceInput_${escapeHtml(w.id)}" class="w-24 px-2.5 py-1.5 rounded-xl border border-violet-200 text-xs font-black bg-white" />
            <span class="text-xs font-bold text-slate-600">星幣</span>
            <button type="button" data-action="price-wish" data-id="${escapeHtml(w.id)}" class="ml-auto bg-violet-600 text-white text-xs font-black px-3 py-1.5 rounded-full">核准上架</button>
          </div>
        </div>
      `).join('');

    // 3. v5.7 P0-5：家長切更小 / 合併步驟 — 一步只做一個動作，最多 4 步
    $('parentStepTuneList').innerHTML = state.quests.map((q) => {
      const steps = Array.isArray(q.steps) ? q.steps : [];
      return `
        <div class="bg-slate-50/70 border border-slate-200 rounded-2xl p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-sm font-black text-slate-800 min-w-0 truncate">${escapeHtml(q.icon)} ${escapeHtml(q.title)}</div>
            <span class="text-[11px] font-black bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">${steps.length} 步</span>
          </div>
          <div class="text-xs font-bold text-slate-500 mt-1">${steps.map((s, i) => `${i + 1}. ${escapeHtml(s)}`).join(' → ') || '沒有分步'}</div>
          <div class="flex items-center gap-1.5 mt-2">
            <button type="button" data-action="split-step" data-id="${escapeHtml(q.id)}" class="bg-sky-100 hover:bg-sky-200 text-sky-800 text-xs font-black px-3 py-1.5 rounded-full transition active:scale-95">✂️ 切更小</button>
            <button type="button" data-action="merge-step" data-id="${escapeHtml(q.id)}" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black px-3 py-1.5 rounded-full transition active:scale-95">🔗 合併</button>
          </div>
        </div>`;
    }).join('');

    // 2.5 Kid's Game Designer Ideas — 公開許願池（不用家庭碼）
    const ideas = state.gameIdeas || [];
    $('parentIdeasList').innerHTML = ideas.length === 0
      ? `<div class="sm:col-span-2 text-xs text-slate-500 font-bold py-3 text-center bg-white/60 rounded-2xl">還沒有公開許願點子 ✨ 大家許的願都會出現在這裡</div>`
      : ideas.map((idea) => {
        const meta = IDEA_CAT_META[idea.category] || IDEA_CAT_META.pet;
        return `
          <div class="bg-white rounded-2xl p-3 border border-sky-100 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 mb-0.5">
                <span class="text-[10px] font-black px-2 py-0.5 rounded-full ${meta.badge}">${meta.label}</span>
                ${idea.done ? `<span class="text-[10px] font-black text-emerald-600">✅ 已實現</span>` : ''}
                <span class="text-[10px] font-black text-rose-500">❤️ ${Number(idea.likes) || 0}</span>
              </div>
              <div class="text-xs font-black text-slate-800 truncate">${escapeHtml(idea.icon || '🦄')} ${escapeHtml(idea.title)}</div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" data-action="toggle-idea-done" data-id="${escapeHtml(idea.id)}" class="text-[11px] font-bold px-2 py-1 rounded-full ${idea.done ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-700'}">${idea.done ? '取消' : '已實現'}</button>
              <button type="button" data-action="delete-idea" data-id="${escapeHtml(idea.id)}" class="text-[11px] font-bold text-rose-500 px-1.5">刪</button>
            </div>
          </div>
        `;
      }).join('');

    // 3. Quick Templates
    $('parentTemplateChips').innerHTML = Items.QUEST_TEMPLATES.map((t, idx) => `
      <button type="button" data-template-idx="${idx}" class="px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-xs font-bold text-slate-700 transition">
        ${t.icon} ${t.title}
      </button>
    `).join('');

    // 4. Manage Quests
    $('parentManageQuestsList').innerHTML = state.quests.map((q) => {
      const armed = deleteTaskArm.key === 'daily:' + q.id; // v6.32 QA P1-6：兩段確認第一下，紅色問一句
      return `
      <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2">
        <div class="text-xs font-bold text-slate-800 truncate">${escapeHtml(q.icon)} ${escapeHtml(q.time || '')} ${escapeHtml(q.title)} <span class="text-amber-700">(⭐${q.coins})</span></div>
        <div class="flex items-center gap-1 shrink-0">
          <span class="text-[11px] font-bold text-teal-700">🌿 陪伴時間</span>
          <button type="button" data-action="adjust-minutes" data-kind="daily" data-delta="-1" data-id="${escapeHtml(q.id)}" class="w-8 h-8 rounded-full bg-white border border-teal-200 text-teal-800 text-sm font-black">−</button>
          <span class="text-xs font-black text-slate-700 w-12 text-center">${Number(q.minutes) || 5} 分鐘</span>
          <button type="button" data-action="adjust-minutes" data-kind="daily" data-delta="1" data-id="${escapeHtml(q.id)}" class="w-8 h-8 rounded-full bg-white border border-teal-200 text-teal-800 text-sm font-black">＋</button>
          <button type="button" data-action="delete-daily" data-id="${escapeHtml(q.id)}" class="text-xs font-black shrink-0 ${armed ? 'text-white bg-rose-500 px-2 py-1 rounded-full' : 'text-rose-500 hover:text-rose-700'}">${armed ? '真的刪掉？' : '刪除'}</button>
        </div>
      </div>`;
    }).join('');

    $('parentManageBonusList').innerHTML = state.bonusQuests.map((b) => {
      const armed = deleteTaskArm.key === 'bonus:' + b.id; // v6.32 QA P1-6：兩段確認第一下，紅色問一句
      return `
      <div class="flex items-center justify-between gap-2 bg-amber-50/70 rounded-xl px-3 py-2">
        <div class="text-xs font-bold text-slate-800 truncate">${escapeHtml(b.icon)} ${escapeHtml(b.title)} <span class="text-amber-700">(⭐${b.coins})</span></div>
        <div class="flex items-center gap-1 shrink-0">
          <span class="text-[11px] font-bold text-teal-700">🌿 陪伴時間</span>
          <button type="button" data-action="adjust-minutes" data-kind="bonus" data-delta="-1" data-id="${escapeHtml(b.id)}" class="w-8 h-8 rounded-full bg-white border border-teal-200 text-teal-800 text-sm font-black">−</button>
          <span class="text-xs font-black text-slate-700 w-12 text-center">${Number(b.minutes) || 5} 分鐘</span>
          <button type="button" data-action="adjust-minutes" data-kind="bonus" data-delta="1" data-id="${escapeHtml(b.id)}" class="w-8 h-8 rounded-full bg-white border border-teal-200 text-teal-800 text-sm font-black">＋</button>
          <button type="button" data-action="delete-bonus" data-id="${escapeHtml(b.id)}" class="text-xs font-black shrink-0 ${armed ? 'text-white bg-rose-500 px-2 py-1 rounded-full' : 'text-rose-500 hover:text-rose-700'}">${armed ? '真的刪掉？' : '刪除'}</button>
        </div>
      </div>`;
    }).join('');

    // v6.32 QA P1-6：預設任務被刪掉可以補回來（自訂任務不算；補回來就是原本的預設 id，自動重置和寶箱門檻都會重新認得）
    const missingDaily = (Items.DEFAULT_QUESTS || []).filter((d) => !state.quests.some((q) => q.id === d.id)).length;
    const missingBonus = (Items.DEFAULT_BONUS_QUESTS || []).filter((d) => !state.bonusQuests.some((q) => q.id === d.id)).length;
    const missing = missingDaily + missingBonus;
    const restoreRow = $('restoreDefaultsRow');
    if (restoreRow) {
      restoreRow.innerHTML = missing > 0
        ? `<button type="button" data-action="restore-default-quests" class="w-full bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-black px-3 py-2.5 rounded-2xl transition active:scale-95">↩ 恢復預設任務（少了 ${missing} 個，點一下補回來）</button>`
        : '';
    }

    // 5. Routine Chart
    if (!$('parentView').classList.contains('hidden')) {
      renderRoutineChart();
    }

    // v6.29 情緒小練習 — 家長手動叫出清單
    renderParentPracticeList();
  }

  function renderRoutineChart() {
    const canvas = $('routineChart');
    if (!canvas || typeof Chart === 'undefined') return;
    const routines = ['morning', 'afterschool', 'bedtime'];
    const labels = ['🌅 早晨', '🏠 回家與用餐', '🌙 睡前'];
    const doneData = routines.map((r) => state.quests.filter((q) => q.routine === r && q.status === 'done').length);
    const todoData = routines.map((r) => state.quests.filter((q) => q.routine === r && q.status !== 'done').length);

    if (routineChartInstance) routineChartInstance.destroy();
    routineChartInstance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: '已完成', data: doneData, backgroundColor: '#14B8A6', borderRadius: 8 },
          { label: '未完成', data: todoData, backgroundColor: '#FDE68A', borderRadius: 8 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1 } } },
        plugins: { legend: { position: 'bottom' } }
      }
    });
  }

  function renderAll() {
    renderHeader();
    renderTabs();
    updateDevUnlockUI(); // v6.29：測試橫條跟開關按鈕的狀態跟著解鎖開關走
    renderQuestsPane();
    renderPetPane();
    renderSchedulePane();
    renderWishlistPane();
    renderParentView();
    updateCloudUI();
    if (window.lucide && window.lucide.createIcons) {
      window.lucide.createIcons();
    }
  }

  // ==================== MODALS INIT ====================
  function openKidAddQuestModal() {
    // v6.45：B−60 後不開新任務選擇，睡前只剩儀式（明天再加）
    if (phaseAtLeast(getDayPhase(), 'ritual')) { showToast('🌙 我們一起慢慢安靜下來，明天再加新任務喔！', 'info'); return; }
    // v6.24.1：每次打開都重設表單，不然上次的分鐘數／媽媽勾選會留著，孩子以為設 A 其實存 B
    $('kidQuestTitleInput').value = '';
    selectedKidIcon = '🧸';
    $('kidQuestMinutes').value = '5';
    $('kidQuestWithMom').checked = false;
    updateKidQuestCoinsPreview();
    $('kidPresetQuestsGrid').innerHTML = Items.KID_SELF_PRESETS.map((p, idx) => `
      <button type="button" data-kid-preset="${idx}" class="text-left bg-violet-50 hover:bg-violet-100 border border-violet-200/70 rounded-2xl p-2.5 text-xs font-bold text-slate-800 transition active:scale-95">
        <span class="text-base mr-1">${p.icon}</span>${p.title}
      </button>
    `).join('');
    renderKidIconPicker();
    $('kidAddQuestModal').classList.remove('hidden');
  }

  // v6.24.1：小孩加任務的即時星幣預覽（跟家長表單一樣，改分鐘／媽媽就重算）
  function updateKidQuestCoinsPreview() {
    const el = $('kidQuestCoinsPreview');
    if (!el) return;
    const coins = calcTaskCoins(Number($('kidQuestMinutes').value) || 5, $('kidQuestWithMom').checked, false);
    // v6.72 P1-4：預覽跟真的會拿到的的一致（每日上限）；到頂改圖＋讚美，不先承諾星星再少給
    const pay = Math.min(coins, kidQuestCoinsRemaining());
    el.textContent = pay > 0
      ? `做完可以拿 ⭐ ${pay} 顆星星！（自己加的任務今天最多 ${KID_QUEST_DAILY_COIN_CAP} 顆，沒有經驗值喔）`
      : `🌟⭐⭐⭐ 今天自己加的任務星星拿滿了！做完還是有大大的讚美，明天還有新的星星等你。`;
  }

  function renderKidIconPicker() {
    $('kidIconPicker').innerHTML = Items.KID_ICONS.map((ic) => `
      <button type="button" data-pick-icon="${ic}" class="w-9 h-9 rounded-xl border text-lg flex items-center justify-center transition ${
        selectedKidIcon === ic ? 'border-violet-500 bg-violet-100 scale-105' : 'border-slate-200 bg-white'
      }">${ic}</button>
    `).join('');
  }

  function openAddIdeaModal() {
    $('ideaTitleInput').value = '';
    selectedIdeaCategory = 'pet';
    selectedIdeaIcon = '🦄';
    renderIdeaCategoryButtons();
    $('ideaPresetsGrid').innerHTML = (Items.IDEA_PRESETS || []).map((p, idx) => `
      <button type="button" data-idea-preset="${idx}" class="text-left bg-sky-50 hover:bg-sky-100 border border-sky-200/70 rounded-2xl p-2.5 text-xs font-bold text-slate-800 transition active:scale-95">
        <span class="text-base mr-1">${p.icon}</span>${p.title}
      </button>
    `).join('');
    $('addIdeaModal').classList.remove('hidden');
  }

  function renderIdeaCategoryButtons() {
    document.querySelectorAll('.idea-cat-btn').forEach((btn) => {
      const active = btn.dataset.ideaCat === selectedIdeaCategory;
      btn.className = `idea-cat-btn py-2 px-2 rounded-xl border-2 text-xs font-black transition ${
        active ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-600'
      }`;
    });
  }

  function copyIdeasToClipboard() {
    const ideas = (state.gameIdeas || []).filter((i) => !i.done);
    if (ideas.length === 0) {
      showToast('目前沒有待實現的新寵物或新玩具點子喔！', 'info');
      return;
    }
    const lines = ideas.map((i, idx) => {
      const catLabel = (IDEA_CAT_META[i.category] && IDEA_CAT_META[i.category].label) || '新點子';
      return `${idx + 1}. [${catLabel}] ${i.icon || ''} ${i.title}`;
    });
    const text = `【星寵專注冒險 — 孩子許願給設計師的點子】\n${lines.join('\n')}\n（請幫我把這些新寵物或玩具加進下一版遊戲裡！）`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast('📋 已複製點子清單！直接貼到對話框給設計師就好囉！', 'success');
      }).catch(() => {
        $('copyIdeasTextarea').value = text;
        $('copyIdeasModal').classList.remove('hidden');
      });
    } else {
      $('copyIdeasTextarea').value = text;
      $('copyIdeasModal').classList.remove('hidden');
    }
  }

  function openAddWishModal() {
    $('wishTitleInput').value = '';
    $('wishPresetsGrid').innerHTML = Items.WISH_PRESETS.map((w, idx) => `
      <button type="button" data-wish-preset="${idx}" class="text-left bg-amber-50 hover:bg-amber-100 border border-amber-200/70 rounded-2xl p-2.5 text-xs font-bold text-slate-800 transition active:scale-95">
        <span class="text-base mr-1">${w.icon}</span>${w.title}
      </button>
    `).join('');
    $('addWishModal').classList.remove('hidden');
  }

  function openPetSwitchModal() {
    // v6.45：B−60 後不換寵物（高新奇選擇），現在這隻陪你睡覺
    if (phaseAtLeast(getDayPhase(), 'ritual')) { showToast(`🌙 ${state.pet.name}陪你準備睡覺，明天再換朋友喔！`, 'info'); return; }
    selectedPetTypeTemp = state.pet.typeId;
    $('petRenameInput').value = state.pet.name;
    renderPetCatalogGrid();
    $('petSwitchModal').classList.remove('hidden');
  }

  function renderPetCatalogGrid() {
    backfillDexEntry(state.pet.typeId, Pets.getEvolutionStage(state.pet.level || 1));
    $('petCatalogGrid').innerHTML = Pets.PET_CATALOG.map((p) => {
      const sel = p.id === selectedPetTypeTemp;
      // v6.24：每隻寵物在選單裡顯示「自己」的進化樣子＋自己的等級和階段
      // （現在這隻用即時等級，其他隻用 petStats，沒玩過就是 Lv.1／第一階段）
      const lv = p.id === state.pet.typeId ? state.pet.level : getPetStats(p.id).level;
      const stg = Pets.getEvolutionStage(lv);
      const img = Pets.getStageImg(p, stg);
      const displayName = p.id === state.pet.typeId ? state.pet.name : (getPetStats(p.id).name || p.defaultName);
      // v6.49 圖鑑：卡片下方 3 個階段小圖 — 亮起的顯示該階段圖，還沒長大的用半透明原圖（看得出是誰，不用問號猜）
      const dexStage = dexStageOf(p.id);
      const dexDates = (state.dexSeen[p.id] && state.dexSeen[p.id].dates) || {};
      const dexDots = [1, 2, 3].map((n) => {
        const lit = dexStage >= n;
        const pdSrc = paperdollDexImgSrc(p.id, n); // v6.56：紙娃娃底圖已量產的階段，圖鑑小圖用新造型
        return pdSrc
          ? `<img src="${pdSrc}" alt="" aria-hidden="true" class="w-8 h-8 object-contain border ${lit ? 'border-amber-300' : 'border-slate-200 opacity-35 grayscale'}" />`
          : `<img src="${Pets.getStageImg(p, n)}" alt="" aria-hidden="true" class="w-8 h-8 rounded-full object-cover border ${lit ? 'border-amber-300' : 'border-slate-200 opacity-35 grayscale'}" />`;
      }).join('');
      const pdPreview = paperdollPreviewHtml(p.id, stg, p.id === state.pet.typeId); // v6.56：分層合成預覽（目前這隻含穿搭）
      const latestDate = dexShowsNumbers() && dexStage >= 1 ? dexDateLabel(dexDates[dexStage]) : '';
      return `
        <button type="button" data-select-pet="${p.id}" class="rounded-2xl p-2.5 border-2 text-center transition ${
          sel ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white hover:border-teal-200'
        }">
          ${pdPreview || `<img src="${img}" alt="${escapeHtml(displayName)}" class="w-16 h-16 rounded-full object-cover mx-auto mb-1.5 border-2 border-white shadow-xs" />`}
          <div class="text-xs font-black text-slate-800">${escapeHtml(displayName)}</div>
          <div class="text-[10px] font-black text-violet-600">Lv.${lv}・第${['一', '二', '三'][stg - 1]}階段</div>
          <div class="text-[10px] font-bold text-slate-500">${p.element}</div>
          <div class="flex items-center justify-center gap-1 mt-1.5" aria-label="圖鑑亮了 ${dexStage} 格">${dexDots}</div>
          ${dexStage === 0 ? '<div class="text-[10px] font-bold text-slate-400 mt-0.5">以後會慢慢長大</div>' : ''}
          ${latestDate ? `<div class="text-[10px] font-bold text-amber-700 mt-0.5">${latestDate}</div>` : ''}
        </button>
      `;
    }).join('');
    // 圖鑑摘要：7–9 歲看亮格數（不看百分比、不寫差距）；全部亮了只給一句話，不設集滿獎
    const summary = $('petDexSummary');
    if (summary) {
      const lit = dexLitCount();
      summary.textContent = lit >= 21
        ? '🌟 七個朋友都長大了，你陪了牠們好久。'
        : dexShowsNumbers() ? `🐾 圖鑑亮了 ${lit} 格，朋友們一天一天慢慢長大。` : '';
    }
  }

  function openProfileModal() {
    $('profileChildName').value = state.profile.childName || '小冒險家';
    $('profileHelperName').value = state.profile.helperName || '媽媽';
    selectedAvatarTemp = state.profile.avatar || '🧑‍🚀';
    renderProfileAvatars();
    $('profileModal').classList.remove('hidden');
  }

  function renderProfileAvatars() {
    $('profileAvatarGrid').innerHTML = Items.CHILD_AVATARS.map((av) => `
      <button type="button" data-pick-avatar="${av}" class="w-10 h-10 rounded-full border-2 text-xl flex items-center justify-center transition ${
        selectedAvatarTemp === av ? 'border-teal-500 bg-teal-50 scale-105' : 'border-slate-200 bg-white'
      }">${av}</button>
    `).join('');
  }

  function openParentGate() {
    // v6.19 專家 review P2-6：題目變難（兩位數 × 一位數），答對還要再按住 2 秒確認
    const a = 12 + Math.floor(Math.random() * 8);
    const b = 3 + Math.floor(Math.random() * 7);
    mathExpectedAnswer = a * b;
    $('mathQuestion').textContent = `${a} × ${b} = ?`;
    $('mathAnswerInput').value = '';
    $('mathErrorMsg').classList.add('hidden');
    $('mathStep1').classList.remove('hidden');
    $('mathStep2').classList.add('hidden');
    resetHoldButton();
    $('parentGateModal').classList.remove('hidden');
    setTimeout(() => $('mathAnswerInput').focus(), 50);
  }

  // v6.19 專家 review P2-6：家長門第二道關 — 按住 2 秒確認（放開就重來）
  let holdTimer = null;
  let holdInterval = null;
  function enterParentMode() {
    $('parentGateModal').classList.add('hidden');
    $('kidView').classList.add('hidden');
    $('mobileBottomNav').classList.add('hidden');
    $('parentView').classList.remove('hidden');
    renderParentView();
  }
  function resetHoldButton() {
    clearTimeout(holdTimer);
    clearInterval(holdInterval);
    holdTimer = null;
    holdInterval = null;
    const fill = $('holdProgressFill');
    if (fill) fill.style.width = '0%';
    const btn = $('btnHoldConfirm');
    if (btn) btn.textContent = '👆 按住 2 秒確認';
  }
  function startHold() {
    resetHoldButton();
    const startedAt = Date.now();
    holdInterval = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startedAt) / 2000) * 100);
      const fill = $('holdProgressFill');
      if (fill) fill.style.width = `${pct}%`;
    }, 50);
    holdTimer = setTimeout(() => {
      resetHoldButton();
      enterParentMode();
    }, 2000);
  }

  // ==================== EVENT BINDING ====================
  document.addEventListener('click', (e) => {
    // v6.48 任務頁 P2-1：迷你星寵橫幅整塊不再跳頁（孩子想摸寵物卻被帶離任務頁）— 只有明確的「去小屋」按鈕才切換
    const target = e.target.closest('button');
    if (!target) return;

    if (target.dataset.closeModal) {
      $(target.dataset.closeModal).classList.add('hidden');
      if (target.dataset.closeModal === 'moveBreakModal') {
        clearInterval(moveBreakTimer);
        clearInterval(moveBreakMoveTimer);
        showToast(phaseAtLeast(getDayPhase(), 'quieting') ? '🌙 身體慢慢充電好了，我們安安靜靜繼續。' : '⚡ 動完了！準備好做下一步囉！', 'success');
        playPetAction(celebrationActionId(), { speak: false, tone: false }); // v6.45：慶祝動作走政策，晚間不青蛙跳
      }
      return;
    }

    if (target.classList.contains('kid-tab-btn')) {
      // v6.45：B−90 後許願池收起（避免睡前談判與新奇獎勵），星星都還在、明天再來
      if (target.dataset.tab === 'wishlist' && !getStimulationPolicy().canWish) {
        showToast('🌙 許願池休息了，明天再一起看。你的星星都還在。', 'info');
        return;
      }
      paneScrollY[activeTab] = window.scrollY;
      activeTab = target.dataset.tab;
      renderTabs();
      window.scrollTo({ top: paneScrollY[activeTab] || 0 });
      return;
    }

    if (target.classList.contains('routine-filter-btn')) {
      activeRoutineFilter = target.dataset.routine;
      renderQuestsPane();
      return;
    }

    if (target.dataset.wardrobeSlot) {
      activeWardrobeSlot = target.dataset.wardrobeSlot;
      renderWardrobe();
      return;
    }

    if (target.dataset.pickIcon) {
      selectedKidIcon = target.dataset.pickIcon;
      renderKidIconPicker();
      return;
    }

    if (target.dataset.pickAvatar) {
      selectedAvatarTemp = target.dataset.pickAvatar;
      renderProfileAvatars();
      return;
    }

    if (target.dataset.selectPet) {
      selectedPetTypeTemp = target.dataset.selectPet;
      const spec = Pets.PET_CATALOG.find((p) => p.id === selectedPetTypeTemp);
      // v6.24 P1：改名欄填「要換成的那隻」存著的名字（沒有就填預設名），不要填現在這隻的
      if (spec) $('petRenameInput').value = getPetName(selectedPetTypeTemp);
      renderPetCatalogGrid();
      return;
    }

    if (target.dataset.kidPreset !== undefined) {
      const p = Items.KID_SELF_PRESETS[Number(target.dataset.kidPreset)];
      if (p) {
        $('kidQuestTitleInput').value = p.title;
        selectedKidIcon = p.icon;
        $('kidQuestMinutes').value = String(p.minutes);
        $('kidQuestWithMom').checked = !!p.withMom;
        renderKidIconPicker();
        updateKidQuestCoinsPreview();
      }
      return;
    }

    if (target.classList.contains('wish-subtab-btn')) {
      activeWishSubtab = target.dataset.wishTab;
      renderWishlistPane();
      return;
    }

    if (target.classList.contains('idea-cat-btn')) {
      selectedIdeaCategory = target.dataset.ideaCat;
      renderIdeaCategoryButtons();
      return;
    }

    if (target.dataset.ideaPreset !== undefined) {
      const p = (Items.IDEA_PRESETS || [])[Number(target.dataset.ideaPreset)];
      if (p) {
        selectedIdeaCategory = p.category;
        selectedIdeaIcon = p.icon;
        $('ideaTitleInput').value = p.title;
        renderIdeaCategoryButtons();
      }
      return;
    }

    if (target.dataset.wishPreset !== undefined) {
      const w = Items.WISH_PRESETS[Number(target.dataset.wishPreset)];
      if (w) $('wishTitleInput').value = w.title;
      return;
    }

    if (target.dataset.templateIdx !== undefined) {
      const t = Items.QUEST_TEMPLATES[Number(target.dataset.templateIdx)];
      if (t) {
        $('newQuestTitle').value = t.title;
        $('newQuestIcon').value = t.icon;
        $('newQuestRoutine').value = t.routine;
        $('newQuestTime').value = t.time || '18:00';
        $('newQuestMinutes').value = (t.minutesByAge && t.minutesByAge[getAgeBand()]) || t.minutes; // v6.36：功課範本依年齡 10／15 分鐘
        $('newQuestTip').value = t.tip || '';
        $('newQuestWithMom').checked = !!t.withMom;
        $('newQuestApproval').checked = !!t.requiresApproval;
        updateNewQuestCoinsPreview(); // v6.23：星幣照公式自動算，不再從範本抄
      }
      return;
    }

    const action = target.dataset.action;
    const id = target.dataset.id;

    // v6.73 P1-3：佈置／微調面板按鈕跨過晚間交界也先溫和關閉，不讓翻面／大小／
    // 擺出／微調儲存等在交界後繼續生效（tick 關閉之外，互動當下再擋一道）。
    if (action && (action.startsWith('arrange-') || action.startsWith('tune-') || action === 'furniture-place')
      && closeEveningModesIfNeeded({ speak: true })) return;

    if (action === 'toggle-now-next') {
      nowNextMode = !nowNextMode;
      renderAll();
      showToast(nowNextMode ? '👀 已切換成一次只看一步模式' : '📋 已切換成看全部任務', 'info');
    } else if (action === 'speak-now') {
      const q = state.quests.find((x) => x.id === id);
      if (q) speakTask(`現在要做的是，${q.title}。${q.tip || ''}`, { button: target });
    } else if (action === 'speak-makeup') {
      // v6.44：補做卡朗讀 — 不會讀字的孩子也聽得到要補做什麼（溫柔、不催）
      // v6.77：點按當下重算當前補做再唸，不用渲染時寫死的 id（Shi：應該要放當前補做的）
      const q = getCurrentMakeupTask() || state.quests.find((x) => x.id === id);
      if (q) speakTask(`補做也可以喔，要做的是，${q.title}。${q.tip || ''}慢慢來，不用急。`, { button: target });
    } else if (action === 'speak-makeup-quiet') {
      // v6.78：過午安靜收起後在「看全部」點開補做任務的朗讀（專家句，不催）
      const q = state.quests.find((x) => x.id === id);
      if (q) speakTask(`這個是早上的事，現在想做也可以，慢慢來。要做的是，${q.title}。${q.tip || ''}`, { button: target });
    } else if (action === 'speak-sleep-tasks') {
      // v6.78：清晨睡覺畫面點按輕聲回應（兩句輪替，不裝死、不跳錯誤）
      speakSleepTasksLine(target);
    } else if (action === 'open-breathe-sleep') {
      openBreathe('long'); // 晚間／清晨自動走晚安版腳本
    } else if (action === 'open-calm-sleep') {
      openCalmSheet(); // 冷靜工具任何時間可用（v6.74 政策）
    } else if (action === 'focus-daily') openFocusTimer('daily', id);
    else if (action === 'focus-bonus') openFocusTimer('bonus', id);
    else if (action === 'quick-daily' || action === 'quick-bonus') {
      // v6.22：目前沒有按鈕用這個了（Now 卡的大完成鈕已改成 quick-daily-arm 兩段確認）— 留著以防萬一
      const kind = action === 'quick-daily' ? 'daily' : 'bonus';
      awardTaskCompletion(kind, id, false, 0);
      maybeShowMoveBreak();
      maybeShowTransition();
    } else if (action === 'quick-daily-arm' || action === 'quick-bonus-arm') {
      // v6.22 專家 review P0-1＋P1-3：兩段確認不改按鈕大小 — 只換顏色＋加脈衝，20 秒內再點一次才完成（之前是 5 秒，而且 armed 會把大按鈕縮成小藥丸）
      const kind = action === 'quick-daily-arm' ? 'daily' : 'bonus';
      const key = kind + ':' + id;
      if (quickConfirmArm.key !== key) {
        quickConfirmArm.key = key;
        clearTimeout(quickConfirmArm.timer);
        quickConfirmArm.timer = setTimeout(() => { quickConfirmArm.key = null; renderAll(); }, CONFIRM_ARM_MS);
        // v6.34 兒童 P1-8：小顆「✓ 完成」不要塞「真的做好了嗎？」把文字擠爆 — 只換顏色＋脈衝，靠 toast 說明；大顆 Now 鈕才換字
        if (target.textContent.includes('我完成了')) { const lbl = target.querySelector('.now-action-label'); if (lbl) { lbl.textContent = '真的做好了嗎？'; lbl.className = 'now-action-label fill-7'; } else target.textContent = '真的做好了嗎？'; }
        target.classList.remove('bg-emerald-500', 'hover:bg-emerald-600', 'bg-emerald-100', 'hover:bg-emerald-200', 'text-emerald-800', 'bg-white', 'hover:bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
        target.classList.add('bg-amber-500', 'hover:bg-amber-600', 'text-white', 'border-amber-500', 'animate-pulse');
        showToast('再點一次才算完成喔！', 'info');
        return;
      }
      clearTimeout(quickConfirmArm.timer);
      quickConfirmArm.key = null;
      awardTaskCompletion(kind, id, false, 0);
      maybeShowMoveBreak();
      maybeShowTransition();
    } else if (action === 'undo-complete') {
      undoTaskCompletion(target.dataset.kind || 'daily', id);
    } else if (action === 'undo-shop-purchase') {
      // v6.32 兒童 UI #3 P0-1：買錯了 120 秒內整筆退回（退錢＋收回物品）
      undoShopPurchase();
    } else if (action === 'speak-schedule') {
      // v6.18 專家 review P1-6：行程唸出來，不會讀字的孩子也能聽今天還要做什麼
      const todo = state.quests.filter((q) => q.status !== 'done').sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      if (todo.length === 0) { speakTask('今天的任務都做完啦，超棒的！', { button: target }); return; }
      speakTask('今天還要做的事有：' + todo.slice(0, 5).map((q) => `${q.time}，${q.title}`).join('。') + (todo.length > 5 ? `，還有 ${todo.length - 5} 件事喔！` : ''), { button: target });
    } else if (action === 'toggle-bonus') {
      const el = $('bonusQuestListContainer');
      const nowHidden = el.classList.toggle('hidden');
      const lbl = $('bonusToggleLabel');
      if (lbl) lbl.textContent = nowHidden ? '點我展開 ▸' : '收起來 ▾';
    }
    else if (action === 'buy-care') {
      const item = Items.CARE_ITEMS.find((c) => c.id === id);
      if (item) buyCareItem(item);
    } else if (action === 'wardrobe-item') {
      const item = spotlightCatalog().find((w) => w.id === id); // v6.53：衣櫥／家具聚光都朗讀得到
      if (!item) return;
      if (!Array.isArray(state.pet.ownedItems)) state.pet.ownedItems = [];
      if (!state.pet.equipped) state.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: null };

      if (!state.pet.ownedItems.includes(item.id)) {
        // v6.49：還沒聚光的每週新品先保密（舊畫面殘留的按鈕也買不到）；家長暫停的聚光週先休息，下一週進分類照常可買
        if (isWeeklyItem(item) && !weeklyItemReleased(item)) { showToast('🌿 這個新朋友還在路上，之後會來喔！', 'info'); return; }
        const spotNow = currentSpotlightItem();
        if (spotNow && spotNow.id === item.id && !weeklyItemsOn()) { showToast('🌿 這週的新朋友先休息，之後還會在喔，慢慢存就好。', 'info'); return; }
        // v6.45：B−90 後商店收起（已擁有的照常可換上，見下方）
        if (!getStimulationPolicy().canShop) { shopRestingToast(); return; }
        if (state.coins < item.cost) {
          showToast(`星幣還差 ${item.cost - state.coins} ⭐ 才能買「${item.name}」喔！`, 'warn');
          return;
        }
        // v6.32 兒童 UI #3 P0-1：買東西要點兩下才算數（沿用場景購買／任務完成的兩段確認模式）— 第一次點只問，20 秒內再點才扣錢
        if (shopBuyArm.key !== 'wardrobe:' + item.id) {
          shopBuyArm.key = 'wardrobe:' + item.id;
          clearTimeout(shopBuyArm.timer);
          shopBuyArm.timer = setTimeout(() => { shopBuyArm.key = null; renderWardrobe(); }, CONFIRM_ARM_MS);
          showToast(`「${item.name}」要 ${item.cost} 顆星星，你現在有 ${state.coins} 顆。再點一次就買下來喔！`, 'info');
          renderWardrobe();
          return;
        }
        clearTimeout(shopBuyArm.timer);
        shopBuyArm.key = null;
        const prevEquipped = state.pet.equipped[item.slot];
        state.coins -= item.cost;
        state.pet.ownedItems.push(item.id);
        state.pet.equipped[item.slot] = item.id;
        recordShopPurchase({ kind: 'wardrobe', id: item.id, slot: item.slot, cost: item.cost, label: item.name, prevEquipped });
        playTone([523, 659, 784], 0.16);
        fireConfetti(false);
        bouncePet();
        spawnPetParticle(item.emoji);
        if (!isPetAsleep() && !isNapping()) $('petSpeechBubble').textContent = phaseAtLeast(getDayPhase(), 'quieting') ? `換上「${item.name}」了，我們安靜陪著。` : (item.slot === 'toy' ? `哇！我有新玩具「${item.name}」了，點它跟我玩！` : `哇！換上「${item.name}」超帥氣的！`); // v6.26：睡著了不換泡泡
        // v6.3：換上新東西寵物轉圈圈秀一下
        playPetAction('spin', { tone: false, energyCost: 2 }); // v6.45：換裝秀一下活動力 −2；晚間政策自動把轉圈換成安靜動作
        commitState(true);
        renderAll(); // v6.32：買完立刻重畫 — 星幣數字、衣櫥格子、反悔按鈕都要馬上看得到
        showToast(`🎉 買下並裝備了「${item.name}」！買錯了可以在 120 秒內按「買錯了？退回」。`, 'success');
      } else {
        if (state.pet.equipped[item.slot] === item.id) {
          state.pet.equipped[item.slot] = null;
          showToast(`已先收起「${item.name}」`, 'info');
        } else {
          state.pet.equipped[item.slot] = item.id;
          playTone([587, 784], 0.12);
          bouncePet();
          spawnPetParticle(item.emoji);
          if (!isPetAsleep() && !isNapping()) $('petSpeechBubble').textContent = item.slot === 'toy' ? `點我旁邊的${item.name}一起玩吧！` : `換上「${item.name}」心情真好！`; // v6.26：睡著了不換泡泡
          showToast(`✨ 已換上「${item.name}」！`, 'success');
          // v6.3：換上新東西寵物轉圈圈秀一下
          playPetAction('spin', { tone: false, energyCost: 2 }); // v6.45：換裝秀一下活動力 −2；晚間政策自動把轉圈換成安靜動作
        }
        commitState(true);
        renderAll(); // v6.32：買／換裝完立刻重畫 — 星幣數字、衣櫥格子、反悔按鈕都要馬上看得到（以前買完不重畫，買的東西看起來還沒買）
      }
    } else if (action === 'redeem-wish') {
      // v6.45：B−90 後願望兌換收起，明天再換（星星都還在）
      if (!getStimulationPolicy().canWish) { showToast('🌙 許願池休息了，明天再一起換。你的星星都還在。', 'info'); return; }
      const wish = state.wishlist.find((w) => w.id === id);
      // v6.71 QA core P1-2：handler 自己驗狀態與價格（舊畫面殘留按鈕／同步後狀態已變也不能扣）—
      // 只有 approved 能兌換；cost 必須是有限正數，缺失時絕不扣（舊版 coins -= undefined 變 NaN 還同步出去）
      if (!wish || wish.status !== 'approved') { showToast('這個願望現在還不能兌換喔！', 'info'); return; }
      const wishCost = Number(wish.cost);
      if (!Number.isFinite(wishCost) || wishCost <= 0) { showToast('這個願望的價格還沒設定好，請媽媽幫忙看一下！', 'warn'); return; }
      if (!Number.isFinite(Number(state.coins)) || Number(state.coins) < wishCost) {
        const need = Math.max(1, Math.ceil((wishCost - (Number(state.coins) || 0)) / 15));
        showToast(`再做 ${need} 個任務就能換「${wish.title}」囉！星星都還在，慢慢存。`, 'info');
        speakTask(`再做 ${need} 個任務，就能換${wish.title}囉！星星都還在，慢慢存。`); // v6.72 P2-4 驗證：買不起可點＋說還差多少（不看字也聽得懂）
        return;
      }
      // v6.71：全站最大單筆支出（100–200）沿用商店兩段確認 — 第一下只問，20 秒內再點才扣錢
      if (shopBuyArm.key !== 'wish:' + wish.id) {
        shopBuyArm.key = 'wish:' + wish.id;
        clearTimeout(shopBuyArm.timer);
        shopBuyArm.timer = setTimeout(() => { shopBuyArm.key = null; renderWishlistPane(); }, CONFIRM_ARM_MS);
        showToast(`「${wish.title}」要 ${wishCost} 顆星星，你現在有 ${state.coins} 顆。再點一次就換成獎勵券喔！`, 'info');
        renderWishlistPane();
        return;
      }
      clearTimeout(shopBuyArm.timer);
      shopBuyArm.key = null;
      const prevStatus = wish.status;
      state.coins = Number(state.coins) - wishCost;
      wish.status = 'redeemed';
      recordShopPurchase({ kind: 'wish', id: wish.id, cost: wishCost, label: wish.title, prevStatus }); // v6.32：願望券也是購買，留收據才能反悔
      playTone([523, 659, 784, 1046], 0.2);
      fireConfetti(true);
      commitState(true);
      renderAll(); // v6.32：兌換完立刻重畫 — 星幣數字、願望卡片、反悔按鈕都要馬上看得到
      showToast(`🎟️ 兌換成功！「${wish.title}」已放進獎勵券！（120 秒內想反悔，按下面「買錯了？退回」）`, 'success');
    } else if (action === 'approve-task') {
      const kind = target.dataset.kind;
      giveStampBonus(kind, id);
    } else if (action === 'reject-task') {
      // 「不用加碼」：只是不再提醒，不扣分、不退回、不懲罰孩子
      const list = target.dataset.kind === 'bonus' ? state.bonusQuests : state.quests;
      const t = list.find((q) => q.id === id);
      if (t) {
        t.stampBonusGiven = true;
        commitState(true);
        showToast('好的，這次不用加碼，孩子已經拿到星幣了 ✨', 'info');
      }
    } else if (action === 'price-wish') {
      const wish = state.wishlist.find((w) => w.id === id);
      const priceInput = $(`priceInput_${id}`);
      const cost = Math.max(10, Number(priceInput && priceInput.value) || 80);
      if (wish) {
        wish.cost = cost;
        wish.status = 'approved';
        commitState(true);
        showToast(`✅ 已核准「${wish.title}」（${cost} 星幣）！`, 'success');
      }
    } else if (action === 'delete-daily') {
      // v6.32 QA P1-6：刪預設任務要點兩下才算數（刪掉就回不來了，先問一次）；真的刪了也能用「恢復預設任務」補回來
      if (deleteTaskArm.key !== 'daily:' + id) {
        deleteTaskArm.key = 'daily:' + id;
        clearTimeout(deleteTaskArm.timer);
        deleteTaskArm.timer = setTimeout(() => { deleteTaskArm.key = null; renderParentView(); }, DELETE_ARM_MS); // v6.43：刪除類給 30 秒
        showToast('再點一次就真的刪掉這個任務囉！刪掉的預設任務可以用下面的「恢復預設任務」找回來。', 'info');
        renderParentView();
        return;
      }
      clearTimeout(deleteTaskArm.timer);
      deleteTaskArm.key = null;
      state.quests = state.quests.filter((q) => q.id !== id);
      commitState(true);
      renderParentView();
      showToast('已刪除該日常任務（預設任務可以用「恢復預設任務」找回來）', 'info');
    } else if (action === 'split-step') {
      splitTaskStep(id);
    } else if (action === 'merge-step') {
      mergeTaskSteps(id);
    } else if (action === 'set-timer-style') {
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.timerStyle = ['companion', 'hourglass', 'soft'].includes(target.dataset.style) ? target.dataset.style : 'companion';
      commitState(true);
      showToast('🌿 陪伴計時樣式改好了，不會倒數催孩子。', 'success');
    } else if (action === 'adjust-minutes') {
      adjustTaskMinutes(target.dataset.kind, id, Number(target.dataset.delta) || 0);
    } else if (action === 'speak-weekly') {
      // v6.49：每週新品朗讀（4–6 歲看圖聽名字；自己點的朗讀永遠出聲，晚間只放慢語速）
      // v6.72 QA core P2-3：家具聚光週也要唸（以前只查衣櫥，家具週點 🔊 是死按鈕）；找不到也出聲說明
      const item = (Items.WARDROBE_ITEMS || []).find((w) => w.id === id)
        || (Items.FURNITURE_ITEMS || []).find((f) => f.id === id);
      if (item) speakTask(`這週的新朋友是${item.name}。${item.desc || ''}慢慢存，牠會一直等你。`, { button: target });
      else { showToast('這週的新朋友還在路上，等等再來聽喔！', 'info'); speakTask('這週的新朋友還在路上，等等再來聽喔！', { button: target }); }
    } else if (action === 'toggle-weekly-items') {
      // v6.49 家長開關：暫停每週新品（考試週／想專心存願望）；暫停不累積欠件，恢復後從本週的接續
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.weeklyItemsOn = !weeklyItemsOn();
      commitState(true);
      renderParentView();
      showToast(state.profile.weeklyItemsOn ? '🌿 每週新品打開了，商店最上方會出現這週的新朋友。' : '🌿 每週新品先暫停，已經買的東西都還在，之後隨時可以再打開。', 'success');
    } else if (action === 'set-makeup-mode') {
      // v6.78 家長覆寫：補做過午安靜收起（預設）／全天浮出；星幣全程不變，只是提醒強度
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.makeupMode = target.dataset.mode === 'all-day' ? 'all-day' : 'quiet';
      commitState(true);
      renderParentView();
      renderQuestsPane();
      showToast(state.profile.makeupMode === 'all-day' ? '🌿 補做小條改成全天浮出，星幣一樣全額。' : '🌿 補做過了收起時間會安靜收進「看全部」，想做仍可做、星幣全額。', 'success');
    } else if (action === 'set-makeup-quiet-time') {
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.makeupQuietMin = [720, 1020].includes(Number(target.dataset.min)) ? Number(target.dataset.min) : 720;
      commitState(true);
      renderParentView();
      renderQuestsPane();
      showToast(`🌿 補做收起時間改成 ${state.profile.makeupQuietMin === 1020 ? '17:00' : '12:00'}，不預告倒數、不扣星幣。`, 'success');
    } else if (action === 'toggle-breathe-voice') {
      // v6.78：家長可關呼吸語音（孩子對聲音敏感時）；靜音（音效）不關呼吸語音，沿用既定決定
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.breatheVoiceOn = !breatheVoiceOn();
      commitState(true);
      renderParentView();
      updateBreatheVoiceBtn();
      showToast(state.profile.breatheVoiceOn ? '🫧 呼吸語音打開了，會陪孩子慢慢吸、慢慢吐。' : '🫧 呼吸語音關好了，只看圓圈慢慢呼吸。', 'success');
    } else if (action === 'toggle-furniture') {
      // v6.50 H1 家長暫停：商店與佈置收起，已擺的家具留在小屋、已擁有的不沒收
      if (!state.profile || typeof state.profile !== 'object') state.profile = {};
      state.profile.furnitureOn = !furnitureOn();
      if (!state.profile.furnitureOn && arrangeAdjusting) closeArrangeMode();
      commitState(true);
      renderParentView();
      renderWardrobe();
      updateArrangeButton();
      showToast(state.profile.furnitureOn ? '🛋️ 家具商店與佈置打開了。' : '🛋️ 家具先暫停：商店與佈置收起，已經擺的家具還在小屋裡。', 'success');
    } else if (action === 'toggle-paperdoll') {
      // v6.56 紙娃娃雙軌開關：7 隻×3 階段底圖全量產，開關一次涵蓋全部朋友；
      // 關掉立刻回舊造型，擁有／穿戴／微調全部不動
      const pd = ensurePaperdollState();
      const idx = pd.enabledPets.length > 0 ? 0 : -1;
      pd.enabledPets = idx >= 0 ? [] : Object.keys(PAPERDOLL_PETS);
      commitState(true);
      renderParentView();
      renderPetPane();
      showToast(idx >= 0 ? '🌱 紙娃娃新造型關好了，朋友們回到原本的樣子，東西都還在。' : '🌱 紙娃娃新造型打開了！全部朋友都穿得更準，睡覺還會閉眼睛。', 'success');
    } else if (action === 'parent-clear-furniture') {
      // v6.50 H1 家長一鍵收起全部家具（拍照／清爽模式；擁有不動，想擺再拿出來）
      const furn = ensureFurnitureState();
      furn.placed = [];
      if (arrangeAdjusting) { arrangeSelectedId = null; const r0 = ensureRoomState(); arrangeSnapshot = { placed: [], wallpaper: r0.wallpaper, floor: r0.floor }; }
      commitState(true);
      renderFurniture();
      renderWardrobe();
      if (arrangeAdjusting) renderArrangePanel();
      renderParentView();
      showToast('🧺 家具都收回櫃子了，房間清清爽爽。想擺再拿出來就好。', 'success');
    } else if (action === 'set-age-band') {
      // v6.6 Quick wins：年齡模式
      state.profile.ageBand = target.dataset.band || 'all';
      commitState(true);
      showToast(`已改成${getAgeBandLabel(getAgeBand())}`, 'success');
    } else if (action === 'weekly-split') {
      // v6.7 家長每週總結：卡住的任務一鍵切更小
      splitTaskStep(id);
    } else if (action === 'weekly-add-time') {
      // v6.7 家長每週總結：卡住的任務時間加 3 分鐘
      addTaskMinutes(id);
    } else if (action === 'transition-ready') {
      closeTransition();
    } else if (action === 'transition-start') {
      // v6.48 任務頁 P2-4：看完預告直接開始，少兩次重新定向
      const nid = transitionNextId;
      closeTransition();
      if (nid) openFocusTimer('daily', nid);
    } else if (action === 'apply-scenario') {
      applyScenario(id);
    } else if (action === 'end-scenario') {
      // v6.34 兒童 P1-6：結束情境兩段確認 — 第一次點先問，20 秒內再點才真的結束（跟任務完成／購買同一模式）
      if (!scenarioEndArm.timer) {
        target.textContent = '真的要結束嗎？再點一次';
        target.classList.add('bg-amber-400', 'text-slate-900');
        showToast('再點一次「結束情境」才會回到全部任務喔！', 'info');
        scenarioEndArm.timer = setTimeout(() => { scenarioEndArm.timer = null; renderQuestsPane(); }, CONFIRM_ARM_MS);
        return;
      }
      clearTimeout(scenarioEndArm.timer);
      scenarioEndArm.timer = null;
      endScenario(false);
    } else if (action === 'play-scenario-voice') {
      if (!playScenarioVoice(id)) showToast('這個情境還沒有錄音，先錄一段吧！', 'info');
    } else if (action === 'play-active-scenario-voice') {
      const sc = getActiveScenario();
      if (sc && !playScenarioVoice(sc.id)) showToast('這個情境還沒有錄音，先請媽媽錄一段吧！', 'info');
    } else if (action === 'record-scenario') {
      startScenarioRecording(id);
    } else if (action === 'stop-scenario-record') {
      stopScenarioRecording();
      renderParentView();
    } else if (action === 'delete-scenario-voice') {
      deleteScenarioVoice(id);
      renderParentView();
      showToast('錄音刪掉了！', 'info');
    } else if (action === 'toggle-dev-mode') {
      const card = $('devModeCard');
      if (card) {
        card.classList.toggle('hidden');
        if (!card.classList.contains('hidden')) {
          renderDevMode();
          // v6.30.1：開發者卡片在家长頁最底部，手機上點了按鈕畫面不動，看起來像沒反應 — 打開就直接捲到卡片
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        updateDevModeToggleBtn(); // v6.30.2：按鈕自己顯示開著還是關著
      }
    } else if (action === 'toggle-dev-unlock') {
      // v6.29 開發者模式「全部限制打開（測試用）」— 只翻 localStorage 旗標，不動存檔；重畫一次讓所有門立刻照新狀態走
      setDevUnlocked(!devUnlocked());
      updateDevUnlockUI();
      renderDevMode();
      renderAll();
      showToast(devUnlocked() ? '🧪 測試模式：全部限制已打開，白天也能驗晚上／鎖住的功能。明天早上 06:00 會自動關掉，孩子畫面的黃色橫條點一下也能關。' : '🔒 測試模式已關閉，全部限制恢復。', 'info');
    } else if (action === 'dev-unlock-off') {
      // v6.32 兒童 UI #3 P0-2：關掉測試模式是安全方向（只會恢復正常規則），不用過家長門 — 孩子自己或家長路過點一下就恢復
      setDevUnlocked(false);
      updateDevUnlockUI();
      renderAll();
      showToast('🔒 測試模式關掉了，一切回到平常的樣子！', 'info');
    } else if (action === 'parent-set-coins') {
      // v6.66 家長星幣修復：同步分歧把星幣弄錯時，家長手動校正（兩段確認，防誤觸）
      const input = $('parentCoinInput');
      const val = Math.floor(Number(input && input.value));
      if (!Number.isFinite(val) || val < 0 || val > 99999) { showToast('請輸入正確的星幣數字喔！', 'warn'); return; }
      if (target.dataset.armed !== String(val)) {
        target.dataset.armed = String(val);
        target.textContent = `確定改成 ⭐ ${val}？再按一次`;
        setTimeout(() => { target.dataset.armed = ''; target.textContent = '設定星幣'; }, 10000);
        return;
      }
      target.dataset.armed = ''; target.textContent = '設定星幣';
      const before = state.coins;
      state.coins = val;
      // v6.72 QA core P2-2：家長修復是明選校正 — 走 force 推送，往下修也不被推送守門擋成衝突彈窗
      // （以前 toast 說會同步、實際被守門擋下）。先存本機不排一般推送，再 force 上傳這台的校正值。
      commitState(false);
      if (Sync.getFamilyCode && Sync.getFamilyCode()) {
        Sync.pushNow(() => state, updateCloudUI, showToast, { force: true });
        showToast(`⭐ 星幣已校正：${before} → ${val}，正在同步到另一台裝置（另一台會跟著這台的數字）。`, 'success');
      } else {
        showToast(`⭐ 星幣已校正：${before} → ${val}（這台裝置；連上家庭空間後會同步）。`, 'success');
      }
    } else if (action === 'check-update') {
      checkForUpdate();
    } else if (action === 'clear-cache-reload') {
      clearCacheAndReload();
    } else if (action === 'copy-diagnostics') {
      copyDiagnostics();
    } else if (action === 'speak-teaching-card') {
      const card = PARENT_TEACHING_CARDS.find((c) => c.id === id);
      if (card) speakTask(card.script, { button: target });
      else showToast('這張教學卡找不到，先看其他張喔！', 'info'); // v6.72：按鈕永遠有回應
    } else if (action === 'open-help') {
      // v6.8 Gemini P1：孩子按「我卡住了」，打開求助抽屜
      openHelpSheet(target.dataset.kind || 'daily', id);
    } else if (action === 'help-split') {
      if (pendingHelpTask) splitTaskStepForKid(pendingHelpTask.id);
    } else if (action === 'help-breathe') {
      if (pendingHelpTask) {
        const t = (pendingHelpTask.kind === 'bonus' ? state.bonusQuests : state.quests).find((q) => q.id === pendingHelpTask.id);
        logWeeklyEvent({ kind: 'help', taskId: pendingHelpTask.id, title: t ? t.title : '', helpType: 'breathe' });
      }
      $('helpModal').classList.add('hidden');
      openBreathe();
    } else if (action === 'help-listen') {
      if (pendingHelpTask) {
        const t = (pendingHelpTask.kind === 'bonus' ? state.bonusQuests : state.quests).find((q) => q.id === pendingHelpTask.id);
        if (t) {
          logWeeklyEvent({ kind: 'help', taskId: pendingHelpTask.id, title: t.title, helpType: 'listen' });
          commitState(true);
          helpListenForKid(t);
        }
      }
      $('helpModal').classList.add('hidden');
    } else if (action === 'help-angry') {
      // v6.28 治療師 review P0：求助抽屜第四選項「星寵生氣了，幫幫他」— 關掉抽屜，改開選方法小卡
      $('helpModal').classList.add('hidden');
      openCalmSheet();
    } else if (action === 'pet-angry') {
      // v6.28 治療師 review P0：寵物頁「😤 星寵生氣了，幫幫他」按鈕 — 開選方法小卡
      openCalmSheet();
    } else if (action === 'calm-pick') {
      // v6.28：孩子幫寵物選了冷靜方法 — 說對應的台詞＋做對應的行動
      pickCalmMethod(target.dataset.method || 'breathe');
    } else if (action === 'choice-speak') {
      // v6.74 P2-5：唸出小卡題目＋說明＋目前看得到的選項（回想提示還沒展開時只唸提示，
      // 不先洩漏方法）；冷靜夜間版也照唸，語速走晚間政策。
      const title = ($('calmSheetTitle') || {}).textContent || '';
      const sub = ($('calmSheetSub') || {}).textContent || '';
      const opts = [...document.querySelectorAll('#calmSheetOptions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      speakTask([title, sub, opts.length ? `可以選：${opts.join('。')}` : ''].filter(Boolean).join('。'), { button: target });
    } else if (action === 'practice-speak') {
      // v6.74 P2-5：練習卡 setup 唸出來＋下一步要按什麼
      const setup = ($('practiceCardSetup') || {}).textContent || '';
      const btnText = ($('practiceCardBtn') || {}).textContent || '';
      if (setup) speakTask(`${setup}。${btnText ? `按下面那顆，${btnText}。` : ''}`, { button: target });
    } else if (action === 'practice-open') {
      // v6.29：孩子點「今天的小練習」卡片 — 打開情境選方法小卡（借用冷靜小卡）
      const scenario = getPracticeScenario();
      if (scenario) openScenarioSheet(scenario);
    } else if (action === 'scenario-pick') {
      // v6.29：孩子幫寵物選了一個方法 — 說那句話、做那個小動作、記進度
      pickScenarioMethod(target.dataset.id, target.dataset.method);
    } else if (action === 'practice-manual') {
      // v6.29：家長手動叫出指定情境 — 馬上放上小屋頁
      triggerPracticeManually(id);
      renderParentView();
    } else if (action === 'practice-skip') {
      // v6.47：孩子說先不要 — 跳過不補做、不扣分
      skipPracticeToday();
    } else if (action === 'practice-hint') {
      // v6.47：回想提示 — 想不起來不算錯，點了就看選項
      showPracticeHint(id);
    } else if (action === 'practice-focus') {
      setPracticeFocus(id);
      renderParentView();
    } else if (action === 'practice-pause') {
      togglePracticePause();
      renderParentView();
    } else if (action === 'practice-manualonly') {
      togglePracticeManualOnly();
      renderParentView();
    } else if (action === 'practice-window') {
      cyclePracticeWindow();
      renderParentView();
    } else if (action === 'goto-pet-tab') {
      // v6.28：任務主頁「寵物需要幫忙」橫條 — 點一下切去小屋
      activeTab = 'pet';
      renderTabs();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'select-scene') {
      // v6.45：B−60 後場景選擇收起，只留睡前任務（場景選擇列同時隱藏，見 renderPetPane）
      if (!getStimulationPolicy().scenePickerVisible) { showToast('🌙 我們一起慢慢安靜下來，明天再去別的地方玩。', 'info'); return; }
      // v6.20：場景慢慢解鎖 — 沒解鎖的先看進度／用星幣買；解鎖了但不是這個時段的，只告訴孩子什麼時候換
      const t = getTimeScene();
      const s = getSceneById(id);
      if (id === state.pet.sceneId) {
        showToast(`現在就是「${s.emoji} ${s.name}」喔！${t.next}。`, 'info');
      } else if (!isSceneUnlocked(s)) {
        const u = s.unlock || { type: 'free' };
        if (u.type === 'coins' && !getStimulationPolicy().canShop) {
          shopRestingToast(); // v6.45：B−90 後場景購買收起
        } else if (u.type === 'coins') {
          // v6.17 P0-1 的做法：點兩下才算數，避免孩子手滑把星幣花掉
          if (sceneBuyArm.id === id) {
            clearTimeout(sceneBuyArm.timer);
            sceneBuyArm.id = null;
            if (state.coins < u.cost) {
              showToast(`⭐ 還差 ${u.cost - state.coins} 顆星星，再做 ${Math.max(1, Math.ceil((u.cost - state.coins) / 15))} 個任務就能買「${s.emoji} ${s.name}」！`, 'info');
              renderPetPane();
              return;
            }
            const prevSceneId = state.pet.sceneId;
            state.coins -= u.cost;
            if (!state.unlockedScenes.includes(id)) state.unlockedScenes.push(id);
            state.pet.sceneId = id;
            state.pet.sceneDate = getTodayKey();
            recordShopPurchase({ kind: 'scene', id, cost: u.cost, label: `${s.emoji} ${s.name}`, prevSceneId }); // v6.32：場景也是購買，留收據才能反悔、才能被任務反悔收回
            commitState(true);
            renderHeader(); // v6.32：買完只更新星幣＋反悔列 — 不能走 renderAll／renderPetPane，會觸發 ensureTimeScene 把剛買的非當下時段場景換回去
            renderShopUndoRow();
            fireConfetti(true);
            showToast(`🎉 用 ${u.cost} 顆星星買到「${s.emoji} ${s.name}」了！`, 'success');
            showSceneTravel(s);
          } else {
            sceneBuyArm.id = id;
            clearTimeout(sceneBuyArm.timer);
            sceneBuyArm.timer = setTimeout(() => { sceneBuyArm.id = null; renderPetPane(); }, CONFIRM_ARM_MS);
            showToast(`「${s.emoji} ${s.name}」要 ${u.cost} 顆星星，你現在有 ${state.coins} 顆。再點一次就買下來喔！`, 'info');
            renderPetPane();
          }
        } else if (u.type === 'event') {
          showToast(`🔒 「${s.emoji} ${s.name}」是${u.label || '特殊事件'}場景，${String(u.start).replace('-', '/')} 才會出現喔！`, 'info');
        } else {
          showToast(`🔒 「${s.emoji} ${s.name}」${sceneUnlockProgress(s)}，加油就快打開了！`, 'info');
        }
      } else if (id === 'home') {
        // v6.50 H1：溫暖小屋永遠可以回家（家具在小屋裡，白天也要回得去）；停留當下時段，下一時段自動出門
        markHomeVisit();
        switchScene(id);
      } else if (!t.sceneIds.includes(id) && !devUnlocked()) {
        const curList = t.sceneIds.filter((sid) => isSceneUnlocked(getSceneById(sid))).map((sid) => { const cs = getSceneById(sid); return `${cs.emoji} ${cs.name}`; }).join('、');
        showToast(`🔒 現在是${t.period}，可以選${curList}。${t.next}，到時候會自動換喔！`, 'info');
      } else {
        switchScene(id);
      }
    } else if (action === 'scene-slot') {
      openSceneItemPicker(Number(target.dataset.slot));
    } else if (action === 'place-scene-item') {
      if (!Array.isArray(state.pet.sceneItems)) state.pet.sceneItems = [];
      state.pet.sceneItems[Number(target.dataset.slot)] = id;
      const item = Items.WARDROBE_ITEMS.find((w) => w.id === id);
      $('sceneItemPicker').classList.add('hidden');
      commitState(true);
      renderPetPane();
      showToast(`🎉 把「${item ? item.name : '玩具'}」擺到場景裡了，點它可以跟它玩！`, 'success');
    } else if (action === 'play-scene-item') {
      playSceneItem(Number(target.dataset.slot));
    } else if (action === 'remove-scene-item') {
      if (!Array.isArray(state.pet.sceneItems)) state.pet.sceneItems = [];
      state.pet.sceneItems[Number(target.dataset.slot)] = null;
      commitState(true);
      renderPetPane();
      showToast('已經把場景裡的東西收起來了', 'info');
    } else if (action === 'close-scene-picker') {
      $('sceneItemPicker').classList.add('hidden');
    } else if (action === 'open-tune') {
      // v6.4：配件微調（早／中／晚各 1 次）
      openTuneMode();
    } else if (action === 'tune-select') {
      selectTuneSlot(target.dataset.slot);
    } else if (action === 'tune-op') {
      applyTuneOp(target.dataset.slot, target.dataset.op);
    } else if (action === 'tune-save') {
      closeTuneMode(true);
    } else if (action === 'tune-cancel') {
      closeTuneMode(false);
    } else if (action === 'open-arrange') {
      // v6.41：佈置房間（晚上跟微調一樣休息，開發者解鎖照常能進）
      openArrangeMode();
    } else if (action === 'arrange-done') {
      closeArrangeMode();
    } else if (action === 'arrange-restore') {
      restoreArrangeSnapshot();
    } else if (action === 'arrange-theme') {
      applyRoomTheme(id);
    } else if (action === 'arrange-flip') {
      toggleArrangeFlip();
    } else if (action === 'arrange-big') {
      toggleArrangeBig();
    } else if (action === 'arrange-remove') {
      if (arrangeSelectedId) removePlacedFurniture(arrangeSelectedId);
      else showToast('先點一件家具選它，再按「收起來」喔！', 'info');
    } else if (action === 'furniture-place') {
      placeFurniture(id);
    } else if (action === 'furniture-tap') {
      // v6.41：平常點家具，寵物說一句暖暖的話（不給獎勵、不扣東西）；佈置模式點家具是選它
      if (Date.now() < furnitureTapSuppressUntil) { furnitureTapSuppressUntil = 0; return; } // v6.73 P1-1：只擋拖完 350ms 內的收尾 click
      const item = furnitureItem(id);
      if (!item) return;
      if (arrangeAdjusting) {
        arrangeSelectedId = id;
        renderFurniture();
        renderArrangePanel();
        return;
      }
      if (isPetAsleep()) { showSleepSoftLine(); return; }
      if (isNapping()) { showNapQuietLine(); return; }
      interactWithFurniture(item); // v6.51 H2：寵物走過去用這件家具（坐／躺／站旁邊），不是隔空說一句話
    } else if (action === 'furniture-item') {
      // v6.41：家具商店卡片 — 沒買走兩段確認購買；買了沒擺就擺出來；擺著就收起來
      // v6.45：B−90 後商店與擺放都收起（家具留在原地當背景與安慰）
      const item = furnitureItem(id);
      if (!item) return;
      if (!furnitureOn()) { showToast('🛋️ 家具先休息一下，已經買的都還在，之後隨時可以再擺。', 'info'); return; }
      if (!getStimulationPolicy().canShop) { shopRestingToast(); return; }
      const furn = ensureFurnitureState();
      if (!furn.owned.includes(item.id)) {
        // v6.53：還沒聚光的家具先保密（舊畫面殘留的按鈕也買不到）；家長暫停的聚光週先休息，下一週進分類照常可買
        if (isWeeklyItem(item) && !weeklyItemReleased(item)) { showToast('🌿 這個新朋友還在路上，之後會來喔！', 'info'); return; }
        const spotNow = currentSpotlightItem();
        if (spotNow && spotNow.id === item.id && !weeklyItemsOn()) { showToast('🌿 這週的新朋友先休息，之後還會在喔，慢慢存就好。', 'info'); return; }
        buyFurniture(item);
      }
      else if (furn.placed.some((pl) => pl.id === item.id)) removePlacedFurniture(item.id);
      else placeFurniture(item.id);
    } else if (action === 'room-skin') {
      // v6.53 H3：房間牆面／地板卡片 — 沒買兩段確認購買（買下就換上）；已擁有免費切換
      buyOrEquipRoomSkin(target.dataset.kind, id);
    } else if (action === 'like-idea') {
      // 公開池按讚：不用家庭碼，每台裝置對同一點子只能讚一次
      const idea = (state.gameIdeas || []).find((i) => i.id === id);
      if (!idea) return;
      const wasLiked = !!idea.liked;
      idea.liked = !wasLiked;
      idea.likes = Math.max(0, (Number(idea.likes) || 0) + (wasLiked ? -1 : 1));
      renderAll();
      Sync.togglePublicLike(id).then((nowLiked) => {
        // 以雲端回傳為準，同步一次
        const cur = (state.gameIdeas || []).find((i) => i.id === id);
        if (cur) { cur.liked = nowLiked; Sync.saveLocalState(state, false); renderAll(); }
      }).catch((err) => {
        console.warn('Like failed, kept local:', err);
        showToast('按讚失敗，請檢查網路或 Firestore 公開池規則', 'error');
      });
    } else if (action === 'toggle-idea-done') {
      const idea = (state.gameIdeas || []).find((i) => i.id === id);
      if (idea) {
        const next = !idea.done;
        idea.done = next;
        renderAll();
        Sync.setPublicIdeaDone(id, next).catch((err) => {
          console.warn('Set done failed:', err);
          showToast('更新失敗，請檢查公開池規則', 'error');
        });
        // 本機也存一份，避免公開池暫時連不上時狀態跳掉
        Sync.saveLocalState(state, false);
      }
    } else if (action === 'delete-idea') {
      state.gameIdeas = (state.gameIdeas || []).filter((i) => i.id !== id);
      Sync.saveLocalState(state, false);
      renderAll();
      Sync.deletePublicIdea(id).catch((err) => {
        console.warn('Delete idea failed:', err);
        showToast('刪除失敗，請檢查公開池規則', 'error');
      });
      showToast('已刪除該點子', 'info');
    } else if (action === 'delete-bonus') {
      // v6.32 QA P1-6：刪獎勵任務也要點兩下才算數
      if (deleteTaskArm.key !== 'bonus:' + id) {
        deleteTaskArm.key = 'bonus:' + id;
        clearTimeout(deleteTaskArm.timer);
        deleteTaskArm.timer = setTimeout(() => { deleteTaskArm.key = null; renderParentView(); }, DELETE_ARM_MS); // v6.43：刪除類給 30 秒
        showToast('再點一次就真的刪掉這個獎勵任務囉！刪掉的預設任務可以用下面的「恢復預設任務」找回來。', 'info');
        renderParentView();
        return;
      }
      clearTimeout(deleteTaskArm.timer);
      deleteTaskArm.key = null;
      state.bonusQuests = state.bonusQuests.filter((b) => b.id !== id);
      commitState(true);
      renderParentView();
      showToast('已刪除該獎勵任務（預設任務可以用「恢復預設任務」找回來）', 'info');
    } else if (action === 'restore-default-quests') {
      // v6.32 QA P1-6：把不小心刪掉的預設任務補回來 — 從預設任務表照 id 補，補回來的任務就是原本的預設 id，
      // 所以自動每日重置、寶箱門檻都會重新認得它；自訂任務不在這裡（自訂的刪了就是刪了）
      let addedDaily = 0, addedBonus = 0;
      (Items.DEFAULT_QUESTS || []).forEach((def) => {
        if (!state.quests.some((q) => q.id === def.id)) {
          state.quests.push(JSON.parse(JSON.stringify(def)));
          addedDaily += 1;
        }
      });
      (Items.DEFAULT_BONUS_QUESTS || []).forEach((def) => {
        if (!state.bonusQuests.some((q) => q.id === def.id)) {
          state.bonusQuests.push(JSON.parse(JSON.stringify(def)));
          addedBonus += 1;
        }
      });
      if (addedDaily > 0) state.quests.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
      commitState(true);
      renderParentView();
      showToast(addedDaily + addedBonus > 0 ? `↩ 找回來了！補回 ${addedDaily} 個日常任務、${addedBonus} 個獎勵任務。` : '預設任務都在，沒有缺的喔！', 'success');
    }
  });

  // Direct Button Listeners
  $('btnSoundToggle').addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    commitState(false);
    showToast(state.soundOn ? '🔊 音效開了，語音照常會說話喔' : '🔇 音效關了，語音照常會說話喔', 'info'); // v6.74 P2-1：標示誠實，不誤導成全靜音
  });

  $('btnOpenDailyChest').addEventListener('click', openDailyChest);
  $('btnOpenKidAddQuest').addEventListener('click', openKidAddQuestModal);
  $('btnOpenAddWish').addEventListener('click', openAddWishModal);
  $('btnOpenAddIdea').addEventListener('click', openAddIdeaModal);
  // v6.18 專家 review P1-4：家長可以在家長模式幫孩子許一個公開點子（孩子畫面是鎖著的）
  $('btnOpenAddIdeaParent').addEventListener('click', openAddIdeaModal);
  $('btnVoiceIdea').addEventListener('click', () => startVoiceRecognition('ideaTitleInput', 'btnVoiceIdea'));
  $('btnCopyIdeasKid').addEventListener('click', copyIdeasToClipboard);
  $('btnCopyIdeasParent').addEventListener('click', copyIdeasToClipboard);
  $('btnSaveIdea').addEventListener('click', () => {
    const title = $('ideaTitleInput').value.trim();
    if (!title) {
      showToast('請先點一個靈感，或按麥克風說出你的想像喔！', 'warn');
      return;
    }
    if (!Array.isArray(state.gameIdeas)) state.gameIdeas = [];
    const presetMatch = (Items.IDEA_PRESETS || []).find((p) => p.title === title);
    const defaultIcon = selectedIdeaCategory === 'pet' ? '🦄' : selectedIdeaCategory === 'toy' ? '🚀' : '🧚';
    const newIdea = {
      id: 'idea_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      category: selectedIdeaCategory,
      icon: presetMatch ? presetMatch.icon : (selectedIdeaIcon || defaultIcon),
      title,
      done: false,
      likes: 0,
      createdAt: Date.now(),
      pendingUpload: true // v6.32 QA P1-7：離線時寫的點子先標記「還沒上傳」，快照來了也不能蓋掉它；快照裡出現才清旗標
    };
    // 先樂觀顯示在本機，再寫進公開池（不用家庭碼）
    state.gameIdeas.unshift(newIdea);
    Sync.saveLocalState(state, false);
    $('addIdeaModal').classList.add('hidden');
    renderAll();
    playTone([523, 659, 784], 0.14);
    Sync.addPublicIdea(newIdea).then(() => {
      showToast('🪄 點子已送到公開許願池！大家都看得到喔！', 'success');
    }).catch((err) => {
      console.warn('Add public idea failed:', err);
      // v6.32 QA P1-7：上傳失敗也沒關係 — 點子還在本地，也還標著待上傳，快照來了不會蓋掉它，等下次連上網路再補傳
      showToast('🌐 目前離線，點子先存在這台裝置，等有網路會自動補上傳，別擔心！', 'info');
    });
  });
  $('btnOpenPetSwitch').addEventListener('click', openPetSwitchModal);
  $('btnOpenProfile').addEventListener('click', openProfileModal);
  $('btnParentOpenProfile').addEventListener('click', openProfileModal);

  $('btnCloudSync').addEventListener('click', () => {
    $('cloudCodeInput').value = Sync.getFamilyCode();
    updateCloudUI();
    $('cloudSyncModal').classList.remove('hidden');
  });
  $('btnParentOpenCloud').addEventListener('click', () => {
    $('cloudCodeInput').value = Sync.getFamilyCode();
    updateCloudUI();
    $('cloudSyncModal').classList.remove('hidden');
  });

  $('btnPetPat').addEventListener('click', () => {
    cancelFurnitureVisit(); // v6.51 H2：孩子找寵物，家具互動讓路
    if (isPetAsleep()) { sayGoodnight(); return; } // v6.57：夜裡這顆是「輕輕說晚安」— 輕聲語音，不摸頭、不加開心度、不吵醒
    if (isNapping()) { showNapQuietLine(); return; } // v6.43：小睡中摸頭只輕聲提醒，不吵醒、不扣
    // v6.0：摸摸頭也算進每天 3 次玩耍獎勵，超過只能摸、沒有開心度
    const rewarded = usePlayReward();
    if (rewarded) state.pet.happiness = Math.min(100, state.pet.happiness + 5);
    drainEnergy(1); // v6.43：摸摸頭是安撫行為，活動力只 −1
    playTone([659, 880], 0.12);
    bouncePet(); // v6.45：B−120 後不彈跳
    const eveningPat = phaseAtLeast(getDayPhase(), 'quieting');
    showMainPetGif(eveningPat ? 'think' : 'happy', 2200); // v6.35：摸摸頭主圖動畫；v6.45 晚間改安靜靠著
    spawnPetParticle('💖');
    $('petSpeechBubble').textContent = eveningPat ? '謝謝你摸摸我，我靠著你休息一下。' : '嘻嘻～謝謝你摸摸我，最喜歡你了！';
    setBubbleOverride(8000); // v6.25：摸摸頭的謝謝先留著，平時台詞 8 秒後再回來
    commitState(true);
    if (!rewarded) showToast('今天的玩耍獎勵已經拿滿 3 次了，想拿開心度要去做任務喔 💪', 'info');
  });

  // v6.43 小睡陪伴模式：休息按鈕永遠都在（v6.34）；按下去寵物蜷起來睡、活動力每秒 +1 慢慢回，
  // 按鈕變成「☀️ 叫醒牠」，隨時叫醒、已回的保留；滿格按下去只說明不用休息。沒有冷卻、不用錢。
  $('btnPetRest').addEventListener('click', () => {
    if (isPetAsleep()) { sayGoodnight(); return; } // v6.57：夜裡按下去也是輕輕說晚安
    if (isNapping()) { endNap('early'); return; }
    cancelFurnitureVisit(); // v6.51 H2：小睡開始，家具互動收尾（位置留在原地，躺在床邊睡也可以）
    startNap();
  });

  // v6.43：旅行過場點一下就先關（3 秒自動關，趕時間不用等）
  const travelOverlayEl = $('sceneTravelOverlay');
  if (travelOverlayEl) travelOverlayEl.addEventListener('click', () => {
    clearTimeout(sceneTravelTimer);
    travelOverlayEl.classList.add('hidden');
  });
  // v6.43：小睡中切到背景／鎖屏，先把已回的活動力存本機（不推雲端），回來照牆鐘繼續算
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isNapping()) Sync.saveLocalState(state, false);
  });

  $('btnPlayToy').addEventListener('click', () => { cancelFurnitureVisit(); playWithEquippedToy(); });
  $('petSlotToy').addEventListener('click', () => { cancelFurnitureVisit(); playWithEquippedToy(); });
  // v6.3：點寵物本身，牠會隨機做一個動作給你看
  // v6.26：睡著了點牠只說噓～，不做動作、不跳、不出聲
  $('petAvatarWrapper').addEventListener('click', () => { // v6.76：拖曳 pointerdown 立即 capture，click 改送包裝層，點寵物動作掛包裝才收得到
    if (Date.now() < petDragSuppressUntil) { petDragSuppressUntil = 0; return; } // v6.73 P1-1：只擋拖完 350ms 內的收尾 click，下一次真的點照常播動作
    if (isPetAsleep()) { showSleepSoftLine(); return; }
    if (isNapping()) { showNapQuietLine(); return; } // v6.43：小睡中點牠只說噓，不醒、不扣
    cancelFurnitureVisit(); // v6.51 H2：點寵物本身，家具互動讓路給動作
    playRandomPetAction({ energyCost: 2 }); // v6.43：點寵物看動作，活動力 −2（晚上動作池自動變靜態）
    commitState(true); // 活動力變化要存下來（點寵物本來不存檔）
  });
  setupPetDrag(); // v6.32：拖著寵物在場景裡換位置
  setupScenePan(); // v6.33：拖背景＝拖場景（場景跟寵物一起上下左右移動）
  setupFurnitureDrag(); // v6.41：佈置模式用手指拖家具（平常點家具是寵物說一句話）
  setupGestureSafety(); // v6.75：手勢狀態卡死保險（window 收尾清漏接的 up/cancel）
  setupStageHitArbitration(); // v6.76：命中仲裁 capture phase（光暈／距離贏家）
  // v6.33：轉方向／改視窗大小後，pan 的夾住範圍跟著舞台大小變 — 重新套一次，邊邊不露空白、寵物不消失
  window.addEventListener('resize', () => { applyPetScenePosition(); applyScenePan(); });
  // v6.25：場景橫捲的左右箭頭（一次滑約 0.8 個畫面寬）＋滑過一次就收起提示
  $('btnScenePrev').addEventListener('click', () => {
    const row = $('scenePickerRow');
    if (row) row.scrollBy({ left: -row.clientWidth * 0.8, behavior: 'smooth' });
  });
  $('btnSceneNext').addEventListener('click', () => {
    const row = $('scenePickerRow');
    if (row) row.scrollBy({ left: row.clientWidth * 0.8, behavior: 'smooth' });
  });
  const scenePickerRowEl = $('scenePickerRow');
  if (scenePickerRowEl) {
    scenePickerRowEl.addEventListener('scroll', () => {
      if (scenePickerRowEl.scrollLeft > 24) {
        try { localStorage.setItem('fp_scene_scroll_hint_seen', '1'); } catch (e) {}
      }
      updateSceneScrollHint();
    }, { passive: true });
  }
  // v6.62：調整手勢改掛整個固定場景（petMoveArea），不再只掛小小的配件元素 —
  // 以前兩指必須都落在同一個配件上才算捏合，配件只有幾十 px，第二指幾乎一定落在外面，
  // Shi 真機：「手勢無法放大配件只能左右」。現在：畫面上任何位置一指拖＝移動選中的配件
  // （點到哪個配件就先選它）；任何位置兩指＝捏合改大小、轉動改角度（作用在選中的配件）。
  // iPhone Safari：touch-action:none（CSS）＋ touchmove/gesturestart preventDefault（非 passive），
  // 頁面不捲、不縮放；pointer 事件統一滑鼠／觸控。
  // 防誤判保留：第二指跟第一指太近（<28px，手掌邊緣誤觸）忽略；一指路徑只改 dx/dy；
  // 從兩指變回一指重設拖曳起點不跳；lostpointercapture 清幽靈手指。
  const tunePointers = new Map();
  let tuneGesture = null;
  let tuneGestureSnapshot = null; // v6.73 P2-3：這次手勢開始前的草稿（pointercancel 還原用，不存檔）
  const TUNE_SLOT_IDS = { petSlotHat: 'hat', petSlotEyewear: 'eyewear', petSlotOutfit: 'outfit', petSlotToy: 'toy', pdSlotToy: 'toy' };
  const TUNE_PINCH_MIN_DIST = 28;
  function tuneActivePointers() {
    return [...tunePointers.entries()].filter(([, pt]) => !pt.ignored);
  }
  const tuneArea = $('petMoveArea');
  if (tuneArea) {
    tuneArea.addEventListener('pointerdown', (e) => {
      if (!tuneAdjusting || !tuneDraft) return;
      // v6.73 P1-3：微調跨過晚間交界，下一次觸碰就溫和關閉（草稿捨棄、不扣次數）
      if (closeEveningModesIfNeeded({ speak: true })) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // 點到哪個配件就選哪個；點空白處就調目前選中的那個
      const hit = e.target && e.target.closest ? e.target.closest('#petSlotHat,#petSlotEyewear,#petSlotOutfit,#petSlotToy,#pdSlotToy') : null;
      if (hit && TUNE_SLOT_IDS[hit.id]) selectTuneSlot(TUNE_SLOT_IDS[hit.id]);
      const slot = tuneSelectedSlot;
      if (!slot || !tuneDraft[slot]) return;
      if (tunePointers.size === 0) tuneGestureSnapshot = { slot, draft: { ...tuneDraft[slot] } }; // v6.73 P2-3
      const active = tuneActivePointers();
      if (active.length >= 2) { tunePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, slot, ignored: true }); return; }
      if (active.length === 1) {
        const first = active[0][1];
        const dist = Math.hypot(e.clientX - first.x, e.clientY - first.y);
        if (dist < TUNE_PINCH_MIN_DIST) { tunePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, slot, ignored: true }); return; }
        tunePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, slot, ignored: false });
        try { tuneArea.setPointerCapture(e.pointerId); } catch (err) {}
        if (e.cancelable) e.preventDefault();
        tuneGesture = {
          slot,
          startDist: dist,
          startAngle: Math.atan2(e.clientY - first.y, e.clientX - first.x) * 180 / Math.PI,
          startScale: tuneDraft[slot].scale,
          startRot: tuneDraft[slot].rot
        };
        tuneDrag = null;
        return;
      }
      tunePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, slot, ignored: false });
      try { tuneArea.setPointerCapture(e.pointerId); } catch (err) {}
      if (e.cancelable) e.preventDefault();
      tuneDrag = { slot, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, startDx: tuneDraft[slot].dx, startDy: tuneDraft[slot].dy };
      tuneGesture = null;
    });
    tuneArea.addEventListener('pointermove', (e) => {
      if (!tuneAdjusting || !tuneDraft) return;
      const pt = tunePointers.get(e.pointerId);
      if (!pt || pt.ignored) return;
      pt.x = e.clientX; pt.y = e.clientY;
      if (e.cancelable) e.preventDefault();
      const active = tuneActivePointers();
      if (active.length === 2 && tuneGesture) {
        const pts = active.map(([, v]) => v);
        const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const t = tuneDraft[tuneGesture.slot];
        if (tuneGesture.startDist > 0) {
          t.scale = Math.max(TUNE_LIMITS.scaleMin, Math.min(TUNE_LIMITS.scaleMax, +(tuneGesture.startScale * dist / tuneGesture.startDist).toFixed(2)));
        }
        let dAngle = angle - tuneGesture.startAngle;
        if (dAngle > 180) dAngle -= 360;
        if (dAngle < -180) dAngle += 360;
        t.rot = Math.max(TUNE_LIMITS.rotMin, Math.min(TUNE_LIMITS.rotMax, Math.round(tuneGesture.startRot + dAngle)));
        applyTuneToSlots();
        renderTuneRows();
      } else if (active.length === 1 && tuneDrag && tuneDrag.pointerId === e.pointerId) {
        const t = tuneDraft[tuneDrag.slot];
        t.dx = Math.max(-TUNE_LIMITS.dxMax, Math.min(TUNE_LIMITS.dxMax, tuneDrag.startDx + (e.clientX - tuneDrag.startX)));
        t.dy = Math.max(-TUNE_LIMITS.dyMax, Math.min(TUNE_LIMITS.dyMax, tuneDrag.startDy + (e.clientY - tuneDrag.startY)));
        applyTuneToSlots();
      }
    });
    const endTunePointer = (e) => {
      if (!tunePointers.has(e.pointerId)) return;
      tunePointers.delete(e.pointerId);
      const active = tuneActivePointers();
      if (active.length === 1) {
        const [remainId, remain] = active[0];
        tuneGesture = null;
        if (tuneDraft && tuneDraft[remain.slot]) {
          tuneDrag = { slot: remain.slot, pointerId: remainId, startX: remain.x, startY: remain.y, startDx: tuneDraft[remain.slot].dx, startDy: tuneDraft[remain.slot].dy };
        }
      } else if (active.length === 0) {
        tuneDrag = null; tuneGesture = null;
        // v6.75：pointercancel 不還原草稿（同家具／寵物／pan，iOS 拖曳中送 cancel
        // 不該跳回原位置）；保留目前草稿，等孩子按完成才存檔（本來就不自動存）。
        tuneGestureSnapshot = null;
      }
    };
    tuneArea.addEventListener('pointerup', endTunePointer);
    tuneArea.addEventListener('pointercancel', endTunePointer);
    tuneArea.addEventListener('lostpointercapture', endTunePointer);
    // iOS Safari 專屬：捏合會先觸發 gesturestart 頁面縮放、touchmove 捲頁 — 調整中全部擋下
    tuneArea.addEventListener('touchmove', (e) => { if (tuneAdjusting && e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => { if (tuneAdjusting && e.cancelable) e.preventDefault(); });
    document.addEventListener('touchmove', (e) => {
      if (!tuneAdjusting) return;
      if (e.target && e.target.closest && e.target.closest('#tunePanel')) return; // 面板按鈕照常點
      if (e.cancelable) e.preventDefault(); // 調整中頁面不捲（Shi：不要往上滾動拉寵物）
    }, { passive: false });
  }

  // Focus Overlay Controls
  $('btnStartPauseTimer').addEventListener('click', toggleTimer);
  // v6.72 P2-5：從背景／鎖屏回來立刻用時間戳重算陪伴時間（interval 被節流期間的時間不消失）
  document.addEventListener('visibilitychange', () => { if (!document.hidden && timerRunning) updateTimerDisplay(); });
  // v6.36 Shi 決定：「再給我一點時間」+3 分鐘、不限次數、不顯示按過幾次、不扣分
  $('btnExtendTime').addEventListener('click', () => {
    timerTargetSec += 180;
    updateTimerDisplay();
    const sub = $('timerSubLabel');
    if (sub) sub.textContent = '好的，我們慢慢來';
  });
  // v6.37：示範一直循環播；點示範區從頭再看一次（不用點也一直在動）
  $('focusDemoWrap').addEventListener('click', () => {
    const gif = $('focusDemoGif');
    if (gif && gif.dataset.demoSrc) playFocusDemoGif(gif.dataset.demoSrc);
  });
  // v5.7 P0-5：步驟全部打勾時，提醒按完成領星幣（只提醒一次）
  $('focusStepsContainer').addEventListener('change', () => {
    const boxes = $('focusStepsContainer').querySelectorAll('input[type="checkbox"]');
    if (boxes.length === 0) return;
    const allChecked = Array.from(boxes).every((b) => b.checked);
    if (allChecked && !stepsCelebrated) {
      stepsCelebrated = true;
      $('btnCompleteFocus').classList.add('ring-4', 'ring-emerald-300');
      showToast('🪜 步驟都打勾了！按「我完成了」領星幣 🎉', 'success');
    } else if (!allChecked) {
      stepsCelebrated = false;
      $('btnCompleteFocus').classList.remove('ring-4', 'ring-emerald-300');
    }
  });
  $('btnMicroStart').addEventListener('click', () => {
    // v6.36：「先試一小步」— 陪伴目標先放近一點（現在起 2 分鐘），到了也不響、不停，繼續陪
    timerTargetSec = currentTimerElapsedSec() + 120;
    if (!timerRunning) toggleTimer(); else updateTimerDisplay();
    showToast('🌱 先做一小步就好，我陪你。', 'info');
  });
  $('btnFocusStepsToggle').addEventListener('click', () => {
    focusStepsShown = !focusStepsShown; // v6.74：示範圖／步驟換著看，不同時出現
    updateFocusDeclutter();
  });
  $('btnExitFocus').addEventListener('click', closeFocusOverlay);
  $('btnCompleteFocus').addEventListener('click', () => {
    if (!currentFocusTask) return;
    const { kind, id } = currentFocusTask;
    // v6.17 專家 review P0-2：專注分鐘只算計時器真的跑過的時間（沒按開始計時就是 0 分鐘）
    const elapsedMin = Math.max(0, Math.round(currentTimerElapsedSec() / 60)); // v6.72：含背景時間的時間戳差
    closeFocusOverlay();
    awardTaskCompletion(kind, id, false, elapsedMin);
    maybeShowTransition();
  });
  // v6.8 Gemini P1：專注模式裡也可以按「我卡住了」
  $('btnFocusHelp').addEventListener('click', () => {
    if (currentFocusTask) openHelpSheet(currentFocusTask.kind, currentFocusTask.id);
  });

  // Breathing Modal — v6.14 星寵跟著孩子一起呼吸（吸氣長大、吐氣縮小）
  // v6.78 深呼吸語音＋冥想句（Shi 提案＋專家逐字腳本，報告 focuspet-makeup-breathing-eval-20261214 §三）：
  // 不會看字的孩子靠聲音節拍跟做 — 吸 3 秒／停 1 秒／吐 4 秒（吐比吸長，幫助降喚醒），
  // 語音句與圓圈縮放同起點；短版 3 下（冷靜急救）、長版約 7 下＋冥想句 2 句（每次只用 2–3 句）、
  // 晚間降溫後自動晚安版（句更短、不問感覺、不開啟對話）。隨時可關、不給星幣、計數記完成不記打開。
  // 喇叭鈕／家長模式可關呼吸語音；靜音（音效）不關呼吸語音（既定決定）。
  let breatheMode = 'long';
  let breatheTimers = [];
  let breatheScriptKind = 'long'; // short／long／goodnight（晚間自動晚安版）
  function clearBreatheTimers() {
    breatheTimers.forEach((t) => clearTimeout(t));
    breatheTimers = [];
    clearInterval(breatheInterval);
    clearTimeout(breatheTotalTimer);
  }
  function updateBreatheVoiceBtn() {
    const btn = $('btnBreatheVoice');
    if (!btn) return;
    const on = breatheVoiceOn();
    btn.textContent = on ? '🔊' : '🔇';
    btn.setAttribute('aria-label', on ? '呼吸語音開著，點我關閉' : '呼吸語音關著，點我打開');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // 冥想句庫（專家逐字稿）：身體掃描／星星想像／接納，每次只抽 2 句輪替，不整套唸完
  const MEDITATION_LINES = [
    '感覺一下你的腳，踩在地上，穩穩的。',
    '感覺一下你的手，放在腿上，暖暖的。',
    '肩膀放下來，像小山坡一樣滑下去。',
    '臉放鬆，嘴巴輕輕的，不用用力。',
    '想像你躺在軟軟的雲上面，雲慢慢飄。',
    '星星在天上眨眼睛，一顆、兩顆，慢慢數。',
    '{pet}坐在你旁邊，陪你一起呼吸。',
    '心裡有一盞小燈，吸氣的時候亮一點，吐氣的時候暖暖的。',
    '身體有點緊緊的，沒關係，呼吸會陪它慢慢鬆開。',
    '腦袋裡有很多想法，沒關係，讓它們像雲一樣飄過去。',
    '不用做得很完美，慢慢呼吸就好。'
  ];
  function breatheMeditationLines(petName) {
    const start = ((state.pet.breatheTotal || 0) * 2) % MEDITATION_LINES.length;
    return [0, 1].map((i) => MEDITATION_LINES[(start + i) % MEDITATION_LINES.length].replace('{pet}', petName));
  }
  // 腳本事件列：line＝唸一句＋停留；breath＝吸 3／停 1／吐 4（唸吸、吐兩句）
  function buildBreatheScript(mode) {
    const pet = state.pet.name;
    const night = phaseAtLeast(getDayPhase(), 'quieting') || tasksSleeping();
    if (night) {
      breatheScriptKind = 'goodnight';
      const breath = { type: 'breath', inhale: '吸氣……', exhale: '吐氣……身體沉沉的。' };
      return {
        totalBreaths: 4, totalLabel: '共 4 下，慢慢休息', rate: 0.72,
        events: [
          { type: 'line', text: '我們慢慢呼吸，準備休息了。', ms: 2800 },
          breath, breath,
          { type: 'line', text: `想像星星一顆一顆亮起來，${pet}已經躺好了。`, ms: 4500 },
          breath, breath,
          { type: 'line', text: '晚安。明天太陽出來，我們再一起玩。', ms: 3400, closing: true }
        ]
      };
    }
    if (mode === 'short') {
      breatheScriptKind = 'short';
      return {
        totalBreaths: 3, totalLabel: '共 3 下', rate: 0.8,
        events: [
          { type: 'line', text: `我們跟${pet}一起，慢慢呼吸。`, ms: 2800 },
          { type: 'breath', inhale: '吸氣……肚子鼓起來。', exhale: '吐氣……慢慢吐出來。' },
          { type: 'breath', inhale: '再吸氣……聞聞花香。', exhale: '吐氣……把氣吹遠遠的。' },
          { type: 'breath', inhale: '最後一次，吸氣……', exhale: '吐氣……身體鬆鬆的。' },
          { type: 'line', text: '呼吸完了。感覺有沒有好一點？', ms: 3200, closing: true }
        ]
      };
    }
    breatheScriptKind = 'long';
    const pairs = [
      ['吸氣，肚子像氣球一樣鼓起來。', '吐氣，氣球慢慢消下去。'],
      ['吸氣，聞聞空氣的味道。', '吐氣，把肩膀放下來。'],
      ['吸氣，身體長高一點點。', '吐氣，身體軟軟的。'],
      ['吸氣，心裡數一、二、三。', '吐氣，數一、二、三、四。'],
      ['吸氣……', '吐氣……'],
      ['吸氣……', '吐氣……'],
      ['吸氣……', '吐氣……']
    ];
    const med = breatheMeditationLines(pet);
    const breathAt = (i) => ({ type: 'breath', inhale: pairs[i][0], exhale: pairs[i][1] });
    return {
      totalBreaths: 7, totalLabel: '慢慢來，約 7 次', rate: 0.8,
      events: [
        { type: 'line', text: '找一個舒服的姿勢坐好。我們慢慢呼吸，不用急。', ms: 3200 },
        breathAt(0), breathAt(1),
        { type: 'line', text: med[0], ms: 4500 },
        breathAt(2), breathAt(3),
        { type: 'line', text: med[1], ms: 4500 },
        breathAt(4), breathAt(5), breathAt(6),
        { type: 'line', text: '慢慢睜開眼睛。你剛剛自己讓身體安靜下來了。', ms: 3600, closing: true }
      ]
    };
  }
  function startBreatheCycle(mode) {
    breatheMode = mode;
    clearBreatheTimers();
    cancelSpeech(); // 切換長短／重開：上一輪的引導句先停，不疊音
    const short = mode === 'short';
    const btnS = $('btnBreatheShort');
    const btnL = $('btnBreatheLong');
    if (btnS) btnS.className = `text-sm font-black px-4 py-2.5 rounded-full transition min-h-[48px] ${short ? 'bg-sky-600 text-white' : 'bg-sky-100 hover:bg-sky-200 text-sky-800'}`;
    if (btnL) btnL.className = `text-sm font-black px-4 py-2.5 rounded-full transition min-h-[48px] ${short ? 'bg-sky-100 hover:bg-sky-200 text-sky-800' : 'bg-sky-600 text-white'}`;
    updateBreatheVoiceBtn();
    const script = buildBreatheScript(mode);
    const ring = $('breathePetRing');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let breathCount = 0;
    const countEl0 = $('breatheCountText');
    if (countEl0) countEl0.textContent = `第 0 次呼吸・${script.totalLabel}`;
    const say = (text) => { if (breatheVoiceOn()) speakTask(text, { rate: script.rate }); };
    const setRing = (scale, ms) => {
      if (!ring || reduced) return;
      ring.style.transitionDuration = `${ms}ms`;
      ring.style.transform = `scale(${scale})`;
    };
    const later = (fn, ms) => { breatheTimers.push(setTimeout(fn, ms)); };
    // 依序跑事件列：每一步的語音與圓圈同起點；TTS 慢就以視覺節拍為準，不拉長到孩子憋氣
    const runEvent = (idx) => {
      if (idx >= script.events.length) {
        const hadPendingClosing = !!pendingScenarioClosing;
        const kind = breatheScriptKind;
        closeBreathe(true); // 真的做完這一輪才算完成（冷靜暫停、收尾讚美都看這個）
        if (!hadPendingClosing && kind !== 'goodnight') showToast('🫧 呼吸完了，感覺有沒有好一點？', 'success');
        if (kind === 'goodnight') showToast('🌙 晚安，慢慢休息喔。', 'info');
        return;
      }
      const ev = script.events[idx];
      if (ev.type === 'line') {
        $('breathePhaseText').textContent = ev.text;
        setRing(1.05, ev.ms);
        // 情境收尾讚美欠著時不唸收尾句，避免兩句打架（closeBreathe 會接著說收尾讚美）
        if (!(ev.closing && pendingScenarioClosing)) say(ev.text);
        later(() => runEvent(idx + 1), ev.ms);
        return;
      }
      // breath：吸 3 秒（長大）→ 停 1 秒 → 吐 4 秒（縮小），計數在吐完才 +1
      $('breathePhaseText').textContent = ev.inhale;
      setRing(1.14, 3000);
      say(ev.inhale);
      later(() => {
        $('breathePhaseText').textContent = '停一下……';
        later(() => {
          $('breathePhaseText').textContent = ev.exhale;
          setRing(1, 4000);
          say(ev.exhale);
          later(() => {
            breathCount += 1;
            const c = $('breatheCountText');
            if (c) c.textContent = `第 ${breathCount} 次呼吸・${script.totalLabel}`;
            runEvent(idx + 1);
          }, 4000);
        }, 1000);
      }, 3000);
    };
    runEvent(0);
  }
  function openBreathe(mode = 'long', opts = {}) {
    breatheOrigin = opts.origin || null;
    // v6.48：計數記完成不記打開 — 打開立刻關掉不算深呼吸（以前開開關關就能刷解鎖與每週數字）；
    // 真的做完一輪才在 closeBreathe 記。
    const spec = getCurrentPetSpec();
    const petImg = $('breathePetImg');
    if (petImg) petImg.src = Pets.getStageImg(spec, Pets.getEvolutionStage(state.pet.level));
    $('breatheModal').classList.remove('hidden');
    startBreatheCycle(mode);
  }
  function closeBreathe(completed = false) {
    clearBreatheTimers();
    // v6.78：手動關閉＝引導語音一起停（不留聲音在背景唸）；做完收尾句已唸完，不 cancel
    if (!completed) cancelSpeech();
    $('breatheModal').classList.add('hidden');
    // v6.34 OT P1-5／兒童 P1-5：冷靜呼吸真的做完，才暫停自動練習 2.5 小時（真的難過時不練）；
    // 只是點開看看、提早關掉都不算，孩子的好奇不會取消今天的小練習。手動叫出也受冷靜暫停約束（v6.74，家長二次確認才破例）。
    if (completed) {
      // v6.48：深呼吸做完才記一筆＋累計（楓葉竹林 2 次、彩虹天空 5 次慢慢打開）
      logWeeklyEvent({ kind: 'calm' });
      state.pet.breatheTotal = (state.pet.breatheTotal || 0) + 1;
      if (breatheOrigin === 'calm') ensurePracticeState().calmUntil = Date.now() + 2.5 * 60 * 60 * 1000;
      commitState(true);
      checkSceneUnlocks();
    }
    breatheOrigin = null;
    // v6.34 OT P1-2：欠著的情境收尾讚美，呼吸結束了才說（手動提早關也一樣，不在呼吸中間插話）
    if (pendingScenarioClosing) {
      const text = pendingScenarioClosing;
      pendingScenarioClosing = null;
      if (!isPetAsleep()) {
        const bubble = $('petSpeechBubble');
        if (bubble) { bubble.textContent = text; setBubbleOverride(6000); }
        speakTask(text);
      }
    }
  }
  $('btnOpenBreathe').addEventListener('click', () => openBreathe('long'));
  // v6.44 UI 遮擋 P1-全域1：深呼吸從右下浮動鈕改進底部導覽第五格（專家推薦 A）—
  // 浮動鈕捲動時永遠蓋住衣櫃右欄價格與卡片右側、家長模式也浮著；進導覽後永遠可見、不蓋內容，
  // 家長模式導覽本來就隱藏、微調／佈置模式 CSS 照藏（導覽改回四格）。桌機在頂部分頁列第五格。
  $('btnCalmFloat').addEventListener('click', () => openBreathe('long'));
  const calmDesktopBtn = $('btnCalmFloatDesktop');
  if (calmDesktopBtn) calmDesktopBtn.addEventListener('click', () => openBreathe('long'));
  $('btnCloseBreathe').addEventListener('click', () => closeBreathe(false)); // 手動關＝沒做完（不能把 click 事件當 completed 傳進去）
  // v6.19 專家 review P2-4：呼吸長短切換（切換不重記每週總結，只換這一輪的長度）
  $('btnBreatheShort').addEventListener('click', () => startBreatheCycle('short'));
  $('btnBreatheLong').addEventListener('click', () => startBreatheCycle('long'));
  // v6.78：呼吸視窗喇叭鈕（圖示優先）— 關掉立刻停引導語音，只看圓圈；設定跟家長模式同一份
  const breatheVoiceBtnEl = $('btnBreatheVoice');
  if (breatheVoiceBtnEl) breatheVoiceBtnEl.addEventListener('click', () => {
    if (!state.profile || typeof state.profile !== 'object') state.profile = {};
    state.profile.breatheVoiceOn = !breatheVoiceOn();
    if (!state.profile.breatheVoiceOn) cancelSpeech();
    commitState(true);
    updateBreatheVoiceBtn();
  });

  // Mom Stamp Modal — v5.2：星幣已立刻給，這裡只是加碼讚美，不擋獎勵
  $('btnMomInstantStamp').addEventListener('click', () => {
    $('momStampModal').classList.add('hidden');
    if (pendingStampTask) {
      const { kind, id } = pendingStampTask;
      pendingStampTask = null;
      giveStampBonus(kind, id);
    }
    flushPendingMoveBreak();
  });
  $('btnSendToParentQueue').addEventListener('click', () => {
    $('momStampModal').classList.add('hidden');
    // 星幣已經給了，媽媽不在也沒關係，晚點在家長模式也能補蓋加碼
    showToast('好的，星幣已經給孩子了，晚點再蓋章加碼也沒關係 ✨', 'info');
    pendingStampTask = null;
    flushPendingMoveBreak();
  });

  // Parent Mode Gate
  $('btnParentMode').addEventListener('click', () => {
    if (!$('parentView').classList.contains('hidden')) {
      $('parentView').classList.add('hidden');
      $('kidView').classList.remove('hidden');
      $('mobileBottomNav').classList.remove('hidden');
    } else {
      openParentGate();
    }
  });
  $('btnCancelMath').addEventListener('click', () => { resetHoldButton(); $('parentGateModal').classList.add('hidden'); });
  $('btnVerifyMath').addEventListener('click', () => {
    if (Number($('mathAnswerInput').value) === mathExpectedAnswer) {
      // v6.19 專家 review P2-6：答對只過第一關，進到按住確認的第二關
      $('mathStep1').classList.add('hidden');
      $('mathStep2').classList.remove('hidden');
    } else {
      $('mathErrorMsg').classList.remove('hidden');
    }
  });
  $('btnBackToMath').addEventListener('click', () => {
    resetHoldButton();
    $('mathStep2').classList.add('hidden');
    $('mathStep1').classList.remove('hidden');
  });
  $('btnHoldConfirm').addEventListener('pointerdown', (e) => { e.preventDefault(); startHold(); });
  $('btnHoldConfirm').addEventListener('pointerup', resetHoldButton);
  $('btnHoldConfirm').addEventListener('pointerleave', resetHoldButton);
  $('btnHoldConfirm').addEventListener('pointercancel', resetHoldButton);
  $('btnBackToKid').addEventListener('click', () => {
    $('parentView').classList.add('hidden');
    $('kidView').classList.remove('hidden');
    $('mobileBottomNav').classList.remove('hidden');
    renderAll();
  });

  // v6.30：家長頁／開發者模式直接去寵物小屋（家長頁本來沒有底部導覽，測小屋要先回到孩子畫面再點一次）
  function goToPetTab() {
    $('parentView').classList.add('hidden');
    $('kidView').classList.remove('hidden');
    $('mobileBottomNav').classList.remove('hidden');
    activeTab = 'pet';
    renderAll();
    window.scrollTo({ top: 0 });
  }
  $('btnGoToPet').addEventListener('click', goToPetTab);
  $('btnDevGoToPet').addEventListener('click', goToPetTab);

  // v6.23：家長新增任務的星幣是公式算出來的，輸入框只顯示、不手填（分鐘／媽媽／類型一改就重算）
  function updateNewQuestCoinsPreview() {
    const typeEl = document.querySelector('input[name="newQuestType"]:checked');
    $('newQuestCoins').value = String(calcTaskCoins(
      Math.max(1, Number($('newQuestMinutes').value) || 5),
      $('newQuestWithMom').checked,
      typeEl ? typeEl.value === 'bonus' : false
    ));
  }

  // Parent Add Quest Form
  $('parentAddQuestForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const qType = document.querySelector('input[name="newQuestType"]:checked').value;
    const title = $('newQuestTitle').value.trim();
    if (!title) return;
    const qMinutes = Math.max(1, Number($('newQuestMinutes').value) || 5);
    const baseObj = {
      id: `${qType === 'bonus' ? 'b' : 'q'}_${Date.now()}`,
      icon: $('newQuestIcon').value.trim() || '⭐',
      title,
      tip: $('newQuestTip').value.trim(),
      minutes: qMinutes,
      // v6.23：星幣不再手填，照公式自動算（分鐘＋媽媽陪做，加分任務再 ×2）
      coins: calcTaskCoins(qMinutes, $('newQuestWithMom').checked, qType === 'bonus'),
      withMom: $('newQuestWithMom').checked,
      status: 'todo'
    };
    if (qType === 'bonus') {
      state.bonusQuests.push(baseObj);
    } else {
      state.quests.push({
        ...baseObj,
        routine: $('newQuestRoutine').value,
        time: $('newQuestTime').value || '18:00',
        requiresApproval: $('newQuestApproval').checked
      });
    }
    $('parentAddQuestForm').reset();
    $('newQuestIcon').value = '⭐';
    $('newQuestMinutes').value = '5';
    updateNewQuestCoinsPreview(); // v6.23：重設後星幣顯示回到公式算出的預設值
    commitState(true);
    showToast(`✅ 已新增${qType === 'bonus' ? '獎勵加分' : '日常作息'}任務「${title}」！`, 'success');
  });

  // v6.23：家長改分鐘／媽媽／類型時，星幣預覽跟著重算
  $('newQuestMinutes').addEventListener('input', updateNewQuestCoinsPreview);
  $('newQuestWithMom').addEventListener('change', updateNewQuestCoinsPreview);
  document.querySelectorAll('input[name="newQuestType"]').forEach((r) => r.addEventListener('change', updateNewQuestCoinsPreview));
  updateNewQuestCoinsPreview();

  $('btnResetDailyQuests').addEventListener('click', () => {
    state.quests.forEach((q) => { q.status = 'todo'; });
    state.bonusQuests.forEach((b) => { b.status = 'todo'; });
    state.dailyChestOpenedDate = null;
    // v6.24：手動重置後也算今天已經重置過，免得開機自動重置又把剛做好的洗掉
    state.lastResetDate = getTodayKey();
    commitState(true);
    showToast('🔄 已重置今日所有任務與每日寶箱，準備好迎接新的一天！', 'success');
  });

  // Kid Self-Add Quest Save + Voice
  $('btnVoiceQuest').addEventListener('click', () => startVoiceRecognition('kidQuestTitleInput', 'btnVoiceQuest'));
  $('btnSaveKidQuest').addEventListener('click', () => {
    const title = $('kidQuestTitleInput').value.trim();
    if (!title) {
      showToast('請先點上方圖示範本，或按麥克風說出任務名稱喔！', 'warn');
      return;
    }
    // v6.24 P0-2：自訂任務同時最多 3 個沒做完，做完或請媽媽刪掉才能再加
    if (countUnfinishedKidQuests() >= 3) {
      showToast('自訂任務最多同時留 3 個沒做完，先做完一個，或請媽媽幫你刪掉一個再加喔！', 'warn');
      return;
    }
    state.quests.push({
      id: 'q_kid_' + Date.now(),
      isKidAdded: true, // v6.24 P0-2：標記是孩子自己加的（只給星幣、不給經驗、不算寶箱門檻）
      icon: selectedKidIcon,
      title,
      tip: '這是你自己選的任務，我們一步一步來！',
      routine: 'afterschool',
      time: '',
      minutes: Number($('kidQuestMinutes').value) || 5,
      // v6.23：孩子自己加的任務也照公式算星幣，不再一律 15 顆
      coins: calcTaskCoins(Number($('kidQuestMinutes').value) || 5, $('kidQuestWithMom').checked, false),
      requiresApproval: false,
      withMom: $('kidQuestWithMom').checked,
      status: 'todo'
    });
    $('kidAddQuestModal').classList.add('hidden');
    commitState(true);
    showToast(kidQuestCoinsRemaining() > 0
      ? `✨ 已加入你的自訂任務「${title}」！`
      : `🌟 已加入你的自訂任務「${title}」！今天自己加的星星拿滿了，做完有大大的讚美，明天還有新的星星。`, 'success');
  });

  // v6.24.1：改分鐘／媽媽就重算星幣預覽
  $('kidQuestMinutes').addEventListener('change', updateKidQuestCoinsPreview);
  $('kidQuestWithMom').addEventListener('change', updateKidQuestCoinsPreview);

  // Wish Save + Voice
  $('btnVoiceWish').addEventListener('click', () => startVoiceRecognition('wishTitleInput', 'btnVoiceWish'));
  $('btnSaveWish').addEventListener('click', () => {
    const title = $('wishTitleInput').value.trim();
    if (!title) {
      showToast('請先點一個願望，或按麥克風說出願望喔！', 'warn');
      return;
    }
    const presetMatch = Items.WISH_PRESETS.find((w) => w.title === title);
    state.wishlist.push({
      id: 'w_' + Date.now(),
      icon: presetMatch ? presetMatch.icon : '🌟',
      title,
      cost: 0,
      status: 'pending_price',
      createdBy: 'kid'
    });
    $('addWishModal').classList.add('hidden');
    commitState(true);
    showToast('🎁 願望送出囉！請媽媽到家長模式幫你決定星幣價格！', 'success');
  });

  // Pet Switch Save
  $('btnSavePetSwitch').addEventListener('click', () => {
    // v6.24：換寵物先把舊的經驗／等級存進 petStats，再讀出新的那隻自己的（沒玩過就 Lv.1、0 經驗）
    saveCurrentPetStats();
    state.pet.typeId = selectedPetTypeTemp;
    loadPetStats(selectedPetTypeTemp);
    const spec = Pets.PET_CATALOG.find((p) => p.id === selectedPetTypeTemp) || Pets.PET_CATALOG[0];
    state.pet.name = $('petRenameInput').value.trim() || spec.defaultName;
    // v6.24 P1：新寵物的名字也要立刻寫進 petStats（不然下次換回來會看到舊名字）
    saveCurrentPetStats();
    // v6.49 圖鑑：第一次換到這隻朋友，第一階段今天亮格（已經亮過的只往上補，不改日期）
    markDexStage(state.pet.typeId, Pets.getEvolutionStage(state.pet.level));
    $('petSwitchModal').classList.add('hidden');
    commitState(true);
    showToast(`🐾 歡迎「${state.pet.name}」陪你一起冒險！`, 'success');
  });

  // Profile Save & JSON Backup
  $('btnSaveProfile').addEventListener('click', () => {
    state.profile.childName = $('profileChildName').value.trim() || '小冒險家';
    state.profile.helperName = $('profileHelperName').value.trim() || '媽媽';
    state.profile.avatar = selectedAvatarTemp;
    $('profileModal').classList.add('hidden');
    commitState(true);
    showToast('✅ 已更新小冒險家檔案！', 'success');
  });

  $('btnExportBackup').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focuspet_backup_${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('💾 已下載進度備份檔！', 'success');
  });

  $('btnTriggerImport').addEventListener('click', () => $('importBackupInput').click());
  // v6.71 QA core P1-6：匯入是整份覆蓋＋立刻同步的大動作 — 先驗形狀、再兩段確認、覆蓋前先備份本機。
  // 選錯檔案（合法 JSON 但不是 FocusPet 存檔）直接擋下：不改 state、不 commit、不上傳。
  let pendingImportArm = { json: null, timer: null };
  $('importBackupInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('這個檔案太大了，不像 FocusPet 的備份檔，沒有匯入喔。', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch (err) {
        showToast('備份檔格式不正確，請確認是否為 FocusPet 匯出的 JSON 檔。沒有匯入，目前進度都還在。', 'error');
        return;
      }
      const verdict = Sync.validateBackupState(parsed);
      if (!verdict.ok) {
        pendingImportArm.json = null;
        clearTimeout(pendingImportArm.timer);
        showToast('這個檔案不像 FocusPet 的備份檔，沒有匯入喔。目前進度都還在，請確認選的是 FocusPet 匯出的 JSON 檔。', 'error');
        return;
      }
      const json = JSON.stringify(parsed);
      if (pendingImportArm.json !== json) {
        // 第一段：攤開星幣變化，30 秒內再選一次同一個檔案才真的還原
        pendingImportArm.json = json;
        clearTimeout(pendingImportArm.timer);
        pendingImportArm.timer = setTimeout(() => { pendingImportArm.json = null; }, 30000);
        showToast(`⚠️ 匯入會把目前進度（⭐ ${state.coins}）換成備份檔的進度（⭐ ${parsed.coins}），也會同步到另一台。確定要還原，請在 30 秒內再選一次同一個備份檔。`, 'warn');
        return;
      }
      clearTimeout(pendingImportArm.timer);
      pendingImportArm.json = null;
      Sync.backupLocalState(); // 覆蓋前先把目前本機進度備份進 .bak，永遠留退路
      state = Sync.migrateState(parsed);
      const importSanitized = Sync.getLastSanitizeInfo ? Sync.getLastSanitizeInfo() : [];
      hydrateShopPurchases(); // v6.72：備份裡的購買收據接回來
      runDailyResetIfNeeded(); // v6.72 P1-5：舊備份還原後也要是今天的任務（同套用遠端）
      commitState(true);
      $('profileModal').classList.add('hidden');
      renderAll();
      showToast(importSanitized.length
        ? '✅ 已匯入還原！備份裡有幾個數字不正確，已先修成安全值，請檢查星幣／等級。匯入前的進度已備份在本機。'
        : '✅ 已成功匯入並還原家庭進度！匯入前的進度已備份在本機。', 'success');
    };
    reader.readAsText(file);
  });

  // Cloud Sync Buttons
  // v6.31 P0-2：等家長決定的遠端衝突（本機有未推送進度、遠端又比較新）
  let pendingConflictRemote = null;
  const syncHandlers = {
    getState: () => state,
    applyRemoteState: (newState, isRealtimeUpdate) => {
      const sanitized = Sync.getLastSanitizeInfo ? Sync.getLastSanitizeInfo() : []; // v6.72 P2-7：遠端壞數字已消毒，要告訴家長
      Sync.backupLocalState(); // v6.66：套用遠端前一定先把本機備份進 .bak，永遠留退路
      state = newState;
      hydrateShopPurchases(); // v6.72 P1-3：另一台的購買收據一起過來，反悔照樣收回東西
      // v6.72 QA core P1-5：套用遠端後重跑每日重置 — 平板昨晚的狀態（任務全 done、lastResetDate=昨天）
      // 今早套用到手機時，要變回今天的新任務，不能讓孩子早上看到「都做完了」沒事可做。
      const didReset = runDailyResetIfNeeded();
      if (didReset) {
        commitState(true); // 重置是這台的新編輯：存檔＋上傳，另一台也跟著是新的一天
      } else {
        Sync.saveLocalState(state, false, { fromRemote: true }); // v6.31 P0-2：剛套用遠端，本機＝遠端，清掉未推送旗標
        renderAll();
      }
      if (sanitized.length) showToast('⚠️ 家長提醒：另一台的紀錄有幾個數字不正確，已經先修成安全值（星幣／等級等），請檢查一下數字對不對。', 'warn');
      if (isRealtimeUpdate) showToast('☁️ 已收到另一台裝置的即時更新！', 'info');
    },
    // v6.31 P0-2：本機有未推送進度、遠端又比較新 — 不要靜默蓋掉，讓家長在彈窗裡選
    onRemoteConflict: (remote) => {
      pendingConflictRemote = remote;
      // v6.66：把兩邊星幣與時間攤開給家長看，不要盲選
      const fmt = (t) => t ? new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '未知時間';
      const det = $('syncConflictDetails');
      if (det) det.innerHTML = `📱 這台裝置：⭐ ${state.coins} 星幣・最後編輯 ${fmt(state.updatedAt)}<br>☁️ 另一台裝置：⭐ ${remote.coins ?? '?'} 星幣・最後編輯 ${fmt(remote.updatedAt)}`;
      $('syncConflictModal').classList.remove('hidden');
      updateCloudUI();
    },
    onStatusChange: updateCloudUI,
    showToast
  };

  $('btnConnectCloud').addEventListener('click', () => {
    Sync.connect($('cloudCodeInput').value, { ...syncHandlers, userInitiated: true });
  });
  $('btnPushCloudNow').addEventListener('click', () => {
    Sync.pushNow(() => state, updateCloudUI, showToast, { manual: true }); // v6.71：手動推送被守門擋下要再跳衝突彈窗
  });
  $('btnDisconnectCloud').addEventListener('click', () => {
    Sync.disconnect(updateCloudUI, showToast);
  });

  // v6.31 P0-2：遠端衝突的家長選擇（本機有未推送進度、遠端又比較新）
  $('btnConflictMerge').addEventListener('click', () => {
    const remote = pendingConflictRemote;
    $('syncConflictModal').classList.add('hidden');
    pendingConflictRemote = null;
    if (!remote) return;
    Sync.backupLocalState();
    // v6.66 安全合併：星幣取較多的、已擁有物品兩邊都留，再上傳合併結果 — 兩台都不吃虧
    syncHandlers.applyRemoteState(Sync.migrateState(Sync.mergeSafeStates(state, remote)), false);
    Sync.pushNow(() => state, updateCloudUI, showToast, { force: true });
    showToast('💛 已安全合併：星幣保留較多的那邊，完成的任務、買過的物品、兌換過的願望都還在。', 'success');
  });
  $('btnConflictUploadLocal').addEventListener('click', () => {
    $('syncConflictModal').classList.add('hidden');
    pendingConflictRemote = null;
    Sync.pushNow(() => state, updateCloudUI, showToast, { force: true }); // 家長明選這台，才允許覆蓋遠端
    showToast('⬆️ 先上傳這台的進度；另一台的進度還留在那台裝置上，不會不見，晚點再到那台按一次同步。', 'info');
  });
  $('btnConflictUseRemote').addEventListener('click', () => {
    const remote = pendingConflictRemote;
    $('syncConflictModal').classList.add('hidden');
    pendingConflictRemote = null;
    if (!remote) return;
    Sync.backupLocalState(); // v6.31 P0-2：套用遠端之前，先把這台的進度明確備份在本機（.bak）
    syncHandlers.applyRemoteState(Sync.migrateState(remote), false);
    showToast('☁️ 已換成另一台裝置的進度，這台之前的進度已備份在本機。', 'info');
  });
  $('btnConflictLater').addEventListener('click', () => {
    $('syncConflictModal').classList.add('hidden');
    pendingConflictRemote = null;
    showToast('先留著這台的進度，晚點再決定；下次連線時會再問一次。', 'info');
  });

  // ==================== BOOT ====================
  // v6.24 P0-1：先跑自動每日重置（新的一天才重置預設任務＋飢餓度 −25），再畫畫面
  runDailyResetIfNeeded();
  hydrateShopPurchases(); // v6.72 P1-3：重開 App 後購買收據還在（反悔按鈕＋任務反悔收回都照常）
  renderAll();
  // v6.31 P0-3：開機讀不到本機紀錄時，用備份還原／回新檔案 — 不要靜默，一定要讓家長知道
  const loadInfo = Sync.getLastLoadInfo ? Sync.getLastLoadInfo() : { source: 'primary', primaryCorrupt: false };
  if (loadInfo.source === 'backup' || loadInfo.source === 'backup-prev' || (loadInfo.source === 'default' && loadInfo.primaryCorrupt)) {
    const notice = $('dataRecoveryNotice');
    const noticeText = $('dataRecoveryNoticeText');
    if (loadInfo.source === 'backup') {
      // v6.72 P2-1：.bak 是最新一份的鏡像，還原的就是最後一次存檔（文案與事實一致，不再過度承諾）
      if (noticeText) noticeText.textContent = '剛剛開 App 時，本機的進度紀錄讀不到，已經用最新一份自動備份幫你還原了（就是上次存檔的樣子）。如果發現數字不對，請先不要再做任務，到開發者模式 → 複製診斷資訊，貼給開發者看看。';
      setTimeout(() => showToast('本機紀錄讀不到，已用最新備份幫你還原了！', 'info'), 800);
    } else if (loadInfo.source === 'backup-prev') {
      if (noticeText) noticeText.textContent = '剛剛開 App 時，本機的進度紀錄和最新備份都讀不到，已經用再往前一份備份還原了。大部分進度都在，但最後一步（剛完成的任務或剛買的東西）可能不在；如果數字不對，家長可以到開發者模式用星幣修復校正，或複製診斷資訊給開發者看看。';
      setTimeout(() => showToast('已用上一份備份還原，最後一步可能不在，家長請檢查一下數字。', 'warn'), 800);
    } else {
      if (noticeText) noticeText.textContent = '剛剛開 App 時，本機的進度紀錄損毀了，而且備份也讀不到，已經用新檔案開啟（星幣回到 20、任務重新開始）。損毀的原始資料有留著，家長可以到開發者模式 → 複製診斷資訊，貼給開發者看看能不能救回來。';
      setTimeout(() => showToast('本機紀錄損毀讀不到，已經用新檔案開啟，家長模式裡有詳細說明。', 'error'), 800);
    }
    if (notice) notice.classList.remove('hidden');
  }
  // v6.72 P2-7：載入時消毒改過數字（例如星幣變成空值）— 告訴家長，不靜默
  if (loadInfo.sanitizedFields && loadInfo.sanitizedFields.length) {
    setTimeout(() => showToast('⚠️ 家長提醒：紀錄裡有幾個數字不正確，已經先修成安全值。請檢查星幣／等級對不對，不對可用家長模式的星幣修復校正。', 'warn'), 1600);
  }
  // v6.25：開機靜靜抓一次台北今明兩天天氣（Open-Meteo，免金鑰）；抓不到就跳過天氣台詞，不擋 App
  fetchTaipeiWeather();
  // v6.24 P1：升級上來第一次開機，說明一次「每隻寵物現在有自己的等級」，只說一次
  if (!state.v19ExplainerShown) {
    state.v19ExplainerShown = true;
    Sync.saveLocalState(state, false);
    setTimeout(() => showToast('🐾 每隻寵物現在有自己的等級囉！換寵物可以重新練，追趕有雙倍經驗！', 'info'), 1200);
  }
  // v5.6 P0-3：時鐘每 30 秒更新一次；v5.9：小屋時鐘＋時間場景一起檢查；v6.1：換檔預告一起檢查；v6.6：睡前降溫暗膜一起檢查
  updateNowClock();
  updatePetPaneClock();
  checkTransitionWarnings();
  applyStimulationPolicyUI(); // v6.45：開機先套晚間梯度（暗膜／飽和／商店與練習收起）
  setTimeout(maybePlayPendingCelebrations, 1500); // v6.45：昨晚延後的大慶祝，早上第一次開 App 播一次
  // v6.13：開 App 後 3 秒靜靜檢查一次有沒有新版本，有才提醒一次（家長到開發者模式更新）
  setTimeout(async () => {
    const live = await fetchLiveVersion();
    const running = window.FocusPetSync ? window.FocusPetSync.APP_VERSION : null;
    if (live && running && compareVersions(live, running) > 0) {
      showToast(`有新版本 ${live} 可用！到家長模式 → 🛠️ 開發者模式 → 檢查更新`, 'info');
    }
  }, 3000);
  wasAsleepAtBoot = isPetAsleep(); // v6.30：記住開機時有沒有在睡覺，睡醒那一刻補滿活動力
  // v6.78：跨 06:00 開張／跨補做收起時間，任務頁自動換畫面（不用重開 App、不跳提醒催促）
  let lastTasksSleeping = tasksSleeping();
  let lastMakeupStripVisible = makeupStripVisible();
  function checkTaskTimeBoundaries() {
    const sleeping = tasksSleeping();
    const strip = makeupStripVisible();
    if (sleeping !== lastTasksSleeping || strip !== lastMakeupStripVisible) {
      lastTasksSleeping = sleeping;
      lastMakeupStripVisible = strip;
      renderQuestsPane();
    }
  }
  setInterval(() => { updateNowClock(); updatePetPaneClock(); ensureTimeScene(); checkTransitionWarnings(); applyStimulationPolicyUI(); updateScenarioBanner(); checkWakeRestore(); checkDevUnlockExpiry(); maybePlayPendingCelebrations(); checkTaskTimeBoundaries(); }, 30000);
  // v6.36：閒置動作 90–120 秒隨機、一次一個；專注／小卡／睡覺／減少動態時完全暫停
  scheduleIdleAction();
  // v6.3：依時段打招呼 — 早上伸懶腰
  // v6.26：睡覺時間不再打哈欠（動作會蓋掉睡覺泡泡）— 睡覺泡泡由 renderPetPane 負責
  setTimeout(() => {
    const h = new Date().getHours();
    if (h >= 6 && h < 9) playPetAction('stretch');
  }, 2000);
  // 公開許願池：不用家庭碼，一開 App 就自動連線
  try {
    const localIdeasBeforePublic = (state.gameIdeas || []).slice();
    Sync.subscribePublicIdeas((ideas) => {
      // 第一次連上公開池時，若公開池是空的、但本機有舊點子，自動上傳一次（只上傳一次）
      if (ideas.length === 0 && localIdeasBeforePublic.length > 0) {
        const toUpload = localIdeasBeforePublic.slice();
        localIdeasBeforePublic.length = 0;
        toUpload.forEach((it) => {
          it.pendingUpload = true; // v6.32 QA P1-7：上傳了不等於快照到了，快照回來之前先留著，不然合併時會被當成別台刪掉的點子
          Sync.addPublicIdea(it).catch(() => {});
        });
      }
      // v6.32 QA P1-7：開機時把上次還沒傳成功的點子再補傳一次（每顆 id 只補一次）；快照裡出現才代表真的傳到了，旗標由 applyPublicIdeas 清掉
      (state.gameIdeas || []).filter((it) => it.pendingUpload).forEach((it) => {
        if (publicRetryDone.has(it.id)) return;
        publicRetryDone.add(it.id);
        Sync.addPublicIdea(it).catch(() => { publicRetryDone.delete(it.id); });
      });
      applyPublicIdeas(ideas);
    }, updatePublicUI);
    updatePublicUI();
  } catch (e) {
    console.warn('Public pool boot failed:', e);
  }
  const savedCode = Sync.getFamilyCode();
  if (savedCode) {
    Sync.connect(savedCode, { ...syncHandlers, userInitiated: false });
  }
  // v6.20：場景慢慢解鎖 — 每天打開 App 記一天（不用連續，只算累計），順便檢查有沒有新場景打開了
  if (!state.pet.usedDates || typeof state.pet.usedDates !== 'object') state.pet.usedDates = {};
  state.pet.usedDates[getTodayKey()] = true;
  const usedKeys = Object.keys(state.pet.usedDates);
  if (usedKeys.length > 90) { usedKeys.slice(0, usedKeys.length - 90).forEach((k) => delete state.pet.usedDates[k]); }
  Sync.saveLocalState(state, false);
  checkSceneUnlocks();
})();
