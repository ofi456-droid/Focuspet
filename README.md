## v6.6 新功能：研究報告 Quick wins（具體讚美、年齡任務量、睡前降溫升級、觸控放大、星寵永不改動承諾）
- 語音讚美具體化：完成任務時輪換 10 句具體讚美（「你自己把刷牙完成了，好厲害！」），語音唸出來，不再只說「好棒」。
- 任務量年齡模式（家長控制台）：4–5 歲每天 3 項核心、6–7 歲 4 項、8–9 歲 5 項；主線以外的任務自動移到加分區，做好一樣有星幣。
- 睡前降溫升級：21:00 後畫面蓋暖色暗膜、音量減半、許願池休息；22:00 後寵物睡著了（圖片變暗＋晚安招呼）。
- 觸控／字體放大：Now 卡片「開始做」「我完成了！」與摸摸頭、玩玩具、清單按鈕都加大到約 56px 以上，間距拉開，減少誤觸。
- 星寵永不改動承諾：家長控制台明示，已得到的星寵、外觀、進化造型未來任何更新都不會改動或拿走。

# 星寵專注冒險 (FocusPet v6.6) — 模組化專案結構

這份專案已將「畫面」、「寵物圖鑑與圖片」、「任務與衣櫥資料」、「雲端同步」與「主程式邏輯」拆開，未來擴充新寵物、新服飾或新任務時，不需要再改動龐大的單一 HTML 檔案！

## v5.3 新功能：一次只看一步 + 動一動 + 睡前降溫（P0-2 / P0-4 / P0-6）
- Now/Next 模式預設開啟：一次只放大顯示現在這一步＋下一步，其餘收成小點點，有語音「再聽一次」按鈕。
- 每完成 2 步自動跳出「動一動 30 秒」（跳 10 下／推牆／原地跑），動了才能更專心。
- 21:00 後睡前降溫模式：App 顯示睡覺橫幅，寶箱鎖住，只剩呼吸和聽故事。
- 轉換預告：完成任務後會提示下一步，減少切換崩潰。

## v5.2 新功能：即時獎勵（P0-1）
- 孩子點「完成了」當下立刻給星幣、寵物反應、音效，不再等家長蓋章。
- 家長蓋章改為「加碼讚美」：+2 星幣＋一句具體讚美，晚蓋也沒關係，家長模式也能補蓋。
- 「不用加碼」只是不再提醒，不扣分、不退回。舊的待審任務會自動轉成已完成，不會卡住。

## v5.1 新功能：公開許願池（不用家庭碼）（不用家庭碼）
- 「🪄 許願新寵物／新玩具」改成公開許願池，所有玩家共用一個池子，不用輸家庭碼就能許願、看到別人的點子、按讚。
- 家庭私人資料（任務、星幣、寵物、現實獎勵）仍走家庭碼同步，不受影響。
- 公開池只存：標題、分類、圖示、建立時間、讚數、是否已實現，不存小孩名字、家庭碼等個人資料。
- 每台裝置對同一點子只能按讚一次，讚數高的點子優先做。
- 家長／開發者可以在家長模式把點子標成「已實現」或刪除。

## 資料夾結構
- `index.html`：主頁面骨架（只負責排版與元件結構）
- `css/style.css`：動畫與視覺樣式
- `assets/pets/`：7 隻星寵的獨立圖片（`sprout.jpg`、`spark.jpg`、`otter.jpg`、`fox.jpg`、`dragon.jpg`、`owl.jpg`、`mechrex.jpg`（機械飛天暴龍））
- `data/pets.js`：寵物圖鑑、屬性、三階段進化名稱與鼓勵台詞（未來新增寵物改這裡即可）
- `data/items.js`：每日作息任務、獎勵加分任務、心願範本與 4 大分區衣櫥／互動玩具資料
- `js/sync.js`：Firebase Firestore 家庭雲端即時同步＋公開許願池模組，與版本向前遷移
- `js/app.js`：主程式互動邏輯

## 上傳至 GitHub Pages
將解壓縮後的全部檔案與資料夾（`index.html`、`css/`、`data/`、`js/`、`assets/`）一起上傳到 GitHub 專案根目錄，等待約 1 分鐘即可在 GitHub Pages 看到最新版本。

## 公開許願池 Firestore 規則（重要：一定要在 Firebase Console 發佈，否則公開池會連不上）
到 Firebase Console → Firestore Database → 規則，加入以下規則後按「發佈」：

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // 家庭私人資料：維持原本的規則
    match /families/{code} {
      allow read, write: if true;
    }
    // 公開許願池：不用家庭碼，任何人都能讀、許願、按讚
    match /public_game_ideas/{ideaId} {
      allow read: if true;
      allow create: if request.resource.data.title is string
        && request.resource.data.title.size() >= 1
        && request.resource.data.title.size() <= 80
        && request.resource.data.category in ['pet', 'toy', 'outfit'];
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['likes', 'done']);
      allow delete: if true;
    }
  }
}
```

注意：公開池是公開的，任何人都能看到、新增、按讚。請提醒孩子不要在願望裡寫名字、電話、地址等個人資料。如果之後要更嚴格（例如只有登入才能刪除），再把 `allow delete` 改成需要驗證。
