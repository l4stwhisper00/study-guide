/* Навигатор выпускника: логика + анимации (vanilla, IntersectionObserver only) */
'use strict';
document.documentElement.classList.remove('no-js');
document.documentElement.classList.add('js');

/* ---------- Хранилище ---------- */
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem('nav_' + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    try {
      localStorage.setItem('nav_' + key, JSON.stringify(value));
      if (typeof window.studyGuidePersist === 'function') {
        void window.studyGuidePersist(key, value);
      }
    } catch {}
  },
};

/* ---------- Общие ---------- */
const $  = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const escapeHtml = s => String(s).replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));
const TYPE_LABEL = { vuz: 'Вуз', college: 'Колледж' };
const TYPE_CLASS = { vuz: 'tag-vuz', college: 'tag-college' };
const HUES = { it: 255, eng: 210, med: 350, econ: 140, law: 45, hum: 285, sci: 190, agro: 95, edu: 320, art: 20, other: 260 };

async function updateCatalogFreshness() {
  const element = $('#catalogFreshness');
  if (!element) return;
  const formatDate = value => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('ru-RU');
  };
  try {
    const [siteResponse, dataResponse] = await Promise.all([
      fetch('catalog-source-status.json', { cache: 'no-store' }).catch(() => null),
      fetch('catalog-data-status.json', { cache: 'no-store' }).catch(() => null)
    ]);
    const reports = await Promise.all([
      siteResponse?.ok ? siteResponse.json().catch(() => null) : null,
      dataResponse?.ok ? dataResponse.json().catch(() => null) : null
    ]);
    const [siteReport, dataReport] = reports;
    const messages = [];
    if (siteReport?.checkedAt) {
      messages.push(`Проверка официальных сайтов и документов: ${formatDate(siteReport.checkedAt)} · доступны ${siteReport.reachable} из ${siteReport.total} ссылок.`);
    } else {
      messages.push('Плановая проверка официальных ссылок ещё не выполнялась.');
    }
    if (dataReport?.checkedAt) {
      const updated = (Number(dataReport.updatedPrices) || 0) + (Number(dataReport.updatedBudgetPlaces) || 0);
      messages.push(`Проверка приёмных данных: ${formatDate(dataReport.checkedAt)} · обновлено цен: ${Number(dataReport.updatedPrices) || 0}, сведений о бюджетных/субсидируемых местах: ${Number(dataReport.updatedBudgetPlaces) || 0}.`);
      if (dataReport.lastSuccessfulDataAt) {
        messages.push(`Последнее успешное обновление цифр: ${formatDate(dataReport.lastSuccessfulDataAt)}.`);
      } else if (updated === 0) {
        messages.push('В последней проверке новые цифры автоматически не извлечены — старые значения не перезаписывались, источники требуют проверки.');
      }
      if (Number(dataReport.needsReview) > 0) {
        messages.push(`Источников требуют ручной проверки: ${Number(dataReport.needsReview)}.`);
      }
    } else {
      messages.push('Автоматическое обновление цен и бюджетных мест ожидает первого запуска.');
    }
    if (typeof CATALOG_NATIONAL !== 'undefined') {
      const imported = Number(CATALOG_NATIONAL.importedRecords) || 0;
      const settlements = Number(CATALOG_NATIONAL.uniqueSettlements) || Number(CATALOG_NATIONAL.uniqueCities) || 0;
      if (imported > 0) {
        messages.push(`Национальный список площадок: ${imported} записей в ${settlements} населённых пунктах; источник — ${CATALOG_NATIONAL.source || 'не указан'}, снимок ${CATALOG_NATIONAL.snapshotDate || 'не указан'}.`);
      } else {
        messages.push('Массовый национальный набор пока не подключён: в каталоге остаётся базовый список учреждений. Новые записи будут добавлены после получения разрешённой выгрузки и проверки дублей.');
      }
    }
    messages.push('Доступность ссылки не означает, что опубликованные учреждением условия не изменились. Каждая цена и цифра мест должна открываться в своём официальном источнике.');
    element.textContent = messages.join(' ');
  } catch {
    element.textContent = 'Плановая проверка источников выполняется раз в 14 дней. Данные без подтверждённой программы, года и официальной ссылки не показываются как точные.';
  }
}
updateCatalogFreshness();
function icon(name, cls = 'icon') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#${name}"/></svg>`;
}

function schoolOfficialUrl(school) {
  if (school.officialUrl) return school.officialUrl;
  if (school.u) return /^https?:/i.test(school.u) ? school.u : 'https://' + school.u;
  return '';
}

function schoolMapLinks(school) {
  const location = school.address
    ? school.n + ', ' + school.address + ', ' + school.c
    : school.n + ', ' + school.c;
  const query = encodeURIComponent(location);
  return {
    yandex: 'https://yandex.ru/maps/?text=' + query,
    twoGis: 'https://2gis.ru/search/' + query,
    admissions: 'https://yandex.ru/search/?text=' + encodeURIComponent(
      school.n + ' ' + school.c + ' приёмная комиссия бюджетные места стоимость обучения 2027'
    ),
  };
}

function getSchoolDetails(school) {
  const details = typeof getCatalogDetails === 'function'
    ? getCatalogDetails(school)
    : {
      ownership: 'unknown', programs: [], budgetPlaces: [], tuition: [],
      minimumScores: [], passingScores: [], verifiedAt: null, sourceUrl: null
    };
  const ownership = details.ownership && details.ownership !== 'unknown'
    ? details.ownership
    : (school.ownership || 'unknown');
  return {
    ...details,
    ownership,
    ownershipSource: details.ownershipSource || school.ownershipSource || '',
    ownershipConfidence: details.ownershipConfidence && details.ownershipConfidence !== 'unknown'
      ? details.ownershipConfidence
      : (details.ownershipSource || school.ownershipSource ? 'official-name' : ownership === 'unknown' ? 'unknown' : 'name-inferred'),
    programs: details.programs?.length ? details.programs : (school.programs || []),
    sourceUrl: details.sourceUrl || school.sourceUrl || null,
    verifiedAt: details.verifiedAt || (/^\d{4}-\d{2}-\d{2}$/.test(school.sourceSnapshot || "") ? school.sourceSnapshot : null),
  };
}

function hasNumber(value) { return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)); }

function money(value) {
  return hasNumber(value)
    ? new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(value)) + ' ₽'
    : 'Нет подтверждённых данных';
}

function latestYearRows(rows) {
  const valid = (Array.isArray(rows) ? rows : []).filter(item => hasNumber(item.year));
  if (!valid.length) return [];
  const year = Math.max(...valid.map(item => Number(item.year)));
  return valid.filter(item => Number(item.year) === year);
}

function budgetPlacesSummary(details) {
  const rows = latestYearRows((details.budgetPlaces || []).filter(item => hasNumber(item.count)));
  if (!rows.length) return null;
  const unique = new Map();
  rows.forEach(item => {
    const key = [item.program || '', item.fundingType || '', item.form || ''].join('|');
    if (!unique.has(key)) unique.set(key, item);
  });
  return {
    year: Number(rows[0].year),
    count: [...unique.values()].reduce((sum, item) => sum + Number(item.count), 0),
    programs: new Set([...unique.values()].map(item => item.program || 'Программа не указана')).size
  };
}

