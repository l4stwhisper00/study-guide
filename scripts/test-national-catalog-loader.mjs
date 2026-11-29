import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const manifest = JSON.parse(readFileSync(path.join(root, "catalog-national-manifest.json"), "utf8"));
assert(Array.isArray(manifest.shards) && manifest.shards.length > 0, "Manifest must list JSON shards.");

const records = manifest.shards.flatMap((name) =>
  JSON.parse(readFileSync(path.join(root, name), "utf8"))
);
assert.equal(records.length, manifest.importedRecords, "Shard record count must match the manifest.");
assert.equal(new Set(records.map((record) => record.id)).size, records.length, "National records must have unique IDs.");
assert(records.every((record) => record.id && record.n && record.c && ["vuz", "college"].includes(record.t)),
  "Every national record must have a name, locality, ID and valid education type.");
assert(records.some((record) => record.inn || record.ogrn || record.legalEntityStatus),
  "Detailed registry metadata must remain available in the JSON shards.");

const baseContext = {};
const baseCode = readFileSync(path.join(root, "data.js"), "utf8") + "\n" +
  readFileSync(path.join(root, "data-extra.js"), "utf8") + "\n;globalThis.__schools = SCHOOLS;";
vm.runInNewContext(baseCode, baseContext, { timeout: 5000 });
const baseSchools = baseContext.__schools;
const baseIds = new Set(baseSchools.map((school) => school.id));
const duplicateIds = records.filter((record) => baseIds.has(record.id));
assert.equal(duplicateIds.length, 0, "National shard IDs must not duplicate the base catalogue.");

const combinedByType = { vuz: 0, college: 0 };
const combinedByCategory = {};
for (const school of [...baseSchools, ...records]) {
  combinedByType[school.t]++;
  if (school.cat) combinedByCategory[school.cat] = (combinedByCategory[school.cat] || 0) + 1;
}
assert.equal(manifest.totals.combinedCatalogueRecords, baseSchools.length + records.length);
assert.deepEqual(manifest.totals.combinedByType, combinedByType);
assert.deepEqual(manifest.totals.combinedByCategory, combinedByCategory);
assert.equal(manifest.totals.combinedCatalogueSettlements, new Set([...baseSchools, ...records].map((school) => school.c)).size);

const monoBytes = statSync(path.join(root, "catalog-national.js")).size;
assert(monoBytes < 12000, "The blocking national JavaScript file must remain a small metadata stub.");

const homeHtml = readFileSync(path.join(root, "index.html"), "utf8");
const catalogueHtml = readFileSync(path.join(root, "vuzi.html"), "utf8");
assert(homeHtml.includes('src="catalog-national-loader.js"'), "Home page must load catalogue metadata asynchronously.");
assert(catalogueHtml.includes('src="catalog-national-loader.js"'), "Directory must use asynchronous catalogue loading.");
assert(!catalogueHtml.includes('src="catalog-national.js"'), "Directory must not load the old monolithic catalogue script.");
assert(homeHtml.includes("населённых пунктов"), "Home page must use the correct settlement label.");

const loader = readFileSync(path.join(root, "catalog-national-loader.js"), "utf8");
assert(loader.includes("document.body.dataset.page !== 'vuzi'"),
  "The home page must load only the small manifest, not all national records.");
assert(loader.includes("Promise.all(manifest.shards.map"),
  "The directory must download JSON shards concurrently.");

const app = readFileSync(path.join(root, "app.js"), "utf8");
assert(app.includes("const PAGE_SIZE = 48"), "Directory rendering must paginate institution cards.");
assert(app.includes("data-show-more"), "Directory must provide a show-more control.");
assert(app.includes("Открыть страницу с ценами"), "Cards must link to the current official price source.");
assert(!app.includes("await window.studyGuideAuthReady"), "Cloud profile restoration must not block initial page rendering.");
assert(app.includes("catalog:national-meta-ready"), "Homepage statistics must refresh from manifest metadata.");
assert(app.includes("catalog:national-ready"), "Directory filters must refresh after records are loaded.");
assert(app.includes("Посмотреть цены на сайте"), "Institution profile must link to official tuition pages.");

console.log(
  "National catalogue performance test passed: " +
  baseSchools.length + " base + " + records.length + " national records, " +
  manifest.totals.combinedCatalogueSettlements + " settlements, async metadata, lazy JSON shards and 48-card pagination."
);
