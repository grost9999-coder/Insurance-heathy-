/* Do not retain, forward, log or exchange credentials delivered in a redirect URL. */
(() => {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const failed = fragment.has("error") || query.has("error");
  history.replaceState(null, "", location.pathname);
  if (failed) document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("title").textContent = "驗證連結尚未完成";
    document.getElementById("message").textContent = "連結可能已使用或過期。請回到原 App，重新申請驗證碼；不必重新建立保單資料。";
  }, { once: true });
})();
