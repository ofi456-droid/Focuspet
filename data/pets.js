/* 星寵專注冒險 v5.0 — 寵物圖鑑與進化設定（未來新增寵物只需修改這個檔案！） */
window.FocusPetPets = {
  PET_CATALOG: [
    {
      id: 'sprout',
      defaultName: '芽芽精靈',
      element: '🌱 植物草系',
      elementClass: 'bg-emerald-100 text-emerald-700',
      img: 'assets/pets/sprout.jpg',
      evo: ['assets/pets/sprout2.jpg', 'assets/pets/sprout3.jpg'],
      greeting: '完成任務就像幫我澆水，我會慢慢開花變身喔！',
      evolutions: ['嫩芽寶寶', '盛開光葉獸', '森林花冠王']
    },
    {
      id: 'spark',
      defaultName: '霹靂閃電鼠',
      element: '⚡ 電光系',
      elementClass: 'bg-amber-100 text-amber-800',
      img: 'assets/pets/spark.jpg',
      evo: ['assets/pets/spark2.jpg', 'assets/pets/spark3.jpg'],
      greeting: '皮卡～充滿專注電力的時候，我們速度超快！',
      evolutions: ['火花小毛球', '閃電疾風鼠', '雷光星辰王']
    },
    {
      id: 'otter',
      defaultName: '泡泡小海獺',
      element: '💧 水系',
      elementClass: 'bg-sky-100 text-sky-700',
      img: 'assets/pets/otter.jpg',
      evo: ['assets/pets/otter2.jpg', 'assets/pets/otter3.jpg'],
      greeting: '咕嚕咕嚕～深呼吸吹個泡泡，專心其實很好玩！',
      evolutions: ['水滴小貝殼', '波浪泡泡獺', '蔚藍海神獺']
    },
    {
      id: 'fox',
      defaultName: '小橘狐',
      element: '🍂 森林火系',
      elementClass: 'bg-orange-100 text-orange-700',
      img: 'assets/pets/fox.jpg',
      evo: ['assets/pets/fox2.jpg', 'assets/pets/fox3.jpg'],
      greeting: '嗨！完成一個小任務就能幫我收集森林能量喔！',
      evolutions: ['葉子小橘狐', '暖陽靈狐', '九尾星火狐']
    },
    {
      id: 'dragon',
      defaultName: '雲朵龍',
      element: '☁️ 天空系',
      elementClass: 'bg-teal-100 text-teal-700',
      img: 'assets/pets/dragon.jpg',
      evo: ['assets/pets/dragon2.jpg', 'assets/pets/dragon3.jpg'],
      greeting: '我們一步一步來，慢慢飛也能到終點！',
      evolutions: ['棉花雲小龍', '晴空翼龍', '彩虹天穹龍']
    },
    {
      id: 'owl',
      defaultName: '星光鷹',
      element: '✨ 星光系',
      elementClass: 'bg-violet-100 text-violet-700',
      img: 'assets/pets/owl.jpg',
      evo: ['assets/pets/owl2.jpg', 'assets/pets/owl3.jpg'],
      greeting: '咕咕～準備好展開今天的專注冒險了嗎？',
      evolutions: ['星塵小雛鷹', '月光智慧鷹', '銀河大法師']
    },
    {
      id: 'mechrex',
      defaultName: '機械飛天暴龍',
      element: '🤖 機械鋼鐵系',
      elementClass: 'bg-cyan-100 text-cyan-800',
      img: 'assets/pets/mechrex.jpg',
      evo: ['assets/pets/mechrex2.jpg', 'assets/pets/mechrex3.jpg'],
      greeting: '嗶嗶～專注引擎啟動！跟我一起飛向任務終點吧！',
      evolutions: ['小齒輪暴龍', '噴射鋼鐵龍', '星際機械霸王龍']
    }
  ],

  CHEER_MESSAGES: [
    '「你現在做得超棒的，繼續保持！」',
    '「一次只做這一件事情，你可以的！」',
    '「時間一點一點前進，我也陪著你喔！」',
    '「哇～你好專心，我感覺快要進化了！」'
  ],

  getXpNeeded(level) {
    return 80 + (level - 1) * 40;
  },

  getEvolutionStage(level) {
    if (level >= 5) return 3;
    if (level >= 3) return 2;
    return 1;
  },

  // v6.2 進化外觀：階段 2 用 evo[0]、階段 3 用 evo[1]，圖片還沒到就先用原本的圖
  getStageImg(spec, stage) {
    if (!spec) return '';
    if (stage === 2 && spec.evo && spec.evo[0]) return spec.evo[0];
    if (stage >= 3 && spec.evo && spec.evo[1]) return spec.evo[1];
    return spec.img;
  }
};
