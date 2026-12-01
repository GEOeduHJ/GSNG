import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import LessonSpread from '../src/book/lesson/LessonSpread.jsx';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { photoStateFor } from '../src/activities/photoAnnotationData.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

function fixture() {
  const book = makeBook({ moduleLesson: true });
  book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜?', url: 'https://pz.harvard.edu/resources/the-3-whys' };
  const unit = book.units[0];
  const lesson = {
    ...unit.lessons[1],
    id: 'lesson-01-01-2',
    index: 2,
    title: '세계화의 영향',
    lessonFlow: {
      routine: { id: 'the-3-whys', steps: ['나에게 왜 중요할까?', '우리 지역에는 어떤 영향일까?', '세계에는 왜 중요할까?'], dataStatus: '기존 지도; 공급망 정보는 추가 확인 필요' },
      reading: { instruction: '본문에서 상품 흐름과 서로 다른 공간 규모를 찾아보세요.' },
      data: { instruction: '지도와 그래프에서 확인한 값과 범위를 비교하세요.', status: '기존 지도와 그래프; 전용 조작 UI는 추가 제안' },
      digital: { activity: '선택한 값을 비교해 질문–근거 카드를 작성한다.', result: '질문–근거 카드', availability: '전용 조작 화면은 추가 제안', aiPrompt: '내 관찰 [ ]에서 확인할 질문을 제안해 줘.' },
    },
  };
  unit.lessons = [lesson];
  const record = {
    ...emptyUnitRecord(unit.id),
    routineState: { [lesson.id]: { inquiry: { think: '기존 응답 보존' } } },
    questions: [{ id: 'q1', text: '무역은 누구에게 중요할까?', selected: true, selectedVersion: 'original', conceptTags: [] }],
  };
  const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unit.id]: record } }) });
  return { book, unit, lesson, storage };
}

function renderLesson() {
  const context = fixture();
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
  return context;
}

