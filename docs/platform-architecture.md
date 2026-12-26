# 保單健檢平台：權限與部署狀態

更新：2026-12-26（臺北）

Supabase 資料庫與帳號刪除服務已實際部署；App 雲端入口仍關閉，等待正式驗證信寄送、管理員指定及會員實際登入驗收。Apple 訂閱、業務資格查核營運流程與新版 iOS binary 尚未完成，不能把資料庫部署視為平台已正式上線。

## 已實作的使用規則

| 功能 | 一般用戶 | 免費業務 | 已核驗且有效訂閱業務 | 管理員 |
|---|---|---|---|---|
| 整理本人／家人／已同意的客戶保單 | 免費，合計 5 份健檢 | 免費，合計 5 份健檢 | 同樣 5 份 | 不取得他人保單 |
| 公開發問 | 可，需同意公開與審核 | 可 | 可 | 可 |
| 回覆公開問題 | 不開放 | 不開放 | 可，需審核 | 可，需審核 |
| 地區業務名錄 | 可查詢 | 不曝光 | 主動同意後曝光縣市 | 可審核資格 |
| 開啟私訊 | 用戶主動聯絡可接洽業務 | 不能主動建立他人的對話 | 接收／回覆用戶開啟的對話 | 不取得他人私訊 |
| 查看私訊 | 自己參與的對話 | 非接收業務角色的自有對話 | 自己參與且訂閱有效 | 不取得他人私訊 |

一份健檢可有多張主約／附約。家人與業務客戶共用 5 份上限，不是各 5 份。舊資料超過 5 份會保留、可看與匯出，暫停新增。配額在官方 App 的新增／還原／上傳流程檢查；雲端收到加密資料與宣告份數，資料庫無法檢查密文內實際有幾份紀錄。若要防止修改版客戶端繞過商業配額，下一階段須改成逐份加密的固定 5 個雲端槽位，不能宣稱目前已防止配額作弊。

業務到期後停止曝光，不能看或發送接收業務身分的訊息；用戶仍可查看自己的對話紀錄，但不能繼續向到期業務傳新訊息，避免訊息被付費牆擋住而誤以為有人接洽。封鎖雙向禁止新訊息。

## 裝置私密資料庫

- `www/private-vault.js` 使用原生 Web Crypto AES-GCM 256；PBKDF2 SHA-256 600,000 次；每個資料庫隨機 16-byte salt，每次寫入隨機 12-byte nonce。
- 所有客戶姓名、備註、保單、需求、給付、OCR 原文一起加密。金鑰不可匯出，只存在目前 App 記憶體，不存登入 token 或密碼到 localStorage。
- 首次使用需設定至少 12 個字元的密碼；沒有身分證號碼預設密碼。會員帳號密碼與本機資料庫密碼獨立。
- 舊 `policy-checkup-clients-v2` 資料須勾選遷移。寫入密文、確認能解密且讀回一致後才移除舊明文。失敗保留舊資料。
- 變更密碼需先驗證舊密碼。舊備份仍用舊密碼；無密碼找回機制，使用者必須保留密碼與加密備份。
- 5 分鐘無操作、背景超過 2 分鐘上鎖。短暫開啟相機／檔案選擇器不立即鎖定。上鎖清空頁面並重新載入，避免留下私人報告畫面；不保證 JavaScript GC 或作業系統截圖的記憶體抹除。
- 加密備份匯入先完整驗證再一次寫入；失敗不覆寫原紀錄。
- 關閉雲端設定時可使用本機加密整理；沒有假會員、假訂閱或假送信成功。

限制：網頁 localStorage 可能遭系統清除／容量不足。使用者必須保留備份。裝置解鎖時的 XSS、惡意擴充套件、螢幕錄影、越獄或已控制裝置，均無法由資料庫加密消除。不能承諾 100% 不外洩。前端公開程式與商品目錄不具防抄保證，私人資料不可寫進 GitHub、商品目錄或公開站台。

## 雲端資料邊界

Supabase Auth 發行的 JWT 才可取得帳號資料。Session 僅記憶體保存。所有公開 schema 新表均啟用 RLS 並限制欄位權限；角色與訂閱不能由 user_metadata、localStorage、網址參數或客戶端更新。

