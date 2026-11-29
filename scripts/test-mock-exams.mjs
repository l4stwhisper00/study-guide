import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const admissions = readFileSync('admissions-tools.js', 'utf8');
const mockData = readFileSync('mock-exam-data.js', 'utf8');
const curriculum = readFileSync('oge-curriculum.js', 'utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const context = { window: {} };
vm.runInNewContext(curriculum, context, { timeout: 5000 });
vm.runInNewContext(mockData, context, { timeout: 5000 });
const ogeBank = context.window.OGE_MOCK_BANK;

const bankStart = admissions.indexOf('  const bank={');
const bankEnd = admissions.indexOf('  const shuffle = items =>', bankStart);
assert(bankStart >= 0 && bankEnd > bankStart, 'Could not locate the EGE question bank');
vm.runInNewContext(admissions.slice(bankStart, bankEnd) + '\nglobalThis.__egeBank = bank;', context, { timeout: 5000 });
const egeBank = context.__egeBank;

const expectedSubjects = ['rus', 'math', 'phys', 'inf', 'soc', 'hist', 'eng', 'chem', 'bio'];
function validateBank(bank, label) {
  assert(bank && typeof bank === 'object', label + ' bank must exist');
  for (const subject of expectedSubjects) {
    const questions = bank[subject];
    assert(Array.isArray(questions) && questions.length > 0, label + ' is missing ' + subject);
    const shortAnswers = questions.filter(question => question.type === 'text');
    assert(shortAnswers.length >= 3, label + ' must include at least three short-answer tasks for ' + subject);
    for (const question of questions) {
      assert(typeof question.q === 'string' && question.q.trim(), label + '/' + subject + ' has an empty question');
      if (question.type === 'text') {
        assert(typeof question.answer === 'string' && question.answer.trim(), label + '/' + subject + ' has no expected short answer');
        assert(Array.isArray(question.accepted) && question.accepted.length > 0, label + '/' + subject + ' has no accepted answer variants');
      } else {
        assert(Array.isArray(question.a) && question.a.length >= 2, label + '/' + subject + ' has invalid options');
        assert(Number.isInteger(question.c) && question.c >= 0 && question.c < question.a.length, label + '/' + subject + ' has an invalid correct option');
      }
    }
  }
  return expectedSubjects.reduce((sum, subject) => sum + bank[subject].length, 0);
}

const ogeCount = validateBank(ogeBank, 'OGE');
const egeCount = validateBank(egeBank, 'EGE');
const helperStart = admissions.indexOf('    const normalizeAnswer=');
const helperEnd = admissions.indexOf('    const correct=mockItems.reduce', helperStart);
assert(helperStart >= 0 && helperEnd > helperStart, 'Could not locate mock answer-checking helpers');
vm.runInNewContext(admissions.slice(helperStart, helperEnd) +
  '\nglobalThis.__mockAnswerHelpers = { isCorrect, correctAnswer, hasAnswer };', context, { timeout: 5000 });
const helpers = context.__mockAnswerHelpers;
assert(helpers.isCorrect({type:'text',answer:'H2O',accepted:['H₂O']}, 'h2o'), 'Typed answers must be case-insensitive');
assert(helpers.isCorrect({type:'text',answer:'6',accepted:['6,0']}, '6,0'), 'Typed answers must accept configured decimal-comma variants');
assert(helpers.isCorrect({type:'text',answer:'слово',accepted:['слово']}, '  СЛО ВО  '), 'Typed answers must ignore surrounding and internal whitespace');
assert(!helpers.isCorrect({type:'text',answer:'слово',accepted:['слово']}, 'словА'), 'Typed answers must reject a different spelling');
assert(helpers.isCorrect({a:['нет','да'],c:1}, 1), 'Multiple-choice answers must still be checked by option index');
assert(helpers.correctAnswer({type:'text',answer:'H2O'}) === 'H2O', 'Typed-answer review must show the expected value');
assert(helpers.correctAnswer({a:['нет','да'],c:1}) === 'да', 'Multiple-choice review must show the selected option text');
assert(!helpers.hasAnswer('   '), 'Whitespace-only input must count as unanswered');

assert(admissions.includes("replace(/\\s+/g,'')"), 'Typed answers must normalize whitespace');
assert(admissions.includes('data-mock-answer'), 'Mock exam UI must render typed-answer inputs');
assert(admissions.includes("question.type==='text'"), 'Mock exam engine must score typed answers');
assert(admissions.includes('answer:question.answer'), 'Mistake review must preserve typed-answer keys');

console.log('Mock exam banks passed:', JSON.stringify({
  ogeSubjects: expectedSubjects.length,
  ogeQuestions: ogeCount,
  ogeShortAnswerQuestions: expectedSubjects.reduce((sum, subject) => sum + ogeBank[subject].filter(q => q.type === 'text').length, 0),
  egeSubjects: expectedSubjects.length,
  egeQuestions: egeCount,
  egeShortAnswerQuestions: expectedSubjects.reduce((sum, subject) => sum + egeBank[subject].filter(q => q.type === 'text').length, 0)
}));