function saved(storage, unitId = '01-01') {
  return JSON.parse(storage.data[STORAGE_KEY_V4]).units[unitId];
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('four-stage lesson flow', () => {
  it.each(['lesson-02-02-3', 'lesson-02-03-2'])('does not label a new %s photo record as quarantined', (lessonId) => {
    const context = fixture();
    context.lesson.id = lessonId;
    context.lesson.lessonFlow.routine.id = lessonId === 'lesson-02-02-3' ? 'beauty-and-truth' : 'looking-ten-times-two';
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByRole('heading', { name: /사진 자세히 보기/ })).toBeTruthy();
    expect(screen.queryByText(/격리된 이전 사진 기록/)).toBeNull();
    cleanup();
  });

  it('filters malformed and stale photo annotation state before QFT evidence is exposed, and clamps stored zoom', () => {
    const context = fixture();
    context.lesson.id = 'lesson-02-03-2';
    context.lesson.lessonFlow.routine.id = 'looking-ten-times-two';
    const valid = { id: 'good', x: 25, y: 70, observation: '사진에 보이는 요소', interpretation: '자료와 대조할 설명' };
    const record = {
      lessonFlowState: { [context.lesson.id]: { 'looking-ten-times-two': { photoAnnotation: {
        photoId: 'mahabodhi-bodh-gaya', zoom: 99,
        annotations: [null, '문자', 17, { x: 10, y: 10, observation: 22, interpretation: '유형 오류' }, { ...valid, y: 101 }, valid],
      } } } },
    };
    const answer = lessonAnswerSources(record, context.lesson, context.book).find((source) => source.sourceRef.responseType === 'photo-annotation');
    expect(answer.text).toContain('사진에 보이는 요소');
    expect(answer.text).toContain('자료와 대조할 설명');
    expect(answer.sourceRef.zoom).toBe(2.5);
    expect(lessonAnswerSources({ lessonFlowState: { [context.lesson.id]: { 'looking-ten-times-two': { photoAnnotation: {
      photoId: 'sagarmatha-lobuche-gorak-shep', zoom: 2, annotations: [valid],
    } } } } }, context.lesson, context.book).some((source) => source.sourceRef.responseType === 'photo-annotation')).toBe(false);
    expect(() => lessonAnswerSources({ lessonFlowState: { [context.lesson.id]: { 'looking-ten-times-two': { photoAnnotation: null } } } }, context.lesson, context.book)).not.toThrow();
    expect(photoStateFor({}, 'mahabodhi-bodh-gaya').quarantine).toEqual([]);
    expect(photoStateFor(null, 'mahabodhi-bodh-gaya').quarantine).toEqual([{ reason: 'invalid-photo-state', raw: null }]);
  });

  it.each([
    ['lesson-02-02-3', '사가르마타 경로 사진', 'Thomas Fuhrmann', 'CC BY-SA 3.0'],
    ['lesson-02-03-2', '마하보디 사원', "Franx'", 'CC BY 2.0'],
  ])('shows the embedded %s photo with its verified attribution and supports accessible saved annotations', (lessonId, title, author, license) => {
    const context = fixture();
    context.lesson.id = lessonId;
    context.lesson.title = title;
    context.lesson.lessonFlow.routine.id = lessonId === 'lesson-02-02-3' ? 'beauty-and-truth' : 'looking-ten-times-two';
    const routineId = context.lesson.lessonFlow.routine.id;
    const storageValue = JSON.parse(context.storage.data[STORAGE_KEY_V4]);
    storageValue.units[context.unit.id].lessonFlowState = { [lessonId]: { [routineId]: {
      routineId,
      photoAnnotation: { photoId: 'wrong-photo', annotations: [{ id: 'old', x: 2, y: 3, observation: '다른 사진의 메모', interpretation: '' }] },
    } } };
    context.storage.data[STORAGE_KEY_V4] = JSON.stringify(storageValue);
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByRole('heading', { name: /사진 자세히 보기/ })).toBeTruthy();
    const image = screen.getByRole('img', { name: new RegExp(title === '사가르마타 경로 사진' ? '고산 암석' : '마하보디 사원') });
    expect(image.getAttribute('src')).toMatch(/^\/images\/annotated-sources\//);
    expect(screen.getByText(new RegExp(author))).toBeTruthy();
    expect(screen.getByText(new RegExp(license))).toBeTruthy();
    expect(screen.getByText(/다른 사진의 메모/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /주석 1 위치/ })).toBeNull();
    const zoomControl = screen.getByLabelText('사진 확대');
    fireEvent.change(zoomControl, { target: { value: '1.75' } });
    expect(screen.getByLabelText('사진 확대').value).toBe('1.75');
    fireEvent.click(screen.getByRole('button', { name: '가운데에 주석 추가' }));
    fireEvent.change(screen.getByLabelText('사진에서 직접 관찰한 내용'), { target: { value: '사진에서 확인한 요소' } });
    fireEvent.change(screen.getByLabelText('해석 또는 더 확인할 점'), { target: { value: '사진만으로 원인을 알 수 없음' } });
    fireEvent.click(screen.getByRole('button', { name: '주석 1 오른쪽으로 이동' }));
    const savedRecord = saved(context.storage);
    const photoState = savedRecord.lessonFlowState[lessonId][routineId].photoAnnotation;
    expect(photoState).toMatchObject({ photoId: lessonId === 'lesson-02-02-3' ? 'sagarmatha-lobuche-gorak-shep' : 'mahabodhi-bodh-gaya', zoom: 1.75 });
    expect(photoState.quarantine).toContainEqual(expect.objectContaining({ reason: 'different-photo', raw: expect.objectContaining({ photoId: 'wrong-photo' }) }));
    expect(photoState.annotations[0]).toMatchObject({ x: 52, y: 50, observation: '사진에서 확인한 요소', interpretation: '사진만으로 원인을 알 수 없음' });
    const photoAnswer = lessonAnswerSources(savedRecord, context.lesson, context.book).find((source) => source.sourceRef.responseType === 'photo-annotation');
    expect(photoAnswer.text).toContain('관찰: 사진에서 확인한 요소');
    expect(photoAnswer.sourceRef).toMatchObject({ responseType: 'photo-annotation', photoId: photoState.photoId, sourceUrl: expect.stringContaining('commons.wikimedia.org'), license });
    const exported = parseResultFile(JSON.stringify(buildResultFile(savedRecord, context.unit)));
    expect(exported.value.lessonFlowResponses[lessonId][routineId].photoAnnotation).toEqual(photoState);

    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    const answerPicker = screen.getByLabelText('불러올 응답');
    const photoOption = [...answerPicker.options].find((option) => option.textContent.includes('사진 주석'));
    expect(photoOption).toBeTruthy();
    fireEvent.change(answerPicker, { target: { value: photoOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.queryByLabelText('어느 자료에서')).toBeNull();
    fireEvent.click(screen.getByLabelText('무역은 누구에게 중요할까?'));
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    expect(saved(context.storage).evidence.at(-1)).not.toHaveProperty('stepId');
    expect(saved(context.storage).evidence.at(-1).sourceRef).toMatchObject({ responseType: 'photo-annotation', photoId: photoState.photoId, sourceUrl: photoAnswer.sourceRef.sourceUrl });
    cleanup();
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByLabelText('사진에서 직접 관찰한 내용').value).toBe('사진에서 확인한 요소');
    expect(screen.getByLabelText('사진 확대').value).toBe('1.75');
    fireEvent.click(screen.getByRole('button', { name: '주석 1 삭제' }));
    expect(saved(context.storage).lessonFlowState[lessonId][routineId].photoAnnotation.annotations).toEqual([]);
  });

  it.each([
    ['lesson-02-04-03', '문화 보존 캠페인 카드'],
    ['lesson-03-02-03', '식량 실천 포스터 카드'],
    ['lesson-04-02-03', '생태전환 캠페인 카드'],
    ['lesson-04-03-03', '평화 캠페인 카드'],
  ])('provides the contextual card activity for %s', (lessonId, heading) => {
    const context = fixture();
    context.lesson.id = lessonId;
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    expect(screen.getByRole('button', { name: '카드 추가' })).toBeTruthy();
    cleanup();
  });

  it('requires an explicit QFT material choice for a student card source and keeps that choice on the evidence record', () => {
    const context = fixture();
    context.lesson.id = 'lesson-02-04-02';
    const stored = JSON.parse(context.storage.data[STORAGE_KEY_V4]);
    stored.units[context.unit.id].lessonFlowState = { [context.lesson.id]: { 'the-3-whys': {
      routineId: 'the-3-whys',
      dataNotes: { m1: '자료 m1에 대한 학생 관찰' },
      cardStory: { cards: [{ id: 'card-qft', title: '관찰 카드', body: '학생이 직접 쓴 카드 내용입니다.' }] },
    } } };
    stored.units[context.unit.id].evidence = [{ id: 'existing-evidence', questionId: 'q1', lessonId: context.lesson.id, stepId: 'm2', note: '기존에 자료 m2와 연결한 기록', sourceRef: { kind: 'lesson-flow', responseType: 'data-note', dataStepId: 'm2' } }];
    context.storage.data[STORAGE_KEY_V4] = JSON.stringify(stored);
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    fireEvent.click(screen.getByLabelText('무역은 누구에게 중요할까?'));
    const sourcePicker = screen.getByLabelText('불러올 응답');
    const cardOption = [...sourcePicker.options].find((option) => option.textContent.includes('학생 작성 카드 · 관찰 카드 · 내용'));
    expect(cardOption).toBeTruthy();
    const noteOption = [...sourcePicker.options].find((option) => option.textContent.includes('자료 관찰 ·'));
    expect(noteOption).toBeTruthy();
    fireEvent.change(sourcePicker, { target: { value: noteOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.getByLabelText('어느 자료에서').value).toBe('m1');
    fireEvent.change(sourcePicker, { target: { value: cardOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const materialPicker = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(materialPicker.value).toBe('');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);
    fireEvent.change(materialPicker, { target: { value: 'm2' } });
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    const evidence = saved(context.storage).evidence.at(-1);
    expect(evidence).toMatchObject({ stepId: 'm2', sourceRef: { kind: 'lesson-flow', responseType: 'card-story', dataAssignment: 'unassigned', attribution: 'student-entered', qftMaterialStepId: 'm2' } });
    expect(saved(context.storage).evidence.find((item) => item.id === 'existing-evidence')).toEqual({ id: 'existing-evidence', questionId: 'q1', lessonId: context.lesson.id, stepId: 'm2', note: '기존에 자료 m2와 연결한 기록', sourceRef: { kind: 'lesson-flow', responseType: 'data-note', dataStepId: 'm2' } });
  });

  it('edits, reorders, removes, restores, and downloads student card stories with Korean text and unassigned sources', () => {
    const context = fixture();
    context.lesson.id = 'lesson-02-04-02';
    context.lesson.title = '세계의 축제';
    context.lesson.lessonFlow.digital = { activity: '축제의 여러 목소리를 카드뉴스로 구성합니다.', result: '축제 카드뉴스', availability: '학생 작성 카드' };
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByRole('heading', { name: '축제 카드 이야기 만들기' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('카드 1 제목'), { target: { value: '축제의 이름' } });
    fireEvent.change(screen.getByLabelText('카드 1 내용'), { target: { value: '학생이 쓴 한국어 문장' } });
    fireEvent.change(screen.getByLabelText('카드 1 근거 메모'), { target: { value: '지도에서 위치 확인' } });
    fireEvent.change(screen.getByLabelText('카드 1 출처 표기'), { target: { value: '학생이 확인한 자료명, URL' } });
    fireEvent.click(screen.getByRole('button', { name: '카드 추가' }));
    fireEvent.change(screen.getByLabelText('카드 2 제목'), { target: { value: '빠진 목소리' } });
    fireEvent.change(screen.getByLabelText('카드 2 내용'), { target: { value: '더 확인할 관점' } });
    fireEvent.click(screen.getByRole('button', { name: '카드 2 위로 이동' }));
    expect(screen.getByLabelText('카드 순서 미리보기').textContent).toContain('빠진 목소리');
    fireEvent.click(screen.getByRole('button', { name: '카드 1 아래로 이동' }));
    fireEvent.click(screen.getByRole('button', { name: '카드 2 삭제' }));
    expect(screen.queryByLabelText('카드 2 제목')).toBeNull();

    const record = saved(context.storage);
    const cards = record.lessonFlowState[context.lesson.id]['the-3-whys'].cardStory.cards;
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: '축제의 이름', body: '학생이 쓴 한국어 문장', evidence: '지도에서 위치 확인', source: '학생이 확인한 자료명, URL' });
    const source = lessonAnswerSources(record, context.lesson, context.book).find((item) => item.sourceRef.responseType === 'card-story' && item.sourceRef.fieldId === 'body');
    expect(source.text).toContain('학생이 쓴 한국어 문장');
    expect(source.sourceRef).toMatchObject({ attribution: 'student-entered', dataAssignment: 'unassigned' });
    const exported = parseResultFile(JSON.stringify(buildResultFile(record, context.unit)));
    expect(exported.value.lessonFlowResponses[context.lesson.id]['the-3-whys'].cardStory.cards).toEqual(cards);
    cleanup();
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByLabelText('카드 1 제목').value).toBe('축제의 이름');
    expect(screen.getByLabelText('카드 1 출처 표기').value).toBe('학생이 확인한 자료명, URL');
    const download = vi.fn();
    const OriginalBlob = globalThis.Blob;
    let htmlOutput = '';
    vi.stubGlobal('Blob', class extends OriginalBlob {
      constructor(parts, options) { super(parts, options); htmlOutput = parts[0]; expect(options.type).toBe('text/html;charset=utf-8'); }
    });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:cards'), revokeObjectURL: vi.fn() });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { download(this.download); });
    fireEvent.click(screen.getByRole('button', { name: '카드 HTML 다운로드' }));
    expect(download).toHaveBeenCalledWith('세계의 축제-축제카드이야기만들기.html');
    expect(htmlOutput).toContain('학생이 쓴 한국어 문장');
    expect(anchorClick).toHaveBeenCalled();
  });
  it('shows the four stages in the requested order and keeps the reading body available', () => {
    renderLesson();
    const nav = screen.getByRole('navigation', { name: '소절 학습 단계' });
    expect([...nav.querySelectorAll('button')].map((button) => button.textContent.trim())).toEqual([
      '1. 루틴과 절차 확인', '2. 본문 내용 읽기 및 학습', '3. 자료 탐구', '4. 디지털 활동 및 결과물 산출',
    ]);
    expect(screen.getByRole('heading', { name: /세 가지 왜\?/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Project Zero 원문 절차 보기' }).getAttribute('href')).toBe('https://pz.harvard.edu/resources/the-3-whys');
    expect(screen.queryByLabelText('나에게 왜 중요할까?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2. 본문 내용 읽기 및 학습' }));
    expect(screen.getByText(/본문에서 상품 흐름과 서로 다른 공간 규모를 찾아보세요/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: '소주제 가' })).toBeTruthy();
  });

  it('runs an independent short QFT after data exploration without changing unit priorities and reuses its selected question as evidence', () => {
    const { book, unit, lesson, storage } = renderLesson();
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));

    const questionText = '이 자료에서 가장 큰 변화는 무엇일까?';
    fireEvent.change(screen.getByLabelText('자료를 살펴본 뒤 혼자 만든 질문'), { target: { value: questionText } });
    fireEvent.click(screen.getByRole('button', { name: '소절 QFT 질문 추가' }));
    expect(screen.getByRole('heading', { name: '자료를 보고 질문 만들기 · 짧은 QFT' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('닫힌 질문'));
    fireEvent.change(screen.getByLabelText('열린 질문으로 바꾸기'), { target: { value: '이 변화는 누구에게 어떤 영향을 줄까?' } });
    fireEvent.click(screen.getByLabelText(`이번 소절에서 이어갈 질문: ${questionText}`));
    fireEvent.click(screen.getByLabelText('바꾼 질문: 이 변화는 누구에게 어떤 영향을 줄까?'));

    const savedRecord = saved(storage);
    const qftQuestion = savedRecord.questions.find((question) => question.lessonQft);
    const flow = savedRecord.lessonFlowState[lesson.id]['the-3-whys'];
    expect(qftQuestion).toMatchObject({
      text: questionText, initialText: questionText, fromLessonId: lesson.id, origin: 'student', lessonQft: true,
      classification: '닫힌', convertedType: '열린', convertedText: '이 변화는 누구에게 어떤 영향을 줄까?', selected: false, selectedVersion: 'converted',
    });
    expect(flow.qft.selectedQuestionId).toBe(qftQuestion.id);
    expect(savedRecord.questions.find((question) => question.id === 'q1').selected).toBe(true);

    const exported = parseResultFile(JSON.stringify(buildResultFile(savedRecord, unit)));
    expect(exported.ok).toBe(true);
    expect(exported.value.questions.find((question) => question.id === qftQuestion.id)).toMatchObject({ lessonQft: true, convertedText: '이 변화는 누구에게 어떤 영향을 줄까?' });
    expect(exported.value.lessonFlowResponses[lesson.id]['the-3-whys'].qft.selectedQuestionId).toBe(qftQuestion.id);

    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    const qftEvidenceChoice = '이번 소절 QFT · 이 변화는 누구에게 어떤 영향을 줄까?';
    expect(screen.getByLabelText(qftEvidenceChoice)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(qftEvidenceChoice));
    fireEvent.change(screen.getByLabelText(/어느 자료에서/), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('근거 초안 · 자료에서 찾은 것'), { target: { value: '이번 질문과 연결한 관찰' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    expect(saved(storage).evidence.at(-1)).toMatchObject({ questionId: qftQuestion.id, stepId: 'm1' });
    expect(saved(storage).questions.find((question) => question.id === 'q1').selected).toBe(true);

    cleanup();
    render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByLabelText(`이번 소절에서 이어갈 질문: 이 변화는 누구에게 어떤 영향을 줄까?`).checked).toBe(true);
    expect(screen.getByLabelText('바꾼 질문: 이 변화는 누구에게 어떤 영향을 줄까?').checked).toBe(true);
  });

  it('persists actual GIS layer state, selected attributes, and analysis notes through reload and export', async () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[1], id: 'lesson-01-03-1', title: '지리정보기술', lessonFlow: {
      routine: { id: 'parts-purposes-complexities', steps: ['레이어를 조작한다'], dataStatus: 'Natural Earth 도시·공항 점 자료' },
      digital: { activity: '도시와 공항 레이어를 비교한다.', result: 'GIS 분석 메모', availability: '레이어 전환 제공' },
    } };
    lesson.steps = [
      { id: 'd1', type: 'map', data: '/data/01-03/populated-places-top32.geojson', caption: '세계 도시 위치', label: '세계 도시 위치' },
      { id: 'd3', type: 'map', data: '/data/01-03/world-major-airports.geojson', caption: '세계 공항 위치', label: '세계 공항 위치' },
    ];
    unit.id = '01-03';
    unit.lessons = [lesson];
    book.units = [unit];
    book.routines.items['parts-purposes-complexities'] = { id: 'parts-purposes-complexities', nameKo: '부분·목적·복잡성' };
    const cities = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'tokyo', geometry: { type: 'Point', coordinates: [139.75, 35.68] }, properties: { name: '도쿄도', country: '일본', pop_max: 35676000 } }] };
    const airports = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'hnd', geometry: { type: 'Point', coordinates: [139.78, 35.55] }, properties: { name: '하네다 공항', iata: 'HND', category: '주요 공항' } }] };
    vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok: true, json: async () => String(url).includes('populated-places') ? cities : airports })));
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-03': emptyUnitRecord('01-03') } }) });
    const renderActualLesson = () => render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);

    renderActualLesson();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(await screen.findByRole('heading', { name: '실제 공개자료 GIS 레이어 조작' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('도시 위치 레이어 표시'));
    const cityId = screen.getByLabelText('확인할 도시와 속성').options[1].value;
    fireEvent.change(screen.getByLabelText('확인할 도시와 속성'), { target: { value: cityId } });
    const airportId = screen.getByLabelText('확인할 공항과 속성').options[1].value;
    fireEvent.change(screen.getByLabelText('확인할 공항과 속성'), { target: { value: airportId } });
    fireEvent.change(screen.getByLabelText('도시·공항 레이어와 속성에서 찾은 관계와 한계'), { target: { value: '도시와 공항 점의 관계를 비교했다.' } });
    const savedActivity = saved(storage, '01-03').lessonFlowState['lesson-01-03-1']['parts-purposes-complexities'].actualGisActivity;
    expect(savedActivity).toMatchObject({ layers: { cities: false }, selectedCity: cityId, selectedAirport: airportId, cityAttributes: { name: '도쿄도', country: '일본', popMax: 35676000 }, airportAttributes: { name: '하네다 공항', iata: 'HND', category: '주요 공항', location: null }, note: '도시와 공항 점의 관계를 비교했다.' });
    const exported = parseResultFile(JSON.stringify(buildResultFile(saved(storage, '01-03'), unit)));
    expect(exported.value.lessonFlowResponses['lesson-01-03-1']['parts-purposes-complexities'].actualGisActivity).toEqual(savedActivity);

    cleanup();
    renderActualLesson();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(await screen.findByRole('heading', { name: '실제 공개자료 GIS 레이어 조작' })).toBeTruthy();
    expect(screen.getByLabelText('도시 위치 레이어 표시').checked).toBe(false);
    expect(screen.getByLabelText('확인할 도시와 속성').value).toBe(cityId);
    expect(screen.getByLabelText('확인할 공항과 속성').value).toBe(airportId);
    expect(screen.getByLabelText('도시·공항 레이어와 속성에서 찾은 관계와 한계').value).toBe('도시와 공항 점의 관계를 비교했다.');
  });

  it('persists the shelter radius, nearby stop snapshot, assumption, and notes through export and reload', async () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[2], id: 'lesson-01-03-3', title: '대피 위치 탐색', lessonFlow: {
      routine: { id: 'claim-support-question', steps: ['거리 반경을 살핀다'], dataStatus: '좌표 확인이 필요한 근사 직선거리' },
      digital: { activity: '대피 장소와 정류장을 비교한다.', result: '조사 후보 기록', availability: '근사 반경과 정류장 목록 제공' },
    } };
    lesson.routines = {};
    lesson.steps = [
      { id: 'd1', type: 'map', data: '/data/01-03/daejeon-seogu-earthquake-shelters.geojson', caption: '대피 장소', label: '대피 장소' },
      { id: 'd2', type: 'map', data: '/data/01-03/daejeon-seogu-bus-stops.geojson', caption: '버스 정류장', label: '버스 정류장' },
    ];
    unit.id = '01-03';
    unit.lessons = [lesson];
    book.units = [unit];
    book.routines.items['claim-support-question'] = { id: 'claim-support-question', nameKo: '주장·근거·질문', steps: [] };
    const shelters = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [127, 36] }, properties: { name: '삼천초등학교', category: '학교운동장' } }] };
    const stops = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'stop-1', geometry: { type: 'Point', coordinates: [127.0005, 36.0004] }, properties: { name: '안복수길', dong: '복수동', category: '안내 단말기 설치' } }] };
    vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok: true, json: async () => String(url).includes('shelters.geojson') ? shelters : stops })));
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-03': emptyUnitRecord('01-03') } }) });
    const renderActualLesson = () => render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 3 }} /></BookProvider>);

    renderActualLesson();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(await screen.findByRole('heading', { name: '대피 장소·정류장 근사 직선거리 탐색' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('표시할 근사 반경 · 미터'), { target: { value: '600' } });
    fireEvent.change(screen.getByLabelText('추가 조사 후보와 필요한 확인 자료'), { target: { value: '보행 경로를 검증한다.' } });
    const savedActivity = saved(storage, '01-03').lessonFlowState['lesson-01-03-3']['claim-support-question'].shelterRadiusActivity;
    expect(savedActivity).toMatchObject({
      selectedShelter: { name: '삼천초등학교', category: '학교운동장' }, radiusMeters: 600,
      nearbyStops: [{ id: 'stop-1', name: '안복수길', dong: '복수동', distanceMeters: 60 }],
      distanceAssumption: expect.stringContaining('WGS84'), note: '보행 경로를 검증한다.',
    });
    const exported = parseResultFile(JSON.stringify(buildResultFile(saved(storage, '01-03'), unit)));
    expect(exported.value.lessonFlowResponses['lesson-01-03-3']['claim-support-question'].shelterRadiusActivity).toEqual(savedActivity);

    cleanup();
    renderActualLesson();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(await screen.findByRole('heading', { name: '대피 장소·정류장 근사 직선거리 탐색' })).toBeTruthy();
    expect(screen.getByLabelText('표시할 근사 반경 · 미터').value).toBe('600');
    expect(screen.getByLabelText('추가 조사 후보와 필요한 확인 자료').value).toBe('보행 경로를 검증한다.');
    expect(screen.getAllByText(/안복수길/).length).toBeGreaterThan(0);
  });

  it('shows external source links separately from notes tied to internal data', () => {
    const context = fixture();
    context.lesson.lessonFlow.data.sourceLinks = [{ label: 'Wikimedia Commons 원문', url: 'https://commons.wikimedia.org/wiki/File:Sagarmatha_np.jpg', note: '영문 페이지. 외부 링크로 열리며 사진을 내장하지 않습니다.' }];
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    const link = screen.getByRole('link', { name: 'Wikimedia Commons 원문 ↗' });
    expect(link.getAttribute('href')).toBe('https://commons.wikimedia.org/wiki/File:Sagarmatha_np.jpg');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('영문 페이지. 외부 링크로 열리며 사진을 내장하지 않습니다.')).toBeTruthy();
    const externalNotes = screen.getByLabelText(/외부 원문에서 확인한 내용 · Wikimedia Commons 원문/);
    fireEvent.change(externalNotes, { target: { value: '원문에서 별도로 확인한 점' } });
    expect(saved(context.storage).lessonFlowState['lesson-01-01-2']['the-3-whys'].externalSourceNotes).toEqual({ 'https://commons.wikimedia.org/wiki/File:Sagarmatha_np.jpg': '원문에서 별도로 확인한 점' });
    expect(screen.getByText(/아래 내부 자료별 관찰과 분리해 기록하세요/)).toBeTruthy();
  });

  it('supports arrow-key movement between the ordered stages', () => {
    renderLesson();
    const nav = screen.getByRole('navigation', { name: '소절 학습 단계' });
    fireEvent.keyDown(nav, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: /2\. 본문 내용 읽기 및 학습/ })).toBeTruthy();
    fireEvent.keyDown(nav, { key: 'End' });
    expect(screen.getByRole('heading', { name: /4\. 디지털 활동 및 결과물 산출/ })).toBeTruthy();
  });

  it('saves principal routine responses separately from legacy routine slots', () => {
    const { storage } = renderLesson();
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    fireEvent.change(screen.getByLabelText('나에게 왜 중요할까?'), { target: { value: '생활에 필요한 물건이 여러 나라를 거치기 때문이다.' } });
    const record = saved(storage);
    expect(record.lessonFlowState['lesson-01-01-2']['the-3-whys'].steps['step-1']).toContain('여러 나라');
    expect(record.routineState['lesson-01-01-2'].inquiry.think).toBe('기존 응답 보존');
  });

  it('requires a selected independent lesson QFT question and places that question in the optional AI prompt', () => {
    const { storage } = renderLesson();
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    fireEvent.change(screen.getByLabelText('나에게 왜 중요할까?'), { target: { value: '이 상품은 여러 나라의 사람과 이어져 있다.' } });
    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m1 자료'), { target: { value: '2024년 세계 무역 비중은 56.7%다.' } });
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.queryByRole('link', { name: '외부 AI 열기' })).toBeNull();
    fireEvent.change(screen.getByLabelText('질문–근거 카드'), { target: { value: '질문: 이 연결은 누구에게 이익일까?\n근거: 세계 무역 비중이 1990년보다 커졌다.' } });
    expect(screen.queryByRole('link', { name: '외부 AI 열기' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    const independentQuestion = '세계 무역 비중은 왜 달라졌을까?';
    fireEvent.change(screen.getByLabelText('자료를 살펴본 뒤 혼자 만든 질문'), { target: { value: independentQuestion } });
    fireEvent.click(screen.getByRole('button', { name: '소절 QFT 질문 추가' }));
    fireEvent.click(screen.getByLabelText('닫힌 질문'));
    fireEvent.change(screen.getByLabelText('열린 질문으로 바꾸기'), { target: { value: '무역 비중 변화는 누구에게 어떤 영향을 줄까?' } });
    fireEvent.click(screen.getByLabelText(`이번 소절에서 이어갈 질문: ${independentQuestion}`));
    fireEvent.click(screen.getByLabelText('바꾼 질문: 무역 비중 변화는 누구에게 어떤 영향을 줄까?'));
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByRole('link', { name: '외부 AI 열기' }).getAttribute('href')).toBe('https://chatgpt.com/');
    const prompt = screen.getByLabelText('복사할 요청 예시').value;
    expect(prompt).toContain('내가 이번 소절에서 선택한 독립 질문:\n무역 비중 변화는 누구에게 어떤 영향을 줄까?');
    expect(prompt).not.toContain('무역은 누구에게 중요할까?');
    expect(saved(storage).lessonFlowState['lesson-01-01-2']['the-3-whys'].result).toContain('누구에게');
  });

  it('keeps initial and previous conversion wording when a short-QFT question is reclassified', () => {
    const context = renderLesson();
    const { lesson, unit, storage } = context;
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    const initial = '이 변화는 왜 나타났을까?';
    fireEvent.change(screen.getByLabelText('자료를 살펴본 뒤 혼자 만든 질문'), { target: { value: initial } });
    fireEvent.click(screen.getByRole('button', { name: '소절 QFT 질문 추가' }));
    fireEvent.click(screen.getByLabelText('닫힌 질문'));
    fireEvent.change(screen.getByLabelText('열린 질문으로 바꾸기'), { target: { value: '이 변화는 누구에게 어떤 영향을 주었을까?' } });
    fireEvent.click(screen.getByLabelText(`이번 소절에서 이어갈 질문: ${initial}`));
    fireEvent.click(screen.getByLabelText('열린 질문'));

    const question = saved(storage).questions.find((item) => item.lessonQft);
    const flow = saved(storage).lessonFlowState[lesson.id]['the-3-whys'];
    expect(question).toMatchObject({ text: initial, initialText: initial, classification: '열린', convertedText: '' });
    expect(question.conversionHistory).toHaveLength(1);
    expect(question.conversionHistory[0]).toMatchObject({
      classification: '닫힌', convertedType: '열린', convertedText: '이 변화는 누구에게 어떤 영향을 주었을까?',
      selectedForLesson: true,
    });
    expect(flow.qft.selectedQuestionId).toBe('');
    expect(screen.getByText(/이전 변환 기록/)).toBeTruthy();
    expect(screen.getByText(/당시 이번 소절에서 선택/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('닫힌 질문으로 바꾸기'), { target: { value: '이 변화는 누가 경험했을까?' } });
    fireEvent.click(screen.getByLabelText(`이번 소절에서 이어갈 질문: ${initial}`));
    const exported = parseResultFile(JSON.stringify(buildResultFile(saved(storage), unit)));
    expect(exported.value.questions.find((item) => item.lessonQft).conversionHistory).toMatchObject([
      { convertedText: '이 변화는 누구에게 어떤 영향을 주었을까?', selectedForLesson: true },
    ]);

    cleanup();
    render(<BookProvider book={context.book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByLabelText('닫힌 질문으로 바꾸기').value).toBe('이 변화는 누가 경험했을까?');
    expect(screen.getByLabelText(`이번 소절에서 이어갈 질문: ${initial}`).checked).toBe(true);
    fireEvent.click(screen.getByText(/이전 변환 기록/));
    expect(screen.getByText(/이 변화는 누구에게 어떤 영향을 주었을까/)).toBeTruthy();
  });

  it('stores observations by material and restores the selected material after reload', () => {
    const context = renderLesson();
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    const first = screen.getByLabelText('m1 그래프');
    expect(first.checked).toBe(true);
    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m1 자료'), { target: { value: '자료 m1에서 확인한 관찰' } });
    fireEvent.click(screen.getByLabelText('m2 그래프'));
    expect(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m2 자료').value).toBe('');
    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m2 자료'), { target: { value: '자료 m2에서 확인한 관찰' } });
    expect(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m1 자료').value).toBe('자료 m1에서 확인한 관찰');
    const current = saved(context.storage).lessonFlowState['lesson-01-01-2']['the-3-whys'];
    expect(current).toMatchObject({
      selectedDataId: 'm2',
      dataLabels: { m1: 'm1 자료', m2: 'm2 자료' },
      dataNotes: { m1: '자료 m1에서 확인한 관찰', m2: '자료 m2에서 확인한 관찰' },
    });

    cleanup();
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));
    expect(screen.getByLabelText('m1 그래프').checked).toBe(true);
    expect(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m1 자료').value).toBe('자료 m1에서 확인한 관찰');
  });

  it('compares multiple maps and charts together while keeping each observation attached to its source', () => {
    const context = fixture();
    context.lesson.steps = [
      ...context.lesson.steps,
      { ...context.lesson.steps[2], id: 'm4', type: 'map', data: '/data/trade.json', caption: '무역 지도', label: '무역 지도', config: { kind: 'choropleth', unit: '%' } },
    ];
    render(<BookProvider book={context.book} storage={context.storage}><LessonSpread unit={context.unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '3. 자료 탐구' }));

    fireEvent.click(screen.getByLabelText('m2 그래프'));
    expect(screen.getByText('자료 비교 · 2개')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('무역 지도'));
    expect(screen.getByText('자료 비교 · 3개')).toBeTruthy();
    expect(screen.getAllByText('m1 자료').length).toBeGreaterThan(0);
    expect(screen.getAllByText('m2 자료').length).toBeGreaterThan(0);
    expect(screen.getAllByText('무역 지도').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m1 자료'), { target: { value: 'm1 관찰' } });
    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · m2 자료'), { target: { value: 'm2 관찰' } });
    fireEvent.change(screen.getByLabelText('자료에서 확인한 관찰과 근거 · 무역 지도'), { target: { value: '지도 관찰' } });
    const state = saved(context.storage).lessonFlowState['lesson-01-01-2']['the-3-whys'];
    expect(state.dataNotes).toMatchObject({ m1: 'm1 관찰', m2: 'm2 관찰', m4: '지도 관찰' });
    expect(state.selectedDataId).toBe('m4');
  });

  it('keeps the next-stage control mounted and focused on the final stage', () => {
    renderLesson();
    const next = screen.getByRole('button', { name: '다음 단계' });
    next.focus();
    fireEvent.click(next);
    fireEvent.click(next);
    fireEvent.click(next);
    expect(screen.getByRole('heading', { name: /4\. 디지털 활동 및 결과물 산출/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: '마지막 단계' })).toBe(next);
    expect(document.activeElement).toBe(next);
  });

  it('exports and imports the new named state while accepting older result files', () => {
    const legacy = buildResultFile(emptyUnitRecord('01-01'), { id: '01-01', title: '세계화와 세계시민' });
    expect(parseResultFile(JSON.stringify(legacy)).ok).toBe(true);
    const flowResponses = { 'lesson-01-01-2': { 'the-3-whys': { routineId: 'the-3-whys', steps: { 'step-1': '응답' }, dataNote: '관찰', result: '카드', compareDataIds: ['m1', 'm2'], dataNotes: { m1: '지도 관찰', m2: '그래프 관찰' }, mapSelections: { m1: [{ iso: 'KOR', name: '대한민국', value: 82.3, unit: '%', year: 2024 }] } } } };
    const result = buildResultFile({ ...emptyUnitRecord('01-01'), lessonFlowState: flowResponses }, { id: '01-01', title: '세계화와 세계시민' });
    expect(result.lessonFlowResponses).toEqual(flowResponses);
    expect(parseResultFile(JSON.stringify(result)).value.lessonFlowResponses).toEqual(flowResponses);
  });
});
