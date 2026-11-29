/* Load national catalogue metadata immediately and data shards only on the catalogue page. */
(() => {
  'use strict';

  async function fetchJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return response.json();
  }

  window.CATALOG_NATIONAL_READY = (async () => {
    const manifest = await fetchJson('catalog-national-manifest.json', { cache: 'no-store' });
    if (!Array.isArray(manifest.shards) || !manifest.shards.length) {
      throw new Error('The national catalogue manifest has no data shards.');
    }

    // Publish current catalogue counts before the larger records are downloaded.
    window.CATALOG_NATIONAL = { ...manifest, records: [] };
    window.dispatchEvent(new CustomEvent('catalog:national-meta-ready', { detail: manifest }));

    // Home page needs only total counts and category totals. Do not download all
    // 5,400 records until a visitor opens the full directory.
    if (document.body.dataset.page !== 'vuzi') return window.CATALOG_NATIONAL;

    const version = encodeURIComponent(manifest.generatedAt || '1');
    const parts = await Promise.all(manifest.shards.map(name =>
      fetchJson(name + '?v=' + version, { cache: 'force-cache' })
    ));
    const records = parts.flat();
    if (records.length !== Number(manifest.importedRecords)) {
      throw new Error('National catalogue size mismatch: expected ' +
        manifest.importedRecords + ', received ' + records.length);
    }

    const existing = new Set(SCHOOLS.map(item => item.id));
    const additions = [];
    for (const record of records) {
      if (!record || !record.id || existing.has(record.id)) continue;
      existing.add(record.id);
      additions.push(record);
    }
    SCHOOLS.push(...additions);

    window.CATALOG_NATIONAL = { ...manifest, records };
    window.CATALOG_NATIONAL_LOADED = true;
    window.dispatchEvent(new CustomEvent('catalog:national-ready', {
      detail: {
        importedRecords: records.length,
        addedRecords: additions.length,
        totalRecords: SCHOOLS.length
      }
    }));
    return window.CATALOG_NATIONAL;
  })().catch(error => {
    window.CATALOG_NATIONAL_LOAD_ERROR = error;
    console.warn('National catalogue could not be loaded; the base catalogue remains available.', error);
    const status = document.getElementById('catalogFreshness');
    if (status) {
      status.textContent = 'Национальная база временно не загрузилась. Базовый каталог остаётся доступен; попробуй обновить страницу позже.';
    }
    return null;
  });
})();
