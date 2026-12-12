/* 星寵專注冒險 v5.0 — 任務範本、獎勵任務、服飾配件與玩具資料（獨立維護！） */
window.FocusPetItems = {
  CHILD_AVATARS: ['🧑‍🚀', '🦸', '🦖', '🦄', '🐱', '🐻', '🌈', '⚽'],
  KID_ICONS: ['🧸', '🪥', '🚽', '🧼', '🍚', '⏰', '🌙', '✏️', '📖', '💧', '🎨', '⚽'],

  // v6.16：時段顏色 — 任務卡片依時段上色（早晨橘／中午黃／回家藍／睡前紫），cardClass 用在清單卡片，nowClass 用在 Now 大卡片
  ROUTINE_META: {
    morning: { label: '🌅 早晨準備', range: '08:00 – 09:00', badgeClass: 'bg-orange-200 text-orange-900', cardClass: 'border-orange-400 bg-orange-100/80', iconClass: 'bg-orange-200', nowClass: 'from-orange-100 to-white border-orange-400' },
    noon: { label: '☀️ 中午時光', range: '12:00 – 13:30', badgeClass: 'bg-amber-300 text-amber-950', cardClass: 'border-amber-500 bg-amber-100', iconClass: 'bg-amber-300', nowClass: 'from-amber-100 to-white border-amber-500' }, // v6.48 任務頁 P2-6：中午改深金黃，跟早上橘拉開距離,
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
      minutes: 8,
      coins: 15,
      requiresApproval: true,
      withMom: true,
      steps: ['聽到提醒就坐起來', '把棉被稍微拉平', '跟媽媽說早安！'],
      status: 'todo'
    },
    {
      id: 'q_brush',
      icon: '🪥',
      title: '刷牙洗臉慢慢來',
      tip: '照著鏡子，把牙齒上的小細菌通通刷掉！',
      routine: 'morning',
      time: '08:35',
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['擠好牙膏', '刷上排牙齒', '刷下排牙齒', '漱口並把臉擦乾！'],
      status: 'todo'
    },
    {
      id: 'q_toilet',
      icon: '🚽',
      title: '上廁所沖水洗手',
      tip: '記得沖水，還要用肥皂搓出泡泡再沖乾淨喔！',
      routine: 'morning',
      time: '08:40',
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['上完廁所記得沖水', '用肥皂搓搓手心手背', '把手擦乾乾！'],
      status: 'todo'
    },
    {
      id: 'q_breakfast',
      icon: '🍚',
      title: '坐著慢慢吃早餐',
      tip: '屁股黏在椅子上，一口一口慢慢吃。肚子飽了就跟媽媽說！',
      routine: 'morning',
      time: '08:50',
      minutes: 20,
      coins: 20,
      requiresApproval: false,
      withMom: false,
      steps: ['屁股黏在椅子上', '一口一口慢慢吃'],
      status: 'todo'
    },
    {
      id: 'q_lunch',
      icon: '🍚',
      title: '坐著慢慢吃午餐',
      tip: '坐在椅子上，一口一口慢慢吃。想起來走走，先跟媽媽說一聲！',
      routine: 'noon',
      time: '12:30',
      minutes: 20,
      coins: 20,
      requiresApproval: false,
      withMom: false,
      steps: ['坐在餐桌旁邊吃', '一口一口慢慢吃'],
      status: 'todo'
    },
    {
      id: 'q_contactbook',
      icon: '✏️',
      title: '午餐後寫好聯絡簿',
      tip: '吃完午餐，拿出聯絡簿把今天的事寫下來！',
      routine: 'noon',
      time: '13:00',
      minutes: 8,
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
      tip: '進門脫好鞋子，我們一起走到洗手台，慢慢洗乾淨！',
      routine: 'afterschool',
      time: '16:30',
      minutes: 5,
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
      minutes: 10,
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
      minutes: 8,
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
      minutes: 10,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['鉛筆和橡皮擦放回筆袋', '書本疊整齊', '桌面擦一擦'],
      status: 'todo'
    },
    {
      id: 'q_eat',
      icon: '🍚',
      title: '坐著慢慢吃晚餐',
      tip: '屁股黏在椅子上，一口一口慢慢吃。肚子飽了就跟媽媽說！',
      routine: 'afterschool',
      time: '18:30',
      minutes: 25,
      coins: 30,
      requiresApproval: true,
      withMom: true,
      steps: ['坐在餐桌旁邊吃', '嘴巴慢慢咬，玩具先在旁邊等', '吃完請媽媽蓋章！'],
      status: 'todo'
    },
    {
      id: 'q_bath',
      icon: '🛁',
      title: '晚上洗澡',
      tip: '髒衣服自己拿到洗衣間，再洗澡洗香香！',
      routine: 'bedtime',
      time: '20:00',
      minutes: 15,
      coins: 15,
      requiresApproval: false,
      withMom: false,
      steps: ['髒衣服脫下來拿到洗衣間', '洗澡洗香香', '穿好睡衣'],
      status: 'todo'
    },
    {
      id: 'q_toys',
      icon: '🧸',
      title: '收拾玩具慢慢來',
      tip: '先收大的玩具，再把積木與小零件放回箱子！',
      routine: 'bedtime',
      time: '20:30',
      minutes: 10,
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
      minutes: 5,
      coins: 10,
      requiresApproval: false,
      withMom: false,
      steps: ['去廁所尿尿', '記得沖水', '洗洗手'],
      status: 'todo'
    },
    {
      id: 'q_sleep',
      icon: '🌙',
      title: '躺進被窩睡覺',
      tip: '換好睡衣、刷完牙，躺進被窩聽晚安故事！',
      routine: 'bedtime',
      time: '21:45',
      minutes: 15,
      coins: 20,
      requiresApproval: true,
      withMom: true,
      steps: ['刷牙', '關掉玩具和螢幕', '躺上床閉眼睛深呼吸！'],
      status: 'todo'
    }
  ],

  // ⭐ 獎勵任務（選做加分，不強迫、完成拿雙倍星幣！）
  DEFAULT_BONUS_QUESTS: [
    { id: 'b1', icon: '🥢', title: '幫忙擺碗筷／收餐具', tip: '幫媽媽把湯匙或碗放上餐桌，超帥氣！', minutes: 5, coins: 30, withMom: true, status: 'todo' },
    { id: 'b2', icon: '👟', title: '把玄關鞋子排整齊', tip: '讓每一雙鞋子都像士兵一樣排排站！', minutes: 5, coins: 20, withMom: false, status: 'todo' },
    { id: 'b3', icon: '📖', title: '多看 5 分鐘繪本故事', tip: '挑一本喜歡的書，多認識一個新故事！', minutes: 5, coins: 30, withMom: true, status: 'todo' },
    { id: 'b4', icon: '💛', title: '幫忙家事或說謝謝', tip: '今天當一次家裡的小超人幫手！', minutes: 5, coins: 30, withMom: true, status: 'todo' }
  ],

  // v6.27／v6.34 任務動畫示意：24 個 GIF 動作（168 張已到貨，檔案路徑 assets/pets/gifs/{petId}/{action}.gif）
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
    { id: 'read', name: '看書' },
    { id: 'wash', name: '洗手' }, { id: 'tidy', name: '收拾' }, { id: 'write', name: '寫字' }, { id: 'help', name: '幫忙' }
  ],
  // v6.27／v6.34 內建任務 → 示意動作對照：只含 15 個每日任務 + 4 個獎勵任務。家長／孩子自加任務沒有對照，
  // 專注畫面裡整區不出現，不需要、也不用設定；wash/tidy/write/help 已接上，19 個內建任務全部有示範。
  TASK_DEMO_ACTIONS: {
    q_wakeup: 'stretch',
    q_brush: 'brush',
    q_breakfast: 'eat',
    q_lunch: 'eat',
    q_eat: 'eat',
    q_bath: 'bath',
    q_sleep: 'sleep',
    b3: 'read',
    q_toilet: 'wash', q_washhands: 'wash', q_pee: 'wash',
    q_books: 'tidy', q_craft: 'tidy', q_desk: 'tidy', q_toys: 'tidy', b2: 'tidy',
    q_contactbook: 'write', b1: 'help', b4: 'help'
  },

  // 家長快速新增範本
  QUEST_TEMPLATES: [
    { icon: '⏰', title: '自己起床', tip: '鬧鐘響了伸個懶腰自己起床！', routine: 'morning', time: '08:30', minutes: 8, coins: 15, requiresApproval: true, withMom: true, steps: ['坐起來', '把被子拉平', '跟媽媽說早安！'] },
    { icon: '🪥', title: '刷牙洗臉慢慢來', tip: '上排刷一刷、下排刷一刷，漱口擦乾！', routine: 'morning', time: '08:35', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['擠好牙膏', '刷上排牙齒', '刷下排牙齒', '漱口擦乾臉'] },
    { icon: '🚽', title: '上廁所沖水洗手', tip: '上完記得沖水再用肥皂洗手！', routine: 'morning', time: '08:40', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['記得沖水', '肥皂搓搓手', '把手擦乾'] },
    { icon: '🍚', title: '坐著慢慢吃早餐', tip: '坐在椅子上，一口一口慢慢吃。想起來走走，先跟媽媽說一聲！', routine: 'morning', time: '08:50', minutes: 20, coins: 20, requiresApproval: false, withMom: false, steps: ['屁股黏在椅子上', '一口一口慢慢吃'] },
    { icon: '🍚', title: '坐著慢慢吃午餐', tip: '坐在椅子上，一口一口慢慢吃。想起來走走，先跟媽媽說一聲！', routine: 'noon', time: '12:30', minutes: 20, coins: 20, requiresApproval: false, withMom: false, steps: ['坐在餐桌旁邊吃', '一口一口慢慢吃'] },
    { icon: '✏️', title: '午餐後寫好聯絡簿', tip: '吃完午餐，把聯絡簿寫好收進書包！', routine: 'noon', time: '13:00', minutes: 8, coins: 10, requiresApproval: false, withMom: false, steps: ['聯絡簿翻到今天那一頁', '把功課和提醒寫下來', '收進書包'] },
    { icon: '🧼', title: '回家先洗手', tip: '進門脫鞋後第一件事先去洗手！', routine: 'afterschool', time: '16:30', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['鞋子放整齊', '襪子脫下來拿到洗衣間', '肥皂搓手 20 秒', '把手擦乾'] },
    { icon: '📖', title: '收拾地上的書本', tip: '地上的書撿起來，排好放回書架！', routine: 'afterschool', time: '17:00', minutes: 10, coins: 10, requiresApproval: false, withMom: false, steps: ['把地上的書一本一本撿起來', '照大小排好放回書架', '檢查地板乾淨了！'] },
    { icon: '🎨', title: '收拾美勞紙屑', tip: '美勞做完，紙屑撿起來丟掉！', routine: 'afterschool', time: '17:15', minutes: 8, coins: 10, requiresApproval: false, withMom: false, steps: ['把紙屑一片一片撿起來', '丟進垃圾桶', '桌面擦乾淨'] },
    { icon: '🧹', title: '收拾自己的桌面', tip: '鉛筆回筆袋、書本疊整齊！', routine: 'afterschool', time: '17:30', minutes: 10, coins: 10, requiresApproval: false, withMom: false, steps: ['鉛筆和橡皮擦放回筆袋', '書本疊整齊', '桌面擦一擦'] },
    { icon: '🍚', title: '坐著慢慢吃晚餐', tip: '坐在椅子上，一口一口慢慢吃。想起來走走，先跟媽媽說一聲！', routine: 'afterschool', time: '18:30', minutes: 25, coins: 30, requiresApproval: true, withMom: true, steps: ['坐在餐桌旁邊吃', '玩具先放旁邊，吃完再玩', '吃完請媽媽蓋章'] },
    { icon: '🛁', title: '晚上洗澡', tip: '髒衣服自己拿到洗衣間，再洗澡洗香香！', routine: 'bedtime', time: '20:00', minutes: 15, coins: 15, requiresApproval: false, withMom: false, steps: ['髒衣服脫下來拿到洗衣間', '洗澡洗香香', '穿好睡衣'] },
    { icon: '🚽', title: '睡覺前先去尿尿', tip: '睡覺前先去尿尿，半夜就不會醒來找廁所！', routine: 'bedtime', time: '21:30', minutes: 5, coins: 10, requiresApproval: false, withMom: false, steps: ['去廁所尿尿', '記得沖水', '洗洗手'] },
    { icon: '🧸', title: '收拾玩具慢慢來', tip: '先收大的玩具，再把積木裝進箱子！', routine: 'bedtime', time: '20:30', minutes: 10, coins: 15, requiresApproval: true, withMom: true, steps: ['收 3 個大玩具', '積木放回箱子', '請媽媽檢查地板'] },
    { icon: '🌙', title: '躺進被窩睡覺', tip: '躺進被窩，關燈聽晚安故事！', routine: 'bedtime', time: '21:45', minutes: 15, coins: 20, requiresApproval: true, withMom: true, steps: ['刷牙', '關掉玩具和螢幕', '躺上床閉眼睡覺'] },
    { icon: '✏️', title: '專注寫功課', tip: '先把桌面清空，只留課本和鉛筆。寫一段就休息 3–5 分鐘，再寫下一段。', routine: 'afterschool', time: '17:00', minutes: 10, minutesByAge: { '45': 10, '67': 10, '89': 15, all: 10 }, coins: 25, requiresApproval: true, withMom: true }
  ],

  KID_SELF_PRESETS: [
    { icon: '🧼', title: '回家先洗手', minutes: 5, routine: 'afterschool', withMom: false },
    { icon: '🧸', title: '把玩具放回箱子', minutes: 10, routine: 'bedtime', withMom: true },
    { icon: '🍚', title: '坐著把飯慢慢吃完', minutes: 15, routine: 'afterschool', withMom: true },
    { icon: '🪥', title: '自己把牙齒刷乾淨', minutes: 5, routine: 'bedtime', withMom: false },
    { icon: '🧹', title: '把自己的桌面收乾淨', minutes: 10, routine: 'afterschool', withMom: false },
    { icon: '🛁', title: '晚上洗澡', minutes: 15, routine: 'bedtime', withMom: false },
    { icon: '🚽', title: '睡覺前先去尿尿', minutes: 5, routine: 'bedtime', withMom: false },
    { icon: '🚽', title: '上廁所沖水加洗手', minutes: 5, routine: 'morning', withMom: false }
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

  // 5 大分區：頭飾帽子 / 眼鏡臉飾 / 衣服圍巾 / 互動玩具（可同時穿戴！）/ 房間家具（v6.41，買下來擺在小屋裡）
  WARDROBE_CATEGORIES: [
    { id: 'hat', label: '🎩 頭飾帽子' },
    { id: 'eyewear', label: '🕶️ 眼鏡臉飾' },
    { id: 'outfit', label: '🧣 服飾披風' },
    { id: 'toy', label: '🧸 互動玩具' },
    { id: 'furniture', label: '🛋️ 房間家具' }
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
    { id: 'soccer', slot: 'toy', name: '彩虹小足球', emoji: '⚽', cost: 35, playMsg: '射門得分！你接得住嗎？' },
    // v6.30：Gemini 設計的 40 件新品（item-17～item-56，名字／emoji／價格／介紹／玩具台詞逐字照總表）
    // v6.39：40 張水彩圖到齊，接上圖片顯示（assets/wardrobe/item-NN.webp，透明底去背）；emoji 留作載入失敗時的退場
    // 帽子 hat × 10
    { id: 'item-17', slot: 'hat', name: '草莓貝蕾帽', emoji: '🍓', img: 'assets/wardrobe/item-17.webp', cost: 35, desc: '戴上甜甜草莓帽，今天也像莓果一樣香甜開心！' },
    { id: 'item-18', slot: 'hat', name: '星光睡帽', emoji: '🌙', img: 'assets/wardrobe/item-18.webp', cost: 30, desc: '軟綿綿的星星睡帽，陪你一起做甜甜的夢喔！' },
    { id: 'item-19', slot: 'hat', name: '小嫩芽遮陽帽', emoji: '🌱', img: 'assets/wardrobe/item-19.webp', cost: 35, desc: '頭頂長出嫩綠小芽，像小精靈一樣充滿活力！' },
    { id: 'item-20', slot: 'hat', name: '熊耳毛線帽', emoji: '🐻', img: 'assets/wardrobe/item-20.webp', cost: 40, desc: '毛茸茸的熊耳朵暖呼呼，抱抱你專注的每一刻！' },
    { id: 'item-21', slot: 'hat', name: '雲朵遮陽帽', emoji: '☁️', img: 'assets/wardrobe/item-21.webp', cost: 35, desc: '像踩在軟雲上的遮陽帽，幫你擋住刺眼陽光！' },
    { id: 'item-22', slot: 'hat', name: '彩虹水手帽', emoji: '🌈', img: 'assets/wardrobe/item-22.webp?v=642', cost: 45, desc: '白色水手帽上繡著一道彩虹，兩邊有小雲朵，一起航向快樂新關卡！' },
    { id: 'item-23', slot: 'hat', name: '蜂蜜罐漁夫帽', emoji: '🍯', img: 'assets/wardrobe/item-23.webp', cost: 45, desc: '金黃蜂蜜罐造型的漁夫帽，甜滋滋地陪你冒險！' },
    { id: 'item-24', slot: 'hat', name: '小翅膀髮箍', emoji: '🪽', img: 'assets/wardrobe/item-24.webp', cost: 40, desc: '輕飄飄的小翅膀髮箍，讓你心裡長出小飛翅！' },
    { id: 'item-25', slot: 'hat', name: '銀河禮帽', emoji: '🪐', img: 'assets/wardrobe/item-25.webp', cost: 50, desc: '裝滿小星星的銀河禮帽，戴上就像小太空探險家！' },
    { id: 'item-26', slot: 'hat', name: '櫻花小髮夾', emoji: '🌺', img: 'assets/wardrobe/item-26.webp', cost: 30, desc: '粉粉嫩嫩的櫻花小髮夾，點亮你溫柔又勇敢的心！' },
    // 眼鏡臉飾 eyewear × 10
    { id: 'item-27', slot: 'eyewear', name: '愛心眼鏡', emoji: '❤️', img: 'assets/wardrobe/item-27.webp', cost: 35, desc: '粉紅愛心鏡框，看著世界處處都是可愛的小驚喜！' },
    { id: 'item-28', slot: 'eyewear', name: '星星眼鏡', emoji: '⭐', img: 'assets/wardrobe/item-28.webp', cost: 40, desc: '鏡框上有亮晶晶的小星星，幫你把專注力擦亮！' },
    { id: 'item-29', slot: 'eyewear', name: '貓咪鬍鬚貼', emoji: '🐱', img: 'assets/wardrobe/item-29.webp', cost: 30, desc: '翹翹的貓咪小鬍鬚，神氣又可愛地完成每一步！' },
    { id: 'item-30', slot: 'eyewear', name: '彩虹腮紅貼', emoji: '🌈', img: 'assets/wardrobe/item-30.webp', cost: 35, desc: '臉頰泛起彩虹小腮紅，看起來好開心、好有精神！' },
    { id: 'item-31', slot: 'eyewear', name: '探險護目鏡', emoji: '🥽', img: 'assets/wardrobe/item-31.webp', cost: 50, desc: '帥氣的探險護目鏡，準備好出發去發現新事物了！' },
    { id: 'item-32', slot: 'eyewear', name: '月亮眼罩', emoji: '🌟', img: 'assets/wardrobe/item-32.webp', cost: 30, desc: '溫柔的月亮小眼罩，休息時讓眼睛好好放鬆一下！' },
    { id: 'item-33', slot: 'eyewear', name: '葉子小貼紙', emoji: '🍃', img: 'assets/wardrobe/item-33.webp', cost: 30, desc: '輕輕貼在臉上的小葉子，像森林裡的小精靈一樣自在！' },
    { id: 'item-34', slot: 'eyewear', name: '閃電小貼紙', emoji: '⚡', img: 'assets/wardrobe/item-34.webp', cost: 40, desc: '俏皮的小閃電貼紙，給你一點點前進的小電力！' },
    { id: 'item-35', slot: 'eyewear', name: '圓圓小鼻貼', emoji: '🐽', img: 'assets/wardrobe/item-35.webp', cost: 30, desc: '圓滾滾的可愛小鼻貼，讓人忍不住想對你笑一笑！' },
    { id: 'item-36', slot: 'eyewear', name: '魔法單片鏡', emoji: '🔮', img: 'assets/wardrobe/item-36.webp', cost: 45, desc: '閃著柔和光芒的魔法單片鏡，一起看穿小難題！' },
    // 衣服 outfit × 10
    { id: 'item-37', slot: 'outfit', name: '星星吊帶褲', emoji: '⭐', img: 'assets/wardrobe/item-37.webp', cost: 45, desc: '印著小星星的吊帶褲，跑跳起來輕快又自在！' },
    { id: 'item-38', slot: 'outfit', name: '彩虹小上衣', emoji: '🌈', img: 'assets/wardrobe/item-38.webp?v=642', cost: 40, desc: '奶油白小上衣，胸前一道大彩虹和小太陽，把好心情穿在身上帶著走！' },
    { id: 'item-39', slot: 'outfit', name: '草莓圍裙', emoji: '🍓', img: 'assets/wardrobe/item-39.webp', cost: 35, desc: '可愛的草莓小圍裙，一起動手做好每一件小事！' },
    { id: 'item-40', slot: 'outfit', name: '小恐龍背心', emoji: '🦕', img: 'assets/wardrobe/item-40.webp', cost: 50, desc: '溫柔小恐龍造型的背心，給你穩穩的勇敢力量！' },
    { id: 'item-41', slot: 'outfit', name: '雲朵蓬蓬衣', emoji: '☁️', img: 'assets/wardrobe/item-41.webp', cost: 45, desc: '像雲朵一樣軟綿綿的衣服，穿起來好舒服、好安心！' },
    { id: 'item-42', slot: 'outfit', name: '水手小上衣', emoji: '⚓', img: 'assets/wardrobe/item-42.webp', cost: 45, desc: '清爽的水手小上衣，一起揚帆出發去冒險吧！' },
    { id: 'item-43', slot: 'outfit', name: '蜂蜜毛衣', emoji: '🍯', img: 'assets/wardrobe/item-43.webp', cost: 50, desc: '暖暖的蜂蜜色小毛衣，像被陽光輕輕抱著一樣溫暖！' },
    { id: 'item-44', slot: 'outfit', name: '花朵小斗篷', emoji: '🌸', img: 'assets/wardrobe/item-44.webp', cost: 55, desc: '綴著小花朵的輕盈斗篷，轉個圈就像小花精靈！' },
    { id: 'item-45', slot: 'outfit', name: '太空連身衣', emoji: '🚀', img: 'assets/wardrobe/item-45.webp', cost: 55, desc: '帥氣又可愛的太空衣，陪你一起飛向星星世界！' },
    { id: 'item-46', slot: 'outfit', name: '森林小背心', emoji: '🌿', img: 'assets/wardrobe/item-46.webp', cost: 40, desc: '充滿大自然氣息的小背心，陪你一步一步慢慢來！' },
    // 互動玩具 toy × 10（玩具的介紹照表，玩的時候說 playMsg）
    { id: 'item-47', slot: 'toy', name: '泡泡吹管', emoji: '🫧', img: 'assets/wardrobe/item-47.webp', cost: 35, desc: '吹出圓滾滾的彩色泡泡，跟著泡泡一起深呼吸！', playMsg: '噗～吹出好多圓泡泡，飄呀飄的好開心喔！' },
    { id: 'item-48', slot: 'toy', name: '彈跳小彈簧', emoji: '🌀', img: 'assets/wardrobe/item-48.webp', cost: 40, desc: '彈跳起來像小彈簧一樣有活力，把精力放出來！', playMsg: '彈彈彈～往上跳好高，身體變得好輕快喔！' },
    { id: 'item-49', slot: 'toy', name: '小沙鈴', emoji: '🪇', img: 'assets/wardrobe/item-49.webp', cost: 30, desc: '輕輕搖一搖就會發出沙沙聲，節奏好聽又安心！', playMsg: '沙沙沙～跟著節奏搖一搖，一起變開心吧！' },
    { id: 'item-50', slot: 'toy', name: '紙飛機', emoji: '✈️', img: 'assets/wardrobe/item-50.webp', cost: 35, desc: '輕輕一拋就飛得好遠，帶著你的好心情出發！', playMsg: '咻～飛高高囉！我們一起去看看遠方有什麼！' },
    { id: 'item-51', slot: 'toy', name: '魔法魔術棒', emoji: '✨', img: 'assets/wardrobe/item-51.webp', cost: 50, desc: '揮一揮魔法棒，變出亮晶晶的鼓勵小星星！', playMsg: '叮叮叮～魔法灑出來囉，你今天超棒的！' },
    { id: 'item-52', slot: 'toy', name: '陀螺小轉盤', emoji: '🎡', img: 'assets/wardrobe/item-52.webp', cost: 45, desc: '轉動起來圓圓亮亮的，看著轉盤慢慢停下來！', playMsg: '轉呀轉呀轉～圈圈轉得好漂亮，好專心喔！' },
    { id: 'item-53', slot: 'toy', name: '小木琴', emoji: '🎶', img: 'assets/wardrobe/item-53.webp', cost: 45, desc: '敲出清脆柔和的音符，像微風吹過一樣好聽！', playMsg: '咚叮咚～敲出好聽的音樂，心情也跟著亮起來！' },
    { id: 'item-54', slot: 'toy', name: '抱抱小枕頭', emoji: '🧸', img: 'assets/wardrobe/item-54.webp', cost: 35, desc: '累了或想靜一靜時，抱緊軟綿綿的小枕頭喘口氣！', playMsg: '抱緊緊～軟軟的好舒服，我們一起慢慢深呼吸！' },
    { id: 'item-55', slot: 'toy', name: '放大鏡探險鏡', emoji: '🔍', img: 'assets/wardrobe/item-55.webp', cost: 40, desc: '拿著放大鏡找找小秘密，每個小細節都很有趣！', playMsg: '哇！找到了藏起來的小星星，探險真好玩！' },
    { id: 'item-56', slot: 'toy', name: '星星小燈籠', emoji: '🏮', img: 'assets/wardrobe/item-56.webp', cost: 50, desc: '提著暖暖的星星小燈籠，照亮每一個前進的腳步！', playMsg: '亮晶晶～小燈籠發光囉，陪你一起走下去！' },
    // v6.49 每週新品第一季（長尾評估 §三＋第一季清單）：每週一聚光一件，之後永久進正常分類、永不下架；
    // spotlightFrom＝聚光那週的週一（本地日期），那週之前商店裡看不到（存量先保密），過了那週照常可買。
    // 價格 80／100／120 輪替，12 件合計 1,200 星幣；主題已逐件去重（避開彩虹／星星／雲朵等已滿主題）。
    { id: 'item-57', slot: 'hat', name: '雪人毛線帽', emoji: '⛄', img: 'assets/wardrobe/item-57.webp', cost: 80, spotlightFrom: '2026-12-14', desc: '白白軟軟的雪人帽子，頭頂還有一根小紅蘿蔔鼻子，冬天戴著暖暖的。' },
    { id: 'item-58', slot: 'toy', name: '雪花水晶球', emoji: '❄️', img: 'assets/wardrobe/item-58.webp', cost: 100, spotlightFrom: '2026-12-21', desc: '搖一搖，雪花慢慢飄下來，看著雪花落下，心裡也慢慢靜下來。', playMsg: '雪花飄呀飄～我們一起慢慢看它落下來。' },
    { id: 'item-59', slot: 'outfit', name: '紅蘋果毛衣', emoji: '🍎', img: 'assets/wardrobe/item-59.webp', cost: 120, spotlightFrom: '2026-12-28', desc: '紅紅的蘋果毛衣，胸前一顆大蘋果，穿起來暖暖的，像抱著一顆蘋果。' },
    { id: 'item-60', slot: 'eyewear', name: '企鵝小眼鏡', emoji: '🐧', img: 'assets/wardrobe/item-60.webp', cost: 80, spotlightFrom: '2027-01-04', desc: '鏡框兩邊各有一隻小企鵝，好像企鵝陪你一起看東西。' },
    { id: 'item-61', slot: 'toy', name: '木頭小火車', emoji: '🚂', img: 'assets/wardrobe/item-61.webp', cost: 100, spotlightFrom: '2027-01-11', desc: '木頭做的小火車，推一推就慢慢往前走，載著好多小東西。', playMsg: '嘟嘟～小火車出發囉，慢慢開、慢慢看風景。' },
    { id: 'item-62', slot: 'hat', name: '橡實小帽', emoji: '🌰', img: 'assets/wardrobe/item-62.webp', cost: 120, spotlightFrom: '2027-01-18', desc: '像橡實一樣圓圓的帽子，帽簷是橡實的殼，戴上像森林裡的小松鼠。' },
    { id: 'item-63', slot: 'outfit', name: '鯨魚小外套', emoji: '🐳', img: 'assets/wardrobe/item-63.webp', cost: 80, spotlightFrom: '2027-01-25', desc: '藍藍的鯨魚外套，帽兜上有一道小水柱，穿起來像在大海裡游泳。' },
    { id: 'item-64', slot: 'eyewear', name: '蝴蝶小眼鏡', emoji: '🦋', img: 'assets/wardrobe/item-64.webp', cost: 100, spotlightFrom: '2027-02-01', desc: '鏡框像蝴蝶的翅膀一樣張開，戴上好像蝴蝶停在臉上休息。' },
    { id: 'item-65', slot: 'toy', name: '小舞獅玩偶', emoji: '🦁', img: 'assets/wardrobe/item-65.webp', cost: 120, spotlightFrom: '2027-02-08', desc: '紅紅金金的小舞獅，搖一搖頭，眼睛眨呀眨，陪你一起熱鬧一下。', playMsg: '咚咚鏘～小舞獅搖搖頭，我們一起慢慢跳。' },
    { id: 'item-66', slot: 'hat', name: '青蛙小帽', emoji: '🐸', img: 'assets/wardrobe/item-66.webp', cost: 80, spotlightFrom: '2027-02-15', desc: '綠綠的青蛙帽子，兩顆圓眼睛在頭頂上，戴上好像小青蛙坐在荷葉上。' },
    { id: 'item-67', slot: 'outfit', name: '葡萄小洋裝', emoji: '🍇', img: 'assets/wardrobe/item-67.webp', cost: 100, spotlightFrom: '2027-02-22', desc: '紫紫的葡萄洋裝，裙子像一串圓圓的葡萄，轉圈圈的時候晃呀晃。' },
    { id: 'item-68', slot: 'eyewear', name: '瓢蟲小眼鏡', emoji: '🐞', img: 'assets/wardrobe/item-68.webp', cost: 120, spotlightFrom: '2027-03-01', desc: '紅紅的鏡框上有黑色小圓點，像瓢蟲停在鼻子上，春天來了。' }
  ],

  // v6.41：房間家具（Shi 2026-12-12「家具用星幣買、手指拖著擺位置」）— 12 件，總價 1,260 星幣，
  // 是衣櫃之後新的星幣去處（慢慢存、慢慢買，不用急）。先 emoji 上線，img 路徑先寫好
  // （assets/furniture/furn-NN.webp），圖還沒上傳時載入失敗自動退回 emoji，之後補圖不用改程式。
  // layer：back＝在寵物後面（地毯鋪地板、時鐘／窗簾掛牆上），front＝在寵物前面一點（床、沙發這類地板家具）；
  // v6.51 H2 互動：usePose＝白天去用這件家具時播的 GIF 動作，useQuietPose＝19:45 後的安靜姿勢，
  // useSit＝坐／躺上去（寵物移到家具中心、稍微縮小），false＝站在旁邊；useDy＝寵物中心相對家具中心的上下偏移（舞台 %）；
  // useLine／useLineYoung＝去用家具時說的話（說看得見的動作；4–5 歲用短句）。互動不給獎勵、不扣活動力。
  // size＝舞台上顯示寬度 px；x/y＝第一次擺出來的預設位置（舞台百分比，中心點），之後用手指拖著換。
  FURNITURE_ITEMS: [
    { id: 'furn-01', name: '雲朵小床', emoji: '🛏️', img: 'assets/furniture/furn-01.webp', cost: 150, layer: 'front', size: 104, x: 20, y: 68, usePose: 'sleep', useQuietPose: 'sleep', useSit: true, useDy: -7, useLine: '我躺進雲朵小床，身體慢慢安靜下來。', useLineYoung: '躺在床上，慢慢休息。', desc: '軟綿綿的雲朵小床，躺上去像睡在雲上面。', line: '這張雲朵小床軟軟的，我最喜歡在這裡做夢了。' },
    { id: 'furn-02', name: '星星書桌', emoji: '✏️', img: 'assets/furniture/furn-02.webp', cost: 120, layer: 'front', size: 88, x: 78, y: 68, usePose: 'write', useQuietPose: 'read', useSit: true, useDy: -6, useLine: '坐下來，慢慢寫、慢慢畫，我陪你。', useLineYoung: '坐在書桌前，慢慢畫。', desc: '小小的書桌，坐下來慢慢寫、慢慢畫。', line: '坐在書桌前面，心裡會慢慢靜下來喔。' },
    { id: 'furn-03', name: '圓圓小椅子', emoji: '🪑', img: 'assets/furniture/furn-03.webp', cost: 60, layer: 'front', size: 64, x: 62, y: 80, usePose: 'think', useQuietPose: 'think', useSit: true, useDy: -5, useLine: '我坐在圓圓的椅子上，腳放好，慢慢休息。', useLineYoung: '坐在椅子上，休息一下。', desc: '圓圓的小椅子，坐起來剛剛好。', line: '這張椅子圓圓的，坐著好舒服。' },
    { id: 'furn-04', name: '彩虹書架', emoji: '📚', img: 'assets/furniture/furn-04.webp', cost: 130, layer: 'front', size: 80, x: 14, y: 40, usePose: 'read', useQuietPose: 'read', useSit: false, useDy: 10, useLine: '我拿一本故事書，慢慢看裡面的圖。', useLineYoung: '拿一本書，慢慢看。', desc: '彩虹書架上放滿故事書，想看哪一本都可以。', line: '書架上的故事，我每一本都想聽你唸。' },
    { id: 'furn-05', name: '木頭小衣櫃', emoji: '👗', img: 'assets/furniture/furn-05.webp', cost: 140, layer: 'front', size: 80, x: 86, y: 42, usePose: 'wave', useQuietPose: 'think', useSit: false, useDy: 10, useLine: '我打開衣櫃，看看今天想穿哪一件。', useLineYoung: '打開衣櫃，看衣服。', desc: '木頭小衣櫃，把喜歡的衣服收得整整齊齊。', line: '衣櫃裡面藏著我最喜歡的衣服喔。' },
    { id: 'furn-06', name: '彩虹地毯', emoji: '🌈', img: 'assets/furniture/furn-06.webp', cost: 80, layer: 'back', size: 132, x: 50, y: 86, usePose: 'think', useQuietPose: 'think', useSit: true, useDy: -4, useLine: '我坐在彩虹地毯上，腳底暖暖的。', useLineYoung: '坐在地毯上，暖暖的。', desc: '彩虹地毯鋪在地板上，踩上去暖暖的。', line: '踩在彩虹地毯上，腳底暖暖的，好開心。' },
    { id: 'furn-07', name: '月亮檯燈', emoji: '🌙', img: 'assets/furniture/furn-07.webp', cost: 90, layer: 'front', size: 56, x: 90, y: 76, usePose: 'read', useQuietPose: 'read', useSit: false, useDy: -2, useLine: '月亮檯燈亮亮的，我在旁邊慢慢看書。', useLineYoung: '在檯燈旁邊，慢慢看書。', desc: '月亮檯燈亮著暖暖的光，晚上也不怕黑。', line: '月亮檯燈的光暖暖的，陪我一起看書。' },
    { id: 'furn-08', name: '小盆栽', emoji: '🪴', img: 'assets/furniture/furn-08.webp', cost: 50, layer: 'front', size: 56, x: 10, y: 82, usePose: 'wave', useQuietPose: 'think', useSit: false, useDy: -2, useLine: '我看看小盆栽的葉子，它一天一天慢慢長大。', useLineYoung: '看看小盆栽，慢慢長大。', desc: '小盆栽慢慢長大，每天都要喝一點水。', line: '小盆栽跟我一樣，一天一天慢慢長大。' },
    { id: 'furn-09', name: '軟軟小沙發', emoji: '🛋️', img: 'assets/furniture/furn-09.webp', cost: 160, layer: 'front', size: 104, x: 26, y: 80, usePose: 'think', useQuietPose: 'think', useSit: true, useDy: -6, useLine: '我坐在軟軟的沙發上，靠著休息一下。', useLineYoung: '坐在沙發上，休息一下。', desc: '軟軟小沙發，坐下來休息一下剛剛好。', line: '沙發軟軟的，我們一起坐著休息吧。' },
    { id: 'furn-10', name: '太陽時鐘', emoji: '☀️', img: 'assets/furniture/furn-10.webp', cost: 70, layer: 'back', size: 56, x: 16, y: 13, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 20, useLine: '我看看太陽時鐘，知道現在是什麼時間。', useLineYoung: '看看時鐘，現在幾點。', desc: '太陽時鐘笑著告訴我們現在幾點。', line: '太陽時鐘在笑，提醒我們慢慢來就好。' },
    { id: 'furn-11', name: '星星窗簾', emoji: '⭐', img: 'assets/furniture/furn-11.webp', cost: 100, layer: 'back', size: 88, x: 50, y: 24, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 14, useLine: '我站在星星窗簾旁邊，慢慢看外面的星星。', useLineYoung: '站在窗簾旁邊，看星星。', desc: '星星窗簾拉起來，房間變得安安靜靜。', line: '星星窗簾後面，好像藏著一整片星空。' },
    { id: 'furn-12', name: '玩具收納箱', emoji: '🧺', img: 'assets/furniture/furn-12.webp', cost: 110, layer: 'front', size: 72, x: 88, y: 86, usePose: 'tidy', useQuietPose: 'think', useSit: false, useDy: -2, useLine: '我把玩具一個一個放回收納箱，房間慢慢變整齊。', useLineYoung: '把玩具放回箱子裡。', desc: '玩具收納箱把玩具都收好，房間清清爽爽。', line: '玩具都回家了，房間看起來好舒服。' },
    // v6.52 H3 牆面裝飾（房間的皮評估，Shi 批准專家版）：掛在牆上（back 層、牆面區 y 10–35%），
    // 獨立牆面上限 3 件、不計入家具 8 件（地上擺 8 件、牆上掛 3 件，孩子心智模型清楚）；
    // 點牆飾＝寵物走過去站在旁邊看、說一句話，不給獎勵、不扣活動力；燈串不閃爍、只留暖光。
    { id: 'furn-13', name: '山丘掛畫', emoji: '🖼️', img: 'assets/furniture/furn-13.webp', cost: 50, layer: 'back', wall: true, size: 64, x: 18, y: 20, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 30, useLine: '我看看山丘的畫，山上好像有小路。', useLineYoung: '看看山丘的畫。', desc: '牆上掛著綠綠的山丘畫。', line: '我看看山丘的畫，山上好像有小路。' },
    { id: 'furn-14', name: '小鳥掛畫', emoji: '🐦', img: 'assets/furniture/furn-14.webp', cost: 60, layer: 'back', wall: true, size: 64, x: 50, y: 16, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 32, useLine: '小鳥站在樹枝上，好像在唱歌。', useLineYoung: '看看小鳥的畫。', desc: '畫裡有一隻圓圓的小鳥站在樹枝上。', line: '小鳥站在樹枝上，好像在唱歌。' },
    { id: 'furn-15', name: '小屋掛畫', emoji: '🏠', img: 'assets/furniture/furn-15.webp', cost: 70, layer: 'back', wall: true, size: 64, x: 82, y: 20, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 30, useLine: '這是畫裡的小屋，跟我們的家一樣溫暖。', useLineYoung: '看看小屋的畫。', desc: '畫裡有一間小小的房子，窗戶亮亮的。', line: '這是畫裡的小屋，跟我們的家一樣溫暖。' },
    { id: 'furn-16', name: '三角彩旗', emoji: '🚩', img: 'assets/furniture/furn-16.webp', cost: 40, layer: 'back', wall: true, size: 96, x: 50, y: 14, usePose: 'wave', useQuietPose: 'think', useSit: false, useDy: 34, useLine: '小旗子一面一面掛著，今天像在慶祝。', useLineYoung: '看看小旗子。', desc: '一串三角小旗子掛在牆上，房間變熱鬧了。', line: '小旗子一面一面掛著，今天像在慶祝。' },
    { id: 'furn-17', name: '圓圓燈串', emoji: '💡', img: 'assets/furniture/furn-17.webp', cost: 80, layer: 'back', wall: true, size: 96, x: 50, y: 14, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 34, useLine: '小燈泡亮亮的，房間暖暖的，我們慢慢來。', useLineYoung: '小燈泡亮亮的。', desc: '一串圓圓的小燈泡，亮著暖暖的光。', line: '小燈泡亮亮的，房間暖暖的，我們慢慢來。' },
    // 身高尺：窄高形（寬 44、高 120）；記號邏輯在 js/app.js（進化加記號、永久保留、不顯示公分、不比高矮）
    { id: 'furn-18', name: '長高身高尺', emoji: '📏', img: 'assets/furniture/furn-18.webp', cost: 90, layer: 'back', wall: true, size: 44, w: 44, h: 120, x: 8, y: 38, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 22, useLine: '這是我的記號，我慢慢長大了。', useLineYoung: '我長高了，你看。', desc: '寵物長大一階段，尺上就多一個小葉子記號，記得我們一起長大的日子。', line: '這是我的記號，我慢慢長大了。' },
    // v6.53 H4 第二批家具（作息地圖，H4 清單評估）：8 件全任務同構。furn-19 餐桌／furn-20 洗手台
    // 同構最強、直接上架；furn-21～26 進每週新品第二季聚光（2027-03-08 起衣櫥／家具交替，
    // spotlightFrom＝家具聚光那週週一，之前商店看不到、之後永久進房間家具分類、永不下架）。
    { id: 'furn-19', name: '圓圓小餐桌', emoji: '🍽️', img: 'assets/furniture/furn-19.webp', cost: 120, layer: 'front', size: 104, x: 50, y: 78, usePose: 'eat', useQuietPose: 'think', useSit: true, useDy: -6, useLine: '我坐在餐桌旁邊，一口一口慢慢吃，肚子飽了就停下來。', useLineYoung: '坐在餐桌旁邊，慢慢吃。', desc: '圓圓的小餐桌，坐下來一口一口慢慢吃。', line: '坐在餐桌旁邊吃飯，肚子慢慢吃飽。' },
    { id: 'furn-20', name: '水滴小洗手台', emoji: '🚰', img: 'assets/furniture/furn-20.webp', cost: 110, layer: 'front', size: 72, x: 90, y: 60, usePose: 'wash', useQuietPose: 'wash', useSit: false, useDy: 6, useLine: '我站在洗手台前面，手心手背搓一搓，再把泡泡沖乾淨。', useLineYoung: '站在洗手台前面，搓搓手。', desc: '小小的洗手台，搓搓手、刷刷牙，都在這裡慢慢來。', line: '水龍頭打開，手心手背搓一搓，泡泡沖乾淨。' },
    { id: 'furn-21', name: '圓圓小鬧鐘', emoji: '⏰', img: 'assets/furniture/furn-21.webp', cost: 80, spotlightFrom: '2027-03-15', layer: 'front', size: 48, x: 36, y: 86, usePose: 'stretch', useQuietPose: 'yawn', useSit: false, useDy: -2, useLine: '我看看小鬧鐘，伸個懶腰，慢慢坐起來。', useLineYoung: '看看鬧鐘，伸懶腰。', desc: '圓圓的小鬧鐘站在床邊，早上陪你伸個懶腰。', line: '鬧鐘不吵我，它陪我慢慢醒過來。' },
    { id: 'furn-22', name: '小書包架', emoji: '🎒', img: 'assets/furniture/furn-22.webp', cost: 90, spotlightFrom: '2027-03-29', layer: 'front', size: 64, x: 72, y: 84, usePose: 'tidy', useQuietPose: 'think', useSit: false, useDy: 4, useLine: '我把聯絡簿收進書包，書包掛回架子上，明天就準備好了。', useLineYoung: '把書包掛好，明天用。', desc: '小書包架掛著書包，明天要用的東西先準備好。', line: '書包掛在架子上，明天出門就不會找不到。' },
    { id: 'furn-23', name: '玄關小鞋櫃', emoji: '👟', img: 'assets/furniture/furn-23.webp', cost: 80, spotlightFrom: '2027-04-12', layer: 'front', size: 72, x: 12, y: 86, usePose: 'tidy', useQuietPose: 'think', useSit: false, useDy: 4, useLine: '我把鞋子一雙一雙排整齊，放在鞋櫃裡，再去洗手。', useLineYoung: '鞋子排整齊放好。', desc: '玄關小鞋櫃有兩層，鞋子一雙一雙排整齊。', line: '鞋子排整齊放好，再去洗手。' },
    { id: 'furn-24', name: '暖暖小浴缸', emoji: '🛁', img: 'assets/furniture/furn-24.webp', cost: 120, spotlightFrom: '2027-04-26', layer: 'front', size: 104, x: 70, y: 80, usePose: 'bath', useQuietPose: 'think', useSit: true, useDy: -4, useLine: '我坐在浴缸裡慢慢洗，洗香香，身體暖暖的。', useLineYoung: '坐在浴缸裡，慢慢洗。', desc: '暖暖的小浴缸，洗香香以後身體軟軟的。', line: '浴缸的水暖暖的，洗完澡穿上睡衣。' },
    { id: 'furn-25', name: '圓圓小馬桶', emoji: '🚽', img: 'assets/furniture/furn-25.webp', cost: 90, spotlightFrom: '2027-05-10', layer: 'front', size: 56, x: 88, y: 84, usePose: 'think', useQuietPose: 'think', useSit: true, useDy: -5, useLine: '我坐在小馬桶上慢慢尿尿，尿完沖水，再去洗手。', useLineYoung: '先尿尿，再洗手。', desc: '圓圓的小馬桶，肚子想尿尿的時候先去尿尿。', line: '想尿尿就先去尿尿，身體會舒服很多。' },
    { id: 'furn-26', name: '木頭小日曆', emoji: '📅', img: 'assets/furniture/furn-26.webp', cost: 80, spotlightFrom: '2027-05-24', layer: 'back', wall: true, size: 56, x: 68, y: 18, usePose: 'think', useQuietPose: 'think', useSit: false, useDy: 30, useLine: '我看看小日曆，先知道明天要做什麼，心裡比較安心。', useLineYoung: '看看日曆，明天見。', desc: '木頭小日曆掛在牆上，看看明天是什麼日子。', line: '我看看小日曆，明天又是新的一天。' }
  ],

  // v6.52 H3 房間的皮：壁紙 6 款＋地板 4 款（程式紋理免繪圖，低對比、大間距、晚間吃暖暗膜與降飽和）。
  // 各選一槽位換皮、不是擺放件、不計入任何上限；預設款開局即擁有（房間不能沒有牆和地板），
  // 已擁有的免費切換、買斷永久。只在溫暖小屋顯示（跟家具同一規則）。css 直接套在渲染層的 style 上。
  ROOM_WALLPAPERS: [
    { id: 'room-wall-01', name: '奶油米白牆', emoji: '🧱', cost: 0, desc: '暖暖的米白色牆壁，房間看起來亮亮的。', css: 'background:linear-gradient(180deg,#fdf6e9 0%,#f7ecd7 100%);' },
    { id: 'room-wall-02', name: '淺藍直條紋牆', emoji: '🩵', cost: 100, desc: '一條一條淺藍色，像慢慢流的水。', css: 'background-color:#eef5fb;background-image:repeating-linear-gradient(90deg, rgba(147,197,253,.16) 0 28px, transparent 28px 56px);' },
    { id: 'room-wall-03', name: '薄荷圓點牆', emoji: '🟢', cost: 120, desc: '圓圓的薄荷點點，數一數有幾顆。', css: 'background-color:#f2fbf5;background-image:radial-gradient(circle, rgba(110,231,183,.20) 7px, transparent 8px),radial-gradient(circle, rgba(110,231,183,.12) 7px, transparent 8px);background-size:64px 64px;background-position:0 0,32px 32px;' },
    { id: 'room-wall-04', name: '淺粉格子牆', emoji: '🌸', cost: 140, desc: '粉粉的格子牆，像野餐墊一樣舒服。', css: 'background-color:#fdf3f5;background-image:repeating-linear-gradient(rgba(249,168,212,.14) 0 30px, transparent 30px 60px),repeating-linear-gradient(90deg, rgba(249,168,212,.14) 0 30px, transparent 30px 60px);' },
    { id: 'room-wall-05', name: '草原山丘牆', emoji: '⛰️', cost: 160, desc: '牆的下面有綠綠的山丘，好像住在草原旁邊。', css: 'background:radial-gradient(ellipse 90% 42% at 18% 112%, rgba(134,239,172,.45), transparent 70%),radial-gradient(ellipse 80% 38% at 84% 114%, rgba(74,222,128,.32), transparent 70%),linear-gradient(180deg,#eaf6ee,#f7fbf0);' },
    { id: 'room-wall-06', name: '晚霞漸層牆', emoji: '🌇', cost: 180, desc: '牆壁像傍晚的天空，橘橘的、紫紫的，慢慢變安靜。', css: 'background:linear-gradient(180deg,#fde8d7 0%,#fbd9c8 45%,#e9d5f5 100%);' }
  ],
  ROOM_FLOORS: [
    { id: 'room-floor-01', name: '淺色木紋地板', emoji: '🪵', cost: 0, desc: '淺淺的木頭地板，踩上去暖暖的。', css: 'background-color:#f3e2c7;background-image:repeating-linear-gradient(90deg, rgba(180,130,80,.18) 0 2px, transparent 2px 72px),repeating-linear-gradient(0deg, rgba(180,130,80,.10) 0 2px, transparent 2px 96px);' },
    { id: 'room-floor-02', name: '米白方磚地板', emoji: '⬜', cost: 80, desc: '一格一格的米白地板，數格子走路好好玩。', css: 'background-color:#faf7f0;background-image:repeating-linear-gradient(90deg, rgba(160,150,130,.20) 0 2px, transparent 2px 64px),repeating-linear-gradient(0deg, rgba(160,150,130,.20) 0 2px, transparent 2px 64px);' },
    { id: 'room-floor-03', name: '柔軟米色地毯', emoji: '🧶', cost: 110, desc: '整片軟軟的地毯，坐在地上也舒服。', css: 'background-color:#f6ead9;background-image:radial-gradient(circle, rgba(214,188,150,.16) 3px, transparent 4px),linear-gradient(180deg,#f6ead9,#efe0c9);background-size:26px 26px,100% 100%;' },
    { id: 'room-floor-04', name: '深色木紋地板', emoji: '🌰', cost: 150, desc: '深深的木頭地板，房間變得好溫暖。', css: 'background-color:#c99b6d;background-image:linear-gradient(180deg, rgba(255,255,255,.10), transparent 40%),repeating-linear-gradient(90deg, rgba(120,78,40,.22) 0 2px, transparent 2px 80px),repeating-linear-gradient(0deg, rgba(120,78,40,.14) 0 2px, transparent 2px 96px);' }
  ],
  // v6.54 H5 主題一鍵佈置（小屋評估 Part A1.5，Shi 批准專家版）：主題標籤＋一鍵佈置建議，
  // 不是套裝收集 — 不做集滿獎勵、不顯示還差幾件、缺的件先空著（不點名、不催買）。
  // 只用已經擁有的家具／壁紙／地板（永遠不自動購買）；同主題已擁有 ≥3 件，佈置面板才出現按鈕。
  // pieces 座標是舞台百分比（中心點）；每主題牆飾 ≤3、地上 ≤8，照既有上限。line＝套用後寵物說的話。
  ROOM_THEMES: [
    { id: 'theme-forest', name: '森林小屋房間', emoji: '🌿', wallpaper: 'room-wall-05', floor: 'room-floor-01',
      line: '房間變成森林小屋了，坐在地毯上慢慢休息。', lineYoung: '變成森林房間了。',
      pieces: [
        { id: 'furn-13', x: 18, y: 20 }, { id: 'furn-14', x: 50, y: 16 }, { id: 'furn-18', x: 8, y: 38 },
        { id: 'furn-04', x: 14, y: 56 }, { id: 'furn-09', x: 38, y: 80 }, { id: 'furn-06', x: 62, y: 88 },
        { id: 'furn-08', x: 88, y: 82 }, { id: 'furn-12', x: 88, y: 62 }
      ] },
    { id: 'theme-sleep', name: '安安靜靜睡覺房間', emoji: '🌙', wallpaper: 'room-wall-02', floor: 'room-floor-03',
      line: '房間安安靜靜的，躺進被窩慢慢休息。', lineYoung: '房間靜靜的，慢慢休息。',
      pieces: [
        { id: 'furn-17', x: 50, y: 14 }, { id: 'furn-11', x: 78, y: 24 },
        { id: 'furn-01', x: 26, y: 70 }, { id: 'furn-07', x: 52, y: 74 }, { id: 'furn-21', x: 44, y: 88 },
        { id: 'furn-03', x: 76, y: 82 }, { id: 'furn-06', x: 50, y: 90 }
      ] },
    { id: 'theme-read', name: '慢慢讀書房間', emoji: '📚', wallpaper: 'room-wall-03', floor: 'room-floor-01',
      line: '坐在書桌前面，慢慢看一本故事書。', lineYoung: '坐在書桌前，慢慢看書。',
      pieces: [
        { id: 'furn-14', x: 24, y: 18 }, { id: 'furn-26', x: 72, y: 18 },
        { id: 'furn-04', x: 14, y: 56 }, { id: 'furn-02', x: 52, y: 68 }, { id: 'furn-03', x: 52, y: 86 },
        { id: 'furn-07', x: 78, y: 66 }, { id: 'furn-08', x: 90, y: 84 }, { id: 'furn-22', x: 88, y: 48 }
      ] },
    { id: 'theme-meal', name: '一起吃飯收拾房間', emoji: '🍽️', wallpaper: 'room-wall-04', floor: 'room-floor-02',
      line: '坐在餐桌旁邊，一口一口慢慢吃，吃完把東西收好。', lineYoung: '坐在餐桌旁邊，慢慢吃。',
      pieces: [
        { id: 'furn-15', x: 24, y: 20 }, { id: 'furn-16', x: 64, y: 14 }, { id: 'furn-10', x: 88, y: 16 },
        { id: 'furn-19', x: 40, y: 76 }, { id: 'furn-03', x: 68, y: 84 }, { id: 'furn-20', x: 90, y: 58 },
        { id: 'furn-23', x: 12, y: 86 }, { id: 'furn-12', x: 12, y: 62 }
      ] },
    { id: 'theme-home', name: '暖暖回家房間', emoji: '🌇', wallpaper: 'room-wall-06', floor: 'room-floor-04',
      line: '回到家了，坐在沙發上慢慢休息，房間暖暖的。', lineYoung: '回家了，慢慢休息。',
      pieces: [
        { id: 'furn-17', x: 50, y: 14 }, { id: 'furn-18', x: 8, y: 38 }, { id: 'furn-15', x: 82, y: 20 },
        { id: 'furn-09', x: 34, y: 80 }, { id: 'furn-01', x: 74, y: 68 }, { id: 'furn-05', x: 90, y: 44 },
        { id: 'furn-06', x: 50, y: 90 }
      ] }
  ],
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
    { id: 'starry', name: '星空夜晚', emoji: '🌙', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/starry.jpg', gradient: 'from-violet-200 via-indigo-50 to-purple-50', border: 'border-violet-200', decor: ['⭐', '🌙', '✨'], unlock: { type: 'free' }, line: '星星一閃一閃，晚安要來囉！', vehicle: { emoji: '🚀', name: '星空火箭' }},
    { id: 'planet', name: '彩虹星球', emoji: '🪐', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/planet.jpg', gradient: 'from-indigo-200 via-purple-50 to-pink-50', border: 'border-indigo-200', decor: ['🪐', '⭐', '🌈'], unlock: { type: 'coins', cost: 300 }, line: '彩虹星球轉啊轉，上面住著星星！', vehicle: { emoji: '🛸', name: '彩虹太空船' }},
    { id: 'moon', name: '月球表面', emoji: '🌕', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/moon.jpg', gradient: 'from-slate-200 via-zinc-50 to-amber-50', border: 'border-slate-200', decor: ['🌕', '⭐', '🚀'], unlock: { type: 'coins', cost: 100 }, line: '月球上一個洞一個洞，像起司！', vehicle: { emoji: '🚀', name: '月球火箭' }},
    { id: 'glacier', name: '冰川雪原', emoji: '🧊', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/glacier.jpg', gradient: 'from-sky-100 via-cyan-50 to-white', border: 'border-sky-200', decor: ['🧊', '❄️', '🐧'], unlock: { type: 'days', count: 5 }, line: '雪原白白的，踩上去嘎吱嘎吱！', vehicle: { emoji: '🛷', name: '雪原雪橇' }},
    { id: 'candy', name: '糖果星球', emoji: '🍬', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/candy.jpg', gradient: 'from-pink-200 via-rose-50 to-violet-50', border: 'border-pink-200', decor: ['🍬', '🍭', '⭐'], unlock: { type: 'tasks', count: 30 }, line: '糖果星球甜甜的，空氣都是草莓味！', vehicle: { emoji: '🍭', name: '糖果車' }},
    { id: 'firefly', name: '螢火蟲溪畔', emoji: '✨', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/firefly.jpg', gradient: 'from-emerald-100 via-teal-50 to-indigo-50', border: 'border-emerald-200', decor: ['✨', '🌙', '💧'], unlock: { type: 'days', count: 2 }, line: '螢火蟲一閃一閃，像提著小燈籠！', vehicle: { emoji: '🛶', name: '螢火小船' }},
    { id: 'christmas', name: '聖誕雪夜', emoji: '🎄', window: 'evening', time: '17:00–21:45', img: 'assets/scenes/christmas.jpg', gradient: 'from-red-200 via-emerald-50 to-amber-50', border: 'border-red-200', decor: ['🎄', '❄️', '🎁'], unlock: { type: 'event', eventId: 'christmas', label: '聖誕限定', start: '12-15', end: '12-26' }, line: '聖誕雪夜亮晶晶，聖誕老人快來了！', vehicle: { emoji: '🛷', name: '麋鹿雪橇' }},
    { id: 'home', name: '溫暖小屋', emoji: '🏠', window: 'night', time: '21:45–06:00', img: 'assets/scenes/home.jpg', gradient: 'from-amber-100 via-orange-50 to-yellow-50', border: 'border-amber-200', decor: ['🛏️', '💡', '🧸'], unlock: { type: 'free' }, line: '回到溫暖小屋，好舒服喔！', vehicle: { emoji: '🚶', name: '散步回家' }}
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
