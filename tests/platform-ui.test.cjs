const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { webcrypto } = require("node:crypto"),
  { JSDOM } = require("jsdom");
const source = fs.readFileSync("www/index.html", "utf8");
const pause = () => new Promise((r) => setTimeout(r, 10));
async function waitFor(check) {
  for (let n = 0; n < 300; n++) {
    if (check()) return;
    await pause();
  }
  throw Error("UI timeout");
}
async function app(seed, {passwordless=false}={}) {
  const dom = new JSDOM(source.replace(/<script[\s\S]*?<\/script>/g, ""), {
      url: "https://example.test/",
      runScripts: "outside-only",
    }),
    w = dom.window;
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  Object.defineProperty(w, "crypto", { value: webcrypto });
  w.scrollTo = () => {};
  w.confirm = () => true;
  w.URL.revokeObjectURL = () => {};
  w.URL.createObjectURL = () => "blob:test";
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
    this.onclose?.();
  };
  if (seed)
    w.localStorage.setItem("policy-checkup-clients-v2", JSON.stringify(seed));
  for (const file of [
    "private-vault.js",
    "vault-ui.js",
    "platform-config.js",
    "platform-client.js",
    "platform-ui.js",
    "benefit-structure.js",
    "policy-review.js",
    "policy-ocr.js",
    "insurance-guide.js",
  ])
    w.eval(fs.readFileSync("www/" + file, "utf8"));
  w.eval(
    (passwordless?source:source.replace("const REQUIRE_PRIVATE_VAULT=false;", "const REQUIRE_PRIVATE_VAULT=true;")).match(/<script>([\s\S]*?)<\/script>/)[1] +
      ";window.__platformTest={Store,getController:()=>vaultController};",
  );
  await pause();
  const q = (s) => w.document.querySelector(s);
  return { dom, w, q, seed };
}
async function unlock(a, mode = a.seed ? "advisor" : "family") {
  a.q(`[data-use="${mode}"]`).click();
  a.q("[data-password]").value = "Synthetic-test-passphrase-123";
  a.q("[data-repeat]").value = "Synthetic-test-passphrase-123";
  a.q("[data-migration]").checked = true;
  a.q(".vault-screen form").dispatchEvent(
    new a.w.Event("submit", { cancelable: true, bubbles: true }),
  );
  await waitFor(() => a.q(".platform-toolbar"));
}
test("real bootstrap requires vault, migrates old records, separates family/customer lists and enforces five-record limit", async () => {
  const old = {
    id: "synthetic-old",
    name: "合成測試舊客戶",
    assume: { income: null },
    policies: [],
  };
  const a = await app([old]);
  try {
    assert.equal(a.q("#clist").textContent.includes(old.name), false);
    assert.equal(a.q(".vault-screen").hidden, false);
    await unlock(a);
    assert.equal(a.w.localStorage.getItem("policy-checkup-clients-v2"), null);
    assert.doesNotMatch(
      a.w.localStorage.getItem("policy-private-vault-v1"),
      /合成測試/,
    );
    assert.match(a.q("#clist").textContent, /合成測試舊客戶/);
    const buttons = [...a.q(".platform-toolbar").querySelectorAll("button")];
    buttons.find((b) => b.dataset.workspace === "family").click();
    assert.doesNotMatch(a.q("#clist").textContent, /合成測試舊客戶/);
    for (let i = 0; i < 4; i++) {
      a.q("#newc-name").value = "合成測試家人" + i;
      a.q("#newc").dispatchEvent(
        new a.w.Event("submit", { cancelable: true, bubbles: true }),
      );
      await waitFor(() => !a.q("#v-ws").hidden);
      a.q("#back").click();
    }
    assert.equal(a.w.__platformTest.Store.clients.length, 5);
    a.q("#newc-name").value = "第六份不應建立";
    a.q("#newc").dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    assert.equal(a.w.__platformTest.Store.clients.length, 5);
    assert.match(a.q(".platform-note[role=status]").textContent, /上限/);
    assert.equal(a.q("#clist").querySelectorAll(".crow").length, 4);
    buttons.find((b) => b.dataset.workspace === "advisor").click();
    assert.equal(a.q("#clist").querySelectorAll(".crow").length, 1);
    await a.w.__platformTest.Store.persistVault();
    assert.doesNotMatch(
      a.w.localStorage.getItem("policy-private-vault-v1"),
      /合成測試/,
    );
    buttons.find((b) => b.textContent.includes("問答")).click();
    await pause();
    assert.match(a.q("dialog[open]").textContent, /尚未啟用/);
    assert.equal(a.q("dialog[open] input"), null);
  } finally {
    a.dom.window.close();
  }
});
test("advisor mode requires customer consent; password change checks current password and does not expose plaintext", async () => {
  const a = await app();
  try {
    await unlock(a);
    [...a.q(".platform-toolbar").querySelectorAll("button")]
      .find((b) => b.dataset.workspace === "advisor")
      .click();
    a.q("#newc-name").value = "合成測試客戶";
    a.q("#newc").dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    assert.equal(a.w.__platformTest.Store.clients.length, 0);
    assert.match(a.q(".platform-note[role=status]").textContent, /同意/);
    a.q("#newc input[type=checkbox]").checked = true;
    a.q("#newc").dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    await waitFor(() => !a.q("#v-ws").hidden);
    await a.w.__platformTest.Store.persistVault();
    assert.equal(a.w.__platformTest.Store.clients.length, 1);
    a.q("#back").click();
    [...a.q(".platform-toolbar").querySelectorAll("button")]
      .find((b) => b.textContent === "變更資料庫密碼")
      .click();
    await pause();
    const d = a.q("dialog[open]"),
      f = d.querySelector("form");
    f.elements.current.value = "wrong-test-passphrase";
    f.elements.next.value = "New-synthetic-passphrase-456";
    f.elements.repeat.value = "New-synthetic-passphrase-456";
    f.dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    await waitFor(() =>
      d.querySelector("[role=status]").textContent.includes("失敗"),
    );
    f.elements.current.value = "Synthetic-test-passphrase-123";
    f.dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    await waitFor(() => !a.q("dialog[open]"));
    const raw = await a.w.__platformTest.getController().vault.export();
    const records = await a.w.PolicyPrivateVault.Vault.readBackup(
      raw,
      "New-synthetic-passphrase-456",
    );
    assert.equal(records[0].name, "合成測試客戶");
    assert.equal(a.w.localStorage.getItem("policy-checkup-clients-v2"), null);
  } finally {
    a.dom.window.close();
  }
});
test("opt-in vault bootstrap fails closed when vault component is unavailable", async () => {
  const dom = new JSDOM(source.replace(/<script[\s\S]*?<\/script>/g, ""), {
      url: "https://example.test",
      runScripts: "outside-only",
    }),
    w = dom.window;
  try {
    w.TextEncoder = TextEncoder;
    w.TextDecoder = TextDecoder;
    w.eval(fs.readFileSync("www/insurance-guide.js", "utf8"));
    w.eval(fs.readFileSync("www/policy-ocr.js", "utf8"));
    w.eval(source.replace("const REQUIRE_PRIVATE_VAULT=false;", "const REQUIRE_PRIVATE_VAULT=true;").match(/<script>([\s\S]*?)<\/script>/)[1]);
    await pause();
    assert.match(w.document.querySelector("#where").textContent, /停止讀取/);
    assert.equal(w.document.querySelector("#newc").hidden, true);
    assert.equal(w.localStorage.getItem("policy-checkup-clients-v2"), null);
  } finally {
    w.close();
  }
});
test("a published answer shows the available advisor region and lets only the user initiate a private conversation", async () => {
  const a = await app();
  try {
    await unlock(a);
    const calls = [];
    a.w.PolicyPlatformConfig = { enabled: true };
    a.w.PolicyPlatform.Platform = class {
      constructor() {
        this.user = { id: "viewer", email: "synthetic@example.test" };
      }
      uid() {
        return this.user.id;
      }
      async entitlement() {
        return { staff: false, paid: false };
      }
      async questions() {
        return [
          {
            id: "q1",
            title: "合成保險問題",
            body: "<img src=x onerror=alert(1)>",
            status: "published",
            author_id: "other",
          },
        ];
      }
      async answers() {
        return [
          {
            id: "a1",
            author_id: "advisor",
            body: "合成回覆，需要核對契約條文。",
            status: "published",
          },
        ];
      }
      async advisor() {
        return {
          user_id: "advisor",
          display_name: "合成測試顧問",
          region: "嘉義市",
        };
      }
      async startThread(id) {
        calls.push(["start", id]);
        return { id: "thread1" };
      }
      async messages() {
        return [];
      }
      async send(id, body) {
        calls.push(["send", id, body]);
        return {};
      }
      async signOut() {}
    };
    [...a.q(".platform-toolbar").querySelectorAll("button")]
      .find((b) => b.textContent.includes("問答"))
      .click();
    await waitFor(() => a.q("dialog[open] .platform-record"));
    const dialog = a.q("dialog[open]");
    assert.equal(dialog.querySelector("img"), null);
    assert.match(dialog.textContent, /<img src=x/);
    assert.equal(calls.length, 0);
    [...dialog.querySelectorAll("button")]
      .find((b) => b.textContent === "查看回覆")
      .click();
    await waitFor(() => dialog.textContent.includes("合成測試顧問 · 嘉義市"));
    [...dialog.querySelectorAll("button")]
      .find((b) => b.textContent === "私訊這位回覆業務")
      .click();
    await waitFor(() => dialog.textContent.includes("私人諮詢"));
    assert.deepEqual(calls, [["start", "advisor"]]);
    assert.match(dialog.textContent, /並非端對端加密/);
    const input = dialog.querySelector("textarea");
    input.value = "希望了解住院保障的一般申請流程。";
    input.form.dispatchEvent(
      new a.w.Event("submit", { cancelable: true, bubbles: true }),
    );
    await waitFor(() => calls.length === 2);
    assert.equal(calls[1][1], "thread1");
    assert.equal(calls[1][2], "希望了解住院保障的一般申請流程。");
    assert.equal(dialog.querySelector("input[type=file]"), null);
  } finally {
    a.dom.window.close();
  }
});