function tuitionSummary(details) {
  const rows = latestYearRows((details.tuition || []).filter(item =>
    item.sourceUrl || hasNumber(item.annualRub) || hasNumber(item.monthlyRub)
  ));
  if (!rows.length) return null;
  return {
    year: Number(rows[0].year),
    programs: new Set(rows.map(item => item.program || '')).size,
    sources: [...new Set(rows.map(item => item.sourceUrl).filter(Boolean))]
  };
}

function tuitionSourceLinks(details, school) {
  const grouped = new Map();
  (details.tuition || []).forEach(item => {
    const url = item.sourceUrl || '';
    if (!url) return;
    if (!grouped.has(url)) grouped.set(url, { url, programs: [], years: [] });
    const row = grouped.get(url);
    if (item.program && !row.programs.includes(item.program)) row.programs.push(item.program);
    if (item.year && !row.years.includes(Number(item.year))) row.years.push(Number(item.year));
  });
  if (!grouped.size) {
    const url = schoolOfficialUrl(school) || details.sourceUrl || '';
    if (url) grouped.set(url, {
      url,
      programs: [],
      years: [],
      fallback: true
    });
  }
  return [...grouped.values()];
}

function passingScoreSummary(details) {
  const rows = latestYearRows((details.passingScores || []).filter(item => hasNumber(item.score)));
  const programs = new Set(rows.map(item => item.program || 'Программа не указана'));
  const minimumRows = latestYearRows((details.minimumScores || []).filter(item => hasNumber(item.score)));
  if (!rows.length && !minimumRows.length) return null;
  const budgetScores = rows.filter(item => item.basis === 'budget').map(item => Number(item.score));
  const paidScores = rows.filter(item => item.basis === 'paid').map(item => Number(item.score));
  return {
    year: Number((rows[0] || minimumRows[0]).year),
    programs: programs.size,
    minimumRows: minimumRows.length,
    hasPassingScores: rows.length > 0,
    minBudget: budgetScores.length ? Math.min(...budgetScores) : null,
    minPaid: paidScores.length ? Math.min(...paidScores) : null
  };
}

function ownershipBadge(details) {
  const confidenceNote = details.ownershipConfidence === 'name-inferred' ? ' · по названию' : '';
  if (details.ownership === 'private') {
    return '<span class="ownership-tag ownership-private">Частное' + confidenceNote + '</span>';
  }
  if (details.ownership === 'public') {
    return '<span class="ownership-tag ownership-public">Государственное' + confidenceNote + '</span>';
  }
  return '<span class="ownership-tag ownership-unknown">Форма собственности не подтверждена</span>';
}

const PROFILE_CATEGORIES = {
  it: 'Профиль каталога — информационные технологии, программирование, информационные системы и цифровые сервисы.',
  med: 'Профиль каталога — медицина, фармация, сестринское дело и смежные направления здравоохранения.',
  eng: 'Профиль каталога — инженерия, техника, производство, транспорт, строительство и прикладные технологии.',
  econ: 'Профиль каталога — экономика, финансы, управление, бизнес и организация услуг.',
  law: 'Профиль каталога — юриспруденция, правоохранительная деятельность и правовые дисциплины.',
  hum: 'Профиль каталога — гуманитарные науки, языки, коммуникации, история и общественные дисциплины.',
  sci: 'Профиль каталога — естественные, математические и исследовательские направления.',
  agro: 'Профиль каталога — сельское хозяйство, агрономия, ветеринария и природопользование.',
  edu: 'Профиль каталога — педагогика, образование, психология и социальная работа.',
  art: 'Профиль каталога — искусство, культура, дизайн и творческие направления.',
  other: 'Профиль каталога пока не уточнён по отдельным образовательным программам.'
};

function schoolDescription(school, details, category) {
  if (details.description) {
    return {
      text: details.description,
      sourceUrl: details.descriptionSourceUrl || details.sourceUrl,
      generated: false
    };
  }
  const raw = String(school.d || '').trim();
  const isGeneric = !raw ||
    /условия приёма и программы уточняются|перечень программ уточняется|филиал образовательной организации|образовательная организация\. условия приёма|отдельная учебная площадка|учебная площадка\s*\/\s*кампус/i.test(raw);
  if (!isGeneric) {
    return { text: raw, sourceUrl: details.sourceUrl, generated: false };
  }
  const typeName = school.t === 'college' ? 'колледж или организация среднего профессионального образования' : 'организация высшего образования';
  const place = school.locationKind === 'branch'
    ? 'Это отдельный филиал' + (school.parentName ? ' головной организации «' + school.parentName + '»' : ' образовательной организации') + '.'
    : school.locationKind === 'campus' ? 'Это отдельная учебная площадка организации.' : '';
  const categoryText = PROFILE_CATEGORIES[school.cat] || PROFILE_CATEGORIES.other;
  const listedPrograms = (details.programs || []).filter(Boolean).slice(0, 7);
  const programsText = listedPrograms.length
    ? ' На странице приёма учреждения перечислены направления: ' + listedPrograms.join('; ') + '.'
    : '';
  const missingProgramsText = listedPrograms.length
    ? ' Полный перечень специальностей и условия приёма проверяй в актуальных правилах приёма.'
    : ' Точный перечень специальностей, формы обучения и условия приёма нужно сверять с документами приёмной комиссии.';
  return {
    text: school.n + ' — ' + typeName + ' в населённом пункте ' + school.c +
      (school.region ? ' (' + school.region + ')' : '') + '. ' + place + ' ' + categoryText +
      programsText + missingProgramsText,
    sourceUrl: details.sourceUrl,
    generated: true,
    programsVerified: listedPrograms.length > 0
  };
}

function renderCardAdmissionSummary(details, school) {
  const budget = budgetPlacesSummary(details);
  const tuition = tuitionSummary(details);
  const tuitionLinks = tuitionSourceLinks(details, school);
  const score = passingScoreSummary(details);
  const budgetText = budget
    ? budget.count + ' мест по ' + budget.programs + ' указанным программам · ' + budget.year
    : 'Нет подтверждённых данных';
  const tuitionText = tuition
    ? 'Цена и условия на сайте · ' + tuition.programs + ' программ · ' + tuition.year
    : tuitionLinks.length ? 'Проверь актуальную цену на сайте учреждения' : 'Нет подтверждённой ссылки на цену';
  const tuitionLink = tuitionLinks[0]
    ? '<a class="card-source-link" href="' + escapeHtml(tuitionLinks[0].url) + '" target="_blank" rel="noopener noreferrer">Открыть страницу с ценами</a>'
    : '';
  const scoreText = score
    ? (score.hasPassingScores
      ? [
        score.minBudget !== null ? 'бюджет от ' + score.minBudget : '',
        score.minPaid !== null ? 'платное от ' + score.minPaid : ''
      ].filter(Boolean).join(' / ') + ' баллов · ' + score.programs + ' программ · ' + score.year
      : 'Есть только пороги ЕГЭ для подачи · ' + score.year)
    : 'Нет подтверждённых данных';
  return '<div class="card-admission-summary">' +
    '<p><span>Бюджетные места</span><b>' + escapeHtml(budgetText) + '</b></p>' +
    '<p><span>Платное обучение</span><b>' + escapeHtml(tuitionText) + '</b>' + tuitionLink + '</p>' +
    '<p><span>Точные проходные</span><b>' + escapeHtml(scoreText) + '</b></p>' +
    '</div>';
}

