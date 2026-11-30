import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import UnitOpening, { canOpenExternalAI, canShowCarryOver, maxOpeningStage } from '../src/book/qft/UnitOpening.jsx';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

function bookWithSecondUnit() {
  const book = makeBook();
  const second = { ...book.units[0], id: '01-02', title: '지역 변화의 역동성', concepts: ['scale'] };
  book.units.push(second);
  return book;
}

function renderOpening({ unitIndex = 0, storage = memoryStorage(), book = makeBook() } = {}) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
  const utils = render(<BookProvider book={book} storage={storage}><UnitOpening unit={book.units[unitIndex]} /></BookProvider>);
  return { ...utils, storage };
}

const saved = (storage, unitId = '01-01') => JSON.parse(storage.data[STORAGE_KEY_V4]).units[unitId];

afterEach(() => vi.unstubAllGlobals());

describe('UnitOpening', () => {
  it('shows no example questions before the first question', () => {
    const { container } = renderOpening();
    expect(container.textContent).not.toMatch(/[?？]/);
    expect(screen.getByRole('heading', { level: 1, name: '세계화와 세계시민' })).toBeTruthy();
  });

  it('records questions as they are produced, edited and removed', () => {
    const { storage } = renderOpening();
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '왜 무역이 늘었을까' } });
    expect(saved(storage).recordId).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '질문 추가' }));
    fireEvent.change(screen.getByLabelText('질문 2'), { target: { value: '누가 이익을 볼까' } });
    expect(saved(storage).questions.map((q) => q.text)).toEqual(['왜 무역이 늘었을까', '누가 이익을 볼까']);
    fireEvent.click(screen.getByRole('button', { name: '질문 2 지우기' }));
    expect(saved(storage).questions.map((q) => q.text)).toEqual(['왜 무역이 늘었을까']);
    expect(saved(storage).stageTimes.rules).toBeTruthy();
  });

  it('keeps focus in the first question field after the first keystroke', () => {
    renderOpening();
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    const input = screen.getByLabelText('질문 1');
    input.focus();
    fireEvent.change(input, { target: { value: '왜' } });
    expect(document.activeElement).toBe(screen.getByLabelText('질문 1'));
    expect(screen.getByLabelText('질문 1')).toBe(input);
  });

  it('pins each original question when production is first completed', () => {
    const { storage } = renderOpening();
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '처음 질문 문장' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    expect(saved(storage).questions[0]).toMatchObject({ text: '처음 질문 문장', initialText: '처음 질문 문장', origin: 'student', revisions: [] });
  });

  it('lets students self-report a question source without inferring it from link use', () => {
    const { storage } = renderOpening();
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '외부 AI에서 떠올린 질문' } });
    fireEvent.change(screen.getByLabelText('질문 출처: 1'), { target: { value: 'external-ai' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    expect(saved(storage).questions[0]).toMatchObject({ origin: 'external-ai', initialText: '외부 AI에서 떠올린 질문' });
  });

  it('records first wording and student-reported origin for every unit', () => {
    const { storage } = renderOpening({ book: bookWithSecondUnit(), unitIndex: 1 });
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '기존 단원의 질문' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    const question = saved(storage, '01-02').questions[0];
    expect(question).toMatchObject({ text: '기존 단원의 질문', initialText: '기존 단원의 질문', origin: 'student', revisions: [] });
  });

  it('requires classifying and changing a question before prioritizing', () => {
    const record = { ...emptyUnitRecord('01-01'), questions: [{ id: 'q1', text: '무역 비중은 얼마일까', classification: '', convertedType: '', convertedText: '', selectedVersion: 'original', selected: false, conceptTags: [] }], stageTimes: { rules: 't', produce: 't' } };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    renderOpening({ storage });
    const next = screen.getByRole('button', { name: '다음 단계' });
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('닫힌 질문'));
    fireEvent.change(screen.getByLabelText('열린 질문으로 바꾸기'), { target: { value: '무역 비중이 나라마다 다른 까닭은 무엇일까' } });
    expect(saved(storage).questions[0]).toMatchObject({ classification: '닫힌', convertedType: '열린' });
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(false);
  });

  it('allows one to three priority questions with a reason', () => {
    const q = (id) => ({ id, text: `질문 ${id}`, classification: '열린', convertedType: '닫힌', convertedText: `바꾼 ${id}`, selectedVersion: 'original', selected: false, conceptTags: [] });
    const record = { ...emptyUnitRecord('01-01'), questions: ['a', 'b', 'c', 'd'].map(q), stageTimes: { rules: 't', produce: 't', improve: 't' } };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    renderOpening({ storage });
    const boxes = screen.getAllByRole('checkbox');
    boxes.forEach((box) => fireEvent.click(box));
    expect(saved(storage).questions.filter((item) => item.selected)).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('이 질문들을 고른 까닭'), { target: { value: '자료로 답할 수 있어서' } });
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(false);
  });

  it('needs a concept tag per priority question and a plan line', () => {
    const record = { ...emptyUnitRecord('01-01'), questions: [{ id: 'q1', text: '질문', classification: '열린', convertedType: '닫힌', convertedText: '바꾼', selectedVersion: 'original', selected: true, conceptTags: [] }], priorityReason: '까닭 적음', stageTimes: { rules: 't', produce: 't', improve: 't', prioritize: 't' } };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    renderOpening({ storage });
    expect(screen.queryByRole('link', { name: /절 1/ })).toBeNull();
    fireEvent.click(screen.getByLabelText('상호의존'));
    fireEvent.change(screen.getByLabelText('어떤 자료와 절에서 찾아볼지'), { target: { value: '무역 통계를 본다' } });
    expect(saved(storage).questions[0].conceptTags).toEqual(['interdependence']);
    expect(screen.getByRole('link', { name: /절 1/ }).getAttribute('href')).toBe('#/u/01-01/l/1');
  });

  it('reveals carried-over questions after production but waits for the external AI conditions', () => {
    const previous = { ...emptyUnitRecord('01-01'), questions: [{ id: 'p1', text: '지난 질문', classification: '', convertedType: '', convertedText: '', selectedVersion: 'original', selected: true, conceptTags: [] }] };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': previous } }) });
    renderOpening({ storage, book: bookWithSecondUnit(), unitIndex: 1 });
    expect(screen.queryByText('지난 질문')).toBeNull();
    expect(screen.queryByRole('link', { name: /외부 AI/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '선생님 안내에 따라 시작' }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '새 질문' } });
    expect(screen.queryByText('지난 질문')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    expect(screen.getByText('지난 질문')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /외부 AI/ })).toBeNull();
  });

  it('gates external AI for every unit on completed prioritization, a current selection, and a reason', () => {
    const record = {
      ...emptyUnitRecord('01-01'),
      questions: [{ id: 'q1', text: '무역은 왜 늘었을까', classification: '열린', convertedType: '닫힌', convertedText: '무역은 늘었을까', selectedVersion: 'original', selected: false, conceptTags: [] }],
      stageTimes: { rules: 't', produce: 't', improve: 't' },
    };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    const book = makeBook();
    book.units[0].opening.focus.step = { ...book.units[0].opening.focus.step, type: 'text' };
    renderOpening({ storage, book });
    expect(screen.queryByRole('link', { name: /외부 AI/ })).toBeNull();
    fireEvent.click(screen.getByLabelText(/무역은 왜 늘었을까/));
    fireEvent.change(screen.getByLabelText('이 질문들을 고른 까닭'), { target: { value: '자료로 답할 수 있기 때문' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    expect(screen.getByRole('link', { name: /외부 AI/ })).toBeTruthy();
    const firstSnapshot = saved(storage).prioritySnapshot;
    expect(firstSnapshot).toMatchObject({
      questions: [{ questionId: 'q1', text: '무역은 왜 늘었을까' }],
      reason: '자료로 답할 수 있기 때문', createdAt: expect.any(String),
    });

    fireEvent.click(screen.getByRole('button', { name: /4\. 이어갈 질문/ }));
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.queryByRole('link', { name: /외부 AI/ })).toBeNull();
    expect(saved(storage).prioritySnapshot).toEqual(firstSnapshot);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.change(screen.getByLabelText('이 질문들을 고른 까닭'), { target: { value: '' } });
    expect(screen.queryByRole('link', { name: /외부 AI/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('이 질문들을 고른 까닭'), { target: { value: '자료로 답할 수 있기 때문' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
    fireEvent.click(screen.getByRole('link', { name: /외부 AI/ }));
    expect(saved(storage).prioritySnapshot).toEqual(firstSnapshot);
    expect(saved(storage).externalAiOpenings[0]).toMatchObject({
      openedAt: expect.any(String),
      selection: { questions: [{ questionId: 'q1', text: '무역은 왜 늘었을까' }], reason: '자료로 답할 수 있기 때문' },
    });
  });

  it('requires the saved prioritization snapshot on a unit outside the former examples', () => {
    const question = { id: 'q1', text: '종교 분포는 왜 다를까?', selected: true, selectedVersion: 'original', conceptTags: [] };
    const record = { ...emptyUnitRecord('02-03'), questions: [question], priorityReason: '자료를 비교해 볼 수 있어서', stageTimes: { produce: 't', prioritize: 't' } };
    expect(canOpenExternalAI(record)).toBe(false);
    expect(canOpenExternalAI({
      ...record,
      prioritySnapshot: { questions: [{ questionId: 'q1', text: question.text }], reason: record.priorityReason, createdAt: '2026-11-28T09:00:00.000Z' },
    })).toBe(true);
  });

  it('requires a saved priority snapshot before showing the external AI link', () => {
    const question = { id: 'q1', text: '무역은 왜 늘었을까?', selected: true, selectedVersion: 'original', conceptTags: [] };
    const legacy = {
      ...emptyUnitRecord('01-01'), questions: [question], priorityReason: '자료로 답할 수 있어서', stageTimes: { prioritize: 't' },
    };

    expect(canOpenExternalAI(legacy)).toBe(false);
    expect(canOpenExternalAI({
      ...legacy,
      prioritySnapshot: { questions: [{ questionId: 'q1', text: question.text }], reason: '자료로 답할 수 있어서', createdAt: '2026-11-28T09:00:00.000Z' },
    })).toBe(true);
  });

  it('labels ordinary-click AI opening logs as a lower bound', () => {
    const question = { id: 'q1', text: '무역은 왜 늘었을까?', selected: true, selectedVersion: 'original', conceptTags: [] };
    const record = {
      ...emptyUnitRecord('01-01'),
      questions: [question],
      priorityReason: '자료로 답할 수 있어서',
      prioritySnapshot: { questions: [{ questionId: 'q1', text: question.text }], reason: '자료로 답할 수 있어서', createdAt: '2026-11-28T09:00:00.000Z' },
      stageTimes: { produce: 't', prioritize: 't' },
    };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    const book = makeBook();
    book.units[0].opening.focus.step = { ...book.units[0].opening.focus.step, type: 'text' };
    renderOpening({ storage, book });

    expect(screen.getByText(/가운데 클릭.*새 탭.*기록되지 않을 수/)).toBeTruthy();
    expect(screen.getByText(/실제 링크 열기의 하한/)).toBeTruthy();
  });

  it('shows an opening-side edit after a question already has revision history', () => {
    const original = {
      id: 'q1', text: '처음 질문', initialText: '처음 질문', selected: true, selectedVersion: 'original', conceptTags: ['interdependence'],
      revisions: [{ id: 'r1', before: '처음 질문', after: '수정 기록의 질문', reason: '범위를 좁혔다', source: 'student', evidenceIds: [], createdAt: '2026-11-28T08:00:00.000Z' }],
    };
    const record = {
      ...emptyUnitRecord('01-01'), questions: [original], stageTimes: { rules: 't', produce: 't', improve: 't', prioritize: 't' },
    };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    const book = makeBook();
    book.units[0].opening.focus.step = { ...book.units[0].opening.focus.step, type: 'text' };
    renderOpening({ storage, book });
    fireEvent.click(screen.getByRole('button', { name: /2\. 질문 만들기/ }));
    fireEvent.change(screen.getByLabelText('질문 1'), { target: { value: '여는 쪽에서 다시 고친 질문' } });
    fireEvent.click(screen.getByRole('button', { name: /5\. 자료 활용 계획/ }));

    expect(screen.getByText('여는 쪽에서 다시 고친 질문')).toBeTruthy();
  });
});

describe('stage rules', () => {
  it('canShowCarryOver needs finished production and a non-empty question', () => {
    const done = { stageTimes: { produce: 't' } };
    expect(canShowCarryOver(emptyUnitRecord('01-01'))).toBe(false);
    expect(canShowCarryOver({ ...emptyUnitRecord('01-01'), questions: [{ text: 'a' }] })).toBe(false);
    expect(canShowCarryOver({ ...emptyUnitRecord('01-01'), ...done, questions: [{ text: ' ' }] })).toBe(false);
    expect(canShowCarryOver({ ...emptyUnitRecord('01-01'), ...done, questions: [{ text: 'a' }] })).toBe(true);
  });

  it('maxOpeningStage follows completed stage times', () => {
    expect(maxOpeningStage(emptyUnitRecord('01-01'))).toBe(0);
    expect(maxOpeningStage({ ...emptyUnitRecord('01-01'), stageTimes: { rules: 't' } })).toBe(1);
  });

  it('badges lesson-born questions in produce and prioritize', () => {
    const born = { id: 'q9', text: '학습 중 질문', classification: '', convertedType: '', convertedText: '', selectedVersion: 'original', selected: false, conceptTags: [], fromLessonId: 'lesson-01-01-2' };
    const plain = { ...born, id: 'q8', text: '처음 질문', fromLessonId: null };
    const produce = renderOpening({ storage: memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': { ...emptyUnitRecord('01-01'), questions: [plain, born], stageTimes: { rules: 't' } } } }) }) });
    expect(screen.getAllByText('학습 중 생긴 질문')).toHaveLength(1);
    produce.unmount();
    renderOpening({ storage: memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': { ...emptyUnitRecord('01-01'), questions: [plain, born], stageTimes: { rules: 't', produce: 't', improve: 't' } } } }) }) });
    expect(screen.getAllByText('학습 중 생긴 질문')).toHaveLength(1);
  });
});

