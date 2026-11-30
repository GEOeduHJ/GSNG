import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import UnitClosing from '../src/book/close/UnitClosing.jsx';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { parseResultFile } from '../src/storage/resultFile.js';
import { makeBook, memoryStorage, throwingStorage } from './fixtures/book.js';

const question = { id: 'q1', text: '무역은 왜 늘었을까', classification: '열린', convertedType: '닫힌', convertedText: '', selectedVersion: 'original', selected: true, conceptTags: ['interdependence'] };
const evidence = { id: 'e1', questionId: 'q1', lessonId: 'lesson-01-01-1', stepId: 'l1s2', note: '무역 비중이 높아졌다' };

function renderClosing(record, storage, unitId = '01-01') {
  const store = storage ?? memoryStorage(record ? { [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unitId]: record } }) } : {});
  const book = makeBook();
  const unit = { ...book.units[0], id: unitId };
  book.units = [unit];
  render(<BookProvider book={book} storage={store}><UnitClosing unit={unit} /></BookProvider>);
  return store;
}

const saved = (storage, unitId = '01-01') => JSON.parse(storage.data[STORAGE_KEY_V4]).units[unitId];

afterEach(() => vi.unstubAllGlobals());

describe('UnitClosing', () => {
  it('blocks the explanation until evidence exists', () => {
    renderClosing({ ...emptyUnitRecord('01-01'), questions: [question] });
    expect(screen.getByText(/절에서 근거를 먼저 붙여 보세요/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(true);
  });

  it('labels evidence from question refinement', () => {
    renderClosing({
      ...emptyUnitRecord('01-01'),
      questions: [question],
      evidence: [{ ...evidence, sourceRef: { kind: 'refine', lessonId: 'lesson-01-01-1', candidateId: 'candidate-1' } }],
    });
    expect(screen.getByText(/질문 구체화 점검/)).toBeTruthy();
  });

  it('builds an explanation from a question, a claim, evidence and reasoning', () => {
    const storage = renderClosing({ ...emptyUnitRecord('01-01'), questions: [question], evidence: [evidence] });
    fireEvent.click(screen.getByLabelText('무역은 왜 늘었을까'));
    fireEvent.change(screen.getByLabelText('내 주장'), { target: { value: '연결이 넓어졌기 때문이다' } });
    fireEvent.click(screen.getByLabelText('무역 비중이 높아졌다'));
    fireEvent.change(screen.getByLabelText('근거와 주장을 잇는 설명'), { target: { value: '자료에서 비중이 늘었다' } });
    expect(saved(storage).explanation).toEqual({ questionId: 'q1', claim: '연결이 넓어졌기 때문이다', reasoning: '자료에서 비중이 늘었다', evidenceIds: ['e1'] });
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(false);
  });

  it('prefills the revised question with the original', () => {
    const storage = renderClosing({ ...emptyUnitRecord('01-01'), questions: [question], evidence: [evidence], explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: ['e1'] }, stageTimes: { explain: 't' } });
    expect(screen.getByLabelText('질문 수정: 무역은 왜 늘었을까').value).toBe('무역은 왜 늘었을까');
    expect(saved(storage).revisedQuestion).toBe('무역은 왜 늘었을까');
  });

  it('uses the current question when initialText is empty', () => {
    const questionWithEmptyInitial = { ...question, initialText: '' };
    renderClosing({
      ...emptyUnitRecord('01-01'), questions: [questionWithEmptyInitial],
      explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: [] }, stageTimes: { explain: 't' },
    });
    const history = screen.getByText('질문 이력 보기').closest('details');
    fireEvent.click(screen.getByText('질문 이력 보기'));

    expect(history.textContent).toContain(`처음 질문: ${question.text}`);
  });

  it('includes an unselected explanation question in the revision editor and keeps the saved final question visible', () => {
    const unselected = { ...question, selected: false };
    const storage = renderClosing({
      ...emptyUnitRecord('01-01'),
      questions: [unselected],
      explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: [] },
      revisedQuestion: '예전 최종 질문 문장',
      stageTimes: { explain: 't' },
    });

    expect(screen.getByText('예전 최종 질문 문장')).toBeTruthy();
    expect(screen.queryByLabelText('다듬은 질문')).toBeNull();
    const after = screen.queryByLabelText('질문 수정: 무역은 왜 늘었을까');
    expect(after).toBeTruthy();
    if (!after) return;
    fireEvent.change(after, { target: { value: '근거를 반영한 설명 대상 질문' } });
    fireEvent.change(screen.getByLabelText('수정한 까닭: 무역은 왜 늘었을까'), { target: { value: '설명에 사용한 근거를 좁혀 반영했다' } });
    fireEvent.click(screen.getByRole('button', { name: '질문 수정 저장: 무역은 왜 늘었을까' }));

    expect(saved(storage).questions[0].selected).toBe(false);
    expect(saved(storage).revisedQuestion).toBe('근거를 반영한 설명 대상 질문');
  });

  it('shows the unit transfer task without research-measure wording', () => {
    const { container } = (() => {
      const store = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': { ...emptyUnitRecord('01-01'), stageTimes: { explain: 't', revise: 't' } } } }) });
      const book = makeBook();
      return render(<BookProvider book={book} storage={store}><UnitClosing unit={book.units[0]} /></BookProvider>);
    })();
    expect(screen.getByText('새 지역 사례에 적용해 설명하기')).toBeTruthy();
    expect(container.textContent).not.toMatch(/사전|사후/);
  });

  it('exports a parseable result file even when storage is blocked', () => {
    let blob;
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn((value) => { blob = value; return 'blob:x'; }), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderClosing(null, throwingStorage);
    fireEvent.click(screen.getByRole('button', { name: /결과 파일/ }));
    fireEvent.change(screen.getByLabelText('표시명(번호나 별칭)'), { target: { value: '7번' } });
    fireEvent.click(screen.getByRole('button', { name: '결과 파일 내보내기' }));
    expect(click).toHaveBeenCalled();
    return blob.text().then((text) => {
      const parsed = parseResultFile(text);
      expect(parsed.ok).toBe(true);
      expect(parsed.value.displayName).toBe('7번');
    });
  });

  it('includes and persists a record id on the first export of a legacy record from any unit', () => {
    let blob;
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn((value) => { blob = value; return 'blob:legacy-record'; }), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const legacy = { ...emptyUnitRecord('02-03'), displayName: '7번' };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '02-03': legacy } }) });
    renderClosing(legacy, storage, '02-03');

    fireEvent.click(screen.getByRole('button', { name: /결과 파일/ }));
    fireEvent.click(screen.getByRole('button', { name: '결과 파일 내보내기' }));

    return blob.text().then((text) => {
      const parsed = parseResultFile(text);
      expect(parsed.ok).toBe(true);
      expect(parsed.value.recordId).toBeTruthy();
      expect(saved(storage, '02-03').recordId).toBe(parsed.value.recordId);
    });
  });

  it('offers a question-specific revision editor for a lesson-born question', () => {
    const born = { ...question, id: 'q2', text: '인구는 왜 줄까', selected: false, fromLessonId: 'lesson-01-01-2' };
    renderClosing({ ...emptyUnitRecord('01-01'), questions: [question, born], evidence: [evidence], explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: ['e1'] }, stageTimes: { explain: 't' } });
    expect(screen.getByLabelText('질문 수정: 인구는 왜 줄까').value).toBe('인구는 왜 줄까');
  });

  it('hides the lesson-born list when there are none', () => {
    renderClosing({ ...emptyUnitRecord('01-01'), questions: [question], evidence: [evidence], explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: ['e1'] }, stageTimes: { explain: 't' } });
    expect(screen.queryByText('학습하며 생긴 질문')).toBeNull();
  });

  it('clears question revision form state after each successful save', () => {
    const comment = '자료의 범위와 시점을 밝혀 보세요.';
    const teacherFeedback = {
      schema: 'gsng-teacher-feedback', schemaVersion: 1, feedbackId: 'feedback-1', recordId: 'record-a', unitId: '01-01',
      createdAt: '2026-11-28T09:00:00.000Z', comments: [{ questionId: 'q1', text: comment }],
      sourceSnapshot: { questions: [question], explanation: { questionId: 'q1', claim: '주장', reasoning: '설명', evidenceIds: ['e1'] } },
    };
    const storage = renderClosing({
      ...emptyUnitRecord('01-01'), questions: [question], evidence: [evidence],
      explanation: { questionId: 'q1', claim: '주장', reasoning: '설명', evidenceIds: ['e1'] },
      teacherFeedbacks: [teacherFeedback], stageTimes: { explain: 't' },
    });
    const firstRevision = '무역 비중의 범위와 시점은 무엇일까?';

    fireEvent.change(screen.getByLabelText(`질문 수정: ${question.text}`), { target: { value: firstRevision } });
    fireEvent.change(screen.getByLabelText(`수정한 까닭: ${question.text}`), { target: { value: '자료 범위와 시점을 밝혀 다시 썼다' } });
    fireEvent.change(screen.getByLabelText(`수정 출처: ${question.text}`), { target: { value: 'peer' } });
    fireEvent.click(screen.getByLabelText(`수정 근거: ${evidence.note}`));
    fireEvent.click(screen.getByLabelText(`교사 피드백 연결: ${comment}`));
    fireEvent.click(screen.getByRole('button', { name: `질문 수정 저장: ${question.text}` }));

    expect(screen.getByLabelText(`수정한 까닭: ${firstRevision}`).value).toBe('');
    expect(screen.getByLabelText(`수정 출처: ${firstRevision}`).value).toBe('student');
    expect(screen.getByLabelText(`수정 근거: ${evidence.note}`).checked).toBe(false);
    expect(screen.getByLabelText(`교사 피드백 연결: ${comment}`).checked).toBe(false);

    const secondRevision = '비교할 지역을 더 분명히 정하면 무엇이 보일까?';
    fireEvent.change(screen.getByLabelText(`질문 수정: ${firstRevision}`), { target: { value: secondRevision } });
    fireEvent.change(screen.getByLabelText(`수정한 까닭: ${firstRevision}`), { target: { value: '새 기준으로 질문을 다듬었다' } });
    fireEvent.click(screen.getByRole('button', { name: `질문 수정 저장: ${firstRevision}` }));

    expect(saved(storage).questions[0].revisions[1]).toMatchObject({ source: 'student', evidenceIds: [] });
    expect(saved(storage).questions[0].revisions[1]).not.toHaveProperty('feedbackIds');
  });

  it('lets students continue when the original question is long enough', () => {
    renderClosing({
      ...emptyUnitRecord('01-01'), questions: [question],
      explanation: { questionId: 'q1', claim: '주장 문장', reasoning: '설명 문장', evidenceIds: ['e1'] },
      revisedQuestion: '짧', stageTimes: { explain: 't' },
    });

    expect(screen.queryByLabelText('다듬은 질문')).toBeNull();
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(false);
  });

  it('shows the feedback importer after export for every unit', () => {
    const { unmount } = (() => {
      const book = makeBook();
      const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': emptyUnitRecord('01-01') } }) });
      return render(<BookProvider book={book} storage={storage}><UnitClosing unit={book.units[0]} /></BookProvider>);
    })();
    expect(screen.queryByLabelText('교사 피드백 파일 고르기')).toBeNull();
    unmount();

    renderClosing({ ...emptyUnitRecord('02-03'), stageTimes: { export: 't' } }, undefined, '02-03');
    expect(screen.getByLabelText('교사 피드백 파일 고르기')).toBeTruthy();
  });

  it('hides explanation revision controls until the first explanation is complete', () => {
    const { unmount } = (() => {
      const book = makeBook();
      const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': emptyUnitRecord('01-01') } }) });
      return render(<BookProvider book={book} storage={storage}><UnitClosing unit={book.units[0]} /></BookProvider>);
    })();
    expect(screen.queryByRole('heading', { name: '설명 수정 기록' })).toBeNull();
    unmount();

    const book = makeBook();
    const record = { ...emptyUnitRecord('01-01'), questions: [question], stageTimes: { explain: 't' } };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    render(<BookProvider book={book} storage={storage}><UnitClosing unit={book.units[0]} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: /1\. 설명하기/ }));
    expect(screen.getByRole('heading', { name: '설명 수정 기록' })).toBeTruthy();
  });
});

