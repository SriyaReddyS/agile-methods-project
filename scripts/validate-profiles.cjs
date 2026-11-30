/* Run: node scripts/validate-profiles.cjs
 * Static checks; does not prove that remote images load in a browser.
 */
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const jsFiles = ["animal-data.js", "animal-cards.js", "animal-detail.js", "home-animals.js", "script.js", "chatbot.js", "conservation-trends.js", "organization-data.js", "pittsburgh-zip-data.js", "organization-map.js", "organization-cards.js", "server/organizations.js"];
for (const file of jsFiles) new vm.Script(read(file), { filename: file });
const context = vm.createContext({});
vm.runInContext(read("animal-data.js") + "\nthis.profiles = ANIMALS; this.regionLabels = REGION_LABELS;", context);
const animals = context.profiles;
assert.equal(animals.length, 50, "Expected exactly 50 profiles");
assert.equal(new Set(animals.map(a => a.scientificName.trim().toLowerCase())).size, 50, "Duplicate scientific names");
assert.equal(new Set(animals.map(a => a.id)).size, animals.length, "Duplicate profile IDs");
const ids = new Set(animals.map(a => a.id));
// Every habitat option must match at least one species, and every species must match an option.
const habitatOptions = [...read("animals.html").match(/<select id="habitat-filter">([\s\S]*?)<\/select>/)[1]
  .matchAll(/<option value="([^"]+)"/g)].map(m => m[1]).filter(v => v !== "all");
