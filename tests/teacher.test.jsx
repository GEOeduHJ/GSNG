import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { summarizeResults } from '../src/teacher/summarize.js';
import TeacherPage from '../src/teacher/TeacherPage.jsx';
import { ACTUAL_GIS_SOURCE_VERSION, SHELTER_RADIUS_SOURCE_VERSION, actualFeatureKey, shelterFeatureKey } from '../src/activities/spatialRecordIds.js';
import { BookProvider } from '../src/book/BookContext.jsx';
import { buildResultFile } from '../src/storage/resultFile.js';
import { emptyUnitRecord } from '../src/storage/unitRecords.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

const concepts = makeBook().concepts;
const unit = { id: '01-01', title: '세계화와 세계시민' };

function result(displayName, overrides = {}, exportedAt = '2026-11-27T00:00:00Z') {
  const record = {
    ...emptyUnitRecord('01-01'),
    displayName,
    questions: [
      { id: 'a', text: '닫힌 질문', classification: '닫힌', convertedType: '열린', convertedText: '바꾼 열린 질문', selectedVersion: 'converted', selected: true, conceptTags: ['mutual-dependence'] },
      { id: 'b', text: '열린 질문', classification: '열린', convertedType: '', convertedText: '', selectedVersion: 'original', selected: false, conceptTags: [] },
      { id: 'c', text: '미분류 질문', classification: '', convertedType: '', convertedText: '', selectedVersion: 'original', selected: false, conceptTags: [] },
    ],
    explanation: { questionId: 'a', claim: '주장', reasoning: '설명', evidenceIds: ['e1'] },
    ...overrides,
  };
  return { name: `${displayName}.json`, text: JSON.stringify(buildResultFile(record, unit, new Date(exportedAt))) };
}