test("automatic region lookup processes coordinates locally and requests only the bundled boundary artifact", async () => {
  const a = await app();
  try {
    const calls = [];
    a.w.fetch = async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () =>
          JSON.parse(fs.readFileSync("www/county-boundaries.geojson", "utf8")),
      };
    };
    a.w.navigator.geolocation = {
      getCurrentPosition: (resolve) =>
        resolve({ coords: { latitude: 23.48, longitude: 120.4491 } }),
    };
    assert.equal(
      await a.w.PolicyPlatform.Platform.prototype.locateRegion.call({}),
      "嘉義市",
    );
    assert.deepEqual(calls, ["https://example.test/county-boundaries.geojson"]);
    assert.equal(a.w.localStorage.getItem("policy-region"), null);
    a.w.navigator.geolocation = {
      getCurrentPosition: (_resolve, reject) =>
        reject(Error("permission denied")),
    };
    await assert.rejects(
      () => a.w.PolicyPlatform.Platform.prototype.locateRegion.call({}),
      /permission denied/,
    );
  } finally {
    a.dom.window.close();
  }
});

test("first-time visitors can select either audience without membership or subscription", async () => {
  for (const mode of ["family", "advisor"]) {
    const a = await app();
    try {
      assert.equal(a.q("[data-role-choice]").hidden, false);
      assert.match(a.q("[data-use=family]").textContent, /一般用戶/);
      assert.match(a.q("[data-use=advisor]").textContent, /業務員/);
      a.q("[data-use=family]").click();
      a.q("[data-change-role]").click();
      assert.equal(a.q("[data-role-choice]").hidden, false);
      await unlock(a, mode);
      assert.equal(a.q(`[data-workspace="${mode}"]`).getAttribute("aria-pressed"), "true");
      assert.match(a.q(".platform-introduction").textContent, mode === "family" ? /自己與家人/ : /客戶的保障/);
      const consent = a.q("#newc input[type=checkbox]");
      assert.equal(consent.parentNode.hidden, mode === "family");
      if (mode === "advisor") consent.checked = true;
      a.q("#newc-name").value = "合成雙入口測試";
      a.q("#newc").dispatchEvent(new a.w.Event("submit", {cancelable:true,bubbles:true}));
      await waitFor(() => !a.q("#v-ws").hidden);
      assert.equal(a.w.__platformTest.Store.clients.length, 1);
      assert.equal(a.w.__platformTest.Store.clients[0].workspace, mode);
      assert.equal(a.q("dialog[open]"), null);
      assert.equal(a.w.localStorage.getItem("policy-workspace-mode"), mode);
      assert.equal(a.w.localStorage.getItem("subscription"), null);
      a.q("#back").click();
      const other = mode === "family" ? "advisor" : "family";
      a.q(`[data-workspace="${other}"]`).click();
      assert.equal(a.w.localStorage.getItem("policy-workspace-mode"), other);
      assert.equal(a.q("#clist").querySelectorAll(".crow").length, 0);
    } finally { a.dom.window.close(); }
  }
});

