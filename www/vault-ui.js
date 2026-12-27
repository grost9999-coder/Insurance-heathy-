(function (root) {
  "use strict";
  root.PolicyVaultUI = {
    async recoverToLocal({onRecovered}) {
      const dialog=document.createElement('dialog');dialog.className='platform-panel';
      dialog.innerHTML='<form><h2>讀取原有加密資料</h2><p>原資料仍受舊密碼保護。輸入一次後，將資料複製到此裝置的免密碼儲存區；原加密資料保留不刪除，同編號的現有資料不覆蓋。</p><label>原資料庫密碼<input type="password" autocomplete="current-password" required></label><button class="btn primary" type="submit">讀取並保存在此裝置</button><button class="btn" data-cancel type="button">取消</button><p role="status"></p></form>';
      document.body.append(dialog);dialog.showModal();dialog.onclose=()=>dialog.remove();
      dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
      dialog.querySelector('form').onsubmit=async e=>{
        e.preventDefault();const button=dialog.querySelector('[type=submit]'),status=dialog.querySelector('[role=status]'),vault=new PolicyPrivateVault.Vault(localStorage);button.disabled=true;
        try {
          await vault.unlock(dialog.querySelector('input').value);
          const current=JSON.parse(localStorage.getItem('policy-checkup-clients-v2')||'[]');
          if(!Array.isArray(current)||current.some(c=>!c||typeof c.id!=='string'))throw Error('資料格式錯誤');
          const merged=new Map(current.map(c=>[c.id,c]));for(const c of vault.records)if(!merged.has(c.id))merged.set(c.id,c);
          localStorage.setItem('policy-checkup-clients-v2',JSON.stringify([...merged.values()]));
          if(vault.records.length)localStorage.setItem('policy-workspace-mode',vault.records[0].workspace==='family'?'family':'advisor');
          dialog.querySelector('input').value='';await vault.lock();dialog.close();await onRecovered();
        } catch(error) {status.textContent='讀取未完成，請確認原密碼與裝置儲存空間；原加密資料仍保留。';}
        finally {await vault.lock();button.disabled=false;}
      };
    },
    async open({ onUnlock, onLock }) {
      const vault = new PolicyPrivateVault.Vault(localStorage),
        legacyKey = "policy-checkup-clients-v2";
      const gate = document.createElement("section");
      gate.className = "vault-screen";
      gate.setAttribute("aria-label", "私人保單資料庫解鎖");
      gate.innerHTML =
        '<form class="platform-panel"><p class="eyebrow">自己、家人與客戶的保障，都能整理</p><h1>保單健檢</h1><div data-role-choice><p>選擇這次的使用方式，之後可隨時切換。</p><div class="platform-role-grid"><button type="button" class="platform-role-card" data-use="family"><strong>我是一般用戶</strong><span>整理自己與家人的保單</span><small>拍照辨識、看懂保障與保費、查看缺口與理賠情境</small></button><button type="button" class="platform-role-card" data-use="advisor"><strong>我是業務員</strong><span>建立已授權的客戶資料庫</span><small>整理主約附約、盤點保障與需求、產生加密分享報告</small></button></div><p class="platform-note">兩種方式都免費建立合計 5 份健檢，每份可放多張保單。使用方式不會授予業務資格或訂閱權限。</p></div><div data-vault-fields hidden><h2 data-workspace-title></h2><button type="button" class="btn" data-change-role>切換使用方式</button><p data-help></p><label>資料庫密碼<input data-password type="password" autocomplete="current-password" required minlength="12"></label><label data-repeat-label>再次輸入密碼<input data-repeat type="password" autocomplete="new-password" minlength="12"></label><label data-migration-label><input data-migration type="checkbox" style="width:auto">將這個裝置現有的保單加密，確認成功後移除舊的未加密資料。</label><button class="btn primary" data-vault-submit type="submit">解鎖資料庫</button><p class="platform-note">保單先保存在此裝置並加密；本機整理不需要訂閱。會員與雲端服務可用時，再由你選擇是否登入與備份。</p></div><p class="platform-status" role="status"></p><p class="platform-note">資料庫密碼只在這個裝置解密使用，不會傳給業務員。忘記密碼無法找回，請保留密碼與加密備份。網頁資料可能被系統清除，請定期備份。</p></form>';
      document.body.append(gate);
      const form = gate.querySelector("form"),
        q = (s) => gate.querySelector(s),
        status = q("[role=status]");
      let chosen = localStorage.getItem("policy-workspace-mode");
      if (!["family", "advisor"].includes(chosen)) chosen = null;
      function showChoice() {
        q("[data-role-choice]").hidden = false;
        q("[data-vault-fields]").hidden = true;
      }
      for (const button of gate.querySelectorAll("[data-use]")) button.onclick = () => {
        chosen = button.dataset.use;
        localStorage.setItem("policy-workspace-mode", chosen);
        refresh();
      };
      q("[data-change-role]").onclick = showChoice;
      function refresh() {
        const preference = localStorage.getItem("policy-workspace-mode");
        chosen = ["family", "advisor"].includes(preference) ? preference : null;
        const exists = vault.exists(),
          legacy = localStorage.getItem(legacyKey);
        q("[data-help]").textContent = exists
          ? "輸入你設定的資料庫密碼。"
          : "設定至少 12 個字元的密碼，保護你與家人的保障或客戶資料。";
        q("[data-repeat-label]").hidden = exists;
        q("[data-migration-label]").hidden = exists || !legacy;
        q("[data-vault-submit]").textContent = exists ? "解鎖並開始使用" : "建立加密資料庫並開始使用";
        q("[data-workspace-title]").textContent = chosen === "advisor" ? "業務員｜客戶保障管理" : "一般用戶｜自己與家人的保障";
        q("[data-role-choice]").hidden = !!chosen;
        q("[data-vault-fields]").hidden = !chosen;
        q("[data-repeat]").required = !exists;
        gate.hidden = false;
        if (chosen) setTimeout(() => q("[data-password]").focus(), 0);
      }
      let last = Date.now(),
        hiddenAt = 0,
        locking = false;
      const idle = 5 * 60 * 1000;
      const controller = {
        vault,
        async lock() {
          if (locking || !vault.key) return;
          locking = true;
          try {
            await vault.lock();
            await onLock();
            refresh();
          } finally {
            locking = false;
          }
        },
        async changePassword() {
          const dialog = document.createElement("dialog");
          dialog.className = "platform-panel";
          dialog.innerHTML =
            '<form><h2>變更資料庫密碼</h2><label>目前密碼<input type="password" name="current" autocomplete="current-password" required></label><label>新密碼（至少 12 字元）<input type="password" name="next" autocomplete="new-password" minlength="12" required></label><label>再次輸入新密碼<input type="password" name="repeat" autocomplete="new-password" minlength="12" required></label><button class="btn primary">確認變更</button><button type="button" data-cancel class="btn">取消</button><p role="status"></p><p class="platform-note">先前匯出的備份仍使用當時的密碼；變更後請再匯出一份新備份。</p></form>';
          document.body.append(dialog);
          dialog.showModal();
          dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
          dialog.onclose = () => dialog.remove();
          dialog.querySelector("form").onsubmit = async (e) => {
            e.preventDefault();
            const f = e.target,
              s = dialog.querySelector("[role=status]");
            if (f.elements.next.value !== f.elements.repeat.value) {
              s.textContent = "兩次新密碼不同";
              return;
            }
            f.querySelector("button").disabled = true;
            try {
              await vault.changePassword(
                f.elements.current.value,
                f.elements.next.value,
              );
              dialog.close();
            } catch (error) {
              s.textContent = "變更失敗，請確認目前密碼與裝置儲存空間。";
            } finally {
              f.querySelector("button").disabled = false;
            }
          };
        },
      };
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!chosen || !q("[data-role-choice]").hidden) {
          status.textContent = "請先選擇一般用戶或業務員的使用方式。";
          return;
        }
        const button = q("[data-vault-submit]");
        button.disabled = true;
        status.textContent = "正在解鎖與檢查資料…";
        try {
          if (vault.exists()) await vault.unlock(q("[data-password]").value);
          else {
            if (q("[data-password]").value !== q("[data-repeat]").value)
              throw Error("兩次密碼不同");
            const raw = localStorage.getItem(legacyKey);
            if (raw && !q("[data-migration]").checked)
              throw Error("請確認舊資料加密選項");
            let records = raw ? JSON.parse(raw) : [];
            await vault.create(
              q("[data-password]").value,
              records,
              raw ? legacyKey : null,
            );
          }
          form.reset();
          status.textContent = "";
          gate.hidden = true;
          last = Date.now();
          await onUnlock(controller);
        } catch (error) {
          gate.hidden = false;
          status.textContent =
            error.message === "兩次密碼不同" ||
            /請確認舊|舊資料未|資料格式/.test(error.message)
              ? error.message
              : "無法解鎖或儲存；請確認密碼、備份格式與裝置儲存空間。";
        } finally {
          button.disabled = false;
        }
      };
      for (const event of ["pointerdown", "keydown", "input"])
        document.addEventListener(
          event,
          () => {
            if (vault.key) last = Date.now();
          },
          { passive: true },
        );
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) hiddenAt = Date.now();
        else {
          if (hiddenAt && Date.now() - hiddenAt > 120000) controller.lock();
          hiddenAt = 0;
        }
      });
      root.setInterval(() => {
        if (
          vault.key &&
          (Date.now() - last > idle ||
            (document.hidden && hiddenAt && Date.now() - hiddenAt > 120000))
        )
          controller.lock();
      }, 15000);
      refresh();
      return controller;
    },
  };
})(globalThis);
