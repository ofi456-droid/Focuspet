/* 星寵專注冒險 v5.0 — 任務範本、獎勵任務、服飾配件與玩具資料（獨立維護！） */
window.FocusPetItems = {
  CHILD_AVATARS: ['🧑‍🚀', '🦸', '🦖', '🦄', '🐱', '🐻', '🌈', '⚽'],
  KID_ICONS: ['🧸', '🪥', '🚽', '🧼', '🍚', '⏰', '🌙', '✏️', '📖', '💧', '🎨', '⚽'],

  ROUTINE_META: {
    morning: { label: '🌅 早晨準備', range: '08:00 – 09:00', badgeClass: 'bg-amber-100 text-amber-800' },
    afterschool: { label: '🏠 回家與用餐', range: '16:00 – 19:30', badgeClass: 'bg-indigo-100 text-indigo-800' },
    bedtime: { label: '🌙 睡前習慣', range: '20:00 – 22:00', badgeClass: 'bg-violet-100 text-violet-800' }
  },

  // 預設每日作息任務（含 8:30起床、刷牙、上廁所、回家先洗手、吃飯沒跑走、收拾玩具、十點前睡覺）
  DEFAULT_QUESTS: [
    {
      id: 'q_wakeup',
      icon: '⏰',
      title: '8:30 前自己起床',
      tip: '鬧鐘響了伸個大懶腰，掀開被子踏出第一步！',
      routine: 'morning',
      time: '08:30',
      minutes: 5,
      coins: 20,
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
      coins: 15,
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
      coins: 15,
      requiresApproval: false,
      withMom: false,
      steps: ['上完廁所記得沖水', '用肥皂搓搓手心手背', '把手擦乾乾！'],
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
      coins: 15,
      requiresApproval: false,
      withMom: false,
      steps: ['鞋子排整齊放好', '用洗手乳搓手 20 秒', '擦乾手再摸玩具或吃點心！'],
      status: 'todo'
    },
    {
      id: 'q_eat',
      icon: '🍚',
      title: '吃飯沒有跑走',
      tip: '屁股乖乖黏在椅子上，專心把碗裡的飯菜吃光光！',
      routine: 'afterschool',
      time: '18:30',
      minutes: 20,
      coins: 25,
      requiresApproval: true,
      withMom: true,
      steps: ['坐好不離開餐桌亂跑', '專心咀嚼不邊吃邊玩玩具', '吃完請媽媽蓋章稱讚！'],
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
      coins: 20,
      requiresApproval: true,
      withMom: true,
      steps: ['先收起 3 個最大的玩具', '把積木和小零件裝進箱子', '請媽媽一起檢查地板乾淨了！'],
      status: 'todo'
    },
    {
      id: 'q_sleep',
      icon: '🌙',
      title: '十點前乖乖睡覺',
      tip: '換好睡衣、刷完牙，22:00 前躺進被窩聽晚安故事！',
      routine: 'bedtime',
      time: '21:45',
      minutes: 10,
      coins: 30,
      requiresApproval: true,
      withMom: true,
      steps: ['先去上廁所', '刷牙', '關掉玩具和螢幕', '躺上床閉眼睛深呼吸！'],
      status: 'todo'
    }
  ],

  // ⭐ 獎勵任務（選做加分，不強迫、完成拿雙倍星幣！）
  DEFAULT_BONUS_QUESTS: [
    { id: 'b1', icon: '🥢', title: '幫忙擺碗筷／收餐具', tip: '幫媽媽把湯匙或碗放上餐桌，超帥氣！', minutes: 3, coins: 30, withMom: true, status: 'todo' },
    { id: 'b2', icon: '👟', title: '主動把玄關鞋子排整齊', tip: '讓每一雙鞋子都像士兵一樣排排站！', minutes: 2, coins: 25, withMom: false, status: 'todo' },
    { id: 'b3', icon: '📖', title: '多看 5 分鐘繪本故事', tip: '挑一本喜歡的書，多認識一個新故事！', minutes: 5, coins: 35, withMom: true, status: 'todo' },
    { id: 'b4', icon: '💛', title: '主動幫忙家事或說謝謝', tip: '今天當一次家裡的小超人幫手！', minutes: 3, coins: 30, withMom: true, status: 'todo' }
  ],

  // 家長快速新增範本
  QUEST_TEMPLATES: [
    { icon: '⏰', title: '8:30 前自己起床', tip: '鬧鐘響了伸個懶腰自己起床！', routine: 'morning', time: '08:30', minutes: 5, coins: 20, requiresApproval: true, withMom: true, steps: ['坐起來不賴床', '把被子拉平', '跟媽媽說早安！'] },
    { icon: '🪥', title: '刷牙洗臉大作戰', tip: '上排刷一刷、下排刷一刷，漱口擦乾！', routine: 'morning', time: '08:35', minutes: 3, coins: 15, requiresApproval: false, withMom: false, steps: ['擠好牙膏', '刷上排牙齒', '刷下排牙齒', '漱口擦乾臉'] },
    { icon: '🚽', title: '乖乖上廁所並洗手', tip: '上完記得沖水再用肥皂洗手！', routine: 'morning', time: '08:40', minutes: 3, coins: 15, requiresApproval: false, withMom: false, steps: ['記得沖水', '肥皂搓搓手', '把手擦乾'] },
    { icon: '🧼', title: '回家先洗手', tip: '進門脫鞋後第一件事先去洗手！', routine: 'afterschool', time: '16:30', minutes: 2, coins: 15, requiresApproval: false, withMom: false, steps: ['鞋子放整齊', '肥皂搓手 20 秒', '把手擦乾'] },
    { icon: '🍚', title: '吃飯沒有跑走', tip: '乖乖坐好專心把飯吃完不亂跑！', routine: 'afterschool', time: '18:30', minutes: 20, coins: 25, requiresApproval: true, withMom: true, steps: ['坐好不離開餐桌', '不邊吃邊玩', '吃完請媽媽蓋章'] },
    { icon: '🧸', title: '收拾玩具大作戰', tip: '先收大的玩具，再把積木裝進箱子！', routine: 'bedtime', time: '20:30', minutes: 5, coins: 20, requiresApproval: true, withMom: true, steps: ['收 3 個大玩具', '積木放回箱子', '請媽媽檢查地板'] },
    { icon: '🌙', title: '十點前乖乖睡覺', tip: '21:45 準備躺好，十點前關燈睡覺！', routine: 'bedtime', time: '21:45', minutes: 10, coins: 30, requiresApproval: true, withMom: true, steps: ['先去上廁所', '刷牙', '關掉玩具和螢幕', '躺上床閉眼睡覺'] },
    { icon: '✏️', title: '專注寫功課 15 分鐘', tip: '先把桌面清空，只留課本和鉛筆。', routine: 'afterschool', time: '17:00', minutes: 15, coins: 30, requiresApproval: true, withMom: true }
  ],

  KID_SELF_PRESETS: [
    { icon: '🧼', title: '回家先洗手', minutes: 2, routine: 'afterschool', withMom: false },
    { icon: '🧸', title: '把玩具放回箱子', minutes: 5, routine: 'bedtime', withMom: true },
    { icon: '🍚', title: '乖乖坐好把飯吃完', minutes: 15, routine: 'afterschool', withMom: true },
    { icon: '🪥', title: '自己把牙齒刷乾淨', minutes: 3, routine: 'bedtime', withMom: false },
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
    { id: 'w1', icon: '🍦', title: '吃一支喜歡的冰淇淋', cost: 80, status: 'approved', createdBy: 'parent' },
    { id: 'w2', icon: '🛝', title: '去公園多玩 20 分鐘', cost: 100, status: 'approved', createdBy: 'parent' },
    { id: 'w3', icon: '🍿', title: '週末選一部卡通電影', cost: 150, status: 'approved', createdBy: 'parent' }
  ],

  CARE_ITEMS: [
    { id: 'berry', name: '草莓麻糬', emoji: '🍓', cost: 15, hunger: 25, happy: 10, xp: 15, msg: '好好吃！充滿元氣了！' },
    { id: 'cookie', name: '星星餅乾', emoji: '🍪', cost: 25, hunger: 40, happy: 15, xp: 25, msg: '卡滋卡滋～超級美味！' },
    { id: 'bath', name: '泡泡洗澡', emoji: '🫧', cost: 15, hunger: 0, happy: 30, xp: 15, msg: '香噴噴的好舒服喔！' },
    { id: 'milk', name: '晚安熱牛奶', emoji: '🥛', cost: 20, hunger: 20, happy: 25, xp: 20, msg: '暖呼呼的，晚上會很好睡喔！' }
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
  SCENES: [
    { id: 'forest', name: '森林草地', emoji: '🌳', img: 'assets/scenes/forest.jpg', gradient: 'from-emerald-100 via-green-50 to-lime-50', border: 'border-emerald-200', decor: ['🌳', '🌸', '🍄'] },
    { id: 'sky', name: '藍天白雲', emoji: '☁️', img: 'assets/scenes/sky.jpg', gradient: 'from-sky-200 via-sky-50 to-amber-50', border: 'border-sky-200', decor: ['☁️', '🌈', '☀️'] },
    { id: 'starry', name: '星空夜晚', emoji: '🌙', img: 'assets/scenes/starry.jpg', gradient: 'from-violet-200 via-indigo-50 to-purple-50', border: 'border-violet-200', decor: ['⭐', '🌙', '✨'] },
    { id: 'beach', name: '海邊沙灘', emoji: '🏖️', img: 'assets/scenes/beach.jpg', gradient: 'from-cyan-100 via-amber-50 to-orange-100', border: 'border-cyan-200', decor: ['🌊', '🐚', '☀️'] },
    { id: 'home', name: '溫暖小屋', emoji: '🏠', img: 'assets/scenes/home.jpg', gradient: 'from-amber-100 via-orange-50 to-yellow-50', border: 'border-amber-200', decor: ['🛏️', '💡', '🧸'] }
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
