(function (root) {
  "use strict";
  const text = (tag, value, cls) => {
    const n = document.createElement(tag);
    n.textContent = value;
    if (cls) n.className = cls;
    return n;
  };
  const btn = (label, run) => {
    const b = text("button", label, "btn");
    b.type = "button";
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await run();
      } finally {
        b.disabled = false;
      }
    });
    return b;
  };
  const field = (host, label, type = "text", value = "") => {
    const l = text("label", label),
      input = document.createElement(
        type === "textarea"
          ? "textarea"
          : type === "select"
            ? "select"
            : "input",
      );
    if (!["textarea", "select"].includes(type)) input.type = type;
    input.value = value;
    l.append(input);
    host.append(l);
    return input;
  };
  const check = (host, label) => {
    const l = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.style.width = "auto";
    l.append(input, document.createTextNode(" " + label));
    host.append(l);
    return input;
  };
  const regions = (host, label, all = false) => {
    const s = field(host, label, "select");
    if (all) s.append(new Option("全部縣市", ""));
    else s.append(new Option("請選擇縣市", ""));
    for (const r of PolicyPlatform.REGIONS) s.append(new Option(r, r));
    return s;
  };
  function modal(title) {
    const d = document.createElement("dialog");
    d.className = "platform-panel";
    d.style.width = "min(94vw,900px)";
    d.append(text("h2", title));
    d.append(btn("關閉", () => d.close()));
    const content = document.createElement("div"),
      status = text("p", "", "platform-status");
    status.setAttribute("role", "status");
    d.append(content, status);
    document.body.append(d);
    d.onclose = () => d.remove();
    d.showModal();
    return { d, content, status };
  }
  const warn = (status, error) => {
    status.textContent = "操作未完成：" + (error?.message || "請稍後再試");
    status.classList.add("platform-error");
  };
  const safe = async (status, work) => {
    status.classList.remove("platform-error");
    status.textContent = "處理中…";
    try {
      await work();
    } catch (error) {
      warn(status, error);
    }
  };
  const privacyPattern =
    /[A-Z][12]\d{8}|09[\d -]{8,12}|[A-Z\d._%+-]+@[A-Z\d.-]+\.[A-Z]{2,}/i;
  root.PolicyPlatformUI = {
    mount({ vault, getClients, render, closeClient }) {
      let workspace =
          localStorage.getItem("policy-workspace-mode") || (getClients().some(c=>!c.workspace||c.workspace==="advisor")?"advisor":"family"),
        api = null,
        ent = null,
        dialog = null,
        accountOwner = null;
      if (!["family", "advisor"].includes(workspace)) workspace = "family";
      const toolbar = document.createElement("div");
      toolbar.className = "platform-toolbar";
      const home = document.querySelector("#v-home");
      home.querySelector(".bar-top").after(toolbar);
      const quota = text("p", "", "platform-note");
      quota.setAttribute("role", "status");
      toolbar.after(quota);
      const introduction = text("section", "", "platform-introduction");
      const introTitle = text("h2", ""), introDescription = text("p", "");
      const start = btn("", () => {
        document.querySelector("#newc").scrollIntoView?.({ behavior: "smooth", block: "center" });
        document.querySelector("#newc-name").focus();
      });
      start.classList.add("primary");
      introduction.append(introTitle, introDescription, start);
      quota.after(introduction);
      const consent = check(
        document.querySelector("#newc"),
        "我已取得這位客戶同意，為其建立並保存保單資料",
      );
      consent.parentNode.hidden = workspace !== "advisor";
      const modeButtons = [];
      const modeChooser = text("nav", "", "platform-role-grid");
      modeChooser.setAttribute("aria-label", "切換一般用戶或業務員使用方式");
      toolbar.append(modeChooser);
      for (const [key, label] of [
        ["family", "一般用戶｜自己與家人"],
        ["advisor", "業務員｜客戶資料庫"],
      ]) {
        const b = btn(label, () => {
          workspace = key;
          localStorage.setItem("policy-workspace-mode", key);
          consent.checked = false;
          dialog?.close();
          applyLabels();
          render();
        });
        b.setAttribute("aria-pressed", String(workspace === key));
        b.dataset.workspace = key;
        b.classList.add("platform-role-card");
        modeButtons.push([key, b]);
        modeChooser.append(b);
      }
      const community = btn("問答・業務名錄・私訊", () => openPlatform());
      toolbar.append(community);
      if (vault) toolbar.append(
        btn("變更資料庫密碼", () => vault.changePassword()),
        btn("立即上鎖", () => vault.lock()),
      );
      else {
        toolbar.append(text("p", "目前免密碼使用，保單僅保存在此裝置，未加密。", "platform-note"));
        if (root.PolicyPrivateVault && new PolicyPrivateVault.Vault(localStorage).exists())
          toolbar.append(btn("讀取原有加密資料", () => PolicyVaultUI.recoverToLocal({onRecovered: () => location.reload()})));
      }
      function applyLabels() {
        const family = workspace === "family";
        introTitle.textContent = family ? "自己與家人的保障，一起看懂" : "客戶的保障與需求，一次整理";
        introDescription.textContent = family
          ? "新增本人或家人，再拍照或上傳保單；核對辨識結果後，查看保障內容、保費、待補資料與理賠情境。"
          : "取得客戶同意後建立健檢，拍照整理主約與附約，盤點保費與需求，並產生加密分享報告。";
        start.textContent = family ? "新增本人或家人的健檢" : "建立客戶保單健檢";
        community.textContent = family ? "會員・保險問答・找業務員" : "會員・問答與業務服務";
        home.querySelector(".eyebrow").textContent = family
          ? "我與家人的保障"
          : "客戶保單資料庫";
        home.querySelector("h1").textContent = family
          ? "我的保單健檢"
          : "保單健檢工作台";
        document.querySelector("#nm-edit").firstChild.textContent = family
          ? "成員姓名"
          : "客戶姓名";
        document.querySelector("#ex-add").hidden = true;
        modeButtons.forEach(([key, b]) =>
          b.setAttribute("aria-pressed", String(workspace === key)),
        );
        consent.parentNode.hidden = workspace !== "advisor";
        const input = document.querySelector("#newc-name");
        input.parentNode.firstChild.textContent =
          workspace === "family" ? "新增自己或家人" : "新增客戶";
        input.placeholder =
          workspace === "family" ? "本人或家人姓名" : "客戶姓名";
        document.querySelector("#q").placeholder =
          workspace === "family" ? "搜尋家庭成員" : "搜尋客戶姓名";
        document.querySelector("#q").setAttribute("aria-label", family ? "搜尋家庭成員" : "搜尋客戶姓名");
        document.querySelector("#del-client").textContent = family ? "刪除此成員的健檢" : "刪除此客戶的健檢";
        document.querySelector("#back").textContent =
          workspace === "family" ? "← 全部家人" : "← 全部客戶";
      }
      applyLabels();
      async function passwordDialog(title = "輸入備份檔的密碼") {
        return new Promise((resolve, reject) => {
          const { d, content, status } = modal(title),
            form = document.createElement("form");
          content.append(form);
          const p = field(form, "備份密碼", "password");
          p.autocomplete = "current-password";
          p.required = true;
          const submit = text("button", "解密備份", "btn primary");
          submit.type = "submit";
          form.append(submit);
          let done = false;
          form.onsubmit = (e) => {
            e.preventDefault();
            done = true;
            const value = p.value;
            p.value = "";
            d.close();
            resolve(value);
          };
          d.onclose = () => {
            d.remove();
            if (!done) reject(Error("已取消備份匯入"));
          };
          p.focus();
        });
      }
      async function ensureAPI() {
        if (api) return api;
        if (!root.PolicyPlatform || !root.PolicyPlatformConfig?.enabled)
          throw Error(vault?"雲端會員平台尚未啟用；本機加密保單可繼續使用。":"雲端會員平台尚未啟用；本機保單整理可繼續使用。");
        api = new PolicyPlatform.Platform(PolicyPlatformConfig);
        return api;
      }
      async function openPlatform() {
        dialog?.close();
        const m = modal("保障交流平台");
        dialog = m.d;
        const { content, status } = m;
        content.append(
          text(
            "p",
            "一般用戶與業務員都能免費管理保單，自己、家人與客戶合計最多 5 份健檢，每份可包含多張保單。一般用戶可發問並主動聯絡業務；業務需訂閱並通過資格查核，才能回覆問答、列入地區名錄及接收新私訊。",
            "platform-note",
          ),
        );
        try {
          await ensureAPI();
        } catch (error) {
          content.append(text("p", error.message));
          content.append(
            text(
              "p",
              "尚未連接帳號、問答與訊息服務。這裡不會建立模擬會員或假裝已訂閱。",
              "platform-note",
            ),
          );
          return;
        }
        if (!api.user) {
          login(content, status);
          return;
        }
        await showMember(content, status);
      }
      function login(content, status) {
        if (root.PolicyPlatformConfig?.googlePilot) {
          const current = api, ownerDialog = dialog;
          const active = () => api === current && dialog === ownerDialog && ownerDialog.open;
          const google = btn("使用 Google 登入", () => safe(status, async () => {
            if (!root.Capacitor?.isPluginAvailable?.("PolicyGoogleAuth"))
              throw Error("請更新 App 後再使用 Google 登入");
            const bridge = root.Capacitor.registerPlugin("PolicyGoogleAuth");
            await current.googleLogin(options => bridge.login(options), active);
            if (active()) {
              status.textContent = "";
              await signedIn(content, status);
            }
          }));
          google.classList.add("primary");
          content.append(google, text("p", "登入只在本次開啟期間有效。保單不會自動上傳。雲端圖片辨識尚未開放，仍可使用本機辨識。", "platform-note"));
          return;
        }
        const form = document.createElement("form");
        content.append(form);
        const email = field(form, "電子郵件", "email"),
          password = field(
            form,
            "會員密碼（與裝置資料庫密碼分開）",
            "password",
          );
        email.required = true;
        email.autocomplete = "username";
        password.autocomplete = "current-password";
        const submit = text("button", "登入", "btn primary");
        submit.type = "submit";
        form.append(submit);
        form.onsubmit = (e) => {
          e.preventDefault();
          safe(status, async () => {
            await api.signIn(email.value.trim(), password.value);
            password.value = "";
            await signedIn(content, status);
          });
        };
        form.append(
          btn("建立免費帳號", () =>
            safe(status, async () => {
              const data = await api.register(
                email.value.trim(),
                password.value,
              );
              password.value = "";
              if (data.session) await signedIn(content, status);
              else status.textContent = "註冊申請已送出；請查看信箱，將信件內的驗證碼填入下方，完成信箱驗證。";
            }),
          ),
          btn("寄送登入驗證碼", () =>
            safe(status, async () => {
              await api.sendCode(email.value.trim());
              status.textContent = "驗證碼已寄出；請至信箱查看。";
            }),
          ),
          btn("重寄註冊驗證碼", () =>
            safe(status, async () => {
              await api.resendRegistrationCode(email.value.trim());
              status.textContent = "重寄申請已送出；請查看收件匣與垃圾郵件。";
            }),
          ),
        );
        const otp = field(form, "信箱驗證碼（註冊／登入）");
        otp.inputMode = "numeric";
        otp.autocomplete = "one-time-code";
        form.append(
          btn("使用驗證碼登入", () =>
            safe(status, async () => {
              await api.verifyCode(email.value.trim(), otp.value.trim());
              otp.value = "";
              await signedIn(content, status);
            }),
          ),
        );
        content.append(
          text(
            "p",
            "登入狀態只保留在目前開啟的 App 記憶體。保單不會因登入而自動上傳。",
            "platform-note",
          ),
        );
      }
      async function signedIn(content, status) {
        const uid = api.uid();
        if (accountOwner && accountOwner !== uid) {
          await api.signOut();
          throw Error("此工作階段已綁定另一個帳號；請先上鎖再切換。");
        }
        accountOwner = uid;
        await showMember(content, status);
      }
      async function showMember(content, status) {
        ent = await api.entitlement();
        content.replaceChildren(
          text("p", "已登入：" + api.user.email),
          text(
            "p",
            ent.staff ? "管理員" : ent.paid ? "已核驗訂閱業務" : workspace === "family" ? "一般用戶｜免費會員" : "業務工作台｜免費會員",
            "platform-badge",
          ),
        );
        if (root.PolicyPlatformConfig?.googlePilot) {
          const member = api;
          content.append(btn("檢查雲端辨識連線（不送出圖片）", () => safe(status, async () => {
            const result = await member.visionJobs({ action: "list" });
            if (!Array.isArray(result?.jobs)) throw Error("任務清單格式不符");
            status.textContent = "會員驗證與任務查詢成功。目前有 " + result.jobs.length +
              " 筆任務。雲端送件尚未開放，請使用本機辨識。";
          })));
        }
        const nav = document.createElement("nav");
        nav.className = "platform-tabs";
        nav.setAttribute("aria-label", "平台功能");
        const body = document.createElement("div");
        content.append(nav, body);
        const views = [
          ["公開問答", questions],
          ["地區業務", directory],
          ["我的私訊", threads],
          ["會員與隱私", settings],
        ];
        if (ent.staff) views.push(["管理審核", moderation]);
        for (const [label, view] of views)
          nav.append(
            btn(label, () =>
              safe(status, async () => {
                body.replaceChildren();
                await view(body, status);
                status.textContent = "";
              }),
            ),
          );
        await questions(body, status);
        status.textContent = "";
      }
      function reportControl(host, status, kind, id) {
        host.append(
          btn("檢舉", async () => {
            const r = modal("檢舉內容");
            const reason = field(
              r.content,
              "請說明原因（勿填私人保單資料）",
              "textarea",
            );
            r.content.append(
              btn("送出檢舉", () =>
                safe(r.status, async () => {
                  await api.report(kind, id, reason.value.trim());
                  r.status.textContent = "已送交管理員審核。";
                }),
              ),
            );
          }),
        );
      }
      async function questions(host, status) {
        host.append(
          text("h3", "問保險，不公開個資"),
          text(
            "p",
            "請用概括情境發問，不要填姓名、證號、電話、病歷或保單號碼。發問與回覆先經管理員審核，再公開。",
            "platform-note",
          ),
        );
        const form = document.createElement("form");
        host.append(form);
        const title = field(form, "問題標題"),
          body = field(form, "問題內容", "textarea"),
          consent = check(form, "我確認內容不含個資，並同意審核通過後公開。");
        title.maxLength = 120;
        body.maxLength = 4000;
        const send = text("button", "送出問題", "btn primary");
        send.type = "submit";
        form.append(send);
        form.onsubmit = (e) => {
          e.preventDefault();
          safe(status, async () => {
            if (privacyPattern.test(title.value + " " + body.value))
              throw Error("請移除聯絡方式或證號");
            await api.ask(
              title.value.trim(),
              body.value.trim(),
              consent.checked,
            );
            form.reset();
            status.textContent = "已送出，等待審核後公開。";
            send.disabled = true;
          });
        };
        const list = document.createElement("div");
        host.append(list);
        for (const q of await api.questions()) {
          const item = document.createElement("section");
          item.className = "platform-record";
          item.append(
            text("h4", q.title),
            text("p", q.body, "platform-message"),
            text(
              "p",
              q.status === "pending"
                ? "等待審核"
                : q.status === "hidden"
                  ? "已隱藏"
                  : "已公開",
              "platform-note",
            ),
          );
          item.append(
            btn("查看回覆", () =>
              safe(status, async () => {
                const existing = item.querySelector("[data-answers]");
                existing?.remove();
                const answers = document.createElement("div");
                answers.dataset.answers = "";
                item.append(answers);
                const rows = await api.answers(q.id);
                if (!rows.length) answers.append(text("p", "尚無公開回覆。"));
                for (const a of rows) {
                  const box = document.createElement("article");
                  box.append(
                    text("p", a.body, "platform-message"),
                    text(
                      "small",
                      a.status === "pending"
                        ? "待審核回覆"
                        : "保險說明，實際承保與理賠仍須核對契約",
                    ),
                  );
                  const advisor = await api.advisor(a.author_id);
                  if (advisor) {
                    box.prepend(
                      text(
                        "strong",
                        advisor.display_name + " · " + advisor.region,
                      ),
                    );
                    if (advisor.user_id !== api.uid())
                      box.append(
                        btn("私訊這位回覆業務", () =>
                          safe(status, async () => {
                            const thread = await api.startThread(
                              advisor.user_id,
                            );
                            await conversation(
                              host,
                              status,
                              thread.id,
                              advisor.user_id,
                            );
                          }),
                        ),
                      );
                  }
                  if (a.author_id === api.uid())
                    box.append(
                      btn("刪除我的回覆", () =>
                        safe(status, async () => {
                          await api.removePost("answer", a.id);
                          box.remove();
                          status.textContent = "已刪除。";
                        }),
                      ),
                    );
                  if (a.status === "published")
                    reportControl(box, status, "answer", a.id);
                  answers.append(box);
                }
              }),
            ),
          );
          if (q.status === "published") {
            reportControl(item, status, "question", q.id);
            if (ent.staff || ent.paid) {
              const answer = field(
                item,
                "回覆內容（勿索取敏感資料）",
                "textarea",
              );
              item.append(
                btn("送出回覆", () =>
                  safe(status, async () => {
                    if (privacyPattern.test(answer.value))
                      throw Error("請移除聯絡方式或證號");
                    await api.answer(q.id, answer.value.trim());
                    answer.value = "";
                    status.textContent = "回覆已送交審核。";
                  }),
                ),
              );
            }
          }
          if (q.author_id === api.uid())
            item.append(
              btn("刪除我的問題", () =>
                safe(status, async () => {
                  if (!confirm("刪除此問題與其回覆？")) return;
                  await api.removePost("question", q.id);
                  item.remove();
                  status.textContent = "已刪除。";
                }),
              ),
            );
          list.append(item);
        }
        if (!list.childElementCount)
          list.append(text("p", "尚無可顯示的問題。"));
      }
      async function directory(host, status) {
        host.append(
          text("h3", "找同地區的業務"),
          text(
            "p",
            "只顯示已同意公開服務縣市、完成資格查核且訂閱有效的業務。名錄排序不代表推薦或理賠保證。",
            "platform-note",
          ),
        );
        const region = regions(host, "服務縣市", true),
          list = document.createElement("div");
        host.append(list);
        async function load() {
          list.replaceChildren();
          for (const a of await api.advisors(region.value)) {
            const box = document.createElement("article");
            box.className = "platform-record";
            box.append(
              text("h4", a.display_name),
              text("p", a.region + " · 資格已核驗"),
              text("p", a.bio),
            );
            if (a.user_id !== api.uid())
              box.append(
                btn("我想私訊這位業務", () =>
                  safe(status, async () => {
                    const thread = await api.startThread(a.user_id);
                    await conversation(host, status, thread.id, a.user_id);
                  }),
                ),
                btn("封鎖", () =>
                  safe(status, async () => {
                    await api.block(a.user_id);
                    await load();
                    status.textContent = "已封鎖。";
                  }),
                ),
              );
            reportControl(box, status, "advisor", a.user_id);
            list.append(box);
          }
          if (!list.childElementCount)
            list.append(text("p", "此地區目前沒有可接洽的業務。"));
        }
        region.onchange = () => safe(status, load);
        await load();
      }
      async function threads(host, status) {
        host.append(
          text("h3", "由用戶主動開啟的私訊"),
          text(
            "p",
            "只供對話雙方查看。業務需訂閱有效才能閱讀與回覆；到期時暫停新訊息，原發問用戶仍可查看自己的紀錄。",
            "platform-note",
          ),
        );
        const list = await api.threads();
        if (!list.length)
          host.append(
            text("p", "尚無可查看的私訊。可從地區業務名錄主動聯絡。"),
          );
        for (const [i, t] of list.entries()) {
          const other = t.user_id === api.uid() ? t.advisor_id : t.user_id;
          host.append(
            btn("開啟對話 " + (i + 1), () =>
              safe(status, () => conversation(host, status, t.id, other)),
            ),
          );
        }
      }
      async function conversation(host, status, id, other) {
        host.replaceChildren(
          text("h3", "私人諮詢"),
          text(
            "p",
            "此訊息服務並非端對端加密。請不要傳身分證、病歷、地址或保單照片；可先談需求，必要時使用保單的「分享」功能，另外傳送加密分享碼與密碼。此處不辦理投保或收款。",
            "platform-note",
          ),
        );
        host.append(
          btn("返回私訊列表", () =>
            safe(status, async () => {
              host.replaceChildren();
              await threads(host, status);
            }),
          ),
          btn("封鎖對方", () =>
            safe(status, async () => {
              await api.block(other);
              host.replaceChildren(text("p", "已封鎖，雙方無法再傳送新訊息。"));
            }),
          ),
        );
        const history = document.createElement("div");
        host.append(history);
        async function load() {
          history.replaceChildren();
          for (const m of (await api.messages(id)).reverse()) {
            const row = document.createElement("article");
            row.className = "platform-record";
            row.append(
              text("small", m.sender_id === api.uid() ? "我" : "對方"),
              text("p", m.body, "platform-message"),
            );
            reportControl(row, status, "message", m.id);
            history.append(row);
          }
        }
        await load();
        const form = document.createElement("form");
        host.append(form);
        const body = field(form, "訊息內容", "textarea");
        body.maxLength = 2000;
        body.required = true;
        const send = text("button", "送出訊息", "btn primary");
        send.type = "submit";
        form.append(
          send,
          btn("重新整理訊息", () => safe(status, load)),
        );
        form.onsubmit = (e) => {
          e.preventDefault();
          safe(status, async () => {
            if (privacyPattern.test(body.value))
              throw Error("請勿傳送證號或聯絡方式；先談概括需求。");
            await api.send(id, body.value.trim());
            body.value = "";
            await load();
            status.textContent = "已送出。";
          });
        };
      }
      async function settings(host, status) {
        host.append(
          text("h3", "帳號與資料"),
          text(
            "p",
            "裝置資料庫密碼、會員登入密碼、分享密碼各自獨立。換手機時，可下載加密備份後用原資料庫密碼解鎖。",
            "platform-note",
          ),
        );
        const region = regions(host, "我的縣市（預設僅自己可看）");
        host.append(
          text(
            "p",
            "縣市界線：內政部國土測繪中心 COUNTY_MOI_1140318；政府資料開放授權條款－第1版。定位僅供建議，請核對後儲存。",
            "platform-note",
          ),
        );
        const prefs = await api.preferences();
        region.value = prefs?.region || "";
        const consent = check(
          host,
          "我同意此次定位在手機內換算縣市，不上傳或保存精確座標。",
        );
        host.append(
          btn("同意定位並填入縣市", () =>
            safe(status, async () => {
              if (!consent.checked) throw Error("請先同意此次定位用途");
              region.value = await api.locateRegion();
              status.textContent = "已填入縣市，請核對後儲存。";
            }),
          ),
          btn("儲存我的縣市", () =>
            safe(status, async () => {
              await api.savePreferences(region.value);
              status.textContent = "縣市已儲存，沒有公開。";
            }),
          ),
        );
        const change = field(host, "新的會員密碼（至少 12 字元）", "password");
        change.autocomplete = "new-password";
        host.append(
          btn("變更會員密碼", () =>
            safe(status, async () => {
              await api.changeAccountPassword(change.value);
              change.value = "";
              status.textContent = "會員密碼已變更；裝置資料庫密碼沒有變更。";
            }),
          ),
        );
        const profileDetails = document.createElement("details"), profileHost = document.createElement("div");
        profileDetails.append(text("summary", "業務員選用：公開名片與服務地區"), profileHost);
        profileDetails.open = workspace === "advisor";
        host.append(profileDetails);
        profileHost.append(
          text("h3", "業務公開名片"),
          text(
            "p",
            "免費帳號也能先填資料；資格查核與訂閱完成前，名片不會出現在公開名錄。服務縣市由本人確認，可與居住縣市不同。",
            "platform-note",
          ),
        );
        const profile = await api.profile();
        const name = field(
            profileHost,
            "公開顯示名稱",
            "text",
            profile?.display_name || "",
          ),
          serviceRegion = regions(profileHost, "公開服務縣市"),
          bio = field(
            profileHost,
            "專業介紹（不填客戶資料或聯絡方式）",
            "textarea",
            profile?.bio || "",
          ),
          listed = check(profileHost, "我同意在符合資格時公開此名片與服務縣市。");
        serviceRegion.value = profile?.region || "";
        listed.checked = profile?.listed === true;
        profileHost.append(
          btn("儲存名片", () =>
            safe(status, async () => {
              await api.saveProfile({
                display_name: name.value.trim(),
                region: serviceRegion.value,
                bio: bio.value.trim(),
                listed: listed.checked,
              });
              status.textContent = "已儲存；是否曝光仍由資格與有效訂閱決定。";
            }),
          ),
        );
        host.append(
          text("h3", "雲端加密備份"),
          text(
            "p",
            "只上傳加密內容。管理員與業務不會因此取得保單解密密碼；仍應定期保留自己的離線備份。這是手動備份，不是背景自動同步。",
            "platform-note",
          ),
        );
        let remote = null,
          checkedRemote = false;
        const cloudStatus = text("p", "尚未檢查雲端版本");
        host.append(
          cloudStatus,
          btn("檢查雲端備份", () =>
            safe(status, async () => {
              remote = await api.readVault();
              checkedRemote = true;
              cloudStatus.textContent = remote
                ? "雲端版本 " +
                  remote.revision +
                  " · 更新 " +
                  new Date(remote.updated_at).toLocaleString("zh-TW")
                : "目前沒有雲端備份";
              status.textContent =
                "檢查完成；覆寫前請確認是否有其他裝置的新資料。";
            }),
          ),
        );
        const overwrite = check(
          host,
          "我確認已核對雲端版本，並以目前裝置的加密資料作為備份。",
        );
        host.append(
          btn("備份到我的帳號", () =>
            safe(status, async () => {
              if (!checkedRemote || !overwrite.checked)
                throw Error("請先檢查雲端版本並確認備份");
              if (!vault?.vault?.key) throw Error("免密碼模式無法上傳加密備份，請使用本機匯出；不會上傳未加密保單。");
              const result = await api.uploadVault(
                await vault.vault.export(),
                remote?.revision || 0,
                getClients().length,
              );
              cloudStatus.textContent = "雲端版本 " + result.revision;
              checkedRemote = false;
              overwrite.checked = false;
              status.textContent = "加密備份完成。";
            }),
          ),
          btn("下載雲端加密備份", () =>
            safe(status, async () => {
              const data = await api.readVault();
              if (!data) throw Error("目前沒有雲端備份");
              const url = URL.createObjectURL(
                new Blob([data.ciphertext], { type: "application/json" }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "保單健檢雲端加密備份.json";
              document.body.append(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 2000);
              status.textContent =
                "已下載加密檔；可回首頁「匯入備份」，輸入該備份的資料庫密碼。";
            }),
          ),
        );
        const deleteConsent = check(
          host,
          "我要刪除帳號中的雲端備份（裝置資料與離線備份不會被刪除）。",
        );
        host.append(
          btn("刪除雲端備份", () =>
            safe(status, async () => {
              if (!deleteConsent.checked) throw Error("請確認刪除雲端備份");
              await api.deleteVault();
              remote = null;
              checkedRemote = false;
              cloudStatus.textContent = "雲端備份已刪除";
              status.textContent = "已刪除。";
            }),
          ),
        );
        host.append(text("h3", "封鎖名單"));
        for (const b of await api.blocks()) {
          const row = text("p", "已封鎖的對象");
          row.append(
            btn("解除封鎖", () =>
              safe(status, async () => {
                await api.unblock(b.subject_id);
                row.remove();
                status.textContent = "已解除封鎖。";
              }),
            ),
          );
          host.append(row);
        }
        host.append(
          text("h3", "刪除會員帳號"),
          text(
            "p",
            "刪除後會移除雲端備份、公開文章、名片及與此帳號相關的私訊。裝置中的加密資料與他人已下載的分享檔案需另行刪除。正在續訂的訂閱仍須到 Apple 訂閱設定取消。",
            "platform-note",
          ),
        );
        const deletion = check(
          host,
          "我了解刪除無法復原，並確定刪除我的會員帳號與雲端資料。",
        );
        host.append(
          btn("刪除我的會員帳號", () =>
            safe(status, async () => {
              if (!deletion.checked) throw Error("請先確認刪除影響");
              await api.deleteAccount();
              await api.signOut();
              dialog?.close();
              await vault?.lock?.();
            }),
          ),
        );
        host.append(
          btn(vault ? "登出會員並上鎖" : "登出會員", async () => {
            await api.signOut();
            dialog?.close();
            await vault?.lock?.();
          }),
        );
      }
      async function moderation(host, status) {
        host.append(
          text("h3", "公開內容與檢舉審核"),
          text(
            "p",
            "核對個資、招攬內容與不實保證後再公開。此權限不包含他人的私人保單或未檢舉私訊。",
            "platform-note",
          ),
        );
        for (const kind of ["question", "answer", "report"]) {
          const rows =
            kind === "question"
              ? await api.questions(true)
              : kind === "answer"
                ? await api.pendingAnswers()
                : await api.reports();
          host.append(
            text(
              "h4",
              kind === "question"
                ? "待審問題"
                : kind === "answer"
                  ? "待審回覆"
                  : "待處理檢舉",
            ),
          );
          for (const r of rows) {
            const box = document.createElement("section");
            box.className = "platform-record";
            box.append(
              text("p", r.title || r.target_kind || ""),
              text("p", r.body || r.reason),
            );
            if (kind !== "report")
              box.append(
                btn("核准公開", () =>
                  safe(status, async () => {
                    await api.moderate(kind, r.id, "published");
                    box.remove();
                    status.textContent = "已核准。";
                  }),
                ),
                btn("隱藏", () =>
                  safe(status, async () => {
                    await api.moderate(kind, r.id, "hidden");
                    box.remove();
                    status.textContent = "已隱藏。";
                  }),
                ),
              );
            else
              box.append(
                btn("標記已處理", () =>
                  safe(status, async () => {
                    await api.moderate(kind, r.id, "reviewed");
                    box.remove();
                    status.textContent = "已標記。";
                  }),
                ),
              );
            host.append(box);
          }
        }
      }
      return {
        visionJobs: (request) => {
          if (!api?.user) return Promise.reject(Error('請先到會員平台登入並完成信箱驗證。'));
          return api.visionJobs(request);
        },
        mode: () => workspace,
        visible: (clients) =>
          clients.filter((c) => (c.workspace || "advisor") === workspace),
        refreshQuota: (n) => {
          quota.textContent =
            "免費健檢資料 " +
            n +
            " / 5 份 · 自己、家人與客戶共用額度；一份可包含多張保單" +
            (n > 5 ? "；原有資料保留，暫停新增" : "");
        },
        canCreate: (n) => {
          if (n >= 5) {
            quota.textContent = "已達 5 份上限，請先備份並整理現有資料。";
            return false;
          }
          if (workspace === "advisor" && !consent.checked) {
            quota.textContent = "請先取得客戶同意，並勾選保存資料的確認。";
            return false;
          }
          return true;
        },
        backupPassword: passwordDialog,
        destroy() {
          dialog?.close();
          api?.signOut().catch(() => {});
          api = null;
          ent = null;
          accountOwner = null;
          toolbar.remove();
          quota.remove();
          introduction.remove();
        },
      };
    },
  };
})(globalThis);
