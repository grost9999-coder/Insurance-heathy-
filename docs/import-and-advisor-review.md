# 匯入與業務健檢流程修正

起點為 d0d0db3。使用者截圖顯示 OCR 草稿仍在、保單清單空白。未提供該次原始 OCR 文字與裝置錯誤記錄，無法證明單一根因；程式檢查確認存在：驗證訊息只出現在長表單上端、缺少部分保費就整份阻擋、localStorage 例外被吞掉後仍標已儲存。這些路徑均已重現與測試。

## 資料與畫面

- 匯入按鈕旁顯示驗證與儲存結果；缺號碼聚焦欄位。使用者明確勾選後可存待補號碼保單，無號碼紀錄不互相合併。被保險人不符且取消時也顯示原因。
- 缺少部分分項保費可建檔；原表合計保費另記 reportedPremiumTotal，不分攤至險種、不把未知保費當 0，年繳化仍為待確認。完整分項與合計矛盾時仍擋住並顯示原因。
- 本機寫入失敗或即時雲端寫入失敗時回復原保單陣列、保留草稿，不報成功。成功才清除該份草稿並更新保單、總覽及缺口。
- 保障欄位以可展開區塊顯示，保留金額上下限；明確保障標籤才可轉成保障，保額／計劃不當作理賠。區間、重大疾病與重大傷病分開；多欄金額不擅自視為合計，衝突值保留未知。
- 總覽與缺口明列建檔張數及待補資料。重新開啟客戶及全新 jsdom app session 可回復本機資料。
- 分享 payload 保留 assumptionsConfirmed，避免已確認的需求假設在客戶檢視時遺失。舊分享碼沒有此欄仍保留待確認。

## 業務摘要與案例

新增 policy-review.js，依本次建檔保單的 cov 記錄列出保障與來源、待補項目、條件式加保方向，以及住院、醫材、意外門診、癌症與手術的討論情境。

- 未讀到不是 0。加保方向只針對所有建檔保單均確認為 0 的項目，或需求假設已確認且一般身故保障資料完整的估算缺口。其他情形先補資料，不自行指定投保金額或商品。
- 案例均為通用、條件式討論，並非已讀個別保單條款後做的核賠；列出可能給付條件、不給付條件、對應資料與待核條件。未辨識到對應保障時明確註記無法判定。不能以商品名稱產生除外責任或等待期，也不承諾理賠。
- 表列金額合計只供盤點，各保單收據與給付限制仍須獨立核對。重大疾病、重大傷病、癌症一次金不能無條件當成同一種保障。

一般原則參考（未當成個別商品條款）：
https://law.fsc.gov.tw/LawContent.aspx?id=FL040352
https://law.lia-roc.org.tw/Law/Content?lsid=FL040403
https://law.lia-roc.org.tw/Law/Article?lawno=2&lsid=FL056877

## 驗證界線

自動測試使用合成 OCR 文字與 mock 原生辨識，包含匯入後總覽與缺口金額、上下限、儲存失敗回復、保費不完整、明確允許待補號碼、重新開啟、全新 app session 本機還原與案例／建議不得把未知當缺保障。未以使用者的真實照片在 iPhone 重跑 OCR，亦未執行 Xcode／正式 TestFlight 上傳，因此不宣稱 App 已達完美或實機已生效。

## Insured identity import correction

A reported import rejection had a correctly read holder but an insured field populated with the printed heading for age. Names of holders and insured people are different roles, so holder equality cannot establish the report subject.

- OCR person extraction now rejects printed headings (age, sex, name, occupation, etc.) as names and stops at adjacent identity labels.
- Identity comparisons normalize Unicode compatibility, spacing and zero-width characters, avoiding mismatches from visually identical names.
- The import draft shows current report subject, insured and holder together. A user can explicitly confirm from the original that the insured is the current subject; this fills only the insured draft field, not other records or another person's profile.
- A genuine insured mismatch now gives an inline error and focuses the insured field rather than relying on a browser confirm popup that may be cancelled by an embedded browser.
- Unknown insured remains unknown unless the user supplies or explicitly confirms a name. Holder is never automatically substituted.
- The screenshots also show unselected main coverage; the existing independent requirement to choose the actual main contract remains.

Tests use fictitious identities; no customer's name, number or screenshots are added to the repository. This fixes name parsing and import behavior, not general OCR accuracy or product-name misreads.