function renderBudgetPlaces(details) {
  const rows = latestYearRows((details.budgetPlaces || []).filter(item => hasNumber(item.count)));
  if (!rows.length) return '<p class="catalog-data-empty">Нет подтверждённого количества бюджетных мест по программам опубликованного набора. Это не означает, что бюджетных мест нет: количество не удалось подтвердить по доступному документу.</p>';
  const total = budgetPlacesSummary(details);
  return '<p class="catalog-data-summary"><b>Итого по указанным программам: ' +
    escapeHtml(String(total.count)) + ' бюджетных мест · ' + escapeHtml(String(total.year)) +
    '</b><br><span>Сумма контрольных цифр из перечисленных строк; квоты и формы обучения показываются в источнике отдельно.</span></p>' +
    '<ul class="catalog-data-list">' + rows.map(item =>
      '<li><b>' + escapeHtml(item.program || 'Программа не указана') + '</b><span>' +
      escapeHtml(String(item.count)) + ' мест · ' + escapeHtml(String(item.year || 'год не указан')) +
      (item.form ? ' · ' + escapeHtml(item.form) : '') +
      (item.fundingType ? ' · ' + escapeHtml(item.fundingType) : '') +
      (item.sourceUrl ? ' · <a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Источник</a>' : '') +
      '</span></li>'
    ).join('') + '</ul>';
}

function renderMinimumScores(details) {
  const rows = latestYearRows((details.minimumScores || []).filter(item => hasNumber(item.score)));
  if (!rows.length) {
    return '<div class="catalog-score-block"><h4>Минимальные пороги для подачи</h4><p class="catalog-data-empty">Нет подтверждённых минимальных баллов по отдельным вступительным испытаниям. Это не означает, что порог равен нулю.</p></div>';
  }
  return '<div class="catalog-score-block"><h4>Минимальные пороги для подачи</h4>' +
    '<p class="school-profile-hint">Это минимумы по отдельным вступительным испытаниям, а не проходной балл конкурса.</p>' +
    '<ul class="catalog-data-list">' + rows.map(item =>
      '<li><b>' + escapeHtml(item.subject || item.program || 'Вступительное испытание') + '</b><span>' +
      escapeHtml(String(item.score)) + ' баллов · ' + escapeHtml(String(item.year)) +
      (item.form ? ' · ' + escapeHtml(item.form) : '') +
      (item.sourceUrl ? ' · <a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Источник</a>' : '') +
      '</span></li>'
    ).join('') + '</ul></div>';
}

function renderPassingScores(details, school) {
  const rows = latestYearRows((details.passingScores || []).filter(item => hasNumber(item.score)));
  if (!rows.length) return '<p class="catalog-data-empty">Нет подтверждённых проходных баллов по программам и конкурсам. Старый ориентир каталога не подменяет результаты официального зачисления.</p>';
  return '<ul class="catalog-data-list">' + rows.map(item => {
    const basis = item.basis === 'budget' ? 'Бюджет' : item.basis === 'paid' ? 'Платное' : 'Условия не уточнены';
    const scale = item.scoreScale === 'five' || item.scoreKind === 'certificate-average' ? ' / 5' : ' баллов';
    const kind = item.scoreKind === 'minimum-admitted-total'
      ? 'Минимальный балл среди зачисленных'
      : item.scoreKind === 'certificate-average'
        ? 'Проходной средний балл аттестата'
        : 'Проходной балл';
    return '<li><b>' + escapeHtml(item.program || 'Программа не указана') + '</b><span>' +
      escapeHtml(kind + ': ' + item.score + scale + ' · ' + basis + ' · ' + item.year) +
      (item.form ? ' · ' + escapeHtml(item.form) : '') +
      (item.sourceUrl ? ' · <a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Источник</a>' : '') +
      '</span></li>';
  }).join('') + '</ul>';
}

function renderTuition(details, school) {
  const links = tuitionSourceLinks(details, school);
  if (!links.length) {
    return '<p class="catalog-data-empty">Актуальную стоимость и варианты оплаты нужно уточнить на официальном сайте учреждения или в приёмной комиссии.</p>';
  }
  return '<p class="school-profile-hint">Цены здесь не дублируются: они могут меняться по году набора, программе и форме обучения. Открой официальный источник, чтобы увидеть актуальную стоимость.</p>' +
    '<ul class="catalog-data-list">' + links.map(item => {
      const years = item.years.length
        ? ' · год набора: ' + item.years.sort((a, b) => b - a).join(', ')
        : '';
      const programmeLabel = item.programs.length === 1
        ? item.programs[0]
        : item.programs.length
          ? item.programs.length + ' программ'
          : 'Официальный сайт учреждения';
      return '<li><b>' + escapeHtml(programmeLabel) + '</b><span>' +
        (item.fallback ? 'Перейди в раздел приёма и стоимости обучения' : 'Официальная страница с ценой и условиями оплаты') +
        escapeHtml(years) +
        ' · <a href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener noreferrer">Посмотреть цены на сайте</a>' +
        '</span></li>';
    }).join('') + '</ul>';
}

function scoreMeta(school) {
  if (school.s == null || !Number.isFinite(Number(school.s))) {
    return {
      value: 'Нет подтверждённых данных',
      label: school.t === 'college' ? 'Средний балл аттестата' : 'Проходной балл ЕГЭ',
      note: 'Значение не опубликовано в каталоге. Уточни его в приёмной комиссии по конкретной специальности и форме обучения.',
    };
  }
  return {
    value: String(school.s) + (school.t === 'college' ? ' / 5' : ' баллов'),
    label: school.t === 'college' ? 'Справочный ориентир среднего балла аттестата' : 'Справочный ориентир суммы ЕГЭ',
    note: 'Это прежний ориентир каталога, не официальный проходной балл и не минимальный порог для подачи. Точные итоги зачисления показываются отдельно только при наличии опубликованного источника.',
  };
}

