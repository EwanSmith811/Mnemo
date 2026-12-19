import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeGeneratedQuizQuestions } from '../src/lib/generate-content';
import { gradeAnswer, normalizeAnswer } from '../src/lib/quiz-grading';

const base = {
  correct_answer: 1,
  correct_answers: [0, 2],
  correct_answer_text: 'The Frank–Starling law',
  numeric_answer: 12.5,
  answer_tolerance: 0.1,
};
const answer = { selected_answer: -1, selected_answers: [], typed_answer: '' };

test('short answers ignore case, punctuation, articles and spacing', () => {
  assert.equal(
    normalizeAnswer('  The Frank–Starling   LAW. '),
    'frank starling law',
  );
  const q = { ...base, question_type: 'short_answer' as const };
  assert.ok(gradeAnswer(q, { ...answer, typed_answer: 'frank-starling law' }));
  assert.ok(gradeAnswer(q, { ...answer, typed_answer: 'Frank Starling law' }));
  assert.ok(!gradeAnswer(q, { ...answer, typed_answer: '' }));
});

test('numeric answers accept units and separators within tolerance', () => {
  const q = { ...base, question_type: 'engineering' as const };
  assert.ok(gradeAnswer(q, { ...answer, typed_answer: '12.45 kN' }));
  assert.ok(gradeAnswer(q, { ...answer, typed_answer: '1.25e1' }));
  assert.ok(!gradeAnswer(q, { ...answer, typed_answer: '12.7' }));
  assert.ok(!gradeAnswer(q, { ...answer, typed_answer: 'twelve' }));
});

test('choice questions require the exact selection', () => {
  assert.ok(
    gradeAnswer(
      { ...base, question_type: 'mcq' },
      { ...answer, selected_answer: 1 },
    ),
  );
  const multi = { ...base, question_type: 'multiple_select' as const };
  assert.ok(gradeAnswer(multi, { ...answer, selected_answers: [2, 0] }));
  assert.ok(!gradeAnswer(multi, { ...answer, selected_answers: [0] }));
  assert.ok(!gradeAnswer(multi, { ...answer, selected_answers: [0, 1, 2] }));
});

test('saved retired quiz questions still grade, but new generation discards them', () => {
  const retired = {
    ...base,
    question: 'A previously saved question',
    question_type: 'nclex' as const,
    choices: ['A', 'B', 'C', 'D'],
    explanation: 'Existing explanation',
    answer_unit: '',
  };
  assert.ok(gradeAnswer(retired, { ...answer, selected_answer: 1 }));
  const ordinary = { ...retired, question_type: 'mcq' as const };
  const questions = sanitizeGeneratedQuizQuestions([retired, ordinary]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].question_type, 'mcq');
  assert.equal(questions[0].choices[questions[0].correct_answer], 'B');
});
