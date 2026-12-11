# 星寵專注冒險 (FocusPet v5.0) — 模組化專案結構

這份專案已將「畫面」、「寵物圖鑑與圖片」、「任務與衣櫥資料」、「雲端同步」與「主程式邏輯」拆開，未來擴充新寵物、新服飾或新任務時，不需要再改動龐大的單一 HTML 檔案！

## 資料夾結構
- `index.html`：主頁面骨架（只負責排版與元件結構）
- `css/style.css`：動畫與視覺樣式
- `assets/pets/`：6 隻星寵的獨立圖片（`sprout.jpg`、`spark.jpg`、`otter.jpg`、`fox.jpg`、`dragon.jpg`、`owl.jpg`）
- `data/pets.js`：寵物圖鑑、屬性、三階段進化名稱與鼓勵台詞（未來新增寵物改這裡即可）
- `data/items.js`：每日作息任務、獎勵加分任務、心願範本與 4 大分區衣櫥／互動玩具資料
- `js/sync.js`：Firebase Firestore 家庭雲端即時同步與版本向前遷移模組
- `js/app.js`：主程式互動邏輯

## 上傳至 GitHub Pages
將解壓縮後的全部檔案與資料夾（`index.html`、`css/`、`data/`、`js/`、`assets/`）一起上傳到 GitHub 專案根目錄，等待約 1 分鐘即可在 GitHub Pages 看到最新版本。