function chanceInfo(school) {
  const scores = store.get('scores', {});
  if (school.s == null || !Number.isFinite(Number(school.s))) {
    return { cls: 'chance-unknown', text: 'Нет подтверждённого ориентира' };
  }
  if (school.t === 'college') {
    const gpa = Number(scores.gpa);
    if (!gpa) return { cls: 'chance-unknown', text: 'Укажи балл аттестата' };
    const diff = school.s - gpa;
    if (diff <= 0)   return { cls: 'chance-ok',    text: 'Выше ориентира по аттестату' };
    if (diff <= 0.4) return { cls: 'chance-close', text: `Ниже ориентира на ~${diff.toFixed(1)} балла` };
    return { cls: 'chance-low', text: `Ниже ориентира на ${diff.toFixed(1)} балла` };
  }
  const required = school.sub || [];
  if (!required.length || required.some(k => !(Number(scores[k]) > 0))) {
    return { cls: 'chance-unknown', text: 'Укажи баллы по всем нужным ЕГЭ' };
  }
  const sum = required.reduce((n, k) => n + Number(scores[k]), 0);
  const diff = school.s - sum;
  if (diff <= 0)  return { cls: 'chance-ok',    text: `Выше ориентира на ${-diff} б.` };
  if (diff <= 20) return { cls: 'chance-close', text: `Ниже ориентира на ${diff} б.` };
  return { cls: 'chance-low', text: `Не хватает ${diff} б. по ориентиру` };
}

function renderStats() {
  const meta = window.CATALOG_NATIONAL || {};
  const totals = meta.totals || {};
  const typeCounts = totals.combinedByType || {};
  const vuz = Number.isFinite(Number(typeCounts.vuz)) && typeCounts.vuz !== ''
    ? Number(typeCounts.vuz)
    : SCHOOLS.filter(s => s.t === 'vuz').length;
  const college = Number.isFinite(Number(typeCounts.college)) && typeCounts.college !== ''
    ? Number(typeCounts.college)
    : SCHOOLS.filter(s => s.t === 'college').length;
  const cities = Number.isFinite(Number(totals.combinedCatalogueSettlements))
    ? Number(totals.combinedCatalogueSettlements)
    : new Set(SCHOOLS.map(s => s.c).filter(Boolean)).size;
  const total = Number.isFinite(Number(totals.combinedCatalogueRecords))
    ? Number(totals.combinedCatalogueRecords)
    : SCHOOLS.length;
  $('[data-stat="vuz"]').forEach(el => el.textContent = vuz.toLocaleString('ru-RU'));
  $('[data-stat="college"]').forEach(el => el.textContent = college.toLocaleString('ru-RU'));
  $('[data-stat="cities"]').forEach(el => el.textContent = cities.toLocaleString('ru-RU'));
  $('[data-stat="topics"]').forEach(el => el.textContent = Object.values(EXAM_TOPICS).reduce((n, s) => n + s.topics.length, 0));
  $('[data-stat="total"]').forEach(el => el.textContent = total.toLocaleString('ru-RU'));
}

/* ---------- Кастомный select ---------- */
function initCustomSelect(sel, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'cselect';
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'cselect-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  const list = document.createElement('div');
  list.className = 'cselect-list';
  list.innerHTML = Array.from(sel.options).map(o =>
    `<button type="button" role="option" data-v="${o.value}" aria-selected="${o.value === sel.value}">${o.text}</button>`).join('');
  wrap.append(btn, list);
  const setLabel = () => { btn.textContent = sel.options[sel.selectedIndex].text; };
  setLabel();
  btn.addEventListener('click', () => wrap.classList.toggle('open'));
  list.addEventListener('click', e => {
    const opt = e.target.closest('[data-v]');
    if (!opt) return;
    sel.value = opt.dataset.v;
    list.querySelectorAll('[role=option]').forEach(b => b.setAttribute('aria-selected', String(b === opt)));
    wrap.classList.remove('open'); setLabel(); onChange(sel.value);
  });
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) wrap.classList.remove('open'); });
}

/* ---------- Scroll-reveal (двусторонний, только IO) ---------- */
function initReveal() {
  $$('[data-stagger]').forEach(group => {
    Array.from(group.children).forEach((child, i) => {
      child.style.setProperty('--rd', (Math.min(i, 12) * 80) + 'ms');
    });
  });
  const items = $$('.reveal-up, .reveal-side');
  if (!items.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    items.forEach(el => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const el = entry.target;
      if (entry.isIntersecting) el.classList.add('is-visible');
      else { el.classList.remove('is-visible'); el.style.willChange = ''; }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  items.forEach(el => {
    el.addEventListener('transitionend', e => {
      if (e.target === el && e.propertyName === 'transform' && el.classList.contains('is-visible')) {
        el.style.willChange = 'auto';
      }
    });
    io.observe(el);
  });
}

/* ---------- Портреты и фото зданий: Wikipedia API + фолбэки ---------- */
function loadPortraits() {
  $$('[data-wiki]').forEach(box => {
    fetch('https://ru.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(box.dataset.wiki))
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(j => {
        const src = j.thumbnail && j.thumbnail.source;
        if (!src) throw 0;
        const img = new Image();
        img.alt = '';
        img.onload = () => { box.appendChild(img); box.classList.add('has-img'); };
        img.src = src;
      })
      .catch(() => box.classList.add('no-img'));
  });
}

const photoCache = store.get('wiki_imgs', {});
function initCardPhotos() {
  const covers = $$('.card-cover[data-photo]');
  if (!covers.length) return;
  const apply = (box, url) => {
    if (!url) return;
    box.style.backgroundImage = `url('${url}')`;
    box.classList.add('has-photo');
  };
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const box = entry.target;
      io.unobserve(box);
      const key = box.dataset.photo;
      if (key in photoCache) { apply(box, photoCache[key]); return; }
      fetch('https://ru.wikipedia.org/w/api.php?action=query&format=json&origin=*' +
            '&generator=search&gsrlimit=1&prop=pageimages&pithumbsize=640&gssearch=' + encodeURIComponent(key))
        .then(r => (r.ok ? r.json() : Promise.reject()))
        .then(j => {
          const page = j.query && Object.values(j.query.pages)[0];
          const url = page && page.thumbnail ? page.thumbnail.source : '';
          if (Object.keys(photoCache).length < 80) { photoCache[key] = url; store.set('wiki_imgs', photoCache); }
          apply(box, url);
        })
        .catch(() => { photoCache[key] = ''; store.set('wiki_imgs', photoCache); });
    });
  }, { rootMargin: '200px' });
  covers.forEach(box => {
    if (box.dataset.photo in photoCache) apply(box, photoCache[box.dataset.photo]);
    else io.observe(box);
  });
}

/* ---------- Главная ---------- */
function initHome() {
  renderStats();
  const top = SCHOOLS.filter(s => s.t === 'vuz' && s.s != null).sort((a, b) => b.s - a.s).slice(0, 5);
  $('#topList').innerHTML = top.map((s, i) => `
    <li>
      <span class="n">${i + 1}.</span>
      <span><a href="vuzi.html?school=${encodeURIComponent(s.id)}">${escapeHtml(s.n)}</a>
        <small>${escapeHtml(s.c)}</small></span>
      <span class="sc">${s.s}<small> б. · ориентир</small></span>
    </li>`).join('');

  const renderDirectories = () => {
    const catCount = { ...(window.CATALOG_NATIONAL?.totals?.combinedByCategory || {}) };
    if (!Object.keys(catCount).length) {
      SCHOOLS.forEach(s => { catCount[s.cat] = (catCount[s.cat] || 0) + 1; });
    }
    $('#dirList').innerHTML = CATEGORIES.filter(c => catCount[c.key]).map(c => `
      <li class="reveal-up">
        <a class="dir-card" href="vuzi.html?cat=${c.key}">
          <span class="icon-box">${icon(c.icon)}</span>
          <span><b>${c.name}</b><span>${Number(catCount[c.key]).toLocaleString('ru-RU')} заведений</span></span>
        </a>
      </li>`).join('');
  };
  renderDirectories();
  window.studyGuideRefreshCatalog = () => {
    renderStats();
    renderDirectories();
  };

  loadPortraits();
}

