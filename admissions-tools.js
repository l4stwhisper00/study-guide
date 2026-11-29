/* Admissions tools. Uses the site's curated school catalogue and keeps personal inputs on-device. */
(() => {
  'use strict';
  const $ = (s, root=document) => root.querySelector(s);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const read = (key, fallback) => { try { const v=localStorage.getItem('nav_admissions_'+key); return v===null?fallback:JSON.parse(v); } catch { return fallback; } };
  const admissionKeys = ['compare', 'scores', 'career_result', 'plan', 'last_mock', 'mock_history', 'mock_mistakes'];
  const write = (key, value) => {
    try {
      localStorage.setItem('nav_admissions_'+key, JSON.stringify(value));
      if (typeof window.studyGuidePersist === 'function') {
        const snapshot = {};
        for (const item of admissionKeys) {
          const raw = localStorage.getItem('nav_admissions_'+item);
          if (raw !== null) {
            try { snapshot[item] = JSON.parse(raw); } catch {}
          }
        }
        void window.studyGuidePersist('admissions', snapshot);
      }
    } catch {}
  };
  const money = n => Number.isFinite(n) ? new Intl.NumberFormat('ru-RU').format(n)+' ₽/год' : 'Нет подтверждённых данных';
  const details = typeof CATALOG_DETAILS !== 'undefined' ? (CATALOG_DETAILS.schools || {}) : {};
  const allSchools = typeof SCHOOLS !== 'undefined' && Array.isArray(SCHOOLS) ? SCHOOLS : [];
  const cats = typeof CATEGORIES !== 'undefined' ? CATEGORIES : [];
  const subs = typeof SUBJECTS !== 'undefined' ? SUBJECTS : {};
  const egeKeys = ['rus','math','phys','inf','soc','hist','eng','chem','bio'];
  const selectedIds = new Set(read('compare', []));
  const getDetails = school => details[school.id] || {};
  const annualPrice = school => {
    const values = (getDetails(school).tuition || []).map(x=>Number(x.annualRub)).filter(n=>Number.isFinite(n)&&n>0);
    return values.length ? Math.min(...values) : null;
  };
  const budgetPlaces = school => (getDetails(school).budgetPlaces || []).reduce((n,x)=>n+(Number(x.count)||0),0);
  const cityNames = [...new Set(allSchools.map(s=>s.c).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
  const categoryName = key => cats.find(c=>c.key===key)?.name || 'Направление не уточнено';
  const schoolUrl = s => s.u ? (String(s.u).startsWith('http')?s.u:'https://'+s.u) : '';
  const sourceUrl = s => { const d=getDetails(s); return (d.tuition||[]).find(x=>x.sourceUrl)?.sourceUrl || (d.budgetPlaces||[]).find(x=>x.sourceUrl)?.sourceUrl || d.sourceUrl || schoolUrl(s); };
  const knownScore = s => Number(s.s)>0 ? Number(s.s) : null;
  const scoreBox = $('#match-scores');
  scoreBox.innerHTML = egeKeys.map(k=>'<label>'+esc(subs[k]||k)+'<input type="number" min="0" max="100" step="1" inputmode="numeric" data-score="'+k+'" placeholder="—"></label>').join('') + '<label>Средний балл аттестата<input type="number" min="2" max="5" step=".1" data-score="gpa" placeholder="—"></label>';
  $('#match-cities').innerHTML=cityNames.map(c=>'<option value="'+esc(c)+'"></option>').join('');
  const matchButton=$('#match-form button[type="submit"]');
  const catalogStatus=$('#match-catalog-status');
  matchButton.disabled=true;
  matchButton.textContent='Подготовка…';
  let nationalCatalogPromise=null;
  function loadNationalCatalog(){
    if(typeof CATALOG_NATIONAL!=='undefined')return Promise.resolve(true);
    if(nationalCatalogPromise)return nationalCatalogPromise;
    nationalCatalogPromise=new Promise(resolve=>{
      const script=document.createElement('script');
      script.src='catalog-national.js';script.async=true;
      script.onload=()=>{
        const loaded=typeof CATALOG_NATIONAL!=='undefined';
        if(!loaded)nationalCatalogPromise=null;
        resolve(loaded);
      };
      script.onerror=()=>{script.remove();nationalCatalogPromise=null;resolve(false);};
      document.head.appendChild(script);
    });
    return nationalCatalogPromise;
  }
  function refreshMatchCities(){
    const cities=[...new Set(allSchools.map(s=>s.c).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
    $('#match-cities').innerHTML=cities.map(c=>'<option value="'+esc(c)+'"></option>').join('');
  }
  const authReady=window.studyGuideAuthReady?Promise.resolve(window.studyGuideAuthReady).catch(()=>null):Promise.resolve(null);
  authReady.then(()=>{
    const latestScores=(()=>{try{return JSON.parse(localStorage.getItem('nav_scores')||'{}');}catch{return {};}})();
    scoreBox.querySelectorAll('[data-score]').forEach(input=>{input.value=latestScores[input.dataset.score]??'';});
    matchButton.disabled=false;matchButton.textContent='Подобрать заведения';
    refreshMatchCities();
    catalogStatus.textContent='Основной список готов: '+allSchools.length.toLocaleString('ru-RU')+' заведений. Полный каталог загрузится при первом подборе.';
    selectedIds.clear();
    const savedCompare=read('compare',[]);
    if(Array.isArray(savedCompare))savedCompare.forEach(id=>selectedIds.add(id));
    renderComparison();
    renderPlan();
    restoreCareerResult();
    renderMockHistory();
    renderMockMistakes();
    if(selectedIds.size){
      void loadNationalCatalog().then(loaded=>{if(loaded){refreshMatchCities();renderComparison();catalogStatus.textContent='Полный каталог загружен: '+allSchools.length.toLocaleString('ru-RU')+' заведений.';}});
    }
  });
  $('#match-category').innerHTML+=[...cats].map(c=>'<option value="'+esc(c.key)+'">'+esc(c.name)+'</option>').join('');
  const topicSubjects = typeof EXAM_TOPICS !== 'undefined' ? EXAM_TOPICS : {};
  function fillPlanSubjects(){
    const exam=$('#plan-exam').value;
    const source=exam==='ОГЭ'?(typeof OGE_CURRICULUM!=='undefined'?OGE_CURRICULUM:{}):topicSubjects;
    const available=Object.keys(source).filter(k=>exam==='ОГЭ'
      ? Array.isArray(source[k].topics)&&source[k].topics.length
      : String(source[k].exam||'').includes(exam));
    const select=$('#plan-subject'),previous=select.value;
    select.innerHTML=available.map(k=>'<option value="'+esc(k)+'">'+esc(source[k].name||subs[k]||k)+'</option>').join('');
    if(available.includes(previous))select.value=previous;
  }
  const planStorageKey=(exam,key)=>exam==='ОГЭ'?'oge-'+key:key;
  fillPlanSubjects();
  const mockExamSelect=$('#mock-exam-type');
  function getMockBank(exam){
    if(exam==='ОГЭ') return typeof OGE_MOCK_BANK!=='undefined' ? OGE_MOCK_BANK : {};
    return bank;
  }
  function fillMockSubjects(){
    const exam=mockExamSelect.value;
    const available=exam==='ОГЭ'
      ? Object.keys(getMockBank(exam)).filter(k=>Array.isArray(getMockBank(exam)[k])&&getMockBank(exam)[k].length)
      : egeKeys.filter(k=>topicSubjects[k]);
    const select=$('#mock-subject'),previous=select.value;
    select.disabled=!available.length;
    select.innerHTML=available.length?available.map(k=>{
      const name=exam==='ОГЭ'?(OGE_CURRICULUM?.[k]?.name||subs[k]||k):(topicSubjects[k]?.name||subs[k]||k);
      return '<option value="'+esc(k)+'">'+esc(name)+'</option>';
    }).join(''):'<option value="">Нет доступных заданий</option>';
    if(available.includes(previous))select.value=previous;
  }
  fillMockSubjects();
  mockExamSelect.addEventListener('change',()=>{fillMockSubjects();clearInterval(mockTicker);mockItems=[];mockAnswers={};mockFinished=false;mockReviewMode=false;clock.textContent=clockText(Number($('#mock-duration').value)*60);mockArea.innerHTML='<p class="empty-note">Выбери предмет и начни тренировку.</p>';renderMockMistakes();});

  function chance(s, scores) {
    if(s.t==='college') {
      const g=Number(scores.gpa), required=knownScore(s);
      if(!g||!required)return {label:'Недостаточно данных',rank:0,explain:'Нужны проходной ориентир и средний балл аттестата.'};
      const d=g-required;
      return {label:d>=.25?'Выше ориентира':d>=-.2?'Рядом с ориентиром':'Ниже ориентира',rank:d>=.25?3:d>=-.2?2:1,explain:'Сравнение среднего балла аттестата с ориентиром из каталога.'};
    }
    const required=knownScore(s);
    const relevant=(s.sub||[]).filter(k=>Number(scores[k])>0);
    if(!required||!relevant.length)return {label:'Недостаточно данных',rank:0,explain:'Для оценки нужны подтверждённый проходной ориентир и подходящие баллы.'};
    const total=relevant.reduce((n,k)=>n+Number(scores[k]),0);
    const threshold=required*(relevant.length/(s.sub||[]).length);
    const delta=total-threshold;
    return {label:delta>=15?'Выше ориентира':delta>=-10?'Рядом с ориентиром':'Ниже ориентира',rank:delta>=15?3:delta>=-10?2:1,explain:'Сопоставление введённых предметов с опубликованным ориентиром; это не вероятность зачисления.'};
  }
  function renderComparison() {
    const chosen=allSchools.filter(s=>selectedIds.has(s.id));
    $('#comparison-list').innerHTML=chosen.length?chosen.map(s=>'<div class="comparison-item"><strong>'+esc(s.n)+'</strong><button type="button" data-remove-compare="'+esc(s.id)+'">Убрать</button></div>').join(''):'<p class="empty-note">Пока ничего не добавлено. Добавляй заведения из результатов подбора.</p>';
    const wrap=$('#comparison-table-wrap');
    if(!chosen.length){wrap.innerHTML='';return;}
    const rows=[
      ['Город',s=>s.c||'Нет данных'],['Тип',s=>s.t==='college'?'Колледж':'Вуз'],['Направление',s=>categoryName(s.cat)],['Нужные предметы',s=>(s.sub||[]).map(k=>subs[k]||k).join(', ')||'Нет данных'],['Проходной ориентир',s=>knownScore(s)===null?'Нет данных':(s.t==='college'?knownScore(s).toFixed(1):knownScore(s)+' баллов')],['Бюджетные места',s=>budgetPlaces(s)>0?budgetPlaces(s)+' мест':'Нет подтверждённых данных'],['Минимальная опубликованная цена',s=>money(annualPrice(s))],['Источник',s=>sourceUrl(s)?'<a href="'+esc(sourceUrl(s))+'" target="_blank" rel="noopener">Открыть источник</a>':'Нет данных']
    ];
    wrap.innerHTML='<div style="overflow-x:auto"><table class="comparison-table"><thead><tr><th>Критерий</th>'+chosen.map(s=>'<th>'+esc(s.n)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([label,fn])=>'<tr><th>'+label+'</th>'+chosen.map(s=>'<td>'+fn(s)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  $('#comparison-list').addEventListener('click',e=>{const b=e.target.closest('[data-remove-compare]');if(!b)return;selectedIds.delete(b.dataset.removeCompare);write('compare',[...selectedIds]);renderComparison();});
  function addCompare(id){if(selectedIds.has(id))return;if(selectedIds.size>=4){alert('Можно сравнить не больше четырёх заведений.');return;}selectedIds.add(id);write('compare',[...selectedIds]);renderComparison();}
  async function runMatch(e) {
    e?.preventDefault();
    if(typeof CATALOG_NATIONAL==='undefined'){
      matchButton.disabled=true;matchButton.textContent='Загружаем…';
      catalogStatus.textContent='Подгружаем полный каталог перед первым подбором…';
      const loaded=await loadNationalCatalog();
      matchButton.disabled=false;matchButton.textContent='Подобрать заведения';
      if(loaded){
        refreshMatchCities();
        catalogStatus.textContent='Полный каталог загружен: '+allSchools.length.toLocaleString('ru-RU')+' заведений. Данные без подтверждения отмечаются отдельно.';
        renderComparison();
      }else{
        catalogStatus.textContent='Не удалось загрузить полный каталог. Подбор продолжится по основной базе ('+allSchools.length.toLocaleString('ru-RU')+' заведений).';
      }
    }
    const scores={};scoreBox.querySelectorAll('[data-score]').forEach(i=>{scores[i.dataset.score]=i.value===''?0:Number(i.value);});
    write('scores',scores); try { localStorage.setItem('nav_scores', JSON.stringify(scores)); if (typeof window.studyGuidePersist === 'function') void window.studyGuidePersist('scores', scores); } catch {}
    const city=$('#match-city').value.trim().toLocaleLowerCase('ru');
    const type=$('#match-type').value,cat=$('#match-category').value,funding=$('#match-funding').value;
    const matches=allSchools.filter(s=>(!city||String(s.c||'').toLocaleLowerCase('ru').includes(city))&&(type==='all'||s.t===type)&&(!cat||s.cat===cat));
    const ranked=matches.map(s=>({s,c:chance(s,scores),price:annualPrice(s),budget:budgetPlaces(s)})).filter(x=>{
      if(funding==='budget'){const rows=getDetails(x.s).budgetPlaces||[];return x.budget>0 || !rows.some(row=>row.count!==undefined&&row.count!==null);}
      if(funding==='paid'){const rows=getDetails(x.s).tuition||[];return x.price!==null || !rows.some(row=>row.annualRub!==undefined&&row.annualRub!==null);}
      return true;
    }).sort((a,b)=>b.c.rank-a.c.rank || (a.price??Infinity)-(b.price??Infinity) || a.s.n.localeCompare(b.s.n,'ru'));
    const output=$('#match-results');
    output.innerHTML=ranked.length?'<p class="muted-note">Найдено: '+ranked.length+'. Оценка баллов — ориентир, а не гарантия поступления. Отсутствие цены или мест означает, что подтверждённых сведений нет.</p>'+ranked.slice(0,80).map(({s,c,price,budget})=>'<article class="match-card"><h3>'+esc(s.n)+'</h3><p>'+esc(s.c||'Город не указан')+' · '+(s.t==='college'?'Колледж':'Вуз')+' · '+esc(categoryName(s.cat))+'</p><div class="match-meta"><span class="match-tag">'+esc(c.label)+'</span><span class="match-tag">'+(knownScore(s)===null?'Проходной балл: нет данных':'Ориентир: '+knownScore(s))+'</span><span class="match-tag">'+(budget?budget+' бюджетных мест':'Места: нет данных')+'</span><span class="match-tag">'+esc(money(price))+'</span></div><p>'+esc(c.explain)+'</p><div class="match-actions"><button type="button" data-add-compare="'+esc(s.id)+'">Добавить к сравнению</button>'+(schoolUrl(s)?'<a href="'+esc(schoolUrl(s))+'" target="_blank" rel="noopener">Официальный сайт</a>':'')+'</div></article>').join(''):'<p class="empty-note">По этим условиям ничего не найдено. Попробуй убрать часть фильтров.</p>';
  }
  $('#match-form').addEventListener('submit',runMatch);
  $('#match-reset').addEventListener('click',()=>setTimeout(()=>{$('#match-results').innerHTML='<p class="empty-note">Заполни условия и нажми «Подобрать заведения».</p>';},0));
  $('#match-results').addEventListener('click',e=>{const b=e.target.closest('[data-add-compare]');if(b)addCompare(b.dataset.addCompare);});
  renderComparison();

  /* Interest questionnaire: each answer contributes to one or two broad study areas. */
  const careerQuestions=[
    {q:'Какая задача скорее увлечёт тебя?',a:[['Написать приложение или разобраться в системе','it'],['Спроектировать механизм или здание','eng'],['Помочь человеку восстановить здоровье','med'],['Разобраться, как устроен бизнес','econ']]},
    {q:'Что тебе интереснее изучать?',a:[['Как работают технологии и данные','it'],['Как устроена природа и организм','sci'],['Историю, языки и культуру','hum'],['Законы и общественные правила','law']]},
    {q:'Какой результат работы приятнее?',a:[['Рабочая программа или цифровой продукт','it'],['Полезное устройство или конструкция','eng'],['Визуальный проект или иллюстрация','art'],['Объяснение сложной темы другому','edu']]},
    {q:'В какой роли ты чувствуешь себя увереннее?',a:[['Анализирую факты и ищу закономерности','sci'],['Организую людей и процессы','econ'],['Поддерживаю и обучаю','edu'],['Исследую поведение людей','hum']]},
    {q:'Какой проект выбрал(а) бы на свободную неделю?',a:[['Собрать сайт или игру','it'],['Сделать макет или дизайн','art'],['Поставить эксперимент','sci'],['Разобрать правовой случай','law']]},
    {q:'Какие задачи кажутся тебе осмысленнее?',a:[['Работа с пациентами и профилактика','med'],['Развитие города и инфраструктуры','eng'],['Обучение детей и взрослых','edu'],['Развитие бизнеса или проекта','econ']]},
    {q:'Что обычно даётся легче?',a:[['Числа, схемы и логика','it'],['Тексты и аргументация','hum'],['Биология и химия','med'],['Рисование и композиция','art']]},
    {q:'Что ты скорее выберешь в команде?',a:[['Техническая часть','eng'],['Исследование и аналитика','sci'],['Коммуникация и переговоры','law'],['Планирование и бюджет','econ']]},
    {q:'Какая тема вызывает больше любопытства?',a:[['Медицина и здоровье','med'],['Экология и сельское хозяйство','agro'],['Медиа, культура и языки','hum'],['Цифровые технологии','it']]},
    {q:'Какой рабочий день тебе ближе?',a:[['Много практики и экспериментов','sci'],['Проекты, встречи и решения','econ'],['Создание визуальных вещей','art'],['Помощь и обучение людей','edu']]},
    {q:'Что важнее при выборе профессии?',a:[['Решать сложные технические задачи','eng'],['Работать с людьми и обществом','law'],['Понимать живые системы','agro'],['Создавать новое и выражать идеи','art']]},
    {q:'В каком направлении хочется попробовать себя?',a:[['Программирование и данные','it'],['Медицина и биотехнологии','med'],['Экономика и управление','econ'],['Гуманитарные исследования','hum']]}
  ];
  let careerIndex=0,careerAnswers=[];
  function renderCareer(){
    const q=careerQuestions[careerIndex];
    $('#career-progress-label').textContent='Вопрос '+(careerIndex+1)+' из '+careerQuestions.length;
    $('#career-progress').style.width=((careerIndex+1)/careerQuestions.length*100)+'%';
    $('#career-question').innerHTML='<div class="career-question"><h3>'+esc(q.q)+'</h3><div class="answer-list">'+q.a.map(([label,key],i)=>'<label class="answer-choice"><input type="radio" name="career-answer" value="'+i+'" '+(careerAnswers[careerIndex]===i?'checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div><div class="quiz-controls"><button type="button" class="link-btn" id="career-back" '+(careerIndex===0?'disabled':'')+'>Назад</button><button type="button" class="btn" id="career-next">'+(careerIndex===careerQuestions.length-1?'Показать результат':'Далее')+'</button></div></div>';
    $('#career-question').querySelector('#career-back').addEventListener('click',()=>{careerIndex--;renderCareer();});
    $('#career-question').querySelector('#career-next').addEventListener('click',()=>{
      const picked=$('input[name="career-answer"]:checked',$('#career-question'));
      if(!picked){alert('Выбери один вариант ответа.');return;}
      careerAnswers[careerIndex]=Number(picked.value);
      if(careerIndex<careerQuestions.length-1){careerIndex++;renderCareer();}else showCareerResult();
    });
  }
  function renderCareerSummary(top){
    $('#career-question').hidden=true;$('#career-progress-label').textContent='Тест завершён';$('#career-progress').style.width='100%';
    $('#career-result').hidden=false;
    $('#career-result').innerHTML='<h3>Тебе могут подойти эти направления</h3><p class="muted-note">Результат основан на выбранных ответах. Используй его как отправную точку и изучи учебные программы.</p><div class="career-result-grid">'+top.map(([key,n])=>'<div class="career-result-item"><strong>'+esc(categoryName(key))+'</strong><span>'+n+' совпадений</span><p><a href="vuzi.html?cat='+encodeURIComponent(key)+'">Посмотреть заведения</a></p></div>').join('')+'</div><button class="link-btn" type="button" id="career-restart">Пройти ещё раз</button>';
    $('#career-restart').addEventListener('click',()=>{careerIndex=0;careerAnswers=[];write('career_result',null);$('#career-question').hidden=false;$('#career-result').hidden=true;renderCareer();});
  }
  function showCareerResult(){
    const scores={};careerAnswers.forEach((v,i)=>{const key=careerQuestions[i].a[v][1];scores[key]=(scores[key]||0)+1;});
    const top=Object.entries(scores).sort((a,b)=>b[1]-a[1]).slice(0,4);
    write('career_result',{scores,top,completedAt:new Date().toISOString()});
    renderCareerSummary(top);
  }
  function restoreCareerResult(){
    const saved=read('career_result',null);
    if(Array.isArray(saved?.top)&&saved.top.length) {
      renderCareerSummary(saved.top);
    } else {
      careerIndex=0;careerAnswers=[];
      $('#career-question').hidden=false;$('#career-result').hidden=true;
      renderCareer();
    }
  }
  renderCareer();

  /* Personal plan, based on the topic list already used by the learning section. */
  function generatePlan(){
    const exam=$('#plan-exam').value,key=$('#plan-subject').value;
    const source=exam==='ОГЭ'?(typeof OGE_CURRICULUM!=='undefined'?OGE_CURRICULUM:{}):topicSubjects;
    const meta=source[key];if(!meta)return;
    const topics=exam==='ОГЭ'?(meta.topics||[]).map(topic=>topic.title).filter(Boolean):(meta.topics||[]);
    const weeks=Number($('#plan-weeks').value),sessions=Number($('#plan-sessions').value);
    const storageKey=planStorageKey(exam,key),total=Math.min(topics.length,weeks*sessions);
    const saved=read('plan',{}),tasks=[];
    for(let i=0;i<total;i++)tasks.push({id:storageKey+'-'+i,topic:topics[i],week:Math.floor(i/sessions)+1,session:i%sessions+1});
    const previous=saved[storageKey]?.tasks||[];
    const previousById=new Map(previous.map(t=>[t.id,t]));
    saved[storageKey]={exam,subject:key,weeks,sessions,tasks:tasks.map(t=>({...t,done:Boolean(previousById.get(t.id)?.done)}))};
    write('plan',saved);renderPlan(storageKey);
  }
  function renderPlan(key=planStorageKey($('#plan-exam').value,$('#plan-subject').value)){
    const plan=read('plan',{})[key],out=$('#plan-output');
    if(!plan){out.innerHTML='<p class="empty-note">План ещё не создан.</p>';return;}
    const grouped={};plan.tasks.forEach(t=>(grouped[t.week]??=[]).push(t));
    out.innerHTML=Object.entries(grouped).map(([week,tasks])=>'<section class="plan-week"><h3>Неделя '+week+'</h3>'+tasks.map(t=>'<label class="plan-task '+(t.done?'done':'')+'"><input type="checkbox" data-plan-task="'+esc(t.id)+'" '+(t.done?'checked':'')+'><span>Занятие '+t.session+': '+esc(t.topic)+'</span></label>').join('')+'</section>').join('');
  }
  $('#generate-plan').addEventListener('click',generatePlan);
  $('#clear-plan').addEventListener('click',()=>{const p=read('plan',{});delete p[planStorageKey($('#plan-exam').value,$('#plan-subject').value)];write('plan',p);renderPlan();});
  $('#plan-subject').addEventListener('change',()=>renderPlan());
  $('#plan-exam').addEventListener('change',()=>{fillPlanSubjects();renderPlan();});
  $('#plan-output').addEventListener('change',e=>{
    const box=e.target.closest('[data-plan-task]');if(!box)return;
    const key=planStorageKey($('#plan-exam').value,$('#plan-subject').value),p=read('plan',{});
    if(p[key]){const task=p[key].tasks.find(t=>t.id===box.dataset.planTask);if(task)task.done=box.checked;write('plan',p);renderPlan(key);}
  });
  /* Plan rendering waits until the signed-in workspace has been hydrated. */

  /* Small timed practice variants with transparent explanations. */
  const bank={
    math:[
      {q:'Найдите 15% от 240.',a:['24','30','36','40'],c:2,e:'10% от 240 — 24, 5% — 12. Вместе 36.'},
      {q:'Решите уравнение: 3x − 7 = 11.',a:['4','5','6','7'],c:2,e:'3x = 18, поэтому x = 6.'},
      {q:'Чему равна площадь круга радиуса 3?',a:['3π','6π','9π','12π'],c:2,e:'S = πr² = 9π.'},
      {q:'Вероятность выпадения чётного числа на обычном кубике?',a:['1/6','1/3','1/2','2/3'],c:2,e:'Чётные исходы: 2, 4, 6 — три из шести.'},
      {q:'Найдите значение выражения 2³ · 2².',a:['16','24','32','64'],c:2,e:'При умножении степеней с одинаковым основанием показатели складываются: 2⁵ = 32.'},
      {q:'Если цена 800 ₽ выросла на 10%, какой стала цена?',a:['810 ₽','840 ₽','880 ₽','900 ₽'],c:2,e:'10% от 800 — 80; новая цена 880 ₽.'}
    ],
    rus:[
      {q:'В каком слове пишется НН?',a:['кожа…ый','серебря…ый','време…ый','ветре…ый'],c:2,e:'«Временный» пишется с НН. В остальных словах — одна Н.'},
      {q:'Укажите грамматически правильное сочетание.',a:['более лучше','пара носок','согласно приказу','ихний дом'],c:2,e:'Предлог «согласно» требует дательного падежа: согласно чему? приказу.'},
      {q:'В каком предложении нужна одна запятая?',a:['Когда стемнело мы вернулись домой.','Он улыбнулся и помахал рукой.','Солнце вышло из-за туч и стало тепло.','Я купил хлеб молоко и сыр.'],c:0,e:'Придаточная часть «Когда стемнело» отделяется запятой.'},
      {q:'Выберите верное написание.',a:['не смотря на дождь','несмотря на дождь','не смотря, на дождь','ни смотря на дождь'],c:1,e:'В значении уступки «несмотря на» пишется слитно.'},
      {q:'Какое слово является наречием?',a:['быстрый','быстро','скорость','ускорить'],c:1,e:'«Быстро» отвечает на вопрос «как?» и является наречием.'},
      {q:'В каком слове ударение падает на последний слог?',a:['звонит','торты','средства','начала'],c:0,e:'Нормативное ударение: звонИт.'}
    ],
    soc:[
      {q:'Что относится к факторам производства?',a:['Труд','Инфляция','Налоговая ставка','Политическая партия'],c:0,e:'Классические факторы производства: труд, земля, капитал и предпринимательские способности.'},
      {q:'Какой орган принимает федеральные законы в России?',a:['Правительство','Федеральное Собрание','Конституционный суд','Центральный банк'],c:1,e:'Федеральное Собрание — парламент РФ, состоящий из Совета Федерации и Государственной Думы.'},
      {q:'Что такое спрос?',a:['Количество товара, которое покупатели готовы приобрести','Все товары на складе','Издержки производителя','Доход государства'],c:0,e:'Спрос отражает готовность и возможность покупателей приобрести товар по определённой цене.'},
      {q:'Какой пример относится к социальной мобильности?',a:['Смена профессии и повышение должности','Покупка продуктов','Оплата коммунальных услуг','Просмотр фильма'],c:0,e:'Переход человека в другую социальную позицию — пример социальной мобильности.'},
      {q:'Что является признаком правового государства?',a:['Верховенство закона','Отсутствие выборов','Неограниченная власть','Запрет частной собственности'],c:0,e:'В правовом государстве закон обязателен для всех, а права человека защищены.'},
      {q:'Какой налог относится к косвенным?',a:['НДФЛ','Налог на имущество','НДС','Налог на прибыль'],c:2,e:'НДС включается в цену товаров и услуг и относится к косвенным налогам.'}
    ],
    inf:[
      {q:'Какое число в двоичной системе соответствует десятичному 10?',a:['1001','1010','1100','1110'],c:1,e:'10 = 8 + 2, значит двоичная запись — 1010.'},
      {q:'Сколько бит в одном байте?',a:['4','8','16','32'],c:1,e:'Один байт равен восьми битам.'},
      {q:'Что выведет код: x = 3; print(x * 2 + 1)?',a:['5','6','7','8'],c:2,e:'Сначала умножение: 3 × 2 + 1 = 7.'},
      {q:'Как называется алгоритм с повторением действий?',a:['Линейный','Циклический','Разветвляющийся','Случайный'],c:1,e:'Циклический алгоритм содержит повторяющуюся последовательность действий.'},
      {q:'Какое значение принимает логическое выражение (5 > 3) И (2 = 4)?',a:['Истина','Ложь','2','5'],c:1,e:'Первое условие истинно, второе ложно; логическое И даёт ложь.'},
      {q:'Какой объём занимает 1 Кбайт в традиционной школьной трактовке?',a:['100 байт','512 байт','1024 байта','2048 байт'],c:2,e:'В школьных задачах обычно принимают 1 Кбайт = 1024 байта.'}
    ]
  };
  bank.math.push(
    {q:'Решите неравенство: 2x − 5 > 7.',a:['x > 1','x > 6','x < 6','x > 12'],c:1,e:'Переносим −5: 2x > 12. Делим на 2: x > 6.'},
    {q:'В коробке 4 красных и 6 синих шаров. Какова вероятность достать красный?',a:['0,2','0,4','0,6','0,8'],c:1,e:'Всего 10 шаров, красных 4. Вероятность 4/10 = 0,4.'},
    {q:'Найдите корни уравнения x² − 5x + 6 = 0.',a:['1 и 6','−2 и −3','2 и 3','−1 и −6'],c:2,e:'Разложение: (x − 2)(x − 3) = 0, поэтому x = 2 или x = 3.'}
  );
  bank.rus.push(
    {q:'В каком варианте НЕ со словом пишется раздельно?',a:['(не)прочитанная книга','(не)высокий, а низкий дом','(не)ряшливый вид','(не)доумевать'],c:1,e:'Есть противопоставление с союзом «а»: не высокий, а низкий.'},
    {q:'Укажите предложение с деепричастным оборотом.',a:['Солнце, скрывшись за лесом, окрасило небо.','Солнце скрылось за лесом.','Когда солнце скрылось, похолодало.','Солнце было ярким.'],c:0,e:'«Скры́вшись за лесом» — деепричастный оборот.'},
    {q:'В каком слове ударение поставлено верно?',a:['красИвее','красивЕе','красивеЕ','крАсивее'],c:0,e:'Нормативный вариант: красИвее.'}
  );
  bank.soc.push(
    {q:'Какой институт обеспечивает передачу культурного опыта между поколениями?',a:['Образование','Рынок','Суд','Банк'],c:0,e:'Образование передаёт знания, нормы и культурный опыт.'},
    {q:'Что из перечисленного является формой государства?',a:['Форма правления','Уровень инфляции','Размер ВВП','Численность населения'],c:0,e:'Форма государства включает форму правления, государственное устройство и политический режим.'},
    {q:'Как называется устойчивое повышение общего уровня цен?',a:['Дефляция','Инфляция','Девальвация','Конкуренция'],c:1,e:'Инфляция — устойчивый рост общего уровня цен.'}
  );
  bank.inf.push(
    {q:'Чему равна сумма двоичных чисел 101₂ и 11₂?',a:['110₂','1000₂','111₂','1010₂'],c:1,e:'101₂ = 5, 11₂ = 3; сумма 8 = 1000₂.'},
    {q:'Какой результат даст len("школа") в Python?',a:['4','5','6','Ошибка'],c:1,e:'В слове «школа» пять символов.'},
    {q:'Какой алгоритм поиска в отсортированном массиве делит область поиска пополам?',a:['Линейный поиск','Бинарный поиск','Сортировка пузырьком','Обход в глубину'],c:1,e:'Бинарный поиск на каждом шаге сокращает область поиска примерно вдвое.'}
  );
  bank.phys=[
    {q:'Тело прошло 120 м за 20 с. Чему равна средняя скорость?',a:['4 м/с','5 м/с','6 м/с','8 м/с'],c:2,e:'v = s/t = 120/20 = 6 м/с.'},
    {q:'Как изменится сила тяготения при увеличении расстояния между телами в 2 раза?',a:['Увеличится в 2 раза','Уменьшится в 2 раза','Уменьшится в 4 раза','Не изменится'],c:2,e:'По закону всемирного тяготения сила обратно пропорциональна квадрату расстояния.'},
    {q:'Какое количество теплоты нужно для нагревания 2 кг воды на 5 °C? c = 4200 Дж/(кг·°C).',a:['4,2 кДж','21 кДж','42 кДж','84 кДж'],c:2,e:'Q = cmΔT = 4200·2·5 = 42000 Дж = 42 кДж.'},
    {q:'Как соединены потребители в бытовой электросети?',a:['Только последовательно','Параллельно','Без соединения','Поочерёдно'],c:1,e:'Параллельное соединение позволяет приборам работать независимо.'},
    {q:'В каких единицах измеряется мощность?',a:['Дж','Н','Вт','Па'],c:2,e:'Мощность измеряется в ваттах (Вт).'},
    {q:'Как направлена сила Архимеда?',a:['Вниз','Вверх','По движению тела','К центру Земли'],c:1,e:'Выталкивающая сила направлена вертикально вверх.'},
    {q:'Какова частота колебаний, если период равен 0,5 с?',a:['0,5 Гц','1 Гц','2 Гц','5 Гц'],c:2,e:'ν = 1/T = 1/0,5 = 2 Гц.'},
    {q:'Как называется явление изменения направления света на границе сред?',a:['Дисперсия','Преломление','Интерференция','Дифракция'],c:1,e:'При переходе между средами направление луча может измениться — это преломление.'}
  ];
  bank.eng=[
    {q:'Choose the correct form: She ___ to school every day.',a:['go','goes','going','gone'],c:1,e:'В Present Simple с he/she/it к глаголу добавляется окончание -s.'},
    {q:'Choose the correct article: I saw ___ interesting film yesterday.',a:['a','an','the','—'],c:1,e:'Перед словом interesting с начальным гласным звуком используется an.'},
    {q:'Choose the correct option: If I ___ time, I will call you.',a:['have','had','will have','having'],c:0,e:'В первом типе условных предложений после if используется Present Simple.'},
    {q:'What is the opposite of “generous”?',a:['kind','selfish','polite','honest'],c:1,e:'Selfish означает «эгоистичный», противоположно generous.'},
    {q:'Choose the correct preposition: interested ___ science.',a:['on','at','in','for'],c:2,e:'Устойчивое сочетание: interested in.'},
    {q:'Choose the correct reported speech: He said, “I am tired.”',a:['He said he is tired.','He said he was tired.','He said I was tired.','He says he tired.'],c:1,e:'При согласовании времён Present Simple обычно сдвигается в Past Simple.'},
    {q:'Choose the correct word: This is the ___ book I have ever read.',a:['more exciting','most exciting','exciting','excited'],c:1,e:'С конструкцией the ... ever используется превосходная степень.'},
    {q:'Choose the correct form: They ___ dinner when I arrived.',a:['have','were having','are having','had have'],c:1,e:'Длительное действие в прошлом: Past Continuous.'}
  ];
  bank.hist=[
    {q:'Крещение Руси при князе Владимире произошло в:',a:['862 г.','988 г.','1019 г.','1147 г.'],c:1,e:'Традиционная дата Крещения Руси — 988 год.'},
    {q:'Кто провёл военную реформу и создал регулярную армию в начале XVIII века?',a:['Иван IV','Пётр I','Александр II','Николай II'],c:1,e:'Пётр I провёл масштабные военные преобразования и создал регулярную армию и флот.'},
    {q:'Отмена крепостного права в России состоялась в:',a:['1812 г.','1825 г.','1861 г.','1905 г.'],c:2,e:'Манифест об отмене крепостного права подписан Александром II в 1861 году.'},
    {q:'Какое событие произошло раньше остальных?',a:['Куликовская битва','Стояние на Угре','Восстание декабристов','Полтавская битва'],c:0,e:'Куликовская битва состоялась в 1380 году.'},
    {q:'В каком году началась Великая Отечественная война?',a:['1939','1941','1943','1945'],c:1,e:'Великая Отечественная война началась 22 июня 1941 года.'},
    {q:'Первый полёт человека в космос совершил:',a:['С. П. Королёв','Ю. А. Гагарин','А. А. Леонов','В. Терешкова'],c:1,e:'Юрий Гагарин совершил полёт 12 апреля 1961 года.'},
    {q:'Какое событие связано с 1991 годом?',a:['Начало перестройки','Распад СССР','Первый полёт в космос','Отмена крепостного права'],c:1,e:'В декабре 1991 года СССР прекратил существование.'},
    {q:'Как назывался высший орган власти РСФСР между съездами Советов?',a:['Государственная Дума','ВЦИК','Сенат','Земский собор'],c:1,e:'ВЦИК был высшим законодательным, распорядительным и контролирующим органом между съездами Советов.'}
  ];
  bank.bio=[
    {q:'Какая органелла клетки отвечает за синтез белка?',a:['Лизосома','Рибосома','Вакуоль','Аппарат Гольджи'],c:1,e:'Синтез белка происходит на рибосомах.'},
    {q:'Какой процесс обеспечивает образование двух генетически одинаковых дочерних клеток?',a:['Мейоз','Митоз','Оплодотворение','Трансляция'],c:1,e:'При митозе образуются две дочерние клетки с тем же набором хромосом.'},
    {q:'Сколько хромосом обычно в соматической клетке человека?',a:['23','44','46','48'],c:2,e:'В норме соматические клетки человека содержат 46 хромосом.'},
    {q:'Какой организм является продуцентом в экосистеме?',a:['Волк','Гриб','Зелёное растение','Червь'],c:2,e:'Продуценты создают органические вещества из неорганических, обычно используя энергию света.'},
    {q:'Как называется совокупность всех генов организма?',a:['Фенотип','Генотип','Популяция','Кариотип'],c:1,e:'Генотип — совокупность генов организма.'},
    {q:'Где происходит фотосинтез у растений?',a:['В митохондриях','В хлоропластах','В рибосомах','В ядре'],c:1,e:'Фотосинтез протекает в хлоропластах.'},
    {q:'Какой уровень организации живого представлен совокупностью особей одного вида на общей территории?',a:['Клеточный','Организменный','Популяционно-видовой','Биосферный'],c:2,e:'Популяция — группа особей одного вида, длительно обитающая на общей территории.'},
    {q:'Как называется деление клетки, при котором число хромосом уменьшается вдвое?',a:['Митоз','Мейоз','Амитоз','Почкование'],c:1,e:'Мейоз приводит к уменьшению числа хромосом вдвое.'}
  ];
  bank.chem=[
    {q:'Какой заряд имеет электрон?',a:['Положительный','Отрицательный','Нейтральный','Переменный'],c:1,e:'Электрон имеет отрицательный электрический заряд.'},
    {q:'Формула поваренной соли:',a:['NaCl','HCl','NaOH','KClO₃'],c:0,e:'Хлорид натрия имеет формулу NaCl.'},
    {q:'Какой газ выделяется при реакции кислоты с карбонатом?',a:['Кислород','Водород','Углекислый газ','Азот'],c:2,e:'При взаимодействии кислоты с карбонатом выделяется CO₂.'},
    {q:'Какова степень окисления кислорода в большинстве соединений?',a:['−2','−1','0','+2'],c:0,e:'Обычно кислород имеет степень окисления −2; есть исключения.'},
    {q:'Какой тип связи в молекуле H₂?',a:['Ионная','Ковалентная неполярная','Ковалентная полярная','Металлическая'],c:1,e:'Атомы одинакового элемента образуют ковалентную неполярную связь.'},
    {q:'Какой раствор имеет pH меньше 7?',a:['Кислый','Щелочной','Нейтральный','Любой'],c:0,e:'Кислая среда характеризуется pH ниже 7.'},
    {q:'Как называется вещество, ускоряющее реакцию и не расходующееся в итоге?',a:['Индикатор','Катализатор','Растворитель','Окислитель'],c:1,e:'Катализатор изменяет скорость реакции и регенерируется в ходе процесса.'},
    {q:'Какова сумма коэффициентов в уравнении 2H₂ + O₂ → 2H₂O?',a:['3','4','5','6'],c:2,e:'Сумма коэффициентов: 2 + 1 + 2 = 5.'}
  ];
  bank.phys[2].e='Q = cmΔT = 4200·2·5 = 42000 Дж = 42 кДж.';

  // Short-answer tasks require the learner to enter the result rather than choose an option.
  bank.math.push({type:'text',q:'Решите уравнение x² − 5x + 6 = 0. Введите меньший корень.',answer:'2',accepted:['2,0'],e:'Корни уравнения — 2 и 3; меньший корень равен 2.'});
  bank.rus.push({type:'text',q:'Укажите приставку в слове «беззвучный».',answer:'без',accepted:['без-'],e:'Приставка — без-, корень — -звуч-.'});
  bank.soc.push({type:'text',q:'Как называется процесс усвоения человеком социальных норм и ценностей?',answer:'социализация',accepted:['социализация'],e:'Социализация — усвоение социальных норм, ценностей и моделей поведения.'});
  bank.inf.push({type:'text',q:'Сколько бит содержат два байта?',answer:'16',accepted:['16'],e:'Один байт равен 8 битам; два байта — 16 битам.'});
  bank.phys.push({type:'text',q:'На тело массой 2 кг действует сила 10 Н. Найдите ускорение в м/с².',answer:'5',accepted:['5,0','5 м/с²'],e:'По второму закону Ньютона a = F/m = 10/2 = 5 м/с².'});
  bank.eng.push({type:'text',q:'Complete: They ___ (be) at home yesterday.',answer:'were',accepted:['were'],e:'Для they в Past Simple используется форма were.'});
  bank.hist.push({type:'text',q:'В каком году началась Великая Отечественная война?',answer:'1941',accepted:['1941'],e:'Начало Великой Отечественной войны — 22 июня 1941 года.'});
  bank.bio.push({type:'text',q:'Какой органоид клетки является основным местом клеточного дыхания?',answer:'митохондрия',accepted:['митохондрии'],e:'Основные этапы клеточного дыхания у эукариот проходят в митохондриях.'});
  bank.chem.push({type:'text',q:'Какой газ выделяется при взаимодействии кислоты с карбонатом?',answer:'углекислый газ',accepted:['co2','co₂','углекислый газ'],e:'При реакции кислоты с карбонатом выделяется углекислый газ.'});
  bank.math.push({type:'text',q:'Решите уравнение 2x + 5 = 17. Введите значение x.',answer:'6',accepted:['6,0'],e:'2x = 12, поэтому x = 6.'});
  bank.rus.push({type:'text',q:'Вставьте пропущенную букву и запишите слово целиком: звон..т.',answer:'звонит',accepted:['звонит'],e:'Нормативное ударение: звонИт.'});
  bank.soc.push({type:'text',q:'Как называется устойчивое повышение общего уровня цен?',answer:'инфляция',accepted:['инфляция'],e:'Инфляция — устойчивый рост общего уровня цен.'});
  bank.inf.push({type:'text',q:'Переведите десятичное число 13 в двоичную систему. Введите запись без индекса основания.',answer:'1101',accepted:['1101'],e:'13 = 8 + 4 + 1, поэтому двоичная запись — 1101.'});
  bank.phys.push({type:'text',q:'Тело прошло 150 м за 30 с. Найдите скорость в м/с.',answer:'5',accepted:['5,0'],e:'v = s/t = 150/30 = 5 м/с.'});
  bank.eng.push({type:'text',q:'Complete the sentence: She ___ (go) to school every day.',answer:'goes',accepted:['goes'],e:'В Present Simple с she к глаголу добавляется окончание -s.'});
  bank.hist.push({type:'text',q:'В каком году в России отменили крепостное право? Введите год.',answer:'1861',accepted:['1861'],e:'Манифест об отмене крепостного права был подписан в 1861 году.'});
  bank.bio.push({type:'text',q:'Сколько хромосом обычно содержит соматическая клетка человека?',answer:'46',accepted:['46'],e:'В норме соматические клетки человека содержат 46 хромосом.'});
  bank.chem.push({type:'text',q:'Запишите химическую формулу воды латинскими буквами и цифрой.',answer:'H2O',accepted:['H₂O','h2o'],e:'Молекула воды состоит из двух атомов водорода и одного атома кислорода: H₂O.'});
  bank.math.push({type:'text',q:'Сколько процентов составляет число 15 от числа 60?',answer:'25',accepted:['25%'],e:'15 / 60 × 100% = 25%.'});
  bank.rus.push({type:'text',q:'Какой частью речи является слово «быстро» в предложении «Он быстро ответил»?',answer:'наречие',accepted:['наречие'],e:'Слово «быстро» обозначает признак действия и отвечает на вопрос «как?», это наречие.'});
  bank.soc.push({type:'text',q:'Как называется форма государственного устройства, при которой субъекты обладают определённой самостоятельностью?',answer:'федерация',accepted:['федерация'],e:'Федерация — союзное государство, состоящее из субъектов с определённой самостоятельностью.'});
  bank.inf.push({type:'text',q:'Какому десятичному числу соответствует двоичная запись 1010?',answer:'10',accepted:['десять'],e:'1010₂ = 8 + 2 = 10₁₀.'});
  bank.phys.push({type:'text',q:'Сила 10 Н перемещает тело на 3 м по направлению движения. Найдите работу в джоулях.',answer:'30',accepted:['30 дж','30дж'],e:'A = F × s = 10 × 3 = 30 Дж.'});
  bank.eng.push({type:'text',q:'Complete: I have ___ (finish) my homework.',answer:'finished',accepted:['finished'],e:'В Present Perfect используется have + третья форма глагола: finished.'});
  bank.hist.push({type:'text',q:'В каком году произошло Бородинское сражение?',answer:'1812',accepted:['1812'],e:'Бородинское сражение произошло 7 сентября 1812 года.'});
  bank.bio.push({type:'text',q:'Как называется процесс деления соматической клетки, при котором образуются две генетически сходные клетки?',answer:'митоз',accepted:['митоз'],e:'Митоз обеспечивает образование двух генетически сходных дочерних клеток.'});
  bank.chem.push({type:'text',q:'Как называется химический элемент с символом Fe?',answer:'железо',accepted:['железо'],e:'Fe — химический символ железа.'});

  const shuffle = items => {const a=items.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  let mockItems=[],mockAnswers={},mockEnd=0,mockTicker=null,mockFinished=false,mockReviewMode=false;
  const clock=$('#mock-clock'),mockArea=$('#mock-area');
  function clockText(sec){return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');}
  function drawClock(){const left=Math.max(0,Math.ceil((mockEnd-Date.now())/1000));clock.textContent=clockText(left);if(left===0)finishMock();}
  function startMock(reviewOnly=false){
    clearInterval(mockTicker);const exam=$('#mock-exam-type').value,subject=$('#mock-subject').value;
    const examBank=getMockBank(exam);
    const savedMistakes=read('mock_mistakes',[]);
    const mistakePool=(Array.isArray(savedMistakes)?savedMistakes:[]).filter(item=>item.exam===exam&&item.subject===subject).map(item=>({type:item.type||'choice',q:item.q,a:Array.isArray(item.a)?item.a:[],c:item.c,answer:item.answer,accepted:Array.isArray(item.accepted)?item.accepted:[],e:item.e}));
    const pool=reviewOnly?mistakePool:(examBank[subject]||[]);
    mockReviewMode=Boolean(reviewOnly);
    if(!pool.length){mockItems=[];mockAnswers={};mockFinished=false;mockArea.innerHTML='<p class="empty-note">'+(reviewOnly?'Пока нет ошибок для повторения по этому предмету.':'Для выбранного предмета пока нет заданий. Выбери другой предмет.')+'</p>';return;}
    mockItems=shuffle(pool).slice(0,Math.min(10,pool.length));mockAnswers={};mockFinished=false;
    mockExamSelect.disabled=true;$('#mock-subject').disabled=true;$('#mock-duration').disabled=true;$('#mock-start').disabled=true;
    mockEnd=Date.now()+Number($('#mock-duration').value)*60000;drawClock();mockTicker=setInterval(drawClock,1000);
    mockArea.innerHTML=(reviewOnly?'<p class="muted-note">Повторение вопросов, в которых раньше были ошибки.</p>':'')+mockItems.map((q,i)=>'<article class="mock-question"><h3>'+(i+1)+'. '+esc(q.q)+'</h3>'+(q.type==='text'?'<label class="mock-short-answer">Твой ответ<input class="mock-answer-input" type="text" data-mock-answer="'+i+'" autocomplete="off" spellcheck="false" placeholder="Введи ответ" aria-label="Ответ на задание '+(i+1)+'"></label>':'<div class="mock-options">'+q.a.map((option,j)=>'<label><input type="radio" name="mock-'+i+'" value="'+j+'"> <span>'+esc(option)+'</span></label>').join('')+'</div>')+'</article>').join('')+'<button type="button" class="btn" id="mock-submit">Завершить и проверить</button>';
    mockArea.querySelectorAll('input[type=radio]').forEach(input=>input.addEventListener('change',()=>{mockAnswers[Number(input.name.split('-')[1])]=Number(input.value);}));
    mockArea.querySelectorAll('[data-mock-answer]').forEach(input=>input.addEventListener('input',()=>{mockAnswers[Number(input.dataset.mockAnswer)]=input.value;}));
    $('#mock-submit').addEventListener('click',finishMock);
  }
  function finishMock(){
    if(mockFinished||!mockItems.length)return;mockFinished=true;clearInterval(mockTicker);
    mockExamSelect.disabled=false;$('#mock-subject').disabled=false;$('#mock-duration').disabled=false;$('#mock-start').disabled=false;
    const normalizeAnswer=value=>String(value??'').normalize('NFC').trim().toLocaleLowerCase('ru').replace(/\s+/g,'').replace(/,/g,'.');
    const isCorrect=(question,value)=>question.type==='text'
      ? [question.answer,...(question.accepted||[])].some(candidate=>normalizeAnswer(candidate)!==''&&normalizeAnswer(candidate)===normalizeAnswer(value))
      : Number(value)===question.c;
    const correctAnswer=question=>question.type==='text'?question.answer:question.a[question.c];
    const hasAnswer=value=>value!==undefined&&String(value).trim()!=='';
    const correct=mockItems.reduce((n,q,i)=>n+(isCorrect(q,mockAnswers[i])?1:0),0);
    const unanswered=mockItems.reduce((n,q,i)=>n+(!hasAnswer(mockAnswers[i])?1:0),0);
    const exam=$('#mock-exam-type').value,subject=$('#mock-subject').value;
    const attempt={exam,subject,correct,total:mockItems.length,percent:Math.round(correct/mockItems.length*100),completedAt:new Date().toISOString()};
    write('last_mock',attempt);
    const history=read('mock_history',[]);
    write('mock_history',[attempt,...(Array.isArray(history)?history:[])].slice(0,30));
    renderMockHistory();
    const mistakeMap=new Map((Array.isArray(read('mock_mistakes',[]))?read('mock_mistakes',[]):[]).map(item=>[item.id,item]));
    for(let i=0;i<mockItems.length;i++){
      const question=mockItems[i],id=exam+'|'+subject+'|'+question.q;
      if(isCorrect(question,mockAnswers[i])){mistakeMap.delete(id);continue;}
      const previous=mistakeMap.get(id);
      mistakeMap.set(id,{id,exam,subject,type:question.type||'choice',q:question.q,a:Array.isArray(question.a)?question.a.slice():[],c:question.c,answer:question.answer,accepted:Array.isArray(question.accepted)?question.accepted.slice():[],e:question.e||'',count:Number(previous?.count||0)+1,lastSeen:attempt.completedAt});
    }
    write('mock_mistakes',[...mistakeMap.values()].sort((x,y)=>String(y.lastSeen).localeCompare(String(x.lastSeen))).slice(0,50));
    renderMockMistakes();
    const subjectName=(exam==='ОГЭ'?(OGE_CURRICULUM?.[subject]?.name):(topicSubjects[subject]?.name))||subject;
    mockArea.innerHTML='<h3>'+(mockReviewMode?'Повторение ошибок · ':'')+esc(exam)+' · '+esc(subjectName)+': '+correct+' из '+mockItems.length+' ('+Math.round(correct/mockItems.length*100)+'%)</h3><p class="muted-note">Тренировочный авторский набор. Результат не является официальным баллом и не переводится напрямую в шкалу ФИПИ. Без ответа: '+unanswered+'.</p>'+mockItems.map((q,i)=>{const ok=isCorrect(q,mockAnswers[i]),given=!hasAnswer(mockAnswers[i])?'не выбран':(q.type==='text'?mockAnswers[i]:q.a[Number(mockAnswers[i])]);return '<div class="mock-review"><strong class="'+(ok?'mock-correct':'mock-wrong')+'">'+(i+1)+'. '+(ok?'Верно':'Неверно')+'</strong><p>Твой ответ: '+esc(given)+'</p><p>Правильный ответ: '+esc(correctAnswer(q))+'</p><p class="muted-note">'+esc(q.e)+'</p></div>';}).join('')+'<button type="button" class="btn" id="mock-again">Пройти ещё раз</button>';
    $('#mock-again').addEventListener('click',()=>startMock(false));clock.textContent='00:00';
  }
  function renderMockHistory(){
    const target=$('#mock-history');
    if(!target)return;
    const history=read('mock_history',[]);
    const rows=Array.isArray(history)?history.slice(0,30):[];
    target.innerHTML=rows.length
      ? '<h3>История попыток</h3><ol class="mock-history-list">'+rows.map(item=>{
          const name=(item.exam==='ОГЭ'?(OGE_CURRICULUM?.[item.subject]?.name):(topicSubjects[item.subject]?.name))||item.subject||'Предмет';
          const date=Number.isNaN(Date.parse(item.completedAt||''))?'':new Date(item.completedAt).toLocaleString('ru-RU');
          return '<li><strong>'+esc(item.exam||'Экзамен')+' · '+esc(name)+'</strong><span>'+Number(item.correct||0)+' из '+Number(item.total||0)+' · '+Number(item.percent||0)+'%'+(date?' · '+esc(date):'')+'</span></li>';
        }).join('')+'</ol>'
      : '<p class="empty-note">Здесь будут сохраняться результаты последних 30 попыток.</p>';
  }
  function renderMockMistakes(){
    const target=$('#mock-mistakes');
    if(!target)return;
    const exam=$('#mock-exam-type').value,subject=$('#mock-subject').value;
    const saved=read('mock_mistakes',[]);
    const rows=(Array.isArray(saved)?saved:[]).filter(item=>item.exam===exam&&item.subject===subject);
    target.innerHTML=rows.length
      ? '<h3>Ошибки для повторения · '+rows.length+'</h3><ul class="mock-mistake-list">'+rows.slice(0,12).map(item=>'<li><span>'+esc(item.q)+'</span><small>Ошибок: '+Number(item.count||1)+'</small></li>').join('')+'</ul><button type="button" class="link-btn" id="mock-review-mistakes">Повторить до 10 ошибок по этому предмету</button>'
      : '<p class="empty-note">Ошибок по выбранному предмету пока нет. Неправильные ответы из пробников появятся здесь.</p>';
    const button=$('#mock-review-mistakes',target);
    if(button)button.addEventListener('click',()=>startMock(true));
  }
  $('#mock-start').addEventListener('click',()=>startMock(false));
  $('#mock-subject').addEventListener('change',()=>{clearInterval(mockTicker);mockItems=[];mockAnswers={};mockFinished=false;mockReviewMode=false;clock.textContent=clockText(Number($('#mock-duration').value)*60);mockArea.innerHTML='<p class="empty-note">Выбери предмет и начни тренировку.</p>';renderMockMistakes();});

  // Refresh in-memory UI when a session is restored, signed out, or switched.
  window.addEventListener('study-guide-auth-state', () => {
    selectedIds.clear();
    const savedCompare=read('compare',[]);
    if(Array.isArray(savedCompare)) savedCompare.forEach(id=>selectedIds.add(id));
    renderComparison();
    if(selectedIds.size&&typeof CATALOG_NATIONAL==='undefined'){
      void loadNationalCatalog().then(loaded=>{if(loaded){refreshMatchCities();renderComparison();}});
    }
    const latestScores=(()=>{try{return JSON.parse(localStorage.getItem('nav_scores')||'{}');}catch{return {};}})();
    scoreBox.querySelectorAll('[data-score]').forEach(input=>{input.value=latestScores[input.dataset.score]??'';});
    renderPlan();
    restoreCareerResult();
    $('#match-results').innerHTML='<p class="empty-note">Заполни условия и нажми «Подобрать заведения».</p>';
    clearInterval(mockTicker);mockItems=[];mockAnswers={};mockFinished=false;mockReviewMode=false;
    mockExamSelect.disabled=false;$('#mock-subject').disabled=false;$('#mock-duration').disabled=false;$('#mock-start').disabled=false;
    clock.textContent=clockText(Number($('#mock-duration').value)*60);
    mockArea.innerHTML='<p class="empty-note">Выбери предмет и начни тренировку.</p>';
    renderMockHistory();
    renderMockMistakes();
  });
})();