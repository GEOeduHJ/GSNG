import { describe, expect, it } from 'vitest';
import { emptyUnitRecord } from '../src/storage/unitRecords.js';
import { newQuestion, questionText } from '../src/book/qft/questions.js';
import {
  ANSWERABLE, CHANGE_OPTIONS, MAP_MATCH, buildPrompt, canAdvance, canCopy, emptyRefineState,
  finishRefine, isVerbatim, resetAfterStart, splitCandidates, startNextRound,
} from '../src/book/refine/refineModel.js';

const config = {
  title: '지도로 내 질문 구체화하기',
  countries: { min: 2, max: 3 },
  prompt: {
    role: '너는 지리 질문을 돕는 조력자다.',
    dataLine: '세계은행 국가별 무역 비중, 2023년',
    blanks: [
      { id: 'noticed', label: '내가 주목한 차이', example: '(예시) 무역 비중이 높은 나라가 한 지역에 모여 있다' },
      { id: 'guess', label: '내 예상', lead: '이런 차이가 나타나는 까닭은', tail: '때문일 것 같다.', example: '(예시) 경제 규모와 수출 산업' },
    ],
    request: '더 구체적인 질문 3개로 바꿔 줘.',
    conditions: '한국어로, 확인되지 않은 수치는 확인 필요라고 적어 줘.',
  },
};

const startedState = () => ({
  ...emptyRefineState(),
  countries: [{ iso: 'KOR', name: '대한민국', value: 82.258 }, { iso: 'USA', name: '미국', value: 24.9 }],
  startQuestionId: 'q-start', startText: '왜 나라별 무역 비중이 다를까?', startOrigin: 'student',
  noticed: '대한민국과 미국의 무역 비중이 서로 다르게 나타난다',
  blanks: { noticed: '대한민국과 미국의 무역 비중이 서로 다르게 나타난다', guess: '산업 구조와 경제 규모가 다르기 때문' },
  scale: '세계', aiMode: 'ai', aiAnswer: '1. 어떤 산업이 무역 비중에 영향을 줄까?\n필요한 자료: 산업별 수출 통계\n2. 인구 규모가 비슷한 나라끼리도 차이가 날까?',
});

const readyCandidates = () => [
  { id: 'c1', text: '산업 구조가 무역 비중에 어떤 차이를 만들까?', answerable: 'yes', stepIds: ['d1', 'd2'], mapMatch: 'match', reason: '지도에서 나라별 무역 비중의 차이를 확인했다' },
  { id: 'c2', text: '시기별 무역 비중은 어떻게 달라졌을까?', answerable: 'partial', stepIds: ['d2'], mapMatch: 'none', reason: '시계열 자료를 함께 살펴보면 변화 방향을 확인할 수 있다' },
];

const completedState = () => ({
  ...startedState(),
  candidates: readyCandidates(),
  final: { text: '산업 구조에 따라 대한민국과 미국의 무역 비중은 어떻게 달라질까?', changes: [CHANGE_OPTIONS[0]], other: '' },
});

describe('refine model constants', () => {
  it('exports the answerability, map match, and change options used by the activity', () => {
    expect(ANSWERABLE.map(({ value }) => value)).toEqual(['yes', 'partial', 'other']);
    expect(MAP_MATCH.map(({ value }) => value)).toEqual(['match', 'differ', 'none']);
    expect(CHANGE_OPTIONS).toContain('필요한 자료가 드러났다');
  });
});