/* ---------- Страница вузов ---------- */
function initVuzi() {
  renderStats();
  const state = {
    q: new URLSearchParams(location.search).get('q') || '',
    type: 'all',
    sort: 'default',
    cat: new URLSearchParams(location.search).get('cat') || '',
    city: new URLSearchParams(location.search).get('city') || '',
    subj: '',
    favOnly: false,
    fav: store.get('fav', []),
  };

  /* Мои баллы */
  const egeKeys = ['rus', 'math', 'phys', 'inf', 'soc', 'hist', 'eng', 'chem', 'bio'];
  const egeInputs = $('#egeInputs');
  egeInputs.innerHTML = egeKeys.map(k => `
    <label class="score-field">
      <span>${SUBJECTS[k]}</span>
      <input type="number" min="0" max="100" data-ege="${k}" placeholder="—" inputmode="numeric">
    </label>`).join('');

  const updateSummary = () => {
    const s = store.get('scores', {});
    const filled = egeKeys.filter(k => Number(s[k]) > 0).length;
    $('#scoresSummary').textContent = filled
      ? `· ${filled} предм. ЕГЭ${s.gpa ? ' + аттестат' : ''}`
      : (s.gpa ? '· аттестат указан' : '· не указаны');
  };
  const fillScores = () => {
    const s = store.get('scores', {});
    egeInputs.querySelectorAll('input').forEach(inp => { inp.value = s[inp.dataset.ege] ?? ''; });
    $('#gpaInput').value = s.gpa ?? '';
    updateSummary();
  };
  fillScores();

  egeInputs.addEventListener('input', () => {
    const s = store.get('scores', {});
    egeInputs.querySelectorAll('input').forEach(inp => {
      s[inp.dataset.ege] = inp.value === '' ? 0 : Math.max(0, Math.min(100, Number(inp.value) || 0));
    });
    store.set('scores', s); updateSummary(); render();
  });
  $('#gpaInput').addEventListener('input', e => {
    const s = store.get('scores', {});
    s.gpa = e.target.value === '' ? 0 : Math.min(5, Math.max(2, Number(e.target.value) || 0));
    store.set('scores', s); updateSummary(); render();
  });
  $('#clearScores').addEventListener('click', () => { store.set('scores', {}); fillScores(); render(); });

  /* Фильтры пересобираются после асинхронной загрузки национального каталога. */
  const catChips = $('#catChips');
  const cityChips = $('#cityChips');
  const citySearch = $('#citySearch');
  const cityOptions = $('#catalogCityOptions');
  const subjChips = $('#subjChips');

  function rebuildFilterOptions() {
    const catCount = {};
    SCHOOLS.forEach(s => { catCount[s.cat] = (catCount[s.cat] || 0) + 1; });
    catChips.innerHTML =
      `<button type="button" class="chip" data-cat="" aria-pressed="${state.cat === ''}">Все</button>` +
      CATEGORIES.filter(c => catCount[c.key]).map(c => `
        <button type="button" class="chip" data-cat="${c.key}" aria-pressed="${state.cat === c.key}">
          ${c.name} <span class="count">${catCount[c.key]}</span>
        </button>`).join('');

    const cityCount = {};
    SCHOOLS.forEach(s => {
      const city = String(s.c || '').trim();
      if (city) cityCount[city] = (cityCount[city] || 0) + 1;
    });
    const allCities = Object.keys(cityCount).sort((a, b) => a.localeCompare(b, 'ru'));
    citySearch.value = state.city;
    cityOptions.innerHTML = allCities.map(city => '<option value="' + escapeHtml(city) + '"></option>').join('');
    const topCities = Object.keys(cityCount).filter(c => cityCount[c] >= 2)
      .sort((a, b) => cityCount[b] - cityCount[a]).slice(0, 14);
    cityChips.innerHTML =
      `<button type="button" class="chip" data-city="" aria-pressed="${state.city === ''}">Все</button>` +
      topCities.map(c => `
        <button type="button" class="chip" data-city="${escapeHtml(c)}" aria-pressed="${state.city === c}">
          ${escapeHtml(c)} <span class="count">${cityCount[c]}</span>
        </button>`).join('');

    const subjCount = {};
    SCHOOLS.forEach(s => (s.sub || []).forEach(k => { subjCount[k] = (subjCount[k] || 0) + 1; }));
    subjChips.innerHTML = Object.keys(SUBJECTS).filter(k => subjCount[k]).map(k => `
      <button type="button" class="chip" data-subj="${k}" aria-pressed="${state.subj === k}">${SUBJECTS[k]}</button>`).join('');
    syncChips(catChips, 'data-cat', state.cat);
    syncChips(cityChips, 'data-city', state.city);
    syncChips(subjChips, 'data-subj', state.subj);
  }

  rebuildFilterOptions();
  catChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.cat = state.cat === btn.dataset.cat ? '' : btn.dataset.cat;
    syncChips(catChips, 'data-cat', state.cat);
    render();
  });

  cityChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-city]');
    if (!btn) return;
    state.city = state.city === btn.dataset.city ? '' : btn.dataset.city;
    citySearch.value = state.city;
    syncChips(cityChips, 'data-city', state.city);
    render();
  });
  citySearch.addEventListener('input', () => {
    state.city = citySearch.value.trim();
    syncChips(cityChips, 'data-city', state.city);
    render();
  });

  subjChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-subj]');
    if (!btn) return;
    state.subj = state.subj === btn.dataset.subj ? '' : btn.dataset.subj;
    syncChips(subjChips, 'data-subj', state.subj);
    render();
  });

  function syncChips(box, attr, active) {
    box.querySelectorAll('[' + attr + ']').forEach(b =>
      b.setAttribute('aria-pressed', String(b.getAttribute(attr) === active)));
  }

  /* Тип и сортировка */
  $('#typeSeg').addEventListener('click', e => {
    const btn = e.target.closest('[data-type]');
    if (!btn) return;
    state.type = btn.dataset.type;
    $$('#typeSeg [data-type]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.type === state.type)));
    render();
  });
  initCustomSelect($('#sort'), v => { state.sort = v; render(); });

  /* Поиск */
  const qInput = $('#q');
  qInput.value = state.q;
  qInput.addEventListener('input', () => { state.q = qInput.value; render(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && document.activeElement !== qInput) { e.preventDefault(); qInput.focus(); }
  });

  /* Избранное */
  const favToggle = $('#favToggle');
  favToggle.addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    favToggle.setAttribute('aria-pressed', String(state.favOnly));
    render();
  });
  $('#favCount').textContent = state.fav.length;
  favToggle.setAttribute('aria-pressed', String(state.favOnly));

  $('#resetFilters').addEventListener('click', () => {
    Object.assign(state, { q: '', type: 'all', cat: '', city: '', subj: '', favOnly: false, sort: 'default' });
    qInput.value = '';
    citySearch.value = '';
    syncChips(catChips, 'data-cat', '');
    syncChips(cityChips, 'data-city', '');
    syncChips(subjChips, 'data-subj', '');
    $$('#typeSeg [data-type]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.type === 'all')));
    favToggle.setAttribute('aria-pressed', 'false');
    render();
  });

  /* Диалог */
  const dialog = $('#schoolDialog');
  const openDialog = school => {
    const ch = chanceInfo(school);
    const maps = schoolMapLinks(school);
    const score = scoreMeta(school);
    const details = getSchoolDetails(school);
    const category = CATEGORIES.find(c => c.key === school.cat);
    const description = schoolDescription(school, details, category);
    const examRows = (school.sub || []).map(k =>
      `<tr><td>${escapeHtml(SUBJECTS[k] || k)}</td></tr>`
    ).join('');
    $('#dialogBody').innerHTML = `
      <button type="button" class="dialog-close" data-close aria-label="Закрыть">${icon('i-x')}</button>
      <span class="tag ${TYPE_CLASS[school.t]}">${TYPE_LABEL[school.t]}</span>
      ${ownershipBadge(details)}
      ${school.locationKind === 'branch' ? '<span class="location-tag">Филиал</span>' : school.locationKind === 'campus' ? '<span class="location-tag">Учебная площадка</span>' : ''}
      <h2 id="dlgTitle">${escapeHtml(school.n)}</h2>
      <p class="card-city">${icon('i-pin')} ${escapeHtml(school.c)}${school.region ? ' · ' + escapeHtml(school.region) : ''}</p>
      <p class="dialog-desc">${escapeHtml(description.text)}</p>
      ${description.generated ? '<p class="school-profile-hint">' + (description.programsVerified ? 'Описание собрано как краткая справка; направления обучения взяты из опубликованной страницы приёма, а не из рекламного текста.' : 'Профиль сформирован по названию и классификации каталога. Это справочное описание, а не подтверждённый перечень образовательных программ.') + '</p>' : ''}
      ${description.sourceUrl ? '<p class="school-profile-hint">Источник сведений об организации: <a href="' + escapeHtml(description.sourceUrl) + '" target="_blank" rel="noopener noreferrer">официальная страница / документ</a>.</p>' : ''}

      <section class="school-profile-section" aria-label="Основная информация">
        <h3>О заведении</h3>
        <dl class="school-profile-grid">
          <div><dt>Тип</dt><dd>${TYPE_LABEL[school.t]}</dd></div>
          <div><dt>Форма собственности</dt><dd>${details.ownership === 'private' ? 'Частное' : details.ownership === 'public' ? 'Государственное / муниципальное' : 'Не подтверждена'}</dd></div>
          ${details.ownershipConfidence === 'name-inferred' ? '<div><dt>Основание классификации</dt><dd>Предварительно определено по формулировке названия; требует сверки с юридическим реестром</dd></div>' : ''}
          ${details.ownershipSource ? '<div><dt>Подтверждение формы собственности</dt><dd>' + escapeHtml(details.ownershipSource) + '</dd></div>' : ''}
          <div><dt>Город</dt><dd>${escapeHtml(school.c)}</dd></div>
          ${school.region ? '<div><dt>Регион</dt><dd>' + escapeHtml(school.region) + '</dd></div>' : ''}
          ${school.address ? '<div><dt>Адрес учебной площадки</dt><dd>' + escapeHtml(school.address) + '</dd></div>' : ''}
          ${school.parentName ? '<div><dt>Головная организация</dt><dd>' + escapeHtml(school.parentName) + '</dd></div>' : ''}
          ${school.inn ? '<div><dt>ИНН</dt><dd>' + escapeHtml(school.inn) + '</dd></div>' : ''}
          ${school.ogrn ? '<div><dt>ОГРН</dt><dd>' + escapeHtml(school.ogrn) + '</dd></div>' : ''}
          ${school.legalEntityStatus ? '<div><dt>Статус юрлица</dt><dd>' + escapeHtml(school.legalEntityStatus) + '</dd></div>' : ''}
          ${school.legalEntityCheckedAt ? '<div><dt>Сверено с ЕГРЮЛ</dt><dd>' + escapeHtml(school.legalEntityCheckedAt) + '</dd></div>' : ''}
          ${school.territoryCode ? '<div><dt>Код ОКТМО</dt><dd>' + escapeHtml(school.territoryCode) + '</dd></div>' : ''}
          ${school.coordinatesAvailable ? '<div><dt>Координаты в источнике</dt><dd>' + escapeHtml(school.coordinatesAvailable) + '</dd></div>' : ''}
          ${school.licenseStatus ? '<div><dt>Лицензия</dt><dd>' + escapeHtml(school.licenseStatus) + '</dd></div>' : ''}
          ${school.accreditationStatus ? '<div><dt>Аккредитация</dt><dd>' + escapeHtml(school.accreditationStatus) + '</dd></div>' : ''}
          <div><dt>Профиль</dt><dd>${escapeHtml(category ? category.name : 'Не указан')}</dd></div>
          <div><dt>Последняя проверка карточки</dt><dd>${details.verifiedAt ? escapeHtml(new Date(details.verifiedAt + "T00:00:00").toLocaleDateString("ru-RU")) : "Дата проверки не указана"}</dd></div>
          <div><dt>Источник сведений</dt><dd>${details.sourceUrl ? '<a href="' + escapeHtml(details.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(school.catalogSource || 'Источник данных') + '</a>' : escapeHtml(school.catalogSource || 'Не указан')}</dd></div>
          ${school.sourceSnapshot ? '<div><dt>Дата снимка источника</dt><dd>' + escapeHtml(school.sourceSnapshot) + '</dd></div>' : ''}
          ${school.addressSource && school.addressSourceUrl ? '<div><dt>Источник адреса</dt><dd><a href="' + escapeHtml(school.addressSourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(school.addressSource) + (school.addressSnapshot ? ' (' + escapeHtml(school.addressSnapshot) + ')' : '') + '</a></dd></div>' : ''}
          ${school.sourceQualityNote ? '<div><dt>Примечание к источнику</dt><dd>' + escapeHtml(school.sourceQualityNote) + '</dd></div>' : ''}
          ${schoolOfficialUrl(school) ? '<div><dt>Официальный сайт</dt><dd><a href="' + escapeHtml(schoolOfficialUrl(school)) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(school.u || schoolOfficialUrl(school)) + ' ' + icon('i-ext') + '</a></dd></div>' : '<div><dt>Официальный сайт</dt><dd>Не опубликован в источнике</dd></div>'}
        </dl>
      </section>

      <section class="school-profile-section" aria-label="Образовательные программы">
        <h3>Чему здесь обучают</h3>
        ${(details.programs || []).length
          ? '<ul class="catalog-program-list">' + details.programs.map(program => '<li>' + escapeHtml(program) + '</li>').join('') + '</ul>'
          : '<p class="school-profile-hint">Перечень конкретных специальностей и образовательных программ пока не подтверждён в каталоге. Смотри актуальный перечень на официальном сайте учреждения.</p>'}
      </section>

      <section class="school-profile-section" aria-label="Бюджетные места">
        <h3>Бюджетные места</h3>
        ${renderBudgetPlaces(details)}
      </section>

      <section class="school-profile-section" aria-label="Стоимость платного обучения">
        <h3>Платное обучение</h3>
        ${renderTuition(details, school)}
        <p class="school-profile-hint">Если опубликована только годовая цена, месячная сумма показана как расчётный эквивалент (годовая стоимость ÷ 12), а не как обещание ежемесячной оплаты. Фактический график платежей смотрите в договоре.</p>
      </section>

      <section class="school-profile-section" aria-label="Информация о поступлении">
        <h3>Минимальные и проходные баллы</h3>
        ${renderMinimumScores(details)}
        <h4>Минимальный балл среди зачисленных по программам</h4>
        ${renderPassingScores(details, school)}
        <div class="d-grid">
          <div class="d-cell">
            <dt>${escapeHtml(score.label)}</dt>
            <dd class="school-score-value">${escapeHtml(score.value)}</dd>
            <p class="score-source-note">${escapeHtml(score.note)}</p>
          </div>
          <div class="d-cell">
            <dt>Оценка твоих шансов по справочному ориентиру</dt>
            <dd class="chance ${ch.cls}" style="font-size:1rem">${escapeHtml(ch.text)}</dd>
          </div>
        </div>
        <p class="school-profile-hint">Минимальный балл ЕГЭ для допуска к конкурсу, минимальный проходной результат последнего зачисленного и средний балл аттестата — разные показатели. Сравнивай только одну программу, форму и основу обучения, за один и тот же год. Для колледжей обычно важен средний балл аттестата.</p>
        <a class="link-btn" href="${maps.admissions}" target="_blank" rel="noopener noreferrer">Открыть официальные правила приёма и результаты зачисления ${icon('i-ext')}</a>
      </section>

      <section class="school-profile-section">
        <h3>Какие экзамены учитывать</h3>
        <table class="d-table">
          <caption>${school.t === 'college' ? 'Предметы / вступительные испытания из каталога' : 'Предметы ЕГЭ из каталога'}</caption>
          <tbody>${examRows || '<tr><td>Уточни перечень на сайте приёмной комиссии</td></tr>'}</tbody>
        </table>
        <p class="school-profile-hint">Перечень предметов может отличаться в зависимости от выбранной образовательной программы. Перед подачей документов проверь правила приёма текущего года.</p>
      </section>

      <section class="school-profile-section">
        <h3>Адрес и расположение</h3>
        <p class="school-profile-hint">У крупных вузов и колледжей может быть несколько корпусов и кампусов. Открой поиск на карте и выбери нужный корпус по адресу из официального сайта.</p>
        <div class="dialog-actions map-actions">
          <a class="btn btn-primary" href="${maps.yandex}" target="_blank" rel="noopener noreferrer">Яндекс Карты ${icon('i-ext')}</a>
          <a class="btn" href="${maps.twoGis}" target="_blank" rel="noopener noreferrer">2ГИС ${icon('i-ext')}</a>
        </div>
      </section>

      <div class="dialog-actions">
        ${schoolOfficialUrl(school) ? '<a class="btn" href="' + escapeHtml(schoolOfficialUrl(school)) + '" target="_blank" rel="noopener noreferrer">Официальный сайт ' + icon('i-ext') + '</a>' : ''}
        <button type="button" class="btn" data-close>Закрыть</button>
      </div>`;
    dialog.showModal();
  };
    dialog.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target === dialog) dialog.close();
  });

  /* Рендер карточек */
  const cards = $('#cards');
  const PAGE_SIZE = 48;
  let visibleCount = PAGE_SIZE;
  function render(keepVisible = false) {
    if (!keepVisible) visibleCount = PAGE_SIZE;
    const q = state.q.trim().toLowerCase();
    const list = SCHOOLS.filter(s => {
      if (state.type !== 'all' && s.t !== state.type) return false;
      if (state.cat && s.cat !== state.cat) return false;
      if (state.city && !String(s.c || '').toLocaleLowerCase('ru-RU').includes(state.city.toLocaleLowerCase('ru-RU'))) return false;
      if (state.subj && !s.sub.includes(state.subj)) return false;
      if (state.favOnly && !state.fav.includes(s.id)) return false;
      if (q && ![s.n, s.c, s.region, s.address, s.parentName].some(value => String(value || '').toLocaleLowerCase('ru-RU').includes(q))) return false;
      return true;
    });
    const sorters = {
      default:      (a, b) => (state.fav.includes(b.id) - state.fav.includes(a.id)) || b.s - a.s,
      chance:       (a, b) => (state.fav.includes(b.id) - state.fav.includes(a.id)) || a.s - b.s,
      'score-desc': (a, b) => b.s - a.s,
      'score-asc':  (a, b) => a.s - b.s,
      name:         (a, b) => a.n.localeCompare(b.n, 'ru'),
      city:         (a, b) => a.c.localeCompare(b.c, 'ru') || a.n.localeCompare(b.n, 'ru'),
    };
    list.sort(sorters[state.sort] || sorters.default);

    $('#found').textContent = list.length;
    $('#resetFilters').hidden = !(state.q || state.type !== 'all' || state.cat || state.city || state.subj || state.favOnly);

    if (!list.length) {
      cards.innerHTML = `<div class="empty"><b>Ничего не найдено.</b><br>
        Попробуй изменить запрос или сбросить фильтры.</div>`;
      return;
    }

    const visibleList = list.slice(0, visibleCount);
    cards.innerHTML = visibleList.map((s, i) => {
      const ch = chanceInfo(s);
      const isFav = state.fav.includes(s.id);
      const cat = CATEGORIES.find(c => c.key === s.cat);
      const details = getSchoolDetails(s);
      return `
      <article class="card" style="--i:${i}">
        <div class="card-cover" data-photo="${escapeHtml(s.n)}" style="--hue:${HUES[s.cat] ?? 250}">
          <span class="cover-city">${escapeHtml(s.c)}</span>
          ${cat ? `<svg class="cover-icon" aria-hidden="true"><use href="#${cat.icon}"/></svg>` : ''}
        </div>
        <div class="card-body">
          <div class="card-top">
            <span class="tag ${TYPE_CLASS[s.t]}">${TYPE_LABEL[s.t]}</span>
            ${ownershipBadge(details)}
            ${s.locationKind === 'branch' ? '<span class="location-tag">Филиал</span>' : s.locationKind === 'campus' ? '<span class="location-tag">Площадка</span>' : ''}
            ${cat ? `<span class="card-cat">${icon(cat.icon)} ${cat.name}</span>` : ''}
            <button type="button" class="fav-btn" data-fav="${s.id}" aria-pressed="${isFav}"
              aria-label="В избранное">${icon('i-star')}</button>
          </div>
          <button type="button" class="card-open" data-open="${s.id}">${escapeHtml(s.n)}</button>
          ${renderCardAdmissionSummary(details, s)}
          <dl class="facts">
            <div><dt>${s.t === 'college' ? 'Справочный балл аттестата' : 'Справочная сумма ЕГЭ'} · не официальный проходной</dt>
              <dd class="score">${s.s == null ? 'Нет данных' : s.s}<small>${s.t === 'college' ? ' / 5' : ''}</small></dd></div>
            <div><dt class="chance ${ch.cls}">${ch.text}</dt></div>
          </dl>
        </div>
      </article>`;
    }).join('');
    if (list.length > visibleList.length) {
      const remaining = list.length - visibleList.length;
      cards.insertAdjacentHTML('beforeend', '<div class="catalog-more"><p>Показано ' + visibleList.length.toLocaleString('ru-RU') + ' из ' + list.length.toLocaleString('ru-RU') + '</p><button type="button" class="btn" data-show-more>Показать ещё ' + Math.min(PAGE_SIZE, remaining) + '</button></div>');
    }
    initCardPhotos();
  }

  cards.addEventListener('click', e => {
    if (e.target.closest('[data-show-more]')) {
      visibleCount += PAGE_SIZE;
      render(true);
      return;
    }
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      const id = favBtn.dataset.fav;
      const i = state.fav.indexOf(id);
      if (i === -1) state.fav.push(id); else state.fav.splice(i, 1);
      store.set('fav', state.fav);
      favBtn.setAttribute('aria-pressed', String(i === -1));
      $('#favCount').textContent = state.fav.length;
      return;
    }
    const openBtn = e.target.closest('[data-open]');
    if (openBtn) {
      const school = SCHOOLS.find(s => s.id === openBtn.dataset.open);
      if (school) openDialog(school);
    }
  });

  /* Открытие конкретного заведения из ссылки */
  const schoolParam = new URLSearchParams(location.search).get('school');
  if (schoolParam) {
    const school = SCHOOLS.find(s => s.id === schoolParam);
    if (school) setTimeout(() => openDialog(school), 100);
  }
  render();
  window.studyGuideRefreshCatalog = () => {
    renderStats();
    rebuildFilterOptions();
    render();
  };
  window.studyGuideRefreshProgress = () => {
    fillScores();
    render();
  };
}

