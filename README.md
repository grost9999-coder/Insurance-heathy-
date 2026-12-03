# 保單健檢（獨立版）

單一檔案 `www/index.html`，不依賴 Claude；客戶與保單資料可離線使用。OCR 首次使用需網路載入辨識程式及繁體中文/英文語言模型。

- 客戶與保單資料存在這個裝置的 localStorage，所有編輯會自動儲存
- 客戶、保單、險種、保障金額、備註、逐年身故保障都可新增、編輯、刪除
- 對照圖片及 OCR 都在瀏覽器本機處理，不上傳至本應用伺服器
- 缺口頁以圖表比較各項現有保障與估算目標，並依客戶資料、收入、負債及家庭責任產出個人化優先檢視報告，可列印或另存 PDF
- 可匯出與匯入備份（JSON）
- 單一客戶的報告可用密碼加密（AES-GCM、PBKDF2），客戶在「客戶檢視」貼上分享碼與密碼開啟
- 保單頁可一次選取多張圖片，於瀏覽器端以繁體中文/英文 OCR 辨識並整理成保單草稿；可逐張查看批次進度、核對與修改資料，再匯入計算保障與缺口；OCR 會推測醫療、意外、壽險等分類及主約/附約，所有推測均可在匯入前編輯。商品候選採保守篩選；無法可靠辨識時留空並提示人工補填，避免將公司名稱或條款文字列為險種
- 影像會先在本機縮放與對比增強；低信心圖片再以 Otsu 二值化和 Tesseract 自動版面模式重試，並依信心度挑選結果；辨識及影像處理均在瀏覽器本機執行
- OCR 初次使用時需要網路載入辨識引擎與語言模型；圖片辨識於瀏覽器本機執行，不會上傳至本應用伺服器

## 直接當網頁用
把 `www/` 放到任何靜態網站空間（GitHub Pages 即可）。

## 包成 iOS App（Capacitor）
需要 Mac、Xcode，以及已付費的 Apple Developer 帳號。

```bash
cd policy-checkup-app
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/ios
npx cap init "保單健檢" com.yourname.policycheckup --web-dir=www
npx cap add ios
npx cap sync ios
npx cap open ios        # 在 Xcode 設定 Team、Bundle ID，然後 Archive 上傳
```

## 上架前要處理的事
1. **匯出檔案**：iOS 的 WebView 不支援網頁式下載。匯出備份與分享檔要改用
   `@capacitor/filesystem` 加 `@capacitor/share`，改寫 `index.html` 裡的 `saveFile()`。
2. **資料保存**：localStorage 在極少數情況下可能被系統清除。正式版建議改存
   `@capacitor/preferences` 或 SQLite，並保留匯出備份。
3. **個資**：客戶保單屬個人資料。上架時隱私權說明要寫明資料只存在使用者裝置，
   也建議加 App 鎖（Face ID）。
4. **客戶檢視**：客戶若不安裝 App，可把 `www/` 發布成網頁，客戶開啟網址後加 `#view` 即可。