describe('canAdvance', () => {
  it('requires ten non-space characters, a first question, and enough countries on tab 1', () => {
    const state = startedState();
    expect(canAdvance({ ...state, noticed: '123456789' }, 1, config)).toBe(false);
    expect(canAdvance({ ...state, noticed: '1234567890' }, 1, config)).toBe(true);
    expect(canAdvance({ ...state, startText: '' }, 1, config)).toBe(false);
    expect(canAdvance({ ...state, countries: [state.countries[0]] }, 1, config)).toBe(false);
  });

  it('requires filled non-example blanks and a scale before copying or advancing on tab 2', () => {
    const state = startedState();
    expect(canAdvance({ ...state, blanks: { ...state.blanks, guess: '123456789' } }, 2, config)).toBe(false);
    expect(canAdvance({ ...state, blanks: { ...state.blanks, guess: '1234567890' } }, 2, config)).toBe(true);
    expect(canCopy({ ...state, blanks: { ...state.blanks, noticed: '무역 비중이 높은 나라가 한 지역에 모여 있다' } }, config)).toBe(false);
    expect(canCopy({ ...state, scale: '' }, config)).toBe(false);
    expect(canCopy(state, config)).toBe(true);
  });

  it('supports both the external AI answer and the AI-free candidate path', () => {
    const state = startedState();
    expect(canAdvance({ ...state, aiAnswer: '짧은 답' }, 2, config)).toBe(false);
    expect(canAdvance({ ...state, aiMode: 'none', candidates: [{ text: '첫 질문' }] }, 2, config)).toBe(false);
    expect(canAdvance({ ...state, aiMode: 'none', candidates: [{ text: '첫 질문' }, { text: '둘째 질문' }] }, 2, config)).toBe(true);
  });

  it('requires two checked candidates with ten-character reasons on tab 3', () => {
    const state = { ...startedState(), candidates: readyCandidates() };
    expect(canAdvance({ ...state, candidates: [{ ...state.candidates[0], reason: '123456789' }, state.candidates[1]] }, 3, config)).toBe(false);
    expect(canAdvance(state, 3, config)).toBe(true);
    expect(canAdvance({ ...state, candidates: [{ ...state.candidates[0], text: '' }, state.candidates[1]] }, 3, config)).toBe(false);
  });
});

describe('buildPrompt', () => {
  it('orders the prompt, formats map values, marks student parts, and omits record identity', () => {
    const state = { ...startedState(), displayName: '홍길동', recordId: 'opaque-id' };
    const prompt = buildPrompt(config, state);

    expect(prompt.text).toContain('대한민국 82.3%, 미국 24.9%');
    expect(prompt.parts.find((part) => part.text.startsWith('[내가 주목한 차이]')).kind).toBe('student');
    expect(prompt.parts.find((part) => part.text.startsWith('[내 예상]')).kind).toBe('student');
    expect(prompt.text).not.toContain('홍길동');
    expect(prompt.text).not.toContain('opaque-id');
    expect(prompt.parts.map((part) => part.text.split(']')[0] + ']')).toEqual([
      '[역할]', '[내 질문]', '[자료]', '[지도에서 고른 나라와 값]', '[내가 주목한 차이]', '[내 예상]', '[살펴볼 공간 규모]', '[요청]', '[조건]',
    ]);
  });
});