/* ---------- Страница подготовки ---------- */
function initExams() {
  renderStats();
  const done = store.get('done', {});
  let current = Object.keys(EXAM_TOPICS)[0];
  let sidebarAnim = true;
  const subjectList = $('#subjectList');
  const panel = $('#subjectPanel');

  const subjectMeta = key => {
    const list = EXAM_TOPICS[key].topics;
    return { n: list.filter(t => done[key + ':' + t]).length, total: list.length };
  };

  function renderSidebar() {
    subjectList.innerHTML = Object.entries(EXAM_TOPICS).map(([key, sub], i) => {
      const { n, total } = subjectMeta(key);
      return `
      <button type="button" style="--i:${i}"
        class="subject-btn ${n === total ? 'done' : ''}${sidebarAnim ? ' in' : ''}"
        data-sub="${key}" aria-current="${key === current}">
        <span>${sub.name}</span><span class="cnt">${n}/${total}</span>
      </button>`;
    }).join('');
    sidebarAnim = false;
  }

  function renderPanel() {
    const sub = EXAM_TOPICS[current];
    const { n, total } = subjectMeta(current);
    panel.innerHTML = `
      <div class="panel-head">
        <h2>${sub.name} <span class="muted" style="font-size:1rem">· ${sub.exam}</span></h2>
        <span class="muted">${n} из ${total}</span>
      </div>
      <ul class="topics">
        ${sub.topics.map((t, i) => {
          const key = current + ':' + t;
          const checked = done[key] ? 'checked' : '';
          return `
          <li style="--i:${i}">
            <div class="topic-row">
              <label class="topic">
                <input type="checkbox" data-topic="${escapeHtml(key)}" ${checked}>
                <span class="box">${icon('i-check')}</span>
                <span class="topic-text"><span class="topic-name">${t}</span></span>
              </label>
              <button type="button" class="drill-btn" data-drill="${escapeHtml(key)}">конспект + практика</button>
            </div>
          </li>`;
        }).join('')}
      </ul>`;
    panel.querySelectorAll('[data-topic]').forEach(inp => {
      inp.addEventListener('change', () => {
        done[inp.dataset.topic] = inp.checked;
        store.set('done', done);
        renderSidebar(); renderOverall();
      });
    });
  }

  function renderOverall() {
    const total = Object.values(EXAM_TOPICS).reduce((n, s) => n + s.topics.length, 0);
    const n = Object.values(done).filter(Boolean).length;
    const pct = total ? Math.round(n / total * 100) : 0;
    $('#overallPct').textContent = pct + '%';
    $('#overallLabel').textContent = `пройдено тем из ${total}`;
    $('#overallBar').style.transform = `scaleX(${pct / 100})`;
  }

  subjectList.addEventListener('click', e => {
    const btn = e.target.closest('[data-sub]');
    if (!btn) return;
    current = btn.dataset.sub;
    renderSidebar(); renderPanel();
  });

  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-drill]');
    if (b && window.openDrill) openDrill(b.dataset.drill);
  });

  $('#resetTopics').addEventListener('click', () => {
    store.set('done', {});
    Object.keys(done).forEach(k => delete done[k]);
    renderSidebar(); renderPanel(); renderOverall();
  });

  renderSidebar(); renderPanel(); renderOverall();
  window.studyGuideRefreshProgress = () => {
    const latest = store.get('done', {});
    Object.keys(done).forEach(key => delete done[key]);
    Object.assign(done, latest);
    renderSidebar();
    renderPanel();
    renderOverall();
  };
}

