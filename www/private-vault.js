/* Device vault. Web Crypto only; no keys or plaintext records are persisted. */
(function (root) {
  "use strict";
  const KEY = "policy-private-vault-v1",
    ITERATIONS = 600000,
    MAX = 32 * 1024 * 1024;
  const encoder = new TextEncoder(),
    decoder = new TextDecoder();
  const encode = (bytes) => {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192)
      s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  };
  const decode = (s) => {
    if (
      typeof s !== "string" ||
      s.length > MAX * 1.4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(s)
    )
      throw Error("備份格式不正確");
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  };
  function envelope(raw) {
    if (typeof raw !== "string" || raw.length > MAX * 1.5)
      throw Error("備份容量或格式不正確");
    const e = JSON.parse(raw);
    if (
      e.kind !== "policy-private-vault" ||
      e.v !== 1 ||
      e.iterations !== ITERATIONS ||
      decode(e.salt).length !== 16 ||
      decode(e.iv).length !== 12 ||
      decode(e.data).length < 16
    )
      throw Error("不支援的加密備份");
    return e;
  }
  function validate(records) {
    if (
      !Array.isArray(records) ||
      records.some(
        (c) =>
          !c ||
          typeof c.id !== "string" ||
          !/^[-A-Za-z0-9_]{1,128}$/.test(c.id) ||
          !Array.isArray(c.policies) ||
          !c.assume,
      )
    )
      throw Error("資料格式不正確");
    return records;
  }
  async function derive(password, salt) {
    if (typeof password !== "string" || password.length < 12)
      throw Error("請設定至少 12 個字元的密碼");
    const base = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }
  async function seal(key, salt, records) {
    const plain = encoder.encode(JSON.stringify(validate(records)));
    if (plain.length > MAX) throw Error("資料超過裝置加密容量，請分開備份");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: encoder.encode("policy-private-vault:1"),
      },
      key,
      plain,
    );
    return JSON.stringify({
      kind: "policy-private-vault",
      v: 1,
      iterations: ITERATIONS,
      salt: encode(salt),
      iv: encode(iv),
      data: encode(new Uint8Array(data)),
    });
  }
  async function unseal(key, e) {
    const data = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(e.iv),
        additionalData: encoder.encode("policy-private-vault:1"),
      },
      key,
      decode(e.data),
    );
    return validate(JSON.parse(decoder.decode(data)));
  }
  class Vault {
    constructor(storage) {
      this.storage = storage;
      this.key = null;
      this.salt = null;
      this.records = [];
      this.queue = Promise.resolve();
      this.busy = false;
    }
    exists() {
      return this.storage.getItem(KEY) !== null;
    }
    async create(password, records = [], legacyKey) {
      if (this.exists()) throw Error("已有加密資料，請使用解鎖");
      const salt = crypto.getRandomValues(new Uint8Array(16)),
        key = await derive(password, salt),
        raw = await seal(key, salt, records);
      await unseal(key, envelope(raw));
      this.storage.setItem(KEY, raw);
      if (this.storage.getItem(KEY) !== raw) throw Error("裝置未完成儲存");
      this.key = key;
      this.salt = salt;
      this.records = JSON.parse(JSON.stringify(records));
      if (legacyKey) {
        this.storage.removeItem(legacyKey);
        if (this.storage.getItem(legacyKey) !== null) {
          this.key = null;
          this.records = [];
          throw Error("舊資料未能移除；請檢查裝置儲存設定");
        }
      }
      return this.records;
    }
    async unlock(password) {
      const e = envelope(this.storage.getItem(KEY));
      const key = await derive(password, decode(e.salt));
      const records = await unseal(key, e);
      this.key = key;
      this.salt = decode(e.salt);
      this.records = records;
      return records;
    }
    save(records) {
      if (!this.key || this.busy)
        return Promise.reject(Error("資料庫已鎖定或正在變更密碼"));
      const snapshot = JSON.parse(JSON.stringify(validate(records))),
        key = this.key,
        salt = this.salt;
      const operation = this.queue.then(async () => {
        const raw = await seal(key, salt, snapshot);
        this.storage.setItem(KEY, raw);
        if (this.storage.getItem(KEY) !== raw) throw Error("裝置儲存失敗");
        this.records = snapshot;
        return true;
      });
      this.queue = operation.catch(() => {});
      return operation;
    }
    async lock() {
      this.busy = true;
      await this.queue;
      this.key = null;
      this.salt = null;
      this.records = [];
      this.busy = false;
    }
    async changePassword(current, next) {
      if (!this.key || this.busy) throw Error("請先解鎖");
      this.busy = true;
      try {
        await this.queue;
        const old = envelope(this.storage.getItem(KEY));
        await unseal(await derive(current, decode(old.salt)), old);
        const salt = crypto.getRandomValues(new Uint8Array(16)),
          key = await derive(next, salt),
          raw = await seal(key, salt, this.records);
        await unseal(key, envelope(raw));
        this.storage.setItem(KEY, raw);
        if (this.storage.getItem(KEY) !== raw) throw Error("密碼未能儲存");
        this.key = key;
        this.salt = salt;
      } finally {
        this.busy = false;
      }
    }
    async export() {
      if (!this.key) throw Error("請先解鎖");
      await this.queue;
      return this.storage.getItem(KEY);
    }
    static async readBackup(raw, password) {
      const e = envelope(raw);
      return unseal(await derive(password, decode(e.salt)), e);
    }
  }
  root.PolicyPrivateVault = { Vault, KEY };
  if (typeof module !== "undefined") module.exports = root.PolicyPrivateVault;
})(globalThis);
