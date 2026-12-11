/* 星寵專注冒險 v5.0 — 任務範本、獎勵任務、服飾配件與玩具資料（獨立維護！） */
window.FocusPetItems = {
  CHILD_AVATARS: ['🧑‍🚀', '🦸', '🦖', '🦄', '🐱', '🐻', '🌈', '⚽'],
  KID_ICONS: ['🧸', '🪥', '🚽', '🧼', '🍚', '⏰', '🌙', '✏️', '📖', '💧', '🎨', '⚽'],

  // v6.16：時段顏色 — 任務卡片依時段上色（早晨橘／中午黃／回家藍／睡前紫），cardClass 用在清單卡片，nowClass 用在 Now 大卡片
  ROUTINE_META: {
    morning: { label: '🌅 早晨準備', range: '08:00 – 09:00', badgeClass: 'bg-orange-200 text-orange-900', cardClass: 'border-orange-400 bg-orange-100/80', iconClass: 'bg-orange-200', nowClass: 'from-orange-100 to-white border-orange-400' },
    noon: { label: '☀️ 中午時光', range: '12:00 – 13:30', badgeClass: 'bg-yellow-200 text-yellow-900', cardClass: 'border-yellow-400 bg-yellow-100/90', iconClass: 'bg-yellow-200', nowClass: 'from-yellow-100 to-white border-yellow-400' },
    afterschool: { label: '🏠 回家與用餐', range: '16:00 – 19:30', badgeClass: 'bg-indigo-100 text-indigo-800', cardClass: 'border-indigo-300 bg-indigo-50/70', iconClass: 'bg-indigo-100', nowClass: 'from-indigo-50 to-white border-indigo-300' },
    bedtime: { label: '🌙 睡前習慣', range: '20:00 – 22:00', badgeClass: 'bg-violet-100 text-violet-800', cardClass: 'border-violet-300 bg-violet-50/70', iconClass: 'bg-violet-100', nowClass: 'from-violet-50 to-white border-violet-300' }
  },

  // 預設每日作息任務：配合孩子作息時序 — 早餐／午餐／晚餐分開、回家洗手加襪子洗衣間、中午寫聯絡簿、收拾書本／桌面／美勞紙屑、晚上洗澡、睡前尿尿
  DEFAULT_QUESTS: [
    {
      id: 'q_wakeup',
      icon: '⏰',
      title: '自己起床',
      tip: '鬧鐘響了伸個大懶腰，掀開被子踏出第一步！',
      routine: 'morning',
      time: '08:30',
      minutes: 5,
      coins: 15,
      requiresApproval: true,
      withMom: true,
      steps: ['聽到提醒就坐起來不賴床', '把棉被稍微拉平', '跟媽媽說早安！'],
      status: 'todo'
    },
    {
      id: 'q_brush',
      icon: '🪥',
      title: '刷牙洗臉大作戰',
      tip: '照著鏡子，把牙齒上的小細菌通通刷掉！',
      routine: 'morning',
      time: '08:35',
      minutes: 3,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['擠好牙膏', '刷上排牙齒', '刷下排牙齒', '漱口並把臉擦乾！'],
      status: 'todo'
    },
    {
      id: 'q_toilet',
      icon: '🚽',
      title: '乖乖上廁所並洗手',
      tip: '記得沖水，還要用肥皂搓出泡泡再沖乾淨喔！',
      routine: 'morning',
      time: '08:40',
      minutes: 3,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['上完廁所記得沖水', '用肥皂搓搓手心手背', '把手擦乾乾！'],
      status: 'todo'
    },
    {
      id: 'q_breakfast',
      icon: '🍚',
      title: '早餐乖乖坐好吃完',
      tip: '屁股乖乖黏在椅子上，專心把早餐吃光光！',
      routine: 'morning',
      time: '08:50',
      minutes: 15,
      coins: 20,
      requiresApproval: false,
      withMom: false,
      steps: ['屁股乖乖黏在椅子上', '專心把碗裡的飯菜吃光光'],
      status: 'todo'
    },
    {
      id: 'q_lunch',
      icon: '🍚',
      title: '午餐乖乖坐好吃完',
      tip: '坐好不亂跑，專心把午餐吃光光！',
      routine: 'noon',
      time: '12:30',
      minutes: 15,
      coins: 20,
      requiresApproval: false,
      withMom: false,
      steps: ['坐好不離開餐桌亂跑', '專心把午餐吃光光'],
      status: 'todo'
    },
    {
      id: 'q_contactbook',
      icon: '✏️',
      title: '午餐後寫好聯絡簿',
      tip: '吃完午餐，拿出聯絡簿把今天的事寫下來！',
      routine: 'noon',
      time: '13:00',
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['聯絡簿翻到今天那一頁', '把功課和提醒寫下來', '收進書包'],
      status: 'todo'
    },
    {
      id: 'q_washhands',
      icon: '🧼',
      title: '回家先洗手',
      tip: '進門脫好鞋子，第一件事就是衝去洗手台！',
      routine: 'afterschool',
      time: '16:30',
      minutes: 2,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['鞋子排整齊放好', '襪子脫下來拿到洗衣間', '用洗手乳搓手 20 秒', '擦乾手再摸玩具或吃點心！'],
      status: 'todo'
    },
    {
      id: 'q_books',
      icon: '📖',
      title: '收拾地上的書本',
      tip: '地上的書一本一本撿起來，排好放回書架！',
      routine: 'afterschool',
      time: '17:00',
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['把地上的書一本一本撿起來', '照大小排好放回書架', '檢查地板乾淨了！'],
      status: 'todo'
    },
    {
      id: 'q_craft',
      icon: '🎨',
      title: '收拾美勞紙屑',
      tip: '美勞做完，紙屑一片一片撿起來丟掉！',
      routine: 'afterschool',
      time: '17:15',
      minutes: 3,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['把紙屑一片一片撿起來', '丟進垃圾桶', '桌面擦乾淨'],
      status: 'todo'
    },
    {
      id: 'q_desk',
      icon: '🧹',
      title: '收拾自己的桌面',
      tip: '鉛筆回筆袋、書本疊整齊，桌面乾乾淨淨！',
      routine: 'afterschool',
      time: '17:30',
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['鉛筆和橡皮擦放回筆袋', '書本疊整齊', '桌面擦一擦'],
      status: 'todo'
    },
    {
      id: 'q_eat',
      icon: '🍚',
      title: '晚餐乖乖坐好吃完',
      tip: '屁股乖乖黏在椅子上，專心把碗裡的飯菜吃光光！',
      routine: 'afterschool',
      time: '18:30',
      minutes: 20,
      coins: 30,
      requiresApproval: true,
      withMom: true,
      steps: ['坐好不離開餐桌亂跑', '專心咀嚼不邊吃邊玩玩具', '吃完請媽媽蓋章稱讚！'],
      status: 'todo'
    },
    {
      id: 'q_bath',
      icon: '🛁',
      title: '晚上洗澡',
      tip: '髒衣服自己拿到洗衣間，再洗澡洗香香！',
      routine: 'bedtime',
      time: '20:00',
      minutes: 10,
      coins: 15,
      requiresApproval: false,
      withMom: false,
      steps: ['髒衣服脫下來拿到洗衣間', '洗澡洗香香', '穿好睡衣'],
      status: 'todo'
    },
    {
      id: 'q_toys',
      icon: '🧸',
      title: '收拾玩具大作戰',
      tip: '先收大的玩具，再把積木與小零件放回箱子！',
      routine: 'bedtime',
      time: '20:30',
      minutes: 5,
      coins: 15,
      requiresApproval: true,
      withMom: true,
      steps: ['先收起 3 個最大的玩具', '把積木和小零件裝進箱子', '請媽媽一起檢查地板乾淨了！'],
      status: 'todo'
    },
    {
      id: 'q_pee',
      icon: '🚽',
      title: '睡覺前先去尿尿',
      tip: '睡覺前先去尿尿，半夜就不會醒來找廁所！',
      routine: 'bedtime',
      time: '21:30',
      minutes: 3,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['去廁所尿尿', '記得沖水', '洗洗手'],
      status: 'todo'
    },
    {
      id: 'q_sleep',
      icon: '🌙',
      title: '乖乖睡覺',
      tip: '換好睡衣、刷完牙，躺進被窩聽晚安故事！',
      routine: 'bedtime',
      time: '21:45',
      minutes: 10,
      coins: 20,
      requiresApproval: true,
      withMom: true,
      steps: ['刷牙', '關掉玩具和螢幕', '躺上床閉眼睛深呼吸！'],
      status: 'todo'
    }
  ],

  // ⭐ 獎勵任務（選做加分，不強迫、完成拿雙倍星幣！）
  DEFAULT_BONUS_QUESTS: [
    { id: 'b1', icon: '🥢', title: '幫忙擺碗筷／收餐具', tip: '幫媽媽把湯匙或碗放上餐桌，超帥氣！', minutes: 3, coins: 30, withMom: true, status: 'todo' },
    { id: 'b2', icon: '👟', title: '主動把玄關鞋子排整齊', tip: '讓每一雙鞋子都像士兵一樣排排站！', minutes: 2, coins: 20, withMom: false, status: 'todo' },
    { id: 'b3', icon: '📖', title: '多看 5 分鐘繪本故事', tip: '挑一本喜歡的書，多認識一個新故事！', minutes: 5, coins: 30, withMom: true, status: 'todo' },
    { id: 'b4', icon: '💛', title: '主動幫忙家事或說謝謝', tip: '今天當一次家裡的小超人幫手！', minutes: 3, coins: 30, withMom: true, status: 'todo' }
  ],

  // v6.27 任務動畫示意：20 個 GIF 動作（Gemini 繪製中，檔案路徑 assets/pets/gifs/{petId}/{action}.gif）
  GIF_DEMO_ACTIONS: [
    { id: 'stretch', name: '伸懶腰' },
    { id: 'yawn', name: '打哈欠' },
    { id: 'hungry', name: '肚子餓' },
    { id: 'play', name: '正在玩很開心' },
    { id: 'spin', name: '轉圈圈' },
    { id: 'sleep', name: '睡覺' },
    { id: 'eat', name: '吃東西' },
    { id: 'drink', name: '喝水' },
    { id: 'jump', name: '跳起來' },
    { id: 'dance', name: '跳舞' },
    { id: 'wave', name: '揮手打招呼' },
    { id: 'think', name: '想事情' },
    { id: 'sad', name: '難過' },
    { id: 'happy', name: '超開心' },
    { id: 'run', name: '跑步' },
    { id: 'angry', name: '生氣' },
    { id: 'shy', name: '害羞' },
    { id: 'bath', name: '洗澡' },
    { id: 'brush', name: '刷牙' },
    { id: 'read', name: '看書' }
  ],
  // v6.27 內建任務 → 示意動作對照：只含 15 個每日任務 + 4 個獎勵任務。家長／孩子自加任務沒有對照，
  // 專注畫面裡整區不出現，不需要、也不用設定；沒有對應動作的內建任務（上廁所、寫聯絡簿、洗手、收拾、尿尿、
  // 擺碗筷、排鞋子、幫忙家事）先留空，等之後請 Gemini 補畫洗手／收拾／寫字／幫忙 4 個動作再接。
  TASK_DEMO_ACTIONS: {
    q_wakeup: 'stretch',
    q_brush: 'brush',
    q_breakfast: 'eat',
    q_lunch: 'eat',
    q_eat: 'eat',
    q_bath: 'bath',
    q_sleep: 'sleep',
    b3: 'read'
  },

  // 家長快速新增範本
  QUEST_TEMPLATES: [
    { icon: '⏰', title: '自己起床', tip: '鬧鐘響了伸個懶腰自己起床！', routine: 'morning', time: '08:30', minutes: 5, coins: 15, requiresApproval: true, withMom: true, steps: ['坐起來不賴床', '把被子拉平', '跟媽媽說早安！'] },
    { icon: '🪥', title: '刷牙洗臉大作戰', tip: '上排刷一刷、下排刷一刷，漱口擦乾！', routine: 'morning', time: '08:35', minutes: 3, coins: 10, requiresApproval: false, withMom: false, steps: ['擠好牙膏', '刷上排牙齒', '刷下排牙齒', '漱口擦乾臉'] },
    { icon: '🚽', title: '乖乖上廁所並洗手', tip: '上完記得沖水再用肥皂洗手！', routine: 'morning', time: '08:40', minutes: 3, coins: 10, requiresApproval: false, withMom: false, steps: ['記得沖水', '肥皂搓搓手', '把手擦乾'] },
    { icon: '🍚', title: '早餐乖乖坐好吃完', tip: '乖乖坐好專心把早餐吃完不亂跑！', routine: 'morning', time: '08:50', minutes: 15, coins: 20, requiresApproval: false, withMom: false, steps: ['屁股乖乖黏在椅子上', '專心把碗裡的飯菜吃光光'] },
    { icon: '🍚', title: '午餐乖乖坐好吃完', tip: '坐好不亂跑，專心把午餐吃光光！', routine: 'noon', time: '12:30', minutes: 15, coins: 20, requiresApproval: false, withMom: false, steps: ['坐好不離開餐桌亂跑', '專心把午餐吃光光'] },
    { icon: '✏️', title: '午餐後寫好聯絡簿', tip: '吃完午餐，把聯絡簿寫好收進書包！', routine: 'noon', time: '13:00', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['聯絡簿翻到今天那一頁', '把功課和提醒寫下來', '收進書包'] },
    { icon: '🧼', title: '回家先洗手', tip: '進門脫鞋後第一件事先去洗手！', routine: 'afterschool', time: '16:30', minutes: 2, coins: 10, requiresApproval: false, withMom: false, steps: ['鞋子放整齊', '襪子脫下來拿到洗衣間', '肥皂搓手 20 秒', '把手擦乾'] },
    { icon: '📖', title: '收拾地上的書本', tip: '地上的書撿起來，排好放回書架！', routine: 'afterschool', time: '17:00', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['把地上的書一本一本撿起來', '照大小排好放回書架', '檢查地板乾淨了！'] },
    { icon: '🎨', title: '收拾美勞紙屑', tip: '美勞做完，紙屑撿起來丟掉！', routine: 'afterschool', time: '17:15', minutes: 3, coins: 10, requiresApproval: false, withMom: false, steps: ['把紙屑一片一片撿起來', '丟進垃圾桶', '桌面擦乾淨'] },
    { icon: '🧹', title: '收拾自己的桌面', tip: '鉛筆回筆袋、書本疊整齊！', routine: 'afterschool', time: '17:30', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['鉛筆和橡皮擦放回筆袋', '書本疊整齊', '桌面擦一擦'] },
    { icon: '🍚', title: '晚餐乖乖坐好吃完', tip: '乖乖坐好專心把晚餐吃完不亂跑！', routine: 'afterschool', time: '18:30', minutes: 20, coins: 30, requiresApproval: true, withMom: true, steps: ['坐好不離開餐桌', '不邊吃邊玩', '吃完請媽媽蓋章'] },
    { icon: '🛁', title: '晚上洗澡', tip: '髒衣服自己拿到洗衣間，再洗澡洗香香！', routine: 'bedtime', time: '20:00', minutes: 10, coins: 15, requiresApproval: false, withMom: false, steps: ['髒衣服脫下來拿到洗衣間', '洗澡洗香香', '穿好睡衣'] },
    { icon: '🚽', title: '睡覺前先去尿尿', tip: '睡覺前先去尿尿，半夜就不會醒來找廁所！', routine: 'bedtime', time: '21:30', minutes: 3, coins: 10, requiresApproval: false, withMom: false, steps: ['去廁所尿尿', '記得沖水', '洗洗手'] },
    { icon: '🧸', title: '收拾玩具大作戰', tip: '先收大的玩具，再把積木裝進箱子！', routine: 'bedtime', time: '20:30', minutes: 5, coins: 15, requiresApproval: true, withMom: true, steps: ['收 3 個大玩具', '積木放回箱子', '請媽媽檢查地板'] },
    { icon: '🌙', title: '乖乖睡覺', tip: '躺進被窩，關燈聽晚安故事！', routine: 'bedtime', time: '21:45', minutes: 10, coins: 20, requiresApproval: true, withMom: true, steps: ['刷牙', '關掉玩具和螢幕', '躺上床閉眼睡覺'] },
    { icon: '✏️', title: '專注寫功課 15 分鐘', tip: '先把桌面清空，只留課本和鉛筆。', routine: 'afterschool', time: '17:00', minutes: 15, coins: 25, requiresApproval: true, withMom: true }
  ],

  KID_SELF_PRESETS: [
    { icon: '🧼', title: '回家先洗手', minutes: 2, routine: 'afterschool', withMom: false },
    { icon: '🧸', title: '把玩具放回箱子', minutes: 5, routine: 'bedtime', withMom: true },
    { icon: '🍚', title: '乖乖坐好把飯吃完', minutes: 15, routine: 'afterschool', withMom: true },
    { icon: '🪥', title: '自己把牙齒刷乾淨', minutes: 3, routine: 'bedtime', withMom: false },
    { icon: '🧹', title: '把自己的桌面收乾淨', minutes: 5, routine: 'afterschool', withMom: false },
    { icon: '🛁', title: '晚上洗澡', minutes: 10, routine: 'bedtime', withMom: false },
    { icon: '🚽', title: '睡覺前先去尿尿', minutes: 3, routine: 'bedtime', withMom: false },
    { icon: '🚽', title: '上廁所沖水加洗手', minutes: 3, routine: 'morning', withMom: false }
  ],

  WISH_PRESETS: [
    { icon: '🍦', title: '吃一支喜歡的冰淇淋' },
    { icon: '🛝', title: '去公園多玩 20 分鐘' },
    { icon: '🍿', title: '週末選一部卡通電影' },
    { icon: '🧩', title: '挑一張可愛小貼紙' },
    { icon: '🎮', title: '多玩 15 分鐘遊戲' },
    { icon: '🍔', title: '決定一次晚餐吃什麼' }
  ],

  DEFAULT_WISHES: [
    { id: 'w1', icon: '🍦', title: '吃一支喜歡的冰淇淋', cost: 100, status: 'approved', createdBy: 'parent' },
    { id: 'w2', icon: '🛝', title: '去公園多玩 20 分鐘', cost: 150, status: 'approved', createdBy: 'parent' },
    { id: 'w3', icon: '🍿', title: '週末選一部卡通電影', cost: 200, status: 'approved', createdBy: 'parent' }
  ],

  CARE_ITEMS: [
    { id: 'berry', name: '草莓麻糬', emoji: '🍓', cost: 15, hunger: 25, happy: 10, xp: 5, msg: '好好吃！充滿元氣了！' },
    { id: 'cookie', name: '星星餅乾', emoji: '🍪', cost: 25, hunger: 40, happy: 15, xp: 5, msg: '卡滋卡滋～超級美味！' },
    { id: 'bath', name: '泡泡洗澡', emoji: '🫧', cost: 15, hunger: 0, happy: 30, xp: 5, msg: '香噴噴的好舒服喔！' },
    { id: 'milk', name: '晚安熱牛奶', emoji: '🥛', cost: 20, hunger: 20, happy: 25, xp: 5, msg: '暖呼呼的，晚上會很好睡喔！' }
  ],

  // 4 大分區：頭飾帽子 / 眼鏡臉飾 / 衣服圍巾 / 互動玩具（可同時穿戴！）
  WARDROBE_CATEGORIES: [
    { id: 'hat', label: '🎩 頭飾帽子' },
    { id: 'eyewear', label: '🕶️ 眼鏡臉飾' },
    { id: 'outfit', label: '🧣 服飾披風' },
    { id: 'toy', label: '🧸 互動玩具' }
  ],

  WARDROBE_ITEMS: [
    // 頭飾帽子
    { id: 'crown', slot: 'hat', name: '勇氣皇冠', emoji: '👑', cost: 40 },
    { id: 'hat', slot: 'hat', name: '魔法師帽', emoji: '🎩', cost: 50 },
    { id: 'bow', slot: 'hat', name: '可愛蝴蝶結', emoji: '🎀', cost: 30 },
    { id: 'cap', slot: 'hat', name: '探險鴨舌帽', emoji: '🧢', cost: 35 },
    // 眼鏡臉飾
    { id: 'glasses', slot: 'eyewear', name: '專注墨鏡', emoji: '🕶️', cost: 35 },
    { id: 'nerdglasses', slot: 'eyewear', name: '聰明圓眼鏡', emoji: '👓', cost: 30 },
    { id: 'star', slot: 'eyewear', name: '閃亮星貼', emoji: '🌟', cost: 45 },
    // 服飾披風
    { id: 'scarf', slot: 'outfit', name: '暖暖圍巾', emoji: '🧣', cost: 35 },
    { id: 'cape', slot: 'outfit', name: '超人小披風', emoji: '🦸', cost: 55 },
    { id: 'backpack', slot: 'outfit', name: '冒險小背包', emoji: '🎒', cost: 45 },
    { id: 'flower', slot: 'outfit', name: '春天花環', emoji: '🌸', cost: 30 },
    // 互動玩具（放在寵物旁邊，點了會玩耍！）
    { id: 'yarn', slot: 'toy', name: '軟軟毛線球', emoji: '🧶', cost: 30, playMsg: '滾呀滾～毛線球好好玩喔！' },
    { id: 'skate', slot: 'toy', name: '酷炫小滑板', emoji: '🛹', cost: 50, playMsg: '咻——看我溜滑板轉圈圈！' },
    { id: 'palette', slot: 'toy', name: '魔法小畫板', emoji: '🎨', cost: 40, playMsg: '我畫了一張你的帥氣畫像！' },
    { id: 'musicbox', slot: 'toy', name: '星星音樂盒', emoji: '🎵', cost: 45, playMsg: '叮叮咚咚～這首歌讓人好放鬆！' },
    { id: 'soccer', slot: 'toy', name: '彩虹小足球', emoji: '⚽', cost: 35, playMsg: '射門得分！你接得住嗎？' }
  ]
  ,
  // v5.9 時間場景：跟著時間走，固定不能亂切 — 早上森林、中午藍天、下午海邊、晚上星空、睡覺回家
  // v6.20：場景變 25 個（原本 5 個＋兩邊設計的 19 個＋聖誕限定 1 個）— 慢慢解鎖：做任務／深呼吸／來玩的天數／用星幣買／特殊事件
  SCENES: [
    { id: 'forest', name: '森林草地', emoji: '🌳', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/forest.jpg', gradient: 'from-emerald-100 via-green-50 to-lime-50', border: 'border-emerald-200', decor: ['🌳', '🌸', '🍄'], unlock: { type: 'free' }, line: '森林裡的空氣好新鮮喔！', vehicle: { emoji: '🚂', name: '森林小火車' }},
    { id: 'sakura', name: '櫻花森林', emoji: '🌸', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/sakura.jpg', gradient: 'from-pink-200 via-rose-50 to-amber-50', border: 'border-pink-200', decor: ['🌸', '🦋', '🌳'], unlock: { type: 'tasks', count: 3 }, line: '櫻花一片一片飄下來，好漂亮！', vehicle: { emoji: '🚂', name: '櫻花列車' }},
    { id: 'waterfall', name: '瀑布溪流', emoji: '💧', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/waterfall.jpg', gradient: 'from-cyan-200 via-sky-50 to-emerald-50', border: 'border-cyan-200', decor: ['💧', '🌿', '🦋'], unlock: { type: 'free' }, line: '聽！水花嘩啦啦唱歌，把瞌睡蟲都洗乾淨囉！', vehicle: { emoji: '🛶', name: '獨木舟' }},
    { id: 'mushroom', name: '夢幻蘑菇林', emoji: '🍄', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/mushroom.jpg', gradient: 'from-orange-100 via-amber-50 to-red-50', border: 'border-orange-200', decor: ['🍄', '✨', '🌿'], unlock: { type: 'tasks', count: 8 }, line: '蘑菇一朵一朵像小雨傘，好可愛！', vehicle: { emoji: '🐌', name: '蝸牛車' }},
    { id: 'valley', name: '瀑布山谷', emoji: '💦', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/valley.jpg', gradient: 'from-teal-200 via-cyan-50 to-emerald-50', border: 'border-teal-200', decor: ['💦', '⛰️', '🌿'], unlock: { type: 'tasks', count: 18 }, line: '山谷裡的瀑布好大聲，像在唱歌！', vehicle: { emoji: '🚞', name: '山谷登山列車' }},
    { id: 'flowerfield', name: '彩虹花田', emoji: '🌷', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/flowerfield.jpg', gradient: 'from-pink-100 via-amber-50 to-violet-50', border: 'border-pink-200', decor: ['🌷', '🌈', '🦋'], unlock: { type: 'tasks', count: 5 }, line: '花田裡開滿彩虹色的花，香香的！', vehicle: { emoji: '🚲', name: '花田腳踏車' }},
    { id: 'cloudisland', name: '雲端浮島', emoji: '☁️', window: 'morning', time: '06:00–11:00', img: 'assets/scenes/cloudisland.jpg', gradient: 'from-sky-100 via-white to-violet-50', border: 'border-sky-200', decor: ['☁️', '🎈', '✨'], unlock: { type: 'tasks', count: 25 }, line: '浮島飄在雲上面，好像在坐飛毯！', vehicle: { emoji: '🎈', name: '熱氣球' }},
    { id: 'sky', name: '藍天白雲', emoji: '☁️', window: 'noon', time: '11:00–14:00', img: 'assets/scenes/sky.jpg', gradient: 'from-sky-200 via-sky-50 to-amber-50', border: 'border-sky-200', decor: ['☁️', '🌈', '☀️'], unlock: { type: 'free' }, line: '白雲軟軟的，好像棉花糖！', vehicle: { emoji: '✈️', name: '白雲飛機' }},
    { id: 'rainbow', name: '彩虹天空', emoji: '🌈', window: 'noon', time: '11:00–14:00', img: 'assets/scenes/rainbow.jpg', gradient: 'from-sky-200 via-violet-50 to-amber-50', border: 'border-sky-200', decor: ['🌈', '☀️', '🎈'], unlock: { type: 'breathe', count: 5 }, line: '彩虹彎彎的，好像一座橋！', vehicle: { emoji: '🏎️', name: '彩虹跑車' }},
    { id: 'oasis', name: '沙漠綠洲', emoji: '🌵', window: 'noon', time: '11:00–14:00', img: 'assets/scenes/oasis.jpg', gradient: 'from-amber-200 via-yellow-50 to-teal-50', border: 'border-amber-200', decor: ['🌵', '💧', '🐪'], unlock: { type: 'coins', cost: 15 }, line: '沙漠裡有一片綠綠的湖，好涼快！', vehicle: { emoji: '🐪', name: '駱駝' }},
    { id: 'crystalglacier', name: '結晶冰川', emoji: '❄️', window: 'noon', time: '11:00–14:00', img: 'assets/scenes/crystalglacier.jpg', gradient: 'from-cyan-100 via-sky-50 to-white', border: 'border-cyan-200', decor: ['❄️', '💎', '🧊'], unlock: { type: 'tasks', count: 12 }, line: '冰川亮晶晶，像好多水晶！', vehicle: { emoji: '🛷', name: '冰晶雪橇' }},
    { id: 'beach', name: '海邊沙灘', emoji: '🏖️', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/beach.jpg', gradient: 'from-cyan-100 via-amber-50 to-orange-100', border: 'border-cyan-200', decor: ['🌊', '🐚', '☀️'], unlock: { type: 'free' }, line: '海浪嘩啦啦，沙子暖暖的！', vehicle: { emoji: '⛵', name: '海邊帆船' }},
    { id: 'volcano', name: '火山熔岩', emoji: '🌋', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/volcano.jpg', gradient: 'from-orange-300 via-red-50 to-stone-100', border: 'border-orange-300', decor: ['🌋', '🔥', '🪨'], unlock: { type: 'tasks', count: 10 }, line: '岩漿慢慢流，好溫暖喔！', vehicle: { emoji: '🚀', name: '火山火箭' }},
    { id: 'coral', name: '深海珊瑚', emoji: '🪸', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/coral.jpg', gradient: 'from-teal-200 via-cyan-50 to-blue-100', border: 'border-teal-200', decor: ['🪸', '🐠', '🫧'], unlock: { type: 'free' }, line: '珊瑚五顏六色，小魚都來玩！', vehicle: { emoji: '🤿', name: '潛水艇' }},
    { id: 'warmvolcano', name: '暖暖火山', emoji: '🔥', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/warmvolcano.jpg', gradient: 'from-amber-200 via-orange-50 to-rose-50', border: 'border-amber-200', decor: ['🔥', '🌋', '☁️'], unlock: { type: 'tasks', count: 15 }, line: '火山像泡在溫水裡一樣暖呼呼，把力氣都充飽飽！', vehicle: { emoji: '🚗', name: '熔岩小汽車' }},
    { id: 'coralreef', name: '珊瑚海底', emoji: '🐠', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/coralreef.jpg', gradient: 'from-blue-200 via-cyan-50 to-teal-50', border: 'border-blue-200', decor: ['🐠', '🪸', '⭐'], unlock: { type: 'coins', cost: 50 }, line: '海底世界好安靜，珊瑚在跳舞！', vehicle: { emoji: '🐳', name: '鯨魚巴士' }},
    { id: 'maple', name: '楓葉竹林', emoji: '🍁', window: 'afternoon', time: '14:00–17:00', img: 'assets/scenes/maple.jpg', gradient: 'from-red-200 via-amber-50 to-emerald-50', border: 'border-red-200', decor: ['🍁', '🎋', '🍂'], unlock: { type: 'breathe', count: 2 }, line: '楓葉紅紅的，竹子沙沙響！', vehicle: { emoji: '🚲', name: '竹林腳踏車' }},
    { id: 'starry', name: '星空夜晚', emoji: '🌙', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/starry.jpg', gradient: 'from-violet-200 via-indigo-50 to-purple-50', border: 'border-violet-200', decor: ['⭐', '🌙', '✨'], unlock: { type: 'free' }, line: '星星一閃一閃，晚安要來囉！', vehicle: { emoji: '🚀', name: '星空火箭' }},
    { id: 'planet', name: '彩虹星球', emoji: '🪐', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/planet.jpg', gradient: 'from-indigo-200 via-purple-50 to-pink-50', border: 'border-indigo-200', decor: ['🪐', '⭐', '🌈'], unlock: { type: 'coins', cost: 300 }, line: '彩虹星球轉啊轉，上面住著星星！', vehicle: { emoji: '🛸', name: '彩虹太空船' }},
    { id: 'moon', name: '月球表面', emoji: '🌕', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/moon.jpg', gradient: 'from-slate-200 via-zinc-50 to-amber-50', border: 'border-slate-200', decor: ['🌕', '⭐', '🚀'], unlock: { type: 'coins', cost: 100 }, line: '月球上一個洞一個洞，像起司！', vehicle: { emoji: '🚀', name: '月球火箭' }},
    { id: 'glacier', name: '冰川雪原', emoji: '🧊', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/glacier.jpg', gradient: 'from-sky-100 via-cyan-50 to-white', border: 'border-sky-200', decor: ['🧊', '❄️', '🐧'], unlock: { type: 'days', count: 5 }, line: '雪原白白的，踩上去嘎吱嘎吱！', vehicle: { emoji: '🛷', name: '雪原雪橇' }},
    { id: 'candy', name: '糖果星球', emoji: '🍬', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/candy.jpg', gradient: 'from-pink-200 via-rose-50 to-violet-50', border: 'border-pink-200', decor: ['🍬', '🍭', '⭐'], unlock: { type: 'tasks', count: 30 }, line: '糖果星球甜甜的，空氣都是草莓味！', vehicle: { emoji: '🍭', name: '糖果車' }},
    { id: 'firefly', name: '螢火蟲溪畔', emoji: '✨', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/firefly.jpg', gradient: 'from-emerald-100 via-teal-50 to-indigo-50', border: 'border-emerald-200', decor: ['✨', '🌙', '💧'], unlock: { type: 'days', count: 2 }, line: '螢火蟲一閃一閃，像提著小燈籠！', vehicle: { emoji: '🛶', name: '螢火小船' }},
    { id: 'christmas', name: '聖誕雪夜', emoji: '🎄', window: 'evening', time: '17:00–21:00', img: 'assets/scenes/christmas.jpg', gradient: 'from-red-200 via-emerald-50 to-amber-50', border: 'border-red-200', decor: ['🎄', '❄️', '🎁'], unlock: { type: 'event', eventId: 'christmas', label: '聖誕限定', start: '12-15', end: '12-26' }, line: '聖誕雪夜亮晶晶，聖誕老人快來了！', vehicle: { emoji: '🛷', name: '麋鹿雪橇' }},
    { id: 'home', name: '溫暖小屋', emoji: '🏠', window: 'night', time: '21:00–06:00', img: 'assets/scenes/home.jpg', gradient: 'from-amber-100 via-orange-50 to-yellow-50', border: 'border-amber-200', decor: ['🛏️', '💡', '🧸'], unlock: { type: 'free' }, line: '回到溫暖小屋，好舒服喔！', vehicle: { emoji: '🚶', name: '散步回家' }}
  ],
  IDEA_PRESETS: [
    { category: 'pet', icon: '🦄', title: '會噴彩虹泡泡的獨角獸' },
    { category: 'pet', icon: '🦖', title: '小小隻的噴火恐龍' },
    { category: 'pet', icon: '🧜‍♀️', title: '會唱歌的海洋人魚貓' },
    { category: 'toy', icon: '🚀', title: '可以飛起來的太空火箭' },
    { category: 'toy', icon: '🎸', title: '會發光的星星小吉他' },
    { category: 'outfit', icon: '🧚', title: '亮晶晶的精靈翅膀' }
  ]
};