describe('summarizeResults', () => {
  it('reads photo annotations and attribution as photo evidence, without assigning an internal map ID', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-02-03-2';
    lesson.title = '종교의 특징과 경관';
    lesson.lessonFlow = { routine: { id: 'looking-ten-times-two', steps: ['관찰'] }, digital: { result: '사진 주석' } };
    book.routines.items['looking-ten-times-two'] = { id: 'looking-ten-times-two', name: 'Looking: Ten Times Two', nameKo: '자세히 보기: 열 번씩 두 번' };
    const response = { routineId: 'looking-ten-times-two', photoAnnotation: { photoId: 'mahabodhi-bodh-gaya', zoom: 999, annotations: [
      null,
      '깨진 주석',
      { id: 'bad', x: 10, y: 10, observation: 22, interpretation: '숫자 관찰' },
      { id: 'a1', x: 60, y: 40, observation: '사진에서 확인한 건축 요소', interpretation: '사진만으로 의례 의미는 알 수 없음' },
    ] } };
    const file = result('사진 학생', {
      lessonFlowState: { [lesson.id]: { 'looking-ten-times-two': response } },
      evidence: [{ id: 'e-photo', questionId: 'a', lessonId: lesson.id, note: '사진에서 관찰한 내용', sourceRef: { kind: 'lesson-flow', responseType: 'photo-annotation', lessonId: lesson.id, routineId: 'looking-ten-times-two', photoId: 'mahabodhi-bodh-gaya', photoTitle: '인도 보드가야 · 마하보디 사원', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mahabodhi_Temple_,_Bodh_Gaya.jpg', license: 'CC BY 2.0' } }],
    });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([file.text], file.name, { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('사진 학생'));
    expect(screen.getByRole('heading', { name: '사진 주석 · 사진 출처와 관찰/해석 분리' })).toBeTruthy();
    expect(screen.getByText(/관찰: 사진에서 확인한 건축 요소/)).toBeTruthy();
    expect(screen.getByText(/사진만으로 의례 의미는 알 수 없음/)).toBeTruthy();
    expect(screen.getByRole('region', { name: '격리된 사진 기록' })).toBeTruthy();
    expect(screen.getByText(/깨진 주석/)).toBeTruthy();
    expect(screen.getByText(/숫자 관찰/)).toBeTruthy();
    expect(screen.getByText(/저장된 확대 2.5×/)).toBeTruthy();
    const commons = screen.getByRole('link', { name: 'Wikimedia Commons 사진 기록 ↗' });
    expect(commons.getAttribute('href')).toBe('https://commons.wikimedia.org/wiki/File:Mahabodhi_Temple_,_Bodh_Gaya.jpg');
    expect(screen.getByText(/사진 주석 · 인도 보드가야 · 마하보디 사원 · CC BY 2.0 · 사진은 지도\/그래프 자료와 별도/)).toBeTruthy();
    expect(screen.queryByText(/자료 연결: .*d[1-5]/)).toBeNull();
  });

  it('skips invalid files with reasons', () => {
    const files = [result('1번'), result('2번'), { name: 'broken.json', text: '{' }, { name: 'other.json', text: '{"schema":"x"}' }, { ...result('3번'), text: result('3번').text.replace('"unitId": "01-01"', '"unitId": "02-01"').replace('"unitId":"01-01"', '"unitId":"02-01"') }];
    const summary = summarizeResults(files, '01-01', concepts);
    expect(summary.students.map((s) => s.displayName)).toEqual(['1번', '2번']);
    expect(summary.skipped).toEqual([
      { name: 'broken.json', reason: 'not-json' },
      { name: 'other.json', reason: 'wrong-schema' },
      { name: '3번.json', reason: 'other-unit' },
    ]);
  });

  it('keeps latest duplicate', () => {
    const older = result('1번', { revisedQuestion: '옛' }, '2026-11-27T00:00:00Z');
    const newer = { ...result('1번', { revisedQuestion: '새' }, '2026-11-28T00:00:00Z'), name: '1번 (1).json' };
    const summary = summarizeResults([newer, older], '01-01', concepts);
    expect(summary.students).toHaveLength(1);
    expect(summary.students[0].revisedQuestion).toBe('새');
    expect(summary.skipped).toEqual([{ name: '1번.json', reason: 'duplicate-older' }]);
  });

  it('deduplicates an older legacy export with the same student’s recordId export', () => {
    const legacy = result('7번', { revisedQuestion: '옛 파일' }, '2026-11-27T00:00:00Z');
    const current = result('7번', { recordId: 'record-7', revisedQuestion: '새 파일' }, '2026-11-28T00:00:00Z');

    for (const files of [[legacy, current], [current, legacy]]) {
      const summary = summarizeResults(files, '01-01', concepts);
      expect(summary.students).toHaveLength(1);
      expect(summary.students[0]).toMatchObject({ recordId: 'record-7', revisedQuestion: '새 파일' });
      expect(summary.skipped.map(({ reason }) => reason)).toEqual(['duplicate-older']);
    }
  });

  it('counts closed, open and unclassified questions', () => {
    expect(summarizeResults([result('1번'), result('2번')], '01-01', concepts).closedOpen).toEqual({ closed: 2, open: 2, unclassified: 2 });
  });

  it('merges alias concept tags into canonical ids', () => {
    expect(summarizeResults([result('1번')], '01-01', concepts).conceptCounts).toEqual({ interdependence: 1 });
  });

  it('lists students whose explanation has no evidence', () => {
    const summary = summarizeResults([result('1번'), result('2번', { explanation: { questionId: 'a', claim: '주장', reasoning: '설명', evidenceIds: [] } })], '01-01', concepts);
    expect(summary.unsupported).toEqual(['2번']);
  });

  it('lists priority questions in their chosen version', () => {
    expect(summarizeResults([result('1번')], '01-01', concepts).priorityQuestions).toEqual([{ displayName: '1번', text: '바꾼 열린 질문' }]);
  });

  it('rejects a malformed selected question instead of crashing teacher collection', () => {
    const file = result('깨진 질문', {
      questions: [{ id: 'q1', text: '질문', selected: true, selectedVersion: 'converted', convertedText: { bad: true }, conceptTags: [] }],
    });

    const summary = summarizeResults([file], '01-01', concepts);

    expect(summary.students).toEqual([]);
    expect(summary.skipped).toEqual([{ name: file.name, reason: 'bad-shape' }]);
  });

  it.each([
    ['selected', { selected: { bad: true } }],
    ['selectedVersion', { selectedVersion: { bad: true } }],
    ['convertedText', { selectedVersion: 'converted', convertedText: { bad: true } }],
    ['classification', { classification: { bad: true } }],
    ['convertedType', { convertedType: 1 }],
    ['initialText', { initialText: { bad: true } }],
    ['origin', { origin: ['student'] }],
    ['conceptTags', { conceptTags: [{}] }],
    ['revisions', { revisions: [{ id: 'r1', before: {}, after: '수정', reason: '까닭', source: 'student', evidenceIds: [], createdAt: '2026-11-28T00:00:00Z' }] }],
  ])('skips malformed question %s values at the result file boundary', (_field, patch) => {
    const file = result('형식 오류', {
      questions: [{ id: 'q1', text: '질문', selected: true, selectedVersion: 'original', conceptTags: [], ...patch }],
    });

    const summary = summarizeResults([file], '01-01', concepts);

    expect(summary.students).toEqual([]);
    expect(summary.skipped).toEqual([{ name: file.name, reason: 'bad-shape' }]);
  });

  it('accepts legacy questions when newer optional question fields are absent', () => {
    const file = result('이전 결과', { questions: [{ id: 'q1', text: '이전 질문', selected: true }] });

    const summary = summarizeResults([file], '01-01', concepts);

    expect(summary.skipped).toEqual([]);
    expect(summary.priorityQuestions).toEqual([{ displayName: '이전 결과', text: '이전 질문' }]);
  });
});

describe('TeacherPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads dropped files in memory without network or storage writes', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const storage = memoryStorage();
    const setItem = vi.spyOn(storage, 'setItem');
    render(<BookProvider book={makeBook()} storage={storage}><TeacherPage unitId="01-01" /></BookProvider>);
    const legacy = JSON.parse(result('1번').text);
    delete legacy.refineResponses;
    const file = new File([JSON.stringify(legacy)], '1번.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('1번')).toBeTruthy());
    expect(screen.queryByRole('heading', { name: '질문 구체화' })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows refine responses, checks, final question and a collapsed AI answer', async () => {
    render(<BookProvider book={makeBook()} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    const refineState = {
      'lesson-01-01-1': {
        startText: '처음 질문은 무엇일까?',
        countries: [{ iso: 'KOR', name: '대한민국', value: 82.258, year: 2023 }],
        blanks: { noticed: '나라별 수치가 다르게 보인다', guess: '산업 구조' },
        aiMode: 'ai', copies: ['2026-11-30T01:00:00.000Z'], aiOpenings: ['2026-11-30T01:01:00.000Z'],
        aiAnswer: 'AI가 제안한 질문은 무엇일까?',
        candidates: [{ id: 'candidate-1', text: '후보 질문은 무엇일까?', answerable: 'yes', stepIds: ['l1s2'], mapMatch: 'match', reason: '지도에서 국가별 차이를 확인했다' }],
        final: { text: '최종 질문은 무엇일까?', changes: ['장소가 구체화되었다'], other: '' },
        rounds: [{}], completedAt: '2026-11-30T01:05:00.000Z',
      },
    };
    const { text } = result('구체화 학생', { refineState });
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '구체화 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('구체화 학생'));

    expect(screen.getByRole('heading', { name: '질문 구체화' })).toBeTruthy();
    expect(screen.getByText('처음 질문은 무엇일까?')).toBeTruthy();
    expect(screen.getByText('대한민국 82.3%')).toBeTruthy();
    expect(screen.getByText(/복사 1회 · 열기 1회/)).toBeTruthy();
    expect(screen.getByText('최종 질문은 무엇일까?')).toBeTruthy();
    expect(screen.getByText(/회차 수: 2/)).toBeTruthy();
    expect(screen.getByText('후보 질문은 무엇일까?')).toBeTruthy();
    expect(screen.getByText('AI 답').closest('details').open).toBe(false);
  });

  it('teacher detail shows routine answers by lesson', async () => {
    render(<BookProvider book={makeBook({ moduleLesson: true })} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    const { text } = result('2번', { routineState: { 'lesson-01-01-2': { opener: { see: '무역이 많은 나라', sent: '무역이 많은 나라' }, closing: { now: '생각이 바뀌었다' } } } });
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '2번.json', { type: 'application/json' })] } });
    await waitFor(() => expect(screen.getByText('2번')).toBeTruthy());
    expect(screen.getByRole('heading', { name: '생각 루틴' })).toBeTruthy();
    expect(screen.getByText(/본 것: 무역이 많은 나라/)).toBeTruthy();
    expect(screen.getByText(/지금 생각: 생각이 바뀌었다/)).toBeTruthy();
    expect(screen.queryByText(/sent/)).toBeNull();
  });

  it('teacher detail reads four-stage routine answers, data notes, and student work from a result file', async () => {
    const flowState = {
      'lesson-01-01-2': {
        'the-3-whys': {
          routineId: 'the-3-whys',
          steps: { 'step-1': '세계화는 내 생활에 영향을 준다.' },
          selectedDataId: 'm2',
          dataNotes: { m2: '무역 비중 지도의 범례와 2024년 값을 확인했다.' },
          result: '질문: 누가 이 흐름에서 이익을 얻을까? 근거: 자료의 국가별 값.',
          aiReview: 'AI 답은 다른 자료에서 확인해야 한다.',
          qft: { selectedQuestionId: 'q-flow' },
        },
      },
    };
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.lessonFlow = { routine: { id: 'the-3-whys', steps: ['생활에 미치는 영향'] }, digital: { result: '질문–근거 카드' } };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜' };
    const { text } = result('네 단계 학생', {
      questions: [
        { id: 'q-flow', text: '무역량은 변했을까?', initialText: '무역량은 변했을까?', origin: 'student', lessonQft: true, fromLessonId: lesson.id, classification: '닫힌', convertedType: '열린', convertedText: '무역량 변화는 누구에게 어떤 영향을 주었을까?', conversionHistory: [{ classification: '열린', convertedType: '닫힌', convertedText: '무역량 변화는 있었을까?', selectedVersion: 'original', selectedForLesson: true }, { classification: '닫힌', convertedType: '열린', convertedText: '무역량 비중은 어떻게 달라졌을까?' }], selectedVersion: 'converted', selected: false, conceptTags: [] },
      ],
      lessonFlowState: flowState,
      evidence: [
        { id: 'e1', questionId: 'a', lessonId: lesson.id, stepId: 'm2', note: '가져온 자료 관찰', sourceRef: { kind: 'lesson-flow', responseType: 'data-note', lessonId: lesson.id, routineId: 'the-3-whys', dataStepId: 'm2' } },
        { id: 'e-result-old', questionId: 'a', lessonId: lesson.id, stepId: 'm2', note: '이전 결과물 응답', sourceRef: { kind: 'lesson-flow', responseType: 'result', lessonId: lesson.id, routineId: 'the-3-whys', dataStepIds: ['m2'], dataLabels: { m2: 'm2 자료' } } },
        { id: 'e-legacy-note', questionId: 'a', lessonId: lesson.id, stepId: 'm1', note: '이전 미연결 관찰 응답', sourceRef: { kind: 'lesson-flow', responseType: 'data-note', lessonId: lesson.id, routineId: 'the-3-whys', dataStepId: null, legacyUnlinked: true } },
      ],
    });
    expect(JSON.parse(text).evidence[0]).toMatchObject({ note: '가져온 자료 관찰', sourceRef: { kind: 'lesson-flow', dataStepId: 'm2' } });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '네 단계 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('네 단계 학생'));

    expect(screen.getByRole('heading', { name: '네 단계 수업 응답' })).toBeTruthy();
    expect(screen.getByText(/세계화는 내 생활에 영향을 준다/)).toBeTruthy();
    expect(screen.getAllByText(/자료 관찰 · m2 자료 \(m2\)/)).toHaveLength(2);
    expect(screen.getByText('무역 비중 지도의 범례와 2024년 값을 확인했다.')).toBeTruthy();
    expect(screen.getByText(/누가 이 흐름에서 이익을 얻을까/)).toBeTruthy();
    expect(screen.getByText(/AI 답은 다른 자료에서 확인해야 한다/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: '짧은 QFT · 독립 질문' })).toBeTruthy();
    expect(screen.getByText(/소절 QFT 독립 질문/)).toBeTruthy();
    expect(screen.getByText(/이번 소절 질문으로 선택/)).toBeTruthy();
    const qftReadback = screen.getByLabelText('절 2 제목 · 짧은 QFT');
    expect(qftReadback.textContent).toContain('처음 질문: 무역량은 변했을까?');
    expect(qftReadback.textContent).toContain('이번 소절에서 선택: 무역량 변화는 누구에게 어떤 영향을 주었을까?');
    fireEvent.click(screen.getByText('이전 변환 기록 (2)'));
    expect(screen.getByText(/무역량 변화는 있었을까/)).toBeTruthy();
    expect(screen.getByText(/당시 이번 소절에서 선택/)).toBeTruthy();
    expect(screen.getByText(/무역량 비중은 어떻게 달라졌을까/)).toBeTruthy();
    expect(screen.getByText(/무역량 변화는 있었을까/).closest('li').textContent).toContain('당시 이번 소절에서 선택');
    expect(screen.getByText(/무역량 비중은 어떻게 달라졌을까/).closest('li').textContent).not.toContain('당시 이번 소절에서 선택');
    expect(screen.getByText(/가져온 자료 관찰/)).toBeTruthy();
    expect(screen.getAllByText(/학생 결과물 · 참고 자료 미지정/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/작성에 참고한 자료: m2 자료/)).toBeNull();
    expect(screen.getByText(/학생 결과물 · 참고 자료 미지정 · QFT에서 근거로 연결한 자료: m2 자료 \(m2\)/)).toBeTruthy();
    expect(screen.getByText(/이전 결과물 응답/)).toBeTruthy();
    expect(screen.getByText(/이전 자료 관찰 · 당시 자료 연결 없음 · QFT에서 근거로 연결한 자료: m1 자료 \(m1\)/)).toBeTruthy();
  });

  it('reads card stories and labels entered evidence/source text without treating it as a linked dataset', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-02-04-02';
    lesson.title = '세계의 축제';
    lesson.lessonFlow = { routine: { id: 'the-3-whys', steps: [] }, digital: { result: '카드뉴스' } };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜' };
    const { text } = result('카드 학생', { lessonFlowState: { [lesson.id]: { 'the-3-whys': { cardStory: { cards: [
      { id: 'card-a', title: '축제의 의미', body: '직접 쓴 한국어 내용', evidence: '지도 위치를 관찰함', source: '내가 확인한 기사 · https://example.org/article' },
    ] } } } } });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '카드 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('카드 학생'));
    expect(screen.getByRole('heading', { name: '학생 작성 카드 · 자동 자료 연결 없음' })).toBeTruthy();
    expect(screen.getByText('직접 쓴 한국어 내용')).toBeTruthy();
    const card = screen.getByText('축제의 의미').closest('li');
    expect(card.textContent).toContain('학생 작성 근거 메모: 지도 위치를 관찰함');
    expect(card.textContent).toContain('학생이 적은 출처 표기: 내가 확인한 기사');
    expect(screen.getByText(/자료 연결은 QFT 근거 선택에서 별도로 기록됩니다/)).toBeTruthy();
  });

  it('shows relationship networks, fictional placements and quarantined raw data without requiring QFT evidence', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-03-03-1';
    lesson.title = '초국적 기업과 세계지역화';
    lesson.lessonFlow = { routine: { id: 'the-3-whys', steps: [] } };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', nameKo: '세 가지 왜' };
    const { text } = result('관계망 교사', {
      lessonFlowState: { [lesson.id]: { 'the-3-whys': { relationshipNetwork: {
        nodes: [
          { id: 'research', name: '<img src=x onerror=alert(1)>', type: '기능', location: 'A1', reality: 'fictional' },
          { id: 'sales', name: '가상 판매지', type: '기능', location: 'C3', reality: 'fictional' },
          { id: 'bad', name: { html: '<script>bad()</script>' }, type: '장소' },
        ],
        links: [
          { id: 'research-sales', from: 'research', to: 'sales', relation: '제품을 전달한다', evidence: '가상으로 연결함', source: '학생 가정', basis: 'hypothesis', reality: 'fictional' },
          { id: 'orphan', from: 'research', to: 'missing', relation: '고아 연결', evidence: '보존할 원본', source: '', basis: 'unassigned' },
        ],
        siteRationale: '가상 교통 접근성을 가정했다.',
      } } } },
    });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '관계망 교사.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('관계망 교사'));

    const network = screen.getByRole('region', { name: '학생 작성 관계망 기록' });
    expect(network.textContent).toContain('가상 노드 또는 연결이 포함');
    expect(network.textContent).toContain('제품을 전달한다');
    expect(network.textContent).toContain('가상으로 연결함');
    expect(network.textContent).toContain('학생 가정');
    expect(network.textContent).toContain('가상 지역 A1');
    expect(network.textContent).toContain('가상 지역 C3');
    expect(network.textContent).toContain('가상 교통 접근성을 가정했다.');
    expect(screen.getByRole('region', { name: '격리된 관계망 원본' }).textContent).toContain('고아 연결');
    expect(screen.getByText(/bad\(\)/)).toBeTruthy();
    expect(network.querySelector('img, script')).toBeNull();
  });

  it('shows fictional spatial activity separately from its QFT-linked source in teacher evidence', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-04-01-3';
    lesson.title = '친환경 에너지';
    lesson.steps = [{ id: 'm2', type: 'map', caption: '가상 일사 레이어' }];
    lesson.lessonFlow = { routine: { id: 'options-diamond', steps: [] }, digital: { result: '가상 입지 기록' } };
    const { text } = result('가상 지도 학생', {
      lessonFlowState: { [lesson.id]: { 'options-diamond': { spatialActivity: { placements: { A1: 'solar-roof' }, layers: ['sun'] } } } },
      evidence: [{ id: 'e-spatial', questionId: 'a', lessonId: lesson.id, stepId: 'm2', note: 'A1에 태양광 설비를 둔 근거', sourceRef: { kind: 'lesson-flow', responseType: 'spatial-activity', lessonId: lesson.id, routineId: 'options-diamond' } }],
    });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '가상 지도 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('가상 지도 학생'));
    expect(screen.getByText(/QFT에서 근거로 연결한 자료: 가상 일사 레이어 \(m2\)/)).toBeTruthy();
    expect(screen.getByText(/A1 — 태양광 설비/)).toBeTruthy();
  });

  it('shows real GIS and approximate radius records separately in teacher detail', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    const gisLesson = { ...lesson, id: 'lesson-01-03-1', title: '지리정보기술', lessonFlow: { routine: { id: 'parts-purposes-complexities', steps: [] } }, steps: [{ id: 'd1', type: 'map', caption: '세계 도시 위치' }, { id: 'd3', type: 'map', caption: '세계 공항 위치' }] };
    const radiusLesson = { ...lesson, id: 'lesson-01-03-3', title: '대피 위치 탐색', lessonFlow: { routine: { id: 'claim-support-question', steps: [] } }, steps: [{ id: 'd1', type: 'map', caption: '대피 장소' }, { id: 'd2', type: 'map', caption: '버스 정류장' }] };
    book.units[0].lessons[1] = gisLesson;
    book.units[0].lessons[2] = radiusLesson;
    const { text } = result('공간 분석 학생', { lessonFlowState: {
      [gisLesson.id]: { 'parts-purposes-complexities': { actualGisActivity: { layers: { cities: false, airports: true }, selectedCity: actualFeatureKey('city', { name: '도쿄도', country: '일본' }), selectedAirport: actualFeatureKey('airport', { name: '하네다 공항', iata: 'HND', location: null }), verifiedSelections: { city: { key: actualFeatureKey('city', { name: '도쿄도', country: '일본' }), sourceVersion: ACTUAL_GIS_SOURCE_VERSION }, airport: { key: actualFeatureKey('airport', { name: '하네다 공항', iata: 'HND', location: null }), sourceVersion: ACTUAL_GIS_SOURCE_VERSION } }, cityAttributes: { name: '도쿄도', country: '일본', popMax: 35676000 }, airportAttributes: { name: '하네다 공항', iata: 'HND', category: '주요 공항' }, note: '도시 위치와 공항 분포의 관계를 비교했다.' } } },
      [radiusLesson.id]: { 'claim-support-question': { shelterRadiusActivity: { selectedShelterId: shelterFeatureKey({ name: '삼천초등학교', category: '학교운동장' }), selectedShelter: { name: '삼천초등학교', category: '학교운동장' }, distanceSourceVersion: SHELTER_RADIUS_SOURCE_VERSION, radiusMeters: 500, nearbyStops: [{ id: '185003334', name: '안복수길', dong: '복수동', distanceMeters: 240 }], distanceAssumption: 'WGS84 가정; 좌표 검증 필요', note: '보행 경로를 추가 확인한다.' } } },
    } });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '공간 분석 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('공간 분석 학생'));

    expect(screen.getByText(/켜 둔 레이어: 공항/)).toBeTruthy();
    expect(screen.getByText((_, element) => element.tagName === 'P' && element.textContent.includes('도시 레이어:') && element.textContent.includes('끔') && element.textContent.includes('공항 레이어:') && element.textContent.includes('켬'))).toBeTruthy();
    expect(screen.getByText((_, element) => element.tagName === 'P' && element.textContent.includes('확인된 도시 속성:') && element.textContent.includes('도쿄도') && element.textContent.includes('35,676,000명'))).toBeTruthy();
    expect(screen.getByText((_, element) => element.tagName === 'P' && element.textContent.includes('확인된 공항 속성:') && element.textContent.includes('하네다 공항') && element.textContent.includes('HND'))).toBeTruthy();
    expect(screen.getAllByText(/도시 위치와 공항 분포의 관계를 비교했다/).length).toBeGreaterThan(0);
    expect(screen.getByText((_, element) => element.tagName === 'LI' && element.textContent.includes('안복수길') && element.textContent.includes('복수동') && element.textContent.includes('240m'))).toBeTruthy();
    expect(screen.getByText((_, element) => element.tagName === 'P' && element.textContent.includes('반경 안 분석 정류장:') && element.textContent.includes('1곳') && element.textContent.includes('지도·목록 표시:'))).toBeTruthy();
    expect(screen.getByText(/WGS84 가정; 좌표 검증 필요/)).toBeTruthy();
    expect(screen.getByText(/보행 접근성이나 대피 장소 수용력 판단이 아닙니다/)).toBeTruthy();
  });

  it('keeps an unmatched old shelter snapshot out of current analysis in teacher detail', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-01-03-3';
    lesson.title = '대피 위치 탐색';
    lesson.steps = [{ id: 'd1', type: 'map', caption: '대피 장소' }, { id: 'd2', type: 'map', caption: '버스 정류장' }];
    lesson.lessonFlow = { routine: { id: 'claim-support-question', steps: [] } };
    const { text } = result('이전 반경 기록 학생', { lessonFlowState: { [lesson.id]: { 'claim-support-question': { shelterRadiusActivity: {
      selectedShelterId: 'shelter-99-no-longer-listed', selectedShelter: { name: '옛 대피장소', category: '학교운동장' }, radiusMeters: 700,
      nearbyStops: [{ id: 'old-stop', name: '옛 정류장', dong: '옛 동', distanceMeters: 310 }], distanceAssumption: '이전 기준계', note: '현재 자료에서 다시 고른다.',
    } } } } });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '이전 반경 기록 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('이전 반경 기록 학생'));

    expect(screen.getByRole('region', { name: '미검증 이전 반경 분석 기록' })).toBeTruthy();
    expect(screen.getByRole('region', { name: '미검증 이전 반경 분석 기록' }).textContent).toContain('QFT 자료로 보지 않습니다');
    expect(screen.getByText(/옛 정류장/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: '대피 장소 현재 반경 분석' })).toBeNull();
    expect(screen.queryByText(/옛 정류장 · 옛 동 · 좌표 근사 약 310m/)).toBeNull();
  });

  it('shows external source notes with the source title and URL in teacher detail', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    const source = { id: 'iom-return-story', label: 'IOM · At Least Here, I Am Somebody (영문)', url: 'https://netherlands.iom.int/en/great-stories/voluntary-return/at-least-here-i-am-somebody', note: 'Inês 가명 사례' };
    lesson.lessonFlow = { routine: { id: 'the-3-whys', steps: ['생활 영향'] }, data: { sourceLinks: [source] } };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜' };
    const { text } = result('외부 출처 학생', { lessonFlowState: { [lesson.id]: { 'the-3-whys': { externalSourceNotes: { [source.id]: '원문에서 확인한 독립 관찰' } } } } });
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '외부 출처 학생.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('외부 출처 학생'));

    expect(screen.getByText('원문에서 확인한 독립 관찰')).toBeTruthy();
    const sourceLink = screen.getByRole('link', { name: `${source.label} ↗` });
    expect(sourceLink.getAttribute('href')).toBe(source.url);
    expect(sourceLink.getAttribute('target')).toBe('_blank');
  });

  it('survives malformed routine answers inside a valid file', async () => {
    render(<BookProvider book={makeBook({ moduleLesson: true })} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    const { text } = result('3번', { routineState: { 'lesson-01-01-2': { opener: 'abc', inquiry: { claim: { toString: 1 }, support: '근거 문장' } } } });
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([text], '3번.json', { type: 'application/json' })] } });
    await waitFor(() => expect(screen.getByText('3번')).toBeTruthy());
    expect(screen.getByText(/근거: 근거 문장/)).toBeTruthy();
    expect(screen.queryByText(/0: a/)).toBeNull();
  });

  it('shows the teacher guide for the unit', () => {
    render(<BookProvider book={makeBook()} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    expect(screen.getByText(/예시 발문/)).toBeTruthy();
  });

  it('lists units when none is chosen', () => {
    render(<BookProvider book={makeBook()} storage={memoryStorage()}><TeacherPage /></BookProvider>);
    expect(screen.getByRole('link', { name: /세계화와 세계시민/ }).getAttribute('href')).toBe('#/teacher/01-01');
  });
});