- `policy_vaults`：只接收裝置產生的加密備份，owner-only RLS，管理員沒有他人讀取 policy。手動上傳／下載，非背景同步；revision 比對防止舊裝置覆蓋新版本。金鑰與密碼不上傳。
- `member_preferences`：本人私人縣市。`advisor_profiles`：業務同意公開的服務縣市，與私人所在地分開。
- `advisor_entitlements`：只能可信任伺服器寫入；後台人工核驗資格，訂閱由 Apple server verification 決定狀態與期限。目前無自助開通、無假付款按鈕。
- `insurance_questions/answers`：公開內容必須勾選同意，先 pending 再由管理員核准。常見電話／email／身分證 pattern 伺服器與前端先擋，仍需人工審核，不是完整的個資偵測器。
- `insurance_threads/messages`：用戶主動建立；只供參與者，管理員沒有一般私訊讀取權限。此訊息服務不是端對端加密；平台維運／資料庫持有人仍可能存取儲存內容。UI 明確不鼓勵上傳病歷／證號／保單照片，暫不開放附件。保單用現有密碼加密快照分享，對方已下載的內容無法遠端撤回。
- 檢舉、封鎖、問答／私訊 rate limit 已有 schema 與 UI。管理員只能檢視檢舉原因與目標代號，不會自動取得完整私訊。正式營運須有人處理檢舉、資格、停權與刪除請求，不能只上線無人管理。
- `delete-account` Edge Function 以已驗證的最近登入使用者 ID 刪除，service role 只存在 server environment。刪除帳號 cascade 移除雲端保單、名片、內容與相關對話；不會刪除裝置／他人下載的備份，也不等於取消 Apple 訂閱。

## 縣市自動填入

`www/county-boundaries.geojson` 已收錄內政部國土測繪中心 `COUNTY_MOI_1140318` 的 22 縣市界線（來源：https://data.gov.tw/dataset/7442，政府資料開放授權條款－第1版）。`county-boundaries-source.json` 記錄來源 ZIP／轉換結果 SHA-256、投影與版本；`scripts/convert-county-boundaries.py` 可重製轉換。採 Shapely 2.1.2 保留拓樸簡化 0.00005 度，約數公尺，不能作為法律界址或精確地址判定。

使用者先同意，再經作業系統定位授權。`locateRegion` 只載入 App 隨附的縣市檔，在手機內做多邊形判定，**不把座標送到 Supabase 或第三方服務，也不保存座標**。只會在用戶按儲存時保存本人已核對的縣市。沒有定位授權、在國外、檔案載入失敗或邊界判定衝突時可手選，不猜城市。公開業務服務縣市仍須另外同意名片曝光。

已驗證 22 縣市數量與資料 hash，以及臺北、嘉義市／縣、雲林、臺南、高雄、澎湖、金門、連江的公開中心點。定位精度及縣市交界仍需本人確認。正式上線前應檢查官方是否已更新圖資。

## 2026-12-24 實際部署與檢查

- 已連接使用者建立的 `gdazgrcbkbsfqihkleve` 專案（eu-west-1）；部署前 public schema 與 Edge Functions 均為空，Auth 用戶數為 0。
- 已套用 `20261224091311_policy_platform_foundation` 與 `20261224091530_platform_api_hardening` migrations（本機檔名與遠端 migration history 對齊），11 張資料表全部啟用 RLS。內部授權／封鎖／名錄查詢實作放在 private schema；公開 RPC 使用 SECURITY INVOKER 包裝，匿名沒有 EXECUTE 權限。
- 已部署 `delete-account` v1。函式自行呼叫 Auth 驗證使用者，刪除前撤銷所有 refresh sessions；現有 access JWT 不會因登出立刻失效，帳號刪除後的資料由 FK cascade 移除，不應宣稱登出等於立即撤銷所有 JWT。尚未以真實 Email 帳號驗收完整刪除流程。
- `supabase/tests/live_isolation.sql` 已在遠端執行：本人可讀自己的加密備份，跨帳號讀寫與私人地區、未審核問題、免費業務回覆、未開放接洽業務私訊、匿名讀取與 RPC、客戶端偽造訂閱均被阻擋。合成用戶與資料只存在於同一交易並 ROLLBACK，執行後 Auth 用戶、備份與問題均為 0。
- 實際 HTTPS 檢查：Auth settings 200，Email 啟用且需驗證；匿名讀取保單 401；未登入呼叫刪除帳號 401。未發送任何驗證信，未假冒已完成會員收信測試。
- Supabase security／performance／health 檢查（warning 以上）均 complete、issues 空。這是當次設定與查詢檢查結果，並非滲透測試或零風險保證。
- `www/platform-config.js` 已填入公開 project URL 與 publishable key，沒有 service role／secret key；`enabled:false` 保留，避免尚未驗收的寄信與營運入口提前開放。

## 管理員信箱預留（2026-12-26 核對）

- `20261224100413_verified_staff_invitation.sql` 已部署；邀請放在未公開的 private schema，啟用 RLS 並撤銷匿名與登入會員的讀寫權限。
- 管理員信箱僅在遠端私有資料表預留，不放入公開程式、文件或前端設定。當次預留期限為 2027-01-07 18:04（臺北）。
- Auth 確認 Email 後，受信任的資料庫 trigger 才兌換一次邀請並加入 platform_staff。未驗證、匿名、過期與已使用邀請無法升權；刪除帳號後重註冊不會自動重得舊邀請。
- 本機測試已驗證升權條件、到期、單次使用與邀請私密性；2026-12-26 遠端交易回滾測試已驗證未確認 Email 時無權限、確認後可啟用。合成用戶與邀請不留存。
- 真實管理員尚未註冊 App 會員，尚未發送驗證信。會員入口仍關閉，待寄信與返回網址設定、真實註冊驗收；不可宣稱已能登入。