for (const option of habitatOptions) {
  assert.ok(animals.some(a => a.habitat.filters?.includes(option)), "No species for habitat option " + option);
}
// Every region option must match at least one species, and every species needs a known region.
const regionKeys = Object.keys(context.regionLabels);
for (const key of regionKeys) assert.ok(animals.some(a => a.range.regions?.includes(key)), "No species for region " + key);
for (const a of animals) {
  assert.ok(Array.isArray(a.range.regions) && a.range.regions.length, a.id + " missing range.regions");
  for (const r of a.range.regions) assert.ok(regionKeys.includes(r), a.id + " unknown region " + r);
}
for (const a of animals) {
  assert.ok(Array.isArray(a.habitat.filters) && a.habitat.filters.length, a.id + " missing habitat.filters");
  for (const tag of a.habitat.filters) assert.ok(habitatOptions.includes(tag), a.id + " unknown habitat filter " + tag);
}
for (const a of animals) {
  assert.match(a.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  for (const field of ["commonName", "scientificName", "description", "habitat", "range", "ecologicalImportance"]) {
    assert.ok(a[field], a.id + " missing " + field);
  }
  assert.ok(a.status?.code && a.status?.label, a.id + " missing status");
  assert.ok(Array.isArray(a.threats) && a.threats.length, a.id + " missing threats");
  const actions = a.localActions || a.protectionActions;
  assert.ok(Array.isArray(actions) && actions.length, a.id + " missing Pittsburgh actions");
  assert.ok(Array.isArray(a.sources) && a.sources.length, a.id + " missing sources");
  const sourceIds = new Set(a.sources.map(s => s.id));
  assert.equal(sourceIds.size, a.sources.length, a.id + " duplicate source ID");
  for (const src of a.sources) assert.equal(new URL(src.url).protocol, "https:");
  const assessment = a.sources.find(s => a.status.sources.includes(s.id) && s.assessed);
  assert.match(assessment?.url || "", /^https:\/\/www\.iucnredlist\.org\/species\/\d+\/\d+$/);
  assert.match(assessment.assessed, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(assessment.published, /^\d{4}$/);
  const facts = [a.description, a.habitat, a.range, a.ecologicalImportance, a.population,
    a.status, ...a.threats, ...(a.conservationMethods || []), ...actions].filter(Boolean);
  for (const fact of facts) {
    assert.ok(fact.sources?.length, a.id + " uncited fact");
    for (const id of fact.sources) assert.ok(sourceIds.has(id), a.id + " references missing source " + id);
  }
  assert.ok(a.image?.src, a.id + " missing image");
  for (const src of [a.image.src, a.image.cardSrc].filter(Boolean)) {
    assert.ok(src.startsWith("images/"), a.id + " must use a local image");
    assert.ok(fs.statSync(path.join(root, src)).size > 0, a.id + " missing local image");
  }
  assert.ok(a.image.alt && a.image.credit && a.image.license && a.image.licenseUrl && a.image.sourceUrl,
    a.id + " incomplete image attribution");
  assert.equal(new URL(a.image.licenseUrl).protocol, "https:");
  assert.equal(new URL(a.image.sourceUrl).protocol, "https:");
  assert.ok(!a.description.text.includes("This profile summarizes"), a.id + " placeholder prose");
  assert.equal(context.getAnimalById(a.id).id, a.id);
  assert.equal(context.getAnimalProfileUrl(a), "animal.html?id=" + encodeURIComponent(a.id));
}
for (const [html, required] of Object.entries({
  "index.html": ["script.js", "animal-data.js", "animal-cards.js", "home-animals.js", "animals.html", "chatbot.js", "chatbot.css"],
  "animals.html": ["script.js", "animal-data.js", "animal-cards.js", "chatbot.js", "chatbot.css"],
  "animal.html": ["script.js", "animal-data.js", "animal-detail.js", "chatbot.js", "chatbot.css"]
})) {
  const page = read(html);
  for (const file of required) assert.ok(page.includes(file), html + " missing " + file);
}
// Ask AI entry points: landing nav/buttons and the profile button open the same widget.
assert.ok(read("index.html").includes("data-open-chatbot"), "index.html missing Ask AI entry point");
assert.ok(read("animal-detail.js").includes("data-open-chatbot"), "animal-detail.js missing Ask AI button");
assert.ok(read("chatbot.js").includes("data-open-chatbot"), "chatbot.js missing opener delegation");
assert.ok(read("chatbot.js").includes("New chat"), "chatbot.js missing chat reset");
// Verified Pittsburgh organization directory the chatbot answers from.
vm.runInContext(read("organization-data.js") + "\nthis.orgs = ORGANIZATIONS;", context);
assert.ok(Array.isArray(context.orgs) && context.orgs.length >= 1, "expected at least one organization");
for (const org of context.orgs) {
  assert.ok(org.id && org.name, "org missing id or name");
  assert.equal(new URL(org.website).protocol, "https:", org.id + " website must be https");
  if (org.address) assert.ok(typeof org.latitude === "number" && typeof org.longitude === "number", org.id + " missing coordinates");
  assert.ok(org.involvement && typeof org.involvement === "object", org.id + " missing involvement");
  for (const key of ["volunteer", "foster", "donate"]) {
    const url = org.involvement[key];
    assert.ok(url === null || new URL(url).protocol === "https:", org.id + " involvement." + key + " must be null or an https URL");
  }
  assert.match(org.involvement_verified, /^\d{4}-\d{2}-\d{2}$/, org.id + " missing involvement_verified");
}
// Local ZIP lookup: Pittsburgh-area (Allegheny County) only, no online geocoding.
vm.runInContext(read("pittsburgh-zip-data.js") + "\nthis.zips = PITTSBURGH_ZIP_COORDINATES;", context);
const zipEntries = Object.entries(context.zips);
assert.ok(zipEntries.length >= 100, "expected Allegheny County ZIP centroids");
for (const [zip, c] of zipEntries) {
  assert.match(zip, /^\d{5}$/);
  assert.ok(c.latitude > 40 && c.latitude < 41 && c.longitude > -81 && c.longitude < -79, zip + " outside the Pittsburgh area");
}
for (const zip of ["15213", "15222", "15147"]) assert.ok(context.zips[zip], "missing ZIP " + zip);
assert.ok(!read("organization-cards.js").includes("zippopotam"), "ZIP lookup must stay local");
assert.ok(read("index.html").includes("pittsburgh-zip-data.js"), "index.html missing pittsburgh-zip-data.js");
// Map: pinned Leaflet version with Subresource Integrity, plus the map script.
const indexHtml = read("index.html");
for (const tag of indexHtml.match(/<(?:script|link)[^>]+cdnjs[^>]*>/g) || []) {
  assert.match(tag, /leaflet\/1\.9\.4\//, "Leaflet must be pinned to 1.9.4");
  assert.match(tag, /integrity="sha512-/, "Leaflet tag missing integrity");
}
assert.ok(indexHtml.includes("organization-map.js"), "index.html missing organization-map.js");
// IUCN trends (generated by scripts/fetch-iucn-trends.cjs).
vm.runInContext(read("conservation-trends.js") + "\nthis.trends = CONSERVATION_TRENDS;", context);
const missingTrends = [];
for (const a of animals) {
  const t = context.trends[a.id];
  if (!t) { missingTrends.push(a.id); continue; }
  assert.ok(!t.population || ["Increasing", "Decreasing", "Stable", "Unknown"].includes(t.population), a.id + " bad trend");
  assert.ok(a.status.sources.includes(t.sourceId), a.id + " trend must cite the IUCN status source");
  assert.match(t.retrieved, /^\d{4}-\d{2}-\d{2}$/, a.id + " trend missing retrieved date");
  for (const h of t.history || []) assert.ok(Number.isInteger(h.year) && h.code && h.label, a.id + " bad history entry");
}
for (const id of Object.keys(context.trends)) assert.ok(ids.has(id), "trend for unknown species " + id);
assert.ok(read("animal.html").includes("conservation-trends.js"), "animal.html missing conservation-trends.js");
if (missingTrends.length) {
  console.warn("WARNING: no IUCN trend data yet for " + missingTrends.length + " species. Run scripts/fetch-iucn-trends.cjs with IUCN_API_TOKEN.");
}
const home = read("home-animals.js");
const featured = [...home.matchAll(/"(amur-leopard|sumatran-orangutan|hawksbill-sea-turtle|red-panda|blue-whale|snow-leopard)"/g)].map(m => m[1]);
assert.equal(featured.length, 6);
for (const id of featured) assert.ok(ids.has(id), "Unknown featured species " + id);
console.log("PASS: JS syntax, " + animals.length + " profiles, sources, images metadata, links, and page dependencies.");
