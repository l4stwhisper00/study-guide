/* Build a separate OGE practice bank from the site's OGE-specific curriculum. */
(() => {
  'use strict';
  const curriculum = typeof OGE_CURRICULUM !== 'undefined' ? OGE_CURRICULUM : {};
  const bank = {};
  for (const [subject, data] of Object.entries(curriculum)) {
    const questions = (Array.isArray(data.topics) ? data.topics : [])
      .filter(topic => typeof topic.q === 'string' && (
        (Array.isArray(topic.options) && topic.options.length >= 2 && Number.isInteger(topic.answer) &&
          topic.answer >= 0 && topic.answer < topic.options.length) ||
        (topic.type === 'text' && typeof topic.answerText === 'string' && topic.answerText.trim())
      ))
      .map(topic => topic.type === 'text'
        ? { type:'text', q:topic.q, answer:topic.answerText, accepted:Array.isArray(topic.accepted)?topic.accepted.slice():[], e:typeof topic.explanation==='string'?topic.explanation:'' }
        : { q:topic.q, a:topic.options.slice(), c:topic.answer, e:typeof topic.explanation==='string'?topic.explanation:'' }
      );
    if (questions.length) bank[subject] = questions;
  }

  const shortAnswerQuestions = {
    math: [{type:'text',q:'Решите уравнение 3x = 21. Введите значение x.',answer:'7',accepted:['7,0'],e:'Делим обе части уравнения на 3: x = 7.'}],
    rus: [{type:'text',q:'Запишите проверочное слово к слову «вода» (ударение на первый слог).',answer:'воды',accepted:['воды'],e:'Безударную гласную проверяем словом «во́ды».'}],
    phys: [{type:'text',q:'Тело прошло 60 м за 10 с. Найдите скорость в м/с.',answer:'6',accepted:['6,0'],e:'v = s/t = 60/10 = 6 м/с.'}],
    inf: [{type:'text',q:'Сколько бит содержит один байт? Введите число.',answer:'8',accepted:['8'],e:'Один байт равен восьми битам.'}],
    soc: [{type:'text',q:'Назовите один классический фактор производства: труд, земля, капитал или ...',answer:'предпринимательство',accepted:['предпринимательские способности','предпринимательская способность'],e:'Классические факторы производства включают труд, землю, капитал и предпринимательские способности.'}],
    hist: [{type:'text',q:'В каком году произошло Крещение Руси?',answer:'988',accepted:['988'],e:'Традиционная дата Крещения Руси — 988 год.'}],
    eng: [{type:'text',q:'Complete: Yesterday we ___ (watch) a film.',answer:'watched',accepted:['watched'],e:'Yesterday указывает на Past Simple; правильная форма watch — watched.'}],
    bio: [{type:'text',q:'Как называется органелла, на которой происходит синтез белка?',answer:'рибосома',accepted:['рибосомы'],e:'Синтез белка происходит на рибосомах.'}],
    chem: [{type:'text',q:'Запишите формулу поваренной соли.',answer:'NaCl',accepted:['nacl'],e:'Поваренная соль — хлорид натрия, формула NaCl.'}]
  };
  for (const [subject, questions] of Object.entries(shortAnswerQuestions)) {
    if (!bank[subject]) bank[subject] = [];
    bank[subject].push(...questions);
  }
  if (typeof window !== 'undefined') window.OGE_MOCK_BANK = bank;
})();
