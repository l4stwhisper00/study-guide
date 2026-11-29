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
    if (typeof CATALOG_STATS !== 'undefined' && Number(CATALOG_STATS.nationalRecords) > 0) {
      messages.push(`Национальный список площадок: ${Number(CATALOG_STATS.nationalRecords).toLocaleString('ru-RU')} записей в ${Number(CATALOG_STATS.nationalSettlements || 0).toLocaleString('ru-RU')} населённых пунктах; источник — ${CATALOG_STATS.source || 'не указан'}, снимок ${CATALOG_STATS.snapshotDate || 'не указан'}.`);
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
  const rows = latestYearRows((details.tuition || []).filter(item => hasNumber(item.annualRub) || hasNumber(item.monthlyRub)));
  if (!rows.length) return null;
  const annualValues = rows.filter(item => hasNumber(item.annualRub)).map(item => Number(item.annualRub));
  const monthlyValues = rows.filter(item => hasNumber(item.monthlyRub)).map(item => Number(item.monthlyRub));
  const cheapest = annualValues.length
    ? rows.filter(item => hasNumber(item.annualRub)).sort((a, b) => Number(a.annualRub) - Number(b.annualRub))[0]
    : rows.filter(item => hasNumber(item.monthlyRub)).sort((a, b) => Number(a.monthlyRub) - Number(b.monthlyRub))[0];
  const annualRub = hasNumber(cheapest?.annualRub) ? Number(cheapest.annualRub) : null;
  const monthlyRub = hasNumber(cheapest?.monthlyRub)
    ? Number(cheapest.monthlyRub)
    : annualRub !== null ? Math.round((annualRub / 12) * 100) / 100 : null;
  return {
    year: Number(rows[0].year),
    annualRub,
    monthlyRub,
    monthlyIsEquivalent: cheapest?.monthlyIsEquivalent === true || (!hasNumber(cheapest?.monthlyRub) && annualRub !== null),
    programs: new Set(rows.map(item => item.program || '')).size,
    program: cheapest?.program || ''
  };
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
  return {
    text: 'Нет данных',
    sourceUrl: schoolOfficialUrl(school) || details.sourceUrl,
    generated: false,
    programsVerified: false
  };
}

function tuitionOfficialLinks(details, school) {
  const urls = [...new Set((details.tuition || [])
    .map(item => item.sourceUrl)
    .filter(url => typeof url === 'string' && /^https?:\/\//i.test(url)))];
  if (!urls.length) {
    const official = schoolOfficialUrl(school);
    if (official && /^https?:\/\//i.test(official)) urls.push(official);
  }
  if (!urls.length) {
    const official = schoolOfficialUrl(school) || details.sourceUrl;
    if (official && /^https?:\/\//i.test(official)) urls.push(official);
  }
  return urls.map((url, index) =>
    '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' +
    (urls.length > 1 ? 'Официальный источник ' + (index + 1) : 'Сайт заведения') + '</a>'
  ).join(' · ');
}

function compactSchoolName(school) {
  const full = String(school.shortName || school.n || '').replace(/\s+/g, ' ').trim();
  if (!full) return 'Нет данных';
  const quoted = full.match(/[«"]([^»"]{2,100})[»"]/);
  if (quoted?.[1]) return quoted[1].trim();
  const compact = full
    .replace(/^(?:федеральное|государственное|муниципальное|автономное|частное|негосударственное|бюджетное|казённое|казенное|областное|краевое|республиканское|городское|некоммерческое|образовательное|автономная|государственная|муниципальная|частная|негосударственная|федеральная)\s+/i, '')
    .replace(/^(?:(?:государственное|муниципальное|автономное|бюджетное|казённое|казенное|негосударственное|частное)\s+)+/i, '')
    .replace(/\b(?:образовательное учреждение высшего образования|образовательная организация высшего образования|образовательное учреждение среднего профессионального образования|образовательная организация среднего профессионального образования)\b/ig, '')
    .replace(/\s+/g, ' ')
    .trim();
  return compact || full;
}

function renderCardAdmissionSummary(details, school) {
  const budget = budgetPlacesSummary(details);
  const score = passingScoreSummary(details);
  const budgetText = budget ? budget.count + ' мест · ' + budget.year : 'Нет данных';
  const tuitionLinks = tuitionOfficialLinks(details, school);
  const scoreText = score?.hasPassingScores
    ? [
      score.minBudget !== null ? 'бюджет от ' + score.minBudget : '',
      score.minPaid !== null ? 'платное от ' + score.minPaid : ''
    ].filter(Boolean).join(' / ') + ' баллов · ' + score.year
    : 'Нет данных';
  return '<div class="card-admission-summary">' +
    '<p><span>Бюджетные места</span><b>' + escapeHtml(budgetText) + '</b></p>' +
    '<p><span>Стоимость обучения</span><b>' + (tuitionLinks || 'Нет данных') + '</b></p>' +
    '<p><span>Точные проходные</span><b>' + escapeHtml(scoreText) + '</b></p>' +
    '</div>';
}

function renderBudgetPlaces(details) {
  const rows = latestYearRows((details.budgetPlaces || []).filter(item => hasNumber(item.count)));
  if (!rows.length) return '<p class="catalog-data-empty">Нет данных</p>';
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
    return '<div class="catalog-score-block"><h4>Минимальные пороги для подачи</h4><p class="catalog-data-empty">Нет данных</p></div>';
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
  if (!rows.length) return '<p class="catalog-data-empty">Нет данных</p>';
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
  const links = tuitionOfficialLinks(details, school);
  if (!links) return '<p class="catalog-data-empty">Нет данных</p>';
  return '<p class="school-profile-hint">Актуальная стоимость зависит от программы, формы и года набора. Точные цены и условия оплаты опубликованы на официальных ресурсах учреждения:</p>' +
    '<div class="catalog-tuition-links">' + links + '</div>';
}

function scoreMeta(school) {
  if (school.s == null || !Number.isFinite(Number(school.s))) {
    return {
      value: 'Нет данных',
      label: school.t === 'college' ? 'Средний балл аттестата' : 'Проходной балл ЕГЭ',
      note: 'Нет данных. Уточни сведения на официальном сайте заведения.',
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
    return { cls: 'chance-unknown', text: 'Нет данных' };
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
  const stats = typeof CATALOG_STATS !== 'undefined' ? CATALOG_STATS : null;
  const vuz = Number(stats?.vuz) || SCHOOLS.filter(s => s.t === 'vuz').length;
  const college = Number(stats?.college) || SCHOOLS.filter(s => s.t === 'college').length;
  const cities = Number(stats?.cities) || new Set(SCHOOLS.map(s => s.c)).size;
  const total = Number(stats?.totalRecords) || SCHOOLS.length;
  $$('[data-stat="vuz"]').forEach(el => el.textContent = vuz.toLocaleString('ru-RU'));
  $$('[data-stat="college"]').forEach(el => el.textContent = college.toLocaleString('ru-RU'));
  $$('[data-stat="cities"]').forEach(el => el.textContent = cities.toLocaleString('ru-RU'));
  $$('[data-stat="topics"]').forEach(el => el.textContent = Object.values(EXAM_TOPICS).reduce((n, s) => n + s.topics.length, 0));
  $$('[data-stat="total"]').forEach(el => el.textContent = total.toLocaleString('ru-RU'));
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
  // Карточки используют локальные градиенты и иконки: внешние запросы к Wikipedia
  // при прокрутке создавали всплески сети и лишнюю работу браузера.
  $$('.card-cover[data-photo]').forEach(box => {
    const cached = photoCache[box.dataset.photo];
    if (cached) {
      box.style.backgroundImage = `url('${cached}')`;
      box.classList.add('has-photo');
    }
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

  const catCount = {};
  SCHOOLS.forEach(s => { catCount[s.cat] = (catCount[s.cat] || 0) + 1; });
  $('#dirList').innerHTML = CATEGORIES.filter(c => catCount[c.key]).map(c => `
    <li class="reveal-up">
      <a class="dir-card" href="vuzi.html?cat=${c.key}">
        <span class="icon-box">${icon(c.icon)}</span>
        <span><b>${c.name}</b><span>Смотреть заведения</span></span>
      </a>
    </li>`).join('');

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
    visibleCount: 48,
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
  // Scores are filled after the authenticated workspace has been hydrated.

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

  /* Чипсы направлений */
  const catChips = $('#catChips');
  const catCount = {};
  SCHOOLS.forEach(s => { catCount[s.cat] = (catCount[s.cat] || 0) + 1; });
  catChips.innerHTML =
    `<button type="button" class="chip" data-cat="" aria-pressed="${state.cat === ''}">Все</button>` +
    CATEGORIES.filter(c => catCount[c.key]).map(c => `
      <button type="button" class="chip" data-cat="${c.key}" aria-pressed="${state.cat === c.key}">
        ${c.name} <span class="count">${catCount[c.key]}</span>
      </button>`).join('');
  catChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.cat = state.cat === btn.dataset.cat ? '' : btn.dataset.cat;
    state.visibleCount = 48;
    syncChips(catChips, 'data-cat', state.cat);
    render();
  });

  /* Чипсы городов */
  const cityChips = $('#cityChips');
  const cityCount = {};
  SCHOOLS.forEach(s => { cityCount[s.c] = (cityCount[s.c] || 0) + 1; });
  const citySearch = $('#citySearch');
  const cityOptions = $('#catalogCityOptions');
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
  cityChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-city]');
    if (!btn) return;
    state.city = state.city === btn.dataset.city ? '' : btn.dataset.city;
    state.visibleCount = 48;
    citySearch.value = state.city;
    syncChips(cityChips, 'data-city', state.city);
    render();
  });

  citySearch.addEventListener('input', () => {
    state.city = citySearch.value.trim();
    state.visibleCount = 48;
    syncChips(cityChips, 'data-city', state.city);
    render();
  });

  /* Чипсы предметов */
  const subjChips = $('#subjChips');
  const subjCount = {};
  SCHOOLS.forEach(s => s.sub.forEach(k => { subjCount[k] = (subjCount[k] || 0) + 1; }));
  subjChips.innerHTML = Object.keys(SUBJECTS).filter(k => subjCount[k]).map(k => `
    <button type="button" class="chip" data-subj="${k}" aria-pressed="false">${SUBJECTS[k]}</button>`).join('');
  subjChips.addEventListener('click', e => {
    const btn = e.target.closest('[data-subj]');
    if (!btn) return;
    state.subj = state.subj === btn.dataset.subj ? '' : btn.dataset.subj;
    state.visibleCount = 48;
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
    state.visibleCount = 48;
    $$('#typeSeg [data-type]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.type === state.type)));
    render();
  });
  initCustomSelect($('#sort'), v => { state.sort = v; state.visibleCount = 48; render(); });

  /* Поиск */
  const qInput = $('#q');
  qInput.value = state.q;
  qInput.addEventListener('input', () => { state.q = qInput.value; state.visibleCount = 48; render(); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && document.activeElement !== qInput) { e.preventDefault(); qInput.focus(); }
  });

  /* Избранное */
  const favToggle = $('#favToggle');
  favToggle.addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    state.visibleCount = 48;
    favToggle.setAttribute('aria-pressed', String(state.favOnly));
    render();
  });
  $('#favCount').textContent = state.fav.length;
  favToggle.setAttribute('aria-pressed', String(state.favOnly));

  $('#resetFilters').addEventListener('click', () => {
    Object.assign(state, { q: '', type: 'all', cat: '', city: '', subj: '', favOnly: false, sort: 'default', visibleCount: 48 });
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
      ${description.sourceUrl ? '<p class="school-profile-hint"><a href="' + escapeHtml(description.sourceUrl) + '" target="_blank" rel="noopener noreferrer">Официальный сайт / источник заведения</a></p>' : ''}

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
        <h3>Стоимость обучения</h3>
        ${renderTuition(details, school)}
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
  function render() {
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

    cards.innerHTML = list.slice(0, state.visibleCount).map((s, i) => {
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
          <button type="button" class="card-open" data-open="${s.id}" title="${escapeHtml(s.n)}" aria-label="Открыть: ${escapeHtml(s.n)}">${escapeHtml(compactSchoolName(s))}</button>
          ${renderCardAdmissionSummary(details, s)}
          <dl class="facts">
            <div><dt>${s.t === 'college' ? 'Справочный балл аттестата' : 'Справочная сумма ЕГЭ'} · не официальный проходной</dt>
              <dd class="score">${s.s == null ? 'Нет данных' : s.s}<small>${s.t === 'college' ? ' / 5' : ''}</small></dd></div>
            <div><dt class="chance ${ch.cls}">${ch.text}</dt></div>
          </dl>
        </div>
      </article>`;
    }).join('') + (list.length > state.visibleCount
      ? '<div class="catalog-load-more"><button type="button" class="btn" data-load-more>Показать ещё ' +
        Math.min(48, list.length - state.visibleCount) + '</button><span>Показано ' +
        state.visibleCount + ' из ' + list.length + '</span></div>'
      : '');
    initCardPhotos();
  }

  cards.addEventListener('click', e => {
    const moreBtn = e.target.closest('[data-load-more]');
    if (moreBtn) {
      state.visibleCount += 48;
      render();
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
  window.refreshVuziCatalogue = () => {
    for (const key of Object.keys(catCount)) delete catCount[key];
    for (const key of Object.keys(cityCount)) delete cityCount[key];
    for (const key of Object.keys(subjCount)) delete subjCount[key];
    SCHOOLS.forEach(school => {
      catCount[school.cat] = (catCount[school.cat] || 0) + 1;
      cityCount[school.c] = (cityCount[school.c] || 0) + 1;
      (school.sub || []).forEach(key => { subjCount[key] = (subjCount[key] || 0) + 1; });
    });
    catChips.innerHTML =
      '<button type="button" class="chip" data-cat="" aria-pressed="' + (state.cat === '') + '">Все</button>' +
      CATEGORIES.filter(category => catCount[category.key]).map(category =>
        '<button type="button" class="chip" data-cat="' + escapeHtml(category.key) + '" aria-pressed="' + (state.cat === category.key) + '">' +
        escapeHtml(category.name) + ' <span class="count">' + catCount[category.key] + '</span></button>').join('');
    const allCities = Object.keys(cityCount).sort((a,b) => a.localeCompare(b,'ru'));
    cityOptions.innerHTML = allCities.map(city => '<option value="' + escapeHtml(city) + '"></option>').join('');
    citySearch.value = state.city;
    const topCities = Object.keys(cityCount).filter(city => cityCount[city] >= 2)
      .sort((a,b) => cityCount[b] - cityCount[a]).slice(0,14);
    cityChips.innerHTML =
      '<button type="button" class="chip" data-city="" aria-pressed="' + (state.city === '') + '">Все</button>' +
      topCities.map(city => '<button type="button" class="chip" data-city="' + escapeHtml(city) + '" aria-pressed="' + (state.city === city) + '">' +
        escapeHtml(city) + ' <span class="count">' + cityCount[city] + '</span></button>').join('');
    subjChips.innerHTML = Object.keys(SUBJECTS).filter(key => subjCount[key]).map(key =>
      '<button type="button" class="chip" data-subj="' + escapeHtml(key) + '" aria-pressed="' + (state.subj === key) + '">' +
      escapeHtml(SUBJECTS[key]) + '</button>').join('');
    syncChips(catChips, 'data-cat', state.cat);
    syncChips(cityChips, 'data-city', state.city);
    syncChips(subjChips, 'data-subj', state.subj);
    renderStats();
    render();
  };
  window.refreshVuziUserState = () => {
    fillScores();
    render();
  };
  window.addEventListener('study-guide-auth-state', window.refreshVuziUserState);
}

/* ---------- Страница подготовки ---------- */
function initExams() {
  renderStats();
  const done = store.get('done', {});
  const trackSelect = $('#examTrack');
  const trackHint = $('#examTrackHint');
  let examTrack = localStorage.getItem('nav_exam_track') === 'ОГЭ' ? 'ОГЭ' : 'ЕГЭ';
  trackSelect.value = examTrack;
  let current = null;
  let sidebarAnim = true;
  const subjectList = $('#subjectList');
  const panel = $('#subjectPanel');

  const getSubjects = () => {
    if (examTrack === 'ОГЭ') return OGE_CURRICULUM;
    return Object.fromEntries(Object.entries(EXAM_TOPICS)
      .filter(([, sub]) => String(sub.exam).includes('ЕГЭ'))
      .map(([key, sub]) => [key, {
        ...sub,
        topics: sub.topics.filter(topic =>
          !/\(ОГЭ\)|Сжатое изложение|Сочинение 9\.3/i.test(topic))
      }]));
  };
  const getDoneKey = (subject, topic) => examTrack === 'ОГЭ'
    ? 'oge:' + subject + ':' + topic
    : subject + ':' + topic;
  const subjectMeta = (key, subjects) => {
    const topics = subjects[key]?.topics || [];
    return { n: topics.filter(item => Boolean(done[getDoneKey(key, typeof item === 'string' ? item : item.title)])).length, total: topics.length };
  };

  function renderSidebar() {
    const subjects = getSubjects();
    if (!subjects[current]) current = Object.keys(subjects)[0] || null;
    subjectList.innerHTML = Object.entries(subjects).map(([key, sub], i) => {
      const { n, total } = subjectMeta(key, subjects);
      return `
      <button type="button" style="--i:${i}"
        class="subject-btn ${n === total && total ? 'done' : ''}${sidebarAnim ? ' in' : ''}"
        data-sub="${escapeHtml(key)}" aria-current="${key === current}">
        <span>${escapeHtml(sub.name)}</span><span class="cnt">${n}/${total}</span>
      </button>`;
    }).join('');
    sidebarAnim = false;
  }

  function renderPanel() {
    const subjects = getSubjects();
    const sub = subjects[current];
    if (!sub) {
      panel.innerHTML = '<p class="muted">Для этого экзамена пока нет учебных материалов.</p>';
      return;
    }
    const { n, total } = subjectMeta(current, subjects);
    panel.innerHTML = `
      <div class="panel-head">
        <h2>${escapeHtml(sub.name)} <span class="muted" style="font-size:1rem">· ${examTrack}</span></h2>
        <span class="muted">${n} из ${total} тем</span>
      </div>
      <ul class="topics">
        ${sub.topics.map((item, i) => {
          const title = typeof item === 'string' ? item : item.title;
          const key = getDoneKey(current, title);
          const checked = done[key] ? 'checked' : '';
          return `
          <li style="--i:${i}">
            <div class="topic-row">
              <label class="topic">
                <input type="checkbox" data-topic="${escapeHtml(key)}" ${checked}>
                <span class="box">${icon('i-check')}</span>
                <span class="topic-text"><span class="topic-name">${escapeHtml(title)}</span></span>
              </label>
              <button type="button" class="drill-btn" data-drill="${escapeHtml(current + ':' + title)}" data-exam="${examTrack}">конспект + практика</button>
            </div>
          </li>`;
        }).join('')}
      </ul>`;
    panel.querySelectorAll('[data-topic]').forEach(inp => {
      inp.addEventListener('change', () => {
        done[inp.dataset.topic] = inp.checked;
        store.set('done', done);
        renderSidebar(); renderPanel(); renderOverall();
      });
    });
  }

  function renderOverall() {
    const subjects = getSubjects();
    const total = Object.values(subjects).reduce((n, sub) => n + sub.topics.length, 0);
    const n = Object.entries(subjects).reduce((sum, [key, sub]) =>
      sum + sub.topics.filter(item => Boolean(done[getDoneKey(key, typeof item === 'string' ? item : item.title)])).length, 0);
    const pct = total ? Math.round(n / total * 100) : 0;
    $('#overallPct').textContent = pct + '%';
    $('#overallLabel').textContent = 'пройдено тем ' + examTrack + ' · ' + n + ' из ' + total;
    $('#overallBar').style.transform = `scaleX(${pct / 100})`;
    const bar = $('#overallBar').parentElement;
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    trackHint.textContent = examTrack === 'ОГЭ'
      ? 'Отдельная программа ОГЭ с собственными темами и заданиями. Прогресс ОГЭ хранится отдельно от ЕГЭ.'
      : 'Программа ЕГЭ. Темы, специфичные для ОГЭ, скрыты; ранее отмеченный прогресс ЕГЭ сохранён.';
    $('#resetTopics').textContent = 'Сбросить прогресс ' + examTrack;
  }

  function renderAll() {
    renderSidebar();
    renderPanel();
    renderOverall();
  }

  trackSelect.addEventListener('change', () => {
    examTrack = trackSelect.value === 'ОГЭ' ? 'ОГЭ' : 'ЕГЭ';
    localStorage.setItem('nav_exam_track', examTrack);
    current = null;
    sidebarAnim = true;
    renderAll();
  });

  subjectList.addEventListener('click', e => {
    const btn = e.target.closest('[data-sub]');
    if (!btn) return;
    current = btn.dataset.sub;
    renderSidebar(); renderPanel();
  });

  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-drill]');
    if (b && window.openDrill) openDrill(b.dataset.drill, b.dataset.exam);
  });

  $('#resetTopics').addEventListener('click', () => {
    if (!confirm('Сбросить отметки о пройденных темах только для ' + examTrack + '?')) return;
    const subjects = getSubjects();
    Object.keys(subjects).forEach(key => subjects[key].topics.forEach(item => {
      delete done[getDoneKey(key, typeof item === 'string' ? item : item.title)];
    }));
    store.set('done', done);
    renderAll();
  });

  renderAll();
}

/* ---------- Точка входа ---------- */
function loadNationalCatalog() {
  if (typeof CATALOG_NATIONAL !== 'undefined') return Promise.resolve(true);
  return new Promise(resolve => {
    const script = document.createElement('script');
    script.src = 'catalog-national.js';
    script.async = true;
    script.onload = () => resolve(typeof CATALOG_NATIONAL !== 'undefined');
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    document.head.appendChild(script);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const page = document.body.dataset.page;
  if (page === 'vuzi') {
    // Render immediately from the compact base list; account scores and national records hydrate in the background.
    initVuzi();
    if (window.studyGuideAuthReady) {
      Promise.resolve(window.studyGuideAuthReady).then(() => window.refreshVuziUserState?.()).catch(() => {});
    } else {
      window.refreshVuziUserState?.();
    }
    const status = $('#catalogFreshness');
    if (status) status.textContent = 'Показываем основную часть каталога; загружаем полный список заведений…';
    loadNationalCatalog().then(loaded => {
      if (loaded) {
        if (window.refreshVuziCatalogue) window.refreshVuziCatalogue();
        if (status) status.textContent = 'Полный каталог загружен: ' + SCHOOLS.length.toLocaleString('ru-RU') + ' заведений. Данные и условия приёма сверяй по источникам в карточках.';
      } else if (status) {
        status.textContent = 'Не удалось загрузить полный каталог. Сейчас показана основная часть (' + SCHOOLS.length.toLocaleString('ru-RU') + ' заведений); попробуй обновить страницу.';
      }
    });
  } else {
    if (window.studyGuideAuthReady) {
      try { await window.studyGuideAuthReady; } catch {}
    }
    if (page === 'home') initHome();
    else if (page === 'exams') initExams();
  }
  initReveal();
});