test('default passwordless bootstrap retains roles and local records without a vault gate',async()=>{
 const record={id:'local-family',name:'合成家人',workspace:'family',assume:{income:null},policies:[]};
 const a=await app([record],{passwordless:true});try{
  await waitFor(()=>a.q('.platform-toolbar'));
  assert.equal(a.q('.vault-screen'),null);assert.equal(a.q('input[data-password]'),null);
  assert.match(a.q('#clist').textContent,/合成家人/);assert.match(a.q('#where').textContent,/未加密/);
  const buttons=[...a.q('.platform-toolbar').querySelectorAll('button')];assert.equal(buttons.filter(b=>b.dataset.workspace).length,2);
  assert.ok(!buttons.some(b=>/變更資料庫密碼|立即上鎖/.test(b.textContent)));
  a.q('#newc-name').value='新增合成家人';a.q('#newc').dispatchEvent(new a.w.Event('submit',{cancelable:true,bubbles:true}));
  assert.equal(JSON.parse(a.w.localStorage.getItem('policy-checkup-clients-v2')).length,2);
  assert.equal(a.w.localStorage.getItem('policy-private-vault-v1'),null);
 }finally{a.dom.window.close();}
});
test('old encrypted records require their original password once and are retained unchanged',async()=>{
 const a=await app([],{passwordless:true});try{
  const old={id:'encrypted-old',name:'合成舊資料',assume:{income:null},policies:[]};
  const vault=new a.w.PolicyPrivateVault.Vault(a.w.localStorage);await vault.create('Synthetic-test-passphrase-123',[old]);await vault.lock();
  const original=a.w.localStorage.getItem('policy-private-vault-v1');let recovered=false;
  await a.w.PolicyVaultUI.recoverToLocal({onRecovered:()=>{recovered=true;}});
  const dialog=a.q('dialog[open]'),form=dialog.querySelector('form'),input=dialog.querySelector('input');
  input.value='Incorrect-passphrase-123';form.dispatchEvent(new a.w.Event('submit',{cancelable:true}));
  await waitFor(()=>!dialog.querySelector('[type=submit]').disabled);assert.equal(recovered,false);assert.equal(a.w.localStorage.getItem('policy-checkup-clients-v2'),'[]');
  input.value='Synthetic-test-passphrase-123';form.dispatchEvent(new a.w.Event('submit',{cancelable:true}));await waitFor(()=>recovered);
  assert.equal(JSON.parse(a.w.localStorage.getItem('policy-checkup-clients-v2'))[0].name,'合成舊資料');
  assert.equal(a.w.localStorage.getItem('policy-private-vault-v1'),original);
 }finally{a.dom.window.close();}
});
test("iOS Google pilot shows one login method and does not upload on cancellation", async () => {
  const a=await app();
  try {
    await unlock(a);
    let opened=false;
    a.w.Capacitor={getPlatform:()=>'ios',isPluginAvailable:()=>true,
      registerPlugin:()=>({login:async()=>{opened=true;throw Error('已取消登入')}})};
    a.w.eval(fs.readFileSync('www/platform-config.js','utf8'));
    a.w.PolicyPlatform.Platform=class {
      async googleLogin(open){await open({url:'test'})}
    };
    [...a.q('.platform-toolbar').querySelectorAll('button')].find(b=>b.textContent.includes('問答')).click();
    await pause();
    const modal=a.q('dialog[open]');
    assert.equal(modal.querySelector('input'),null);
    [...modal.querySelectorAll('button')].find(b=>b.textContent.includes('Google')).click();
    await pause();
    assert.ok(opened);
    assert.match(modal.textContent,/已取消登入/);
    assert.equal(a.w.PolicyPlatformConfig.visionJobsEnabled,false);
  } finally {a.dom.window.close()}
});