describe('splitCandidates and isVerbatim', () => {
  it('splits numbered questions, attaches needed-material lines, and caps at three', () => {
    expect(splitCandidates('1. 첫 질문\n필요한 자료: 통계\n2) 둘째 질문\n- 셋째 질문\n• 넷째 질문')).toEqual([
      '첫 질문\n필요한 자료: 통계', '둘째 질문', '셋째 질문',
    ]);
  });

  it.each([
    { name: 'bold numbered lines', start: (number, question) => `**${number}. ${question}**` },
    { name: 'markdown headings', start: (number, question) => `### ${number}. ${question}` },
    { name: 'emoji numbered lines', start: (number, question) => `${number}️⃣ ${question}` },
    { name: 'question-number labels', start: (number, question) => `질문 ${number}: ${question}` },
    { name: 'asterisk bullets', start: (number, question) => `* ${question}` },
    { name: 'bold dash bullets', start: (number, question) => `- **${question}**` },
  ])('splits $name and keeps formatted material notes with each question', ({ start }) => {
    const answer = [
      '좋아요! 다음과 같이 바꿔 볼 수 있어요.',
      start(1, '첫째 질문은 무엇일까?'),
      '**필요한 자료:** 자료 1',
      start(2, '둘째 질문은 무엇일까?'),
      '- 필요한 자료: 자료 2',
      start(3, '셋째 질문은 무엇일까?'),
      '(필요한 자료: 자료 3)',
      '세 질문을 자료와 함께 살펴보세요.',
    ].join('\n');

    expect(splitCandidates(answer)).toEqual([
      '첫째 질문은 무엇일까?\n필요한 자료: 자료 1',
      '둘째 질문은 무엇일까?\n필요한 자료: 자료 2',
      '셋째 질문은 무엇일까?\n필요한 자료: 자료 3',
    ]);
  });

  it('keeps an unnumbered answer as one editable candidate', () => {
    expect(splitCandidates('나라별 무역 차이는 왜 생길까?\n다른 산업 구조와 관련이 있을까?')).toEqual([
      '나라별 무역 차이는 왜 생길까?\n다른 산업 구조와 관련이 있을까?',
    ]);
  });

  it('ignores spaces and punctuation when comparing question wording', () => {
    expect(isVerbatim('대한민국은 왜 다를까?', ['대한민국은왜다를까.'])).toBe(true);
    expect(isVerbatim('대한민국은 왜 다를까?', ['미국은 왜 다를까?'])).toBe(false);
  });
});

