# 拍照與圖片選取檢視

本次來源為 main 1648a54。既有功能只有 `multiple` 圖片檔案選取器，無獨立拍照入口、無個別移除；只依 MIME 過濾，會略過 MIME 空白但具有有效副檔名的照片。同一批重複檔案未更新 seen 集合。原生 Vision 先在 UI 執行緒完整解碼 UIImage，且產生 iOS 的流程未補用途字串。

## 改動

- 分開「拍攝保單」（capture=environment，單張）與「從相簿／檔案選圖」（可多張）。瀏覽器／WKWebView 決定系統選取介面，不保證所有瀏覽器遵循 capture 提示。
- 共用本次圖片佇列；以名稱、大小、最後修改時間排除重複。這是檔案 metadata 去重，非視覺內容去重。
- 支援空 MIME 且具有常見圖片副檔名的檔案；不支援的檔案、空檔、過大檔案均說明原因。每批上限 12 張、80 MiB，單張 20 MiB。
- 各張縮圖顯示順序與移除鈕，移除／清除釋放 object URL。離開客戶會清除圖片及辨識草稿，原圖不會保存為附件。取消系統選取器不清空既有圖片。
- 辨識中禁止新增、移除或清除，另有取消辨識；當前原生要求可能仍在執行，回傳後立即丟棄並停止下一張，不建立保單。
- iOS 建置以 plistlib 將相機與選取照片用途字串加入 generated Info.plist，不動 bundle 等既有鍵。未要求麥克風或自動儲存相簿權限。
- 原生 Vision 在背景使用 ImageIO 下採樣到最長邊 3200，處理 EXIF 方向後以 up 傳入 Vision；避免在主執行緒解碼高解析度相片。HEIC 支援依系統 ImageIO 解碼，不宣稱所有瀏覽器支援 HEIC。

Apple 用途字串參考：
https://developer.apple.com/documentation/bundleresources/information-property-list/nscamerausagedescription
https://developer.apple.com/documentation/bundleresources/information-property-list/nsphotolibraryusagedescription

## 驗證界線

Node/jsdom 測試涵蓋相簿與相機入口共用佇列、空 MIME HEIC 接受、同批與跨批 metadata 去重、單張移除、張數／容量限制、選取取消、原生辨識延遲回傳時取消、權限 plist 產生及原有 OCR 匯入流程。測試中的原生辨識使用 mock，不代表真實照片的 OCR 品質測試。

此環境無法執行 Xcode／iPhone 相機實機測試，Swift 變更需由 Codemagic 的 Xcode 建置驗證；本次未宣稱已產生 IPA 或上傳 TestFlight。

實機檢查：首次相機授權、拒絕後從設定恢復、相簿取消、拍攝後重拍、高解析度 HEIC、橫直方向、多頁辨識、切換客戶、取消辨識、原圖與解析欄位核對。圖片須由本人在裝置上選取，不自動上傳客戶照片作為測試。
