const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { Vault, KEY } = require("../www/private-vault.js");
const password = "Synthetic-test-passphrase-123",
  next = "Another-test-passphrase-456";
const record = (n) => ({
  id: "test-" + n,
  name: "合成測試成員" + n,
  assume: { income: null },
  policies: [],
});
function memory() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}
test("vault encrypts names, migrates only after verified storage, rejects wrong password and tampering", async () => {
  const storage = memory();
  storage.setItem("legacy", JSON.stringify([record(1)]));
  const v = new Vault(storage);
  await v.create(password, [record(1)], "legacy");
  assert.equal(storage.getItem("legacy"), null);
  assert.doesNotMatch(storage.getItem(KEY), /合成測試|test-1/);
  assert.equal(v.key.extractable, false);
  await v.lock();
  await assert.rejects(() => v.unlock("Incorrect-passphrase-123"));
  assert.equal(v.key, null);
  assert.deepEqual(await v.unlock(password), [record(1)]);
  const raw = JSON.parse(await v.export());
  raw.data = (raw.data[0] === "A" ? "B" : "A") + raw.data.slice(1);
  await assert.rejects(() => Vault.readBackup(JSON.stringify(raw), password));
  const broken = memory();
  broken.setItem("legacy", "keep-me");
  broken.setItem = () => {
    throw Error("quota");
  };
  await assert.rejects(() =>
    new Vault(broken).create(password, [record(1)], "legacy"),
  );
  assert.equal(broken.getItem("legacy"), "keep-me");
});
test("queued writes preserve newest state, backups decrypt, and rekey verifies current password", async () => {
  const storage = memory(),
    v = new Vault(storage);
  await v.create(password, []);
  const first = [record(1)];
  const a = v.save(first);
  first[0].name = "changed after queue";
  const b = v.save([record(2)]);
  await Promise.all([a, b]);
  const oldBackup = await v.export();
  assert.deepEqual(await Vault.readBackup(oldBackup, password), [record(2)]);
  await assert.rejects(() =>
    v.changePassword("Incorrect-passphrase-123", next),
  );
  assert.deepEqual(await Vault.readBackup(await v.export(), password), [
    record(2),
  ]);
  await v.changePassword(password, next);
  const newBackup = await v.export();
  await assert.rejects(() => Vault.readBackup(newBackup, password));
  assert.deepEqual(await Vault.readBackup(newBackup, next), [record(2)]);
  assert.deepEqual(await Vault.readBackup(oldBackup, password), [record(2)]);
  await v.lock();
  await assert.rejects(() => v.save([]));
  assert.equal(v.records.length, 0);
  assert.deepEqual(await v.unlock(next), [record(2)]);
});
test("invalid envelopes and short passwords fail without modifying existing data", async () => {
  const storage = memory(),
    v = new Vault(storage);
  await assert.rejects(() => v.create("short", []));
  assert.equal(v.exists(), false);
  await v.create(password, []);
  const raw = await v.export();
  for (const update of [
    { iterations: 1 },
    { v: 9 },
    { iv: "" },
    { salt: null },
    { data: "%%%" },
  ])
    await assert.rejects(() =>
      Vault.readBackup(
        JSON.stringify({ ...JSON.parse(raw), ...update }),
        password,
      ),
    );
  assert.equal(await v.export(), raw);
  await assert.rejects(() => v.create(password, [record(3)]));
});