## 會員驗證流程整備（2026-12-26）

- 已透過 Google → GitHub 登入 Supabase 後台；這是專案管理登入，不代表已建立 App 會員或取得 platform_staff。
- 後台 Site URL 仍為 localhost，SMTP 未啟用。當前 Supabase UI 明示必須設定 custom SMTP 才能編輯信件模板，因此兩份 OTP 模板先保存在 `supabase/templates/`，尚未套用到實際寄送服務。
- 已新增註冊驗證碼重寄；同一欄位可輸入註冊或登入碼。寄送成功回應只代表請求受理，不保證收件匣已送達。
- `www/auth-confirmed.html` 提供手機可讀的返回說明；`auth-confirmed.js` 立即從網址移除 code／fragment，不保存、不記錄、不轉送憑證。它不會交換 session，也不會僅憑網址內容宣稱信箱已驗證。
- 雲端入口仍為 disabled；待確定寄信服務、套用模板及返回網址、實際收信與兩帳號登入隔離驗收後才開放。原有本機加密、五份健檢與保單辨識功能可獨立使用。
- 公開網頁第 5 版已成功發布：https://policy-checkup-friends-hanben.grost9999.chatgpt.site 。來源 Site commit efbaad61db76ce6cefe9e0361344c866c2c8eb42。沒有發布客戶資料或服務端秘密。
- Node 22 全部 103 項測試通過；實際瀏覽器已驗證私人資料庫入口及過期連結提示，網址片段在返回頁被移除。未做 iPhone 真機登入／收信驗收。

## 後續佈署次序（未完成項目）

1. 連接使用者持有的 Supabase，選擇合適區域；設定正式網域、郵件寄送、驗證碼信件模板（需包含 OTP token）、驗證信與登入 rate limit／CAPTCHA。
2. 資料庫 migrations 已套用；不得重跑初始 create table。接著以兩組實際會員帳號驗收註冊、登入、收信與加密備份往返；遠端交易隔離及本機到期／衝突回歸已通過。
3. `delete-account` 已部署，待實際會員完整刪除驗收；真機確認本機縣市定位權限、交界／多島及失敗手選流程，並核對隨附的官方圖資版本。不得加入精確座標蒐集或 log。
4. 指定管理員帳號，建立業務資格查核、申訴與濫用處理規則。僅 server／SQL 管理者能寫 staff、entitlements。不得接受客戶端「付款成功」作為權限依據。
5. 在 App Store Connect 建立業務訂閱產品，決定月／年價格；接上 StoreKit 與 App Store Server API／通知，在伺服器驗證 app bundle、產品、交易、撤銷、期限與重播，再更新 entitlements。此步尚未寫入購買／驗證功能，不能讓實際付費者使用目前的空白購買流程。
6. `www/platform-config.js` 已填入 project URL 與公開 publishable key。禁止 service-role／secret key。所有服務、審核、刪除、訂閱驗證完成並通過測試後，才把 enabled 改為 true。
7. 更新隱私政策、使用者條款、保險諮詢／招攬揭露、App 隱私標籤、定位權限說明；帳號刪除、訂閱恢復／管理、退訂處理與客服需真實可用。上架前另做臺灣法規與保險公司合規審核。
8. Node 22 `npm ci`、`npm test`，Capacitor sync、真機回歸、TestFlight 新 build，再正式發布。網頁已更新至第 5 版；這次尚未建立 iOS IPA／TestFlight 新建置。

## 本次測試範圍

- 原有 OCR／主附約辨識、條款、案例、給付盤點測試仍保留。
- Web Crypto 真實加解密、錯誤密碼／竄改、遷移失敗保留、備份、新密碼、寫入排序。
- 正式 HTML 啟動與資料庫 gate 的 JSDOM 整合測試：家庭與客戶隔離顯示、客戶同意、5 份上限、密文儲存、缺少元件時停止讀取。
- PGlite 真正 PostgreSQL RLS 測試：跨帳號、管理員、無效與到期訂閱、已封鎖、匿名、直接偽造權限、公開審核、私訊、rate limit、雲端 revision 衝突。
- 縣市多邊形／洞／多島／查無／衝突，以及官方 22 縣市檔案、hash、9 個公開中心點測試；不是所有道路與縣市交界的全面精度驗證。
- Supabase Email 收信、Edge Function 真實登入後刪除、StoreKit、Apple 審核與真機定位仍需驗收；已完成匿名 Edge Function 阻擋與遠端 RLS，但不可用這些取代完整會員實測。此環境未能下載 Chromium 測試執行檔（網路拒絕），因此沒有宣稱已完成瀏覽器視覺／iPhone 真機驗收。