/* ---------- Точка входа ---------- */
window.addEventListener('study-guide-auth-state', () => {
  if (typeof window.studyGuideRefreshProgress === 'function') {
    window.studyGuideRefreshProgress();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'home') initHome();
  else if (page === 'vuzi') initVuzi();
  else if (page === 'exams') initExams();
  initReveal();

  // Render the catalogue immediately. Cloud progress is restored separately and
  // refreshes only the personal score/progress controls when it becomes available.
  if (window.studyGuideAuthReady && typeof window.studyGuideAuthReady.then === 'function') {
    window.studyGuideAuthReady.then(() => {
      if (typeof window.studyGuideRefreshProgress === 'function') {
        window.studyGuideRefreshProgress();
      }
    });
  }

  const refreshNationalUi = () => {
    updateCatalogFreshness();
    if (typeof window.studyGuideRefreshCatalog === 'function') {
      window.studyGuideRefreshCatalog();
    } else {
      renderStats();
    }
  };
  window.addEventListener('catalog:national-meta-ready', refreshNationalUi);
  window.addEventListener('catalog:national-ready', refreshNationalUi);

  // The manifest promise can resolve before this DOMContentLoaded handler runs.
  if (window.CATALOG_NATIONAL_READY && typeof window.CATALOG_NATIONAL_READY.then === 'function') {
    window.CATALOG_NATIONAL_READY.then(payload => {
      if (payload) refreshNationalUi();
    });
  }
});
