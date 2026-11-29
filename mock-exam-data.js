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
    math: [
      {type:'text',q:'Решите уравнение 3x = 21. Введите значение x.',answer:'7',accepted:['7,0'],e:'Делим обе части уравнения на 3: x = 7.'},
      {type:'text',q:'Найдите периметр квадрата со стороной 5 см. Введите число.',answer:'20',accepted:['20','20,0'],e:'Периметр квадрата равен 4a: 4 × 5 = 20 см.'},
      {type:'text',q:'Сколько градусов составляет сумма углов треугольника?',answer:'180',accepted:['180°'],e:'Сумма внутренних углов любого треугольника равна 180°.'},
      {type:'text',q:'Сколько сантиметров содержится в 2,5 метрах?',answer:'250',accepted:['250 см','250см'],e:'В одном метре 100 см: 2,5 × 100 = 250 см.'}
    ],
    rus: [
      {type:'text',q:'Запишите проверочное слово к слову «вода» (ударение на первый слог).',answer:'воды',accepted:['воды'],e:'Безударную гласную проверяем словом «во́ды».'},
      {type:'text',q:'Сколько букв в слове «ёлка»?',answer:'4',accepted:['четыре'],e:'В слове «ёлка» четыре буквы.'},
      {type:'text',q:'Запишите слово «не был» как два отдельных слова: сколько в нём пробелов?',answer:'1',accepted:['один'],e:'Частица «не» с глаголом «был» пишется раздельно.'},
      {type:'text',q:'Сколько букв в слове «подъезд»?',answer:'7',accepted:['семь'],e:'В слове «подъезд» семь букв; твёрдый знак тоже считается буквой.'}
    ],
    phys: [
      {type:'text',q:'Тело прошло 60 м за 10 с. Найдите скорость в м/с.',answer:'6',accepted:['6,0','6 м/с'],e:'v = s/t = 60/10 = 6 м/с.'},
      {type:'text',q:'Найдите силу тяжести тела массой 2 кг при g = 10 Н/кг. Введите число в ньютонах.',answer:'20',accepted:['20 н','20н'],e:'Fтяж = mg = 2 × 10 = 20 Н.'},
      {type:'text',q:'Как называется единица измерения силы в СИ?',answer:'ньютон',accepted:['н','ньютон'],e:'Единица измерения силы в СИ — ньютон (Н).'},
      {type:'text',q:'В каком состоянии вещества частицы колеблются около фиксированных положений?',answer:'твёрдом',accepted:['твердом'],e:'В твёрдом состоянии частицы колеблются около положений равновесия.'}
    ],
    inf: [
      {type:'text',q:'Сколько бит содержит один байт? Введите число.',answer:'8',accepted:['8'],e:'Один байт равен восьми битам.'},
      {type:'text',q:'Сколько килобайт содержит 1 мегабайт в двоичной системе счисления?',answer:'1024',accepted:['1 024'],e:'В двоичной системе 1 Мбайт = 1024 Кбайт.'},
      {type:'text',q:'Сколько различных значений можно закодировать двумя битами?',answer:'4',accepted:['четыре'],e:'Число комбинаций равно 2² = 4.'},
      {type:'text',q:'Какому десятичному числу соответствует двоичная запись 1010?',answer:'10',accepted:['десять'],e:'1010₂ = 8 + 2 = 10₁₀.'}
    ],
    soc: [
      {type:'text',q:'Назовите один классический фактор производства: труд, земля, капитал или ...',answer:'предпринимательство',accepted:['предпринимательские способности','предпринимательская способность'],e:'Классические факторы производства включают труд, землю, капитал и предпринимательские способности.'},
      {type:'text',q:'Как называется малая социальная группа, основанная на браке и родстве?',answer:'семья',accepted:['семья'],e:'Семья — малая социальная группа, основанная на браке, родстве или усыновлении.'},
      {type:'text',q:'Как называется добровольное объединение людей для совместной деятельности и защиты общих интересов?',answer:'общественная организация',accepted:['общественная организация','общественное объединение'],e:'Общественные организации объединяют людей для реализации общих интересов.'},
      {type:'text',q:'Как называется деятельность человека, направленная на создание полезного результата?',answer:'труд',accepted:['труд'],e:'Труд — целесообразная деятельность по созданию материальных и духовных благ.'}
    ],
    hist: [
      {type:'text',q:'В каком году произошло Крещение Руси?',answer:'988',accepted:['988'],e:'Традиционная дата Крещения Руси — 988 год.'},
      {type:'text',q:'В каком году произошло Ледовое побоище?',answer:'1242',accepted:['1242'],e:'Ледовое побоище произошло 5 апреля 1242 года.'},
      {type:'text',q:'Как назывался первый русский печатный датированный труд Ивана Фёдорова?',answer:'апостол',accepted:['апостол','книга апостол'],e:'«Апостол» был издан Иваном Фёдоровым в Москве в 1564 году.'},
      {type:'text',q:'В каком году началась Первая мировая война?',answer:'1914',accepted:['1914'],e:'Первая мировая война началась в 1914 году.'}
    ],
    eng: [
      {type:'text',q:'Complete: Yesterday we ___ (watch) a film.',answer:'watched',accepted:['watched'],e:'Yesterday указывает на Past Simple; правильная форма watch — watched.'},
      {type:'text',q:'Translate into English: «книга».',answer:'book',accepted:['a book'],e:'«Книга» по-английски — book.'},
      {type:'text',q:'Complete: My brother ___ (play) football every weekend.',answer:'plays',accepted:['plays'],e:'В Present Simple с he/she/it к глаголу добавляется -s.'},
      {type:'text',q:'What is the plural form of “child”?',answer:'children',accepted:['children'],e:'Неправильная форма множественного числа от child — children.'}
    ],
    bio: [
      {type:'text',q:'Как называется органелла, на которой происходит синтез белка?',answer:'рибосома',accepted:['рибосомы'],e:'Синтез белка происходит на рибосомах.'},
      {type:'text',q:'Как называется процесс образования органических веществ на свету из углекислого газа и воды?',answer:'фотосинтез',accepted:['фотосинтез'],e:'Фотосинтез — образование органических веществ с использованием энергии света.'},
      {type:'text',q:'Сколько камер имеет сердце человека?',answer:'4',accepted:['четыре'],e:'Сердце человека состоит из двух предсердий и двух желудочков.'},
      {type:'text',q:'Как называется органоид клетки, в котором находится основная часть наследственной информации?',answer:'ядро',accepted:['ядро'],e:'В ядре эукариотической клетки хранится основная часть ДНК.'}
    ],
    chem: [
      {type:'text',q:'Запишите формулу поваренной соли.',answer:'NaCl',accepted:['nacl'],e:'Поваренная соль — хлорид натрия, формула NaCl.'},
      {type:'text',q:'Укажите химический символ кислорода.',answer:'O',accepted:['o'],e:'Химический символ кислорода — O.'},
      {type:'text',q:'Как называется частица вещества, состоящая из атомов, связанных химическими связями?',answer:'молекула',accepted:['молекула'],e:'Молекула — частица вещества, состоящая из связанных атомов.'},
      {type:'text',q:'Как называется газ, необходимый для горения?',answer:'кислород',accepted:['кислород','o2','o₂'],e:'Для большинства процессов горения необходим кислород.'}
    ]
  };
  for (const [subject, questions] of Object.entries(shortAnswerQuestions)) {
    if (!bank[subject]) bank[subject] = [];
    bank[subject].push(...questions);
  }
  if (typeof window !== 'undefined') window.OGE_MOCK_BANK = bank;
})();