describe('refine state transitions', () => {
  it('resets steps 2–4 while retaining tab 1 inputs', () => {
    const reset = resetAfterStart(completedState());
    expect(reset).toMatchObject({ tab: 1, countries: startedState().countries, startQuestionId: 'q-start', startText: '왜 나라별 무역 비중이 다를까?', noticed: startedState().noticed });
    expect(reset).toMatchObject({ scale: '', aiAnswer: '', candidates: [], final: { text: '', changes: [], other: '' }, completedAt: null });
  });

  it('keeps the final and next-question identities when resetting a later round', () => {
    const reset = resetAfterStart({
      ...completedState(),
      finalQuestionId: 'q-final',
      nextQuestionId: 'q-next',
    });
    expect(reset.finalQuestionId).toBe('q-final');
    expect(reset.nextQuestionId).toBe('q-next');
  });

  it('saves a new refined question and its checked evidence without changing the starting question', () => {
    const original = newQuestion('처음 질문', { fromLessonId: 'lesson-01-01-1', origin: 'student' });
    original.id = 'q-start';
    const record = { ...emptyUnitRecord('01-01'), questions: [original] };
    const state = completedState();
    const result = finishRefine(record, { id: 'lesson-01-01-1' }, state, new Date('2026-11-30T00:00:00.000Z'));

    expect(result.record.questions).toHaveLength(2);
    expect(result.record.questions[1]).toMatchObject({ origin: 'external-ai', refinedFrom: { questionId: 'q-start', text: state.startText, origin: 'student' }, refineChanges: [CHANGE_OPTIONS[0]] });
    expect(result.record.questions[0].revisions).toEqual([]);
    expect(result.record.evidence).toHaveLength(2);
    expect(result.record.evidence.every((item) => item.sourceRef.kind === 'refine' && item.questionId === result.state.finalQuestionId)).toBe(true);
    expect(result.record.evidence[0]).toMatchObject({ lessonId: 'lesson-01-01-1', stepId: 'd1', note: state.candidates[0].reason, sourceRef: { kind: 'refine', lessonId: 'lesson-01-01-1', candidateId: 'c1' } });
    expect(result.state).toMatchObject({ completedAt: '2026-11-30T00:00:00.000Z', finalQuestionId: result.record.questions[1].id });
  });

  it('revises the same question and replaces evidence on a later round', () => {
    const original = newQuestion('처음 질문', { fromLessonId: 'lesson-01-01-1', origin: 'student' });
    original.id = 'q-start';
    const record = { ...emptyUnitRecord('01-01'), questions: [original] };
    const first = finishRefine(record, { id: 'lesson-01-01-1' }, completedState(), new Date('2026-11-30T00:00:00.000Z'));
    const next = startNextRound(first.state);
    const secondState = {
      ...next,
      candidates: readyCandidates(),
      final: { text: '산업 구조와 시기별 자료를 함께 보면 무역 비중 차이를 어떻게 설명할 수 있을까?', changes: [CHANGE_OPTIONS[2]], other: '' },
    };
    const second = finishRefine(first.record, { id: 'lesson-01-01-1' }, secondState, new Date('2026-11-30T00:01:00.000Z'));

    expect(second.record.questions).toHaveLength(2);
    expect(second.record.questions[1].revisions).toHaveLength(1);
    expect(questionText(second.record.questions[1])).toBe(secondState.final.text);
    expect(second.record.evidence).toHaveLength(2);
    expect(second.record.evidence.find((item) => item.sourceRef.candidateId === 'c1').note).toBe(readyCandidates()[0].reason);
    expect(second.state.rounds).toHaveLength(1);
    expect(second.state.startQuestionId).toBe(first.state.finalQuestionId);
    expect(second.state.startOrigin).toBe('refine');
  });

  it('does not select a fourth central question and marks AI-free questions as student-written', () => {
    const selected = [1, 2, 3].map((id) => ({ ...newQuestion(`중심 질문 ${id}`), selected: true }));
    const record = { ...emptyUnitRecord('01-01'), questions: selected };
    const state = { ...completedState(), aiMode: 'none', addToPriority: true };
    const result = finishRefine(record, { id: 'lesson-01-01-1' }, state, new Date('2026-11-30T00:00:00.000Z'));

    expect(result.record.questions).toHaveLength(4);
    expect(result.record.questions[3].origin).toBe('student');
    expect(result.record.questions[3].selected).toBe(false);
  });

  it('adds a revised later-round question to the central list when it is under the limit', () => {
    const starting = newQuestion('처음 질문');
    starting.id = 'q-start';
    const finalQuestion = newQuestion('첫 회차의 최종 질문', { fromLessonId: 'lesson-01-01-1', origin: 'external-ai' });
    finalQuestion.id = 'q-final';
    const record = { ...emptyUnitRecord('01-01'), questions: [starting, finalQuestion] };
    const result = finishRefine(record, { id: 'lesson-01-01-1' }, {
      ...completedState(), finalQuestionId: 'q-final', addToPriority: true,
      final: { text: '두 번째 회차의 최종 질문', changes: [CHANGE_OPTIONS[1]], other: '' },
    }, new Date('2026-11-30T00:02:00.000Z'));

    expect(result.record.questions).toHaveLength(2);
    expect(result.record.questions.find((question) => question.id === 'q-final').selected).toBe(true);
  });

  it('does not add the same next question again when finishing another round', () => {
    const record = emptyUnitRecord('01-01');
    const state = { ...completedState(), nextQuestion: '다음 탐구 질문은 무엇일까?' };
    const first = finishRefine(record, { id: 'lesson-01-01-1' }, state, new Date('2026-11-30T00:00:00.000Z'));
    const nextRound = startNextRound(first.state);
    const second = finishRefine(first.record, { id: 'lesson-01-01-1' }, {
      ...nextRound, candidates: readyCandidates(), final: { ...nextRound.final, text: '다듬은 두 번째 질문은 어떻게 달라질까?' },
    }, new Date('2026-11-30T00:01:00.000Z'));

    expect(second.record.questions.filter((question) => question.fromLessonId === 'lesson-01-01-1' && questionText(question) === '다음 탐구 질문은 무엇일까?')).toHaveLength(1);
  });
});
