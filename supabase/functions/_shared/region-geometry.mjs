// A point on an ambiguous boundary returns null for manual confirmation.
export const regions = [
  "臺北市",
  "新北市",
  "桃園市",
  "臺中市",
  "臺南市",
  "高雄市",
  "基隆市",
  "新竹市",
  "嘉義市",
  "新竹縣",
  "苗栗縣",
  "彰化縣",
  "南投縣",
  "雲林縣",
  "嘉義縣",
  "屏東縣",
  "宜蘭縣",
  "花蓮縣",
  "臺東縣",
  "澎湖縣",
  "金門縣",
  "連江縣",
];
function ring(point, vertices) {
  if (!Array.isArray(vertices) || vertices.length < 4) return false;
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [xi, yi] = vertices[i],
      [xj, yj] = vertices[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
function polygon(point, rings) {
  return (
    Array.isArray(rings) &&
    ring(point, rings[0]) &&
    !rings.slice(1).some((r) => ring(point, r))
  );
}
export function resolveRegion(latitude, longitude, geojson) {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < 21 ||
    latitude > 27 ||
    longitude < 118 ||
    longitude > 123
  )
    throw Error("未能確認臺灣縣市");
  const found = new Set();
  for (const f of geojson?.features || []) {
    const raw =
      f.properties?.COUNTYNAME ||
      f.properties?.countyname ||
      f.properties?.name;
    const name = typeof raw === "string" ? raw.replace(/台/g, "臺") : "";
    if (!regions.includes(name)) continue;
    const g = f.geometry,
      p = [longitude, latitude];
    if (
      (g?.type === "Polygon" && polygon(p, g.coordinates)) ||
      (g?.type === "MultiPolygon" && g.coordinates.some((r) => polygon(p, r)))
    )
      found.add(name);
  }
  return found.size === 1 ? [...found][0] : null;
}
