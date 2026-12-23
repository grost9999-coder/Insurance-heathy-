(function (root) {
  "use strict";
  root.PolicyVaultUI = {
    async open({ onUnlock, onLock }) {
      const vault = new PolicyPrivateVault.Vault(localStorage),
        legacyKey = "policy-checkup-clients-v2";
      const gate = document.createElement("section");
      gate.className = "vault-screen";
      gate.setAttribute("aria-label", "私人保單資料庫解鎖");
      gate.innerHTML =
        '<form class="platform-panel"><p class="eyebrow">你的保障，你來掌握</p><h1>私人保單資料庫</h1><p data-help></p><label>資料庫密碼<input data-password type="password" autocomplete="current-password" required minlength="12"></label><label data-repeat-label>再次輸入密碼<input data-repeat type="password" autocomplete="new-password" minlength="12"></label><label data-migration-label><input data-migration type="checkbox" style="width:auto">將這個裝置現有的保單加密，確認成功後移除舊的未加密資料。</label><button class="btn primary" type="submit">解鎖資料庫</button><p class="platform-status" role="status"></p><p class="platform-note">密碼只在這個裝置解密使用，不會傳給業務員。忘記密碼無法找回，請保留密碼與加密備份。網頁資料可能被系統清除，請定期備份。</p></form>';
      document.body.append(gate);
      const form = gate.querySelector("form"),
        q = (s) => gate.querySelector(s),
        status = q("[role=status]");
      function refresh() {
        const exists = vault.exists(),
          legacy = localStorage.getItem(legacyKey);
        q("[data-help]").textContent = exists
          ? "輸入你設定的資料庫密碼。"
          : "設定至少 12 個字元的密碼，保護你與家人的保障或客戶資料。";
        q("[data-repeat-label]").hidden = exists;
        q("[data-migration-label]").hidden = exists || !legacy;
        q("button").textContent = exists ? "解鎖資料庫" : "建立加密資料庫";
        q("[data-repeat]").required = !exists;
        gate.hidden = false;
        setTimeout(() => q("[data-password]").focus(), 0);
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
        const button = q("button");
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
