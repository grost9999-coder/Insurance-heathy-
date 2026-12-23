const { test } = require("node:test"),
  assert = require("node:assert/strict");
test("county lookup supports multipolygons and holes without guessing missing or ambiguous regions", async () => {
  const { resolveRegion } =
    await import("../supabase/functions/_shared/region-geometry.mjs");
  const polygon = [
    [
      [120, 23],
      [121, 23],
      [121, 24],
      [120, 24],
      [120, 23],
    ],
    [
      [120.4, 23.4],
      [120.6, 23.4],
      [120.6, 23.6],
      [120.4, 23.6],
      [120.4, 23.4],
    ],
  ];
  const f = {
    type: "Feature",
    properties: { COUNTYNAME: "嘉義縣" },
    geometry: { type: "Polygon", coordinates: polygon },
  };
  const geo = { features: [f] };
  assert.equal(resolveRegion(23.2, 120.2, geo), "嘉義縣");
  assert.equal(resolveRegion(23.5, 120.5, geo), null);
  assert.equal(resolveRegion(25, 121, geo), null);
  assert.throws(() => resolveRegion(NaN, 120, geo));
  assert.throws(() => resolveRegion("23", 120, geo));
  const multi = {
    ...f,
    properties: { COUNTYNAME: "嘉義市" },
    geometry: { type: "MultiPolygon", coordinates: [polygon] },
  };
  assert.equal(resolveRegion(23.2, 120.2, { features: [multi] }), "嘉義市");
  assert.equal(resolveRegion(23.2, 120.2, { features: [f, multi] }), null);
  assert.equal(
    resolveRegion(23.2, 120.2, {
      features: [{ ...f, properties: { COUNTYNAME: "未知縣市" } }],
    }),
    null,
  );
});
test("official 22-county boundary artifact resolves public city centers and preserves its source hash", async () => {
  const fs = require("node:fs"),
    crypto = require("node:crypto"),
    { resolveRegion } =
      await import("../supabase/functions/_shared/region-geometry.mjs");
  const raw = fs.readFileSync("www/county-boundaries.geojson"),
    geo = JSON.parse(raw),
    meta = JSON.parse(fs.readFileSync("www/county-boundaries-source.json"));
  assert.equal(geo.features.length, 22);
  assert.equal(
    meta.geojsonSha256,
    crypto.createHash("sha256").update(raw).digest("hex"),
  );
  for (const [lat, lon, name] of [
    [25.033, 121.5654, "臺北市"],
    [23.48, 120.4491, "嘉義市"],
    [23.47, 120.29, "嘉義縣"],
    [23.71, 120.54, "雲林縣"],
    [24.433, 118.317, "金門縣"],
    [23.57, 119.58, "澎湖縣"],
    [26.16, 119.95, "連江縣"],
    [23, 120.21, "臺南市"],
    [22.63, 120.3, "高雄市"],
  ])
    assert.equal(resolveRegion(lat, lon, geo), name);
});
