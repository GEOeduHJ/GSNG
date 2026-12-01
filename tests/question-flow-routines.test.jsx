import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import LessonReading from '../src/book/lesson/LessonReading.jsx';
import LessonActivity from '../src/activities/LessonActivity.jsx';
import LessonQuestions from '../src/book/qft/LessonQuestions.jsx';
import UnitOpening from '../src/book/qft/UnitOpening.jsx';
import UnitClosing from '../src/book/close/UnitClosing.jsx';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { ACTUAL_GIS_SOURCE_VERSION, SHELTER_RADIUS_SOURCE_VERSION, actualFeatureKey, isVerifiedShelterRadiusAnalysis, shelterFeatureKey } from '../src/activities/spatialRecordIds.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

const selectedQuestion = {
  id: 'q1', text: '처음 질문', selected: true, conceptTags: ['interdependence'],
  revisions: [{ id: 'r1', before: '처음 질문', after: '지금 이어갈 질문은 무엇일까?', reason: '자료를 좁혔다', source: 'student', evidenceIds: [], createdAt: '2026-11-28T00:00:00.000Z' }],
};

function flowFixture({ unitId = '01-01', index = 2, recordPatch = {} } = {}) {
  const book = makeBook({ moduleLesson: true });
  const sourceUnit = book.units[0];
  const sourceLesson = sourceUnit.lessons[1];
  const lessonId = `lesson-${unitId}-${index}`;
  const lesson = {
    ...sourceLesson,
    id: lessonId,
    unitId,
    index,
    opener: '자료를 먼저 살펴봅니다.',
    title: `절 ${index} 제목`,
    activity: {
      template: 'layer-compare',
      config: { title: '자료 비교', prompt: '정적 안내 문장', fields: [{ id: 'trade-map', label: '무역 자료에서 찾은 변화' }] },
    },
  };
  const unit = { ...sourceUnit, id: unitId, lessons: [lesson] };
  book.units = [unit];
  const record = {
    ...emptyUnitRecord(unitId),
    questions: [selectedQuestion],
    ...recordPatch,
  };
  const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unitId]: record } }) });
  return { book, unit, lesson, record, storage };
}

function lessonContents({ book, unit, lesson, storage }) {
  return (
    <BookProvider book={book} storage={storage}>
      <LessonReading unit={unit} lesson={lesson} wide selectedId={lesson.steps[0]?.id} onSelect={() => {}} motion="none" />
      <LessonActivity unit={unit} lesson={lesson} />
      <LessonQuestions unit={unit} lesson={lesson} selectedStepId={lesson.steps[0]?.id} />
    </BookProvider>
  );
}

function renderFlow(options) {
  const fixture = flowFixture(options);
  render(lessonContents(fixture));
  return fixture;
}

function saved(storage, unitId = '01-01') {
  return JSON.parse(storage.data[STORAGE_KEY_V4]).units[unitId];
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('question-centered lesson flow', () => {
  it('shows one mapped basic routine and keeps other thinking routines collapsed as choices', () => {
    renderFlow({ index: 2 });

    expect(screen.getByRole('heading', { name: '내 질문으로 자료 읽기' })).toBeTruthy();
    expect(screen.getByText(/루틴이나 활동 응답을 근거 초안에 불러와 확인·수정한 뒤 질문에 붙일 수 있습니다/)).toBeTruthy();
    expect(screen.getByText('현재 선택한 질문')).toBeTruthy();
    expect(within(document.querySelector('.selected-question-context')).getByText('지금 이어갈 질문은 무엇일까?')).toBeTruthy();
    expect(document.querySelectorAll('.routine-card[data-default="true"]')).toHaveLength(2);
    expect(document.querySelector('.routine-card[data-slot="inquiry"][data-default="true"]')).toBeTruthy();
    expect(document.querySelector('details.routine-card[data-slot="opener"]').open).toBe(false);
    expect(document.querySelector('details.routine-card[data-slot="closing"]')).toBeNull();
  });

  it('uses opener in section 1 and keeps inquiry as an optional choice', () => {
    for (const [index, unitId] of ['01-01', '03-01', '02-03'].entries()) {
      const { lesson, storage } = renderFlow({ unitId, index: 1 });
      expect(document.querySelector('.routine-card[data-slot="opener"][data-default="true"]')).toBeTruthy();
      expect(document.querySelector('details.routine-card[data-slot="inquiry"]').open).toBe(false);
      expect(document.querySelector('.routine-card[data-slot="closing"][data-default="true"]')).toBeTruthy();
      expect(lesson.id).toBe(`lesson-${unitId}-1`);
      expect(screen.getAllByRole('heading', { name: '내 질문으로 자료 읽기' })).toHaveLength(1);
      expect(saved(storage, unitId).questions[0].id).toBe('q1');
      cleanup();
    }
  });

  it('requires an explicit data choice or explicit no-data choice for relationship-network QFT evidence', () => {
    const lessonId = 'lesson-03-02-1';
    const routineId = 'parts-people-interactions';
    const { book, unit, lesson, storage } = flowFixture({
      unitId: '03-02', index: 1,
      recordPatch: { lessonFlowState: { [lessonId]: { [routineId]: { relationshipNetwork: {
        nodes: [{ id: 'a', name: '밀 생산지', type: '장소', reality: 'actual' }, { id: 'b', name: '시장', type: '장소', reality: 'actual' }],
        links: [{ id: 'ab', from: 'a', to: 'b', relation: '운송한다', evidence: '학생이 쓴 설명', source: '', basis: 'unassigned', reality: 'unassigned' }],
      } } } } },
    });
    lesson.lessonFlow = { routine: { id: routineId, steps: [] } };
    book.routines.items[routineId] = { id: routineId, name: 'Parts, People, Interactions', nameKo: '요소·사람·상호작용' };
    render(<BookProvider book={book} storage={storage}><LessonQuestions unit={unit} lesson={lesson} selectedStepId="m1" /></BookProvider>);

    fireEvent.click(screen.getByRole('radio', { name: '지금 이어갈 질문은 무엇일까?' }));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:relationship-network:${lessonId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const dataChoice = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(dataChoice.value).toBe('');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);

    fireEvent.change(dataChoice, { target: { value: '__unassigned__' } });
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    const first = saved(storage, '03-02').evidence[0];
    expect(first).not.toHaveProperty('stepId');
    expect(first.sourceRef).toMatchObject({ kind: 'lesson-flow', responseType: 'relationship-network', dataAssignment: 'unassigned', dataStepIds: [] });

    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:relationship-network:${lessonId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    fireEvent.change(screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)'), { target: { value: 'm2' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    expect(saved(storage, '03-02').evidence[1]).toMatchObject({
      stepId: 'm2',
      sourceRef: { kind: 'lesson-flow', responseType: 'relationship-network', dataAssignment: 'selected', dataStepIds: ['m2'] },
    });
  });

  it('keeps fictional relationship-network QFT evidence fictional and unassigned until an explicit choice', () => {
    const lessonId = 'lesson-03-02-1';
    const routineId = 'parts-people-interactions';
    const { book, unit, lesson, storage } = flowFixture({
      unitId: '03-02', index: 1,
      recordPatch: { lessonFlowState: { [lessonId]: { [routineId]: { relationshipNetwork: {
        nodes: [{ id: 'a', name: '가상 농장', type: '장소', reality: 'fictional' }, { id: 'b', name: '가상 시장', type: '장소', reality: 'fictional' }],
        links: [{ id: 'ab', from: 'a', to: 'b', relation: '가상으로 운송한다', evidence: '창작한 경로', source: '', basis: 'hypothesis', reality: 'fictional' }],
      } } } } },
    });
    lesson.lessonFlow = { routine: { id: routineId, steps: [] } };
    book.routines.items[routineId] = { id: routineId, name: 'Parts, People, Interactions', nameKo: '요소·사람·상호작용' };
    render(<BookProvider book={book} storage={storage}><LessonQuestions unit={unit} lesson={lesson} selectedStepId="m1" /></BookProvider>);

    fireEvent.click(screen.getByRole('radio', { name: '지금 이어갈 질문은 무엇일까?' }));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:relationship-network:${lessonId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const dataChoice = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(screen.getByLabelText('근거 초안 · 자료에서 찾은 것').value).toContain('관계망 전체에 가상');
    expect(dataChoice.value).toBe('');
    fireEvent.change(dataChoice, { target: { value: '__unassigned__' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    expect(saved(storage, '03-02').evidence[0]).toMatchObject({
      sourceRef: { kind: 'fictional', responseType: 'relationship-network', contentMode: 'fictional', attribution: 'student-authored', dataAssignment: 'unassigned', dataStepIds: [] },
    });
  });

  it.each([['02-03', 2], ['02-01', 4]])('%s section %i orders selected question, inquiry routine, and expanded activity', (unitId, index) => {
    const { book, unit, lesson, storage } = flowFixture({ unitId, index });
    render(lessonContents({ book, unit, lesson, storage }));

    const activity = document.querySelector('.activity');
    const question = activity.querySelector('.selected-question-context');
    const routine = activity.querySelector('.routine-card[data-slot="inquiry"]');
    const task = activity.querySelector('.activity-task');
    expect(question).toBeTruthy();
    expect(activity.querySelectorAll('.selected-question-context')).toHaveLength(1);
    expect(within(question).getByText('지금 이어갈 질문은 무엇일까?')).toBeTruthy();
    expect(routine).toBeTruthy();
    expect(routine.dataset.default).toBe('true');
    expect(task).toBeTruthy();
    expect(question.compareDocumentPosition(routine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(routine.compareDocumentPosition(task) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(task.closest('details:not([open])')).toBeNull();
    expect(within(task).getByRole('heading', { name: '자료 비교' })).toBeTruthy();
  });

  it('marks fictional activity evidence and displays its source label', () => {
    const lessonId = 'lesson-01-01-2';
    const { book, unit, lesson, storage } = flowFixture({ recordPatch: {
      activityState: { [lessonId]: { notes: { 'trade-map': '가상 활동에서 살핀 내용' } } },
    } });
    lesson.activity.fictional = true;
    render(lessonContents({ book, unit, lesson, storage }));

    expect([...screen.getByLabelText('불러올 응답').options].map((option) => option.textContent)).toContain('가상 상황 활동 · 무역 자료에서 찾은 변화');
    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: 'activity:trade-map' } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const materialPicker = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);
    fireEvent.change(materialPicker, { target: { value: '__unassigned__' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    expect(saved(storage).evidence[0].sourceRef.kind).toBe('fictional');
    expect(saved(storage).evidence[0]).not.toHaveProperty('stepId');
    expect(document.querySelector('.evidence-list').textContent).toContain('가상 상황 활동');
  });

  it('shows the short closing routine expanded in every lesson', () => {
    for (const unitId of ['01-01', '03-01', '02-03']) {
      renderFlow({ unitId, index: 2 });

      expect(document.querySelector('details.routine-card[data-slot="closing"]')).toBeNull();
      expect(document.querySelector('.routine-card[data-slot="closing"][data-default="true"]')).toBeTruthy();
      cleanup();
    }
  });

  it('loads routine and activity responses into an editable draft without changing either source', () => {
    const lessonId = 'lesson-01-01-2';
    const routineAnswer = '주장 루틴의 학생 응답';
    const activityAnswer = '활동 칸에 쓴 학생 응답';
    const { storage } = renderFlow({ recordPatch: {
      routineState: { [lessonId]: { inquiry: { claim: routineAnswer } } },
      activityState: { [lessonId]: { notes: { 'trade-map': activityAnswer } } },
    } });

    const source = screen.getByLabelText('불러올 응답');
    const note = screen.getByLabelText('근거 초안 · 자료에서 찾은 것');
    expect([...source.options].map((option) => option.textContent)).toContain('생각 루틴 · 탐구하기 · 주장');
    expect([...source.options].map((option) => option.textContent)).toContain('활동 · 무역 자료에서 찾은 변화');
    expect([...source.options].map((option) => option.textContent)).not.toContain('정적 안내 문장');

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(source, { target: { value: 'routine:inquiry:claim' } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(note.value).toBe(routineAnswer);
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    fireEvent.change(source, { target: { value: 'activity:trade-map' } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(note.value).toBe(activityAnswer);
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    const record = saved(storage);
    expect(record.routineState[lessonId].inquiry.claim).toBe(routineAnswer);
    expect(record.activityState[lessonId].notes['trade-map']).toBe(activityAnswer);
    expect(record.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ questionId: 'q1', lessonId, note: routineAnswer, sourceRef: { kind: 'routine', lessonId, slot: 'inquiry', fieldId: 'claim' } }),
      expect.objectContaining({ questionId: 'q1', lessonId, note: activityAnswer, sourceRef: { kind: 'activity', lessonId, template: 'layer-compare', fieldId: 'trade-map' } }),
    ]));
  });

  it('includes four-stage routine, source-linked observations, and result as reusable evidence', () => {
    const { book, unit, lesson } = flowFixture();
    lesson.lessonFlow = {
      routine: { id: 'the-3-whys', steps: ['나에게 중요한 이유', '지역의 영향', '세계의 영향'] },
      digital: { result: '질문–근거 카드' },
    };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜' };
    const record = {
      ...emptyUnitRecord(unit.id),
      lessonFlowState: { [lesson.id]: { 'the-3-whys': {
        routineId: 'the-3-whys',
        steps: { 'step-1': '무역은 내 생활과 이어진다.' },
        selectedDataId: 'm2',
        dataNotes: { m2: '자료 m2에서 연도별 변화를 보았다.' },
        result: '질문과 근거를 정리했다.',
      } } },
    };
    const sources = lessonAnswerSources(record, lesson, book);
    expect(sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ text: '무역은 내 생활과 이어진다.', sourceRef: expect.objectContaining({ kind: 'lesson-flow', responseType: 'routine', routineId: 'the-3-whys' }) }),
      expect.objectContaining({ text: '자료 m2에서 연도별 변화를 보았다.', label: expect.stringContaining('m2'), sourceRef: expect.objectContaining({ kind: 'lesson-flow', responseType: 'data-note', dataStepId: 'm2' }) }),
      expect.objectContaining({ text: '질문과 근거를 정리했다.', label: expect.stringContaining('질문–근거 카드'), sourceRef: expect.objectContaining({ kind: 'lesson-flow', responseType: 'result', dataAssignment: 'unassigned' }) }),
    ]));
    expect(sources.find((source) => source.sourceRef.responseType === 'result').sourceRef).not.toHaveProperty('dataStepIds');
  });

  it('reuses saved actual GIS and approximate-radius responses with their distinct source references', () => {
    const { book, unit, lesson } = flowFixture({ unitId: '01-03', index: 3 });
    lesson.id = 'lesson-01-03-3';
    lesson.steps = [
      { id: 'd1', type: 'map', caption: '대피 장소' },
      { id: 'd2', type: 'map', caption: '버스 정류장' },
    ];
    lesson.lessonFlow = { routine: { id: 'claim-support-question', steps: [] }, digital: { result: '후보 카드' } };
    const radius = {
      selectedShelterId: 'shelter-3',
      selectedShelterId: shelterFeatureKey({ name: '삼천초등학교', category: '학교운동장' }),
      selectedShelter: { name: '삼천초등학교', category: '학교운동장' },
      distanceSourceVersion: SHELTER_RADIUS_SOURCE_VERSION,
      radiusMeters: 500,
      layers: { shelters: true, stops: false },
      nearbyStops: [{ id: '185003334', name: '안복수길', dong: '복수동', distanceMeters: 240 }],
      distanceAssumption: 'GeoJSON 경위도를 WGS84로 가정한 근사 직선거리; 원자료 좌표 기준 확인 필요',
      note: '보행 경로와 실제 운영을 추가로 확인한다.',
    };
    const cityKey = actualFeatureKey('city', { name: '도쿄도', country: '일본' });
    const gis = { layers: { cities: false, airports: true }, selectedCity: cityKey, cityAttributes: { name: '도쿄도', country: '일본', popMax: 35676000 }, verifiedSelections: { city: { key: cityKey, sourceVersion: ACTUAL_GIS_SOURCE_VERSION } }, note: '도시와 공항 점을 비교했다.' };
    const record = { ...emptyUnitRecord(unit.id), lessonFlowState: {
      'lesson-01-03-3': { 'claim-support-question': { shelterRadiusActivity: radius } },
      'lesson-01-03-1': { 'parts-purposes-complexities': { actualGisActivity: gis } },
    } };

    const radiusSource = lessonAnswerSources(record, lesson, book).find((source) => source.sourceRef.responseType === 'shelter-radius-activity');
    expect(radiusSource).toMatchObject({
      text: expect.stringContaining('안복수길 약 240m'),
      sourceRef: { lessonId: 'lesson-01-03-3', dataAssignment: 'unassigned', dataStepIds: [] },
    });
    expect(radiusSource.text).toContain('WGS84로 가정한 근사 직선거리');
    expect(radiusSource.text).toContain('반경 안 분석 정류장 1곳');
    expect(radiusSource.text).toContain('지도·목록 표시: 끔');

    const gisLesson = { ...lesson, id: 'lesson-01-03-1', lessonFlow: { routine: { id: 'parts-purposes-complexities', steps: [] } }, steps: [{ id: 'd1', type: 'map', caption: '세계 도시 위치' }, { id: 'd3', type: 'map', caption: '세계 공항 위치' }] };
    const gisSource = lessonAnswerSources(record, gisLesson, book).find((source) => source.sourceRef.responseType === 'actual-gis-activity');
    expect(gisSource).toMatchObject({
      text: expect.stringContaining('켜 둔 레이어: 공항'),
      sourceRef: { dataAssignment: 'selected', dataStepIds: ['d1'] },
    });
  });

  it('attaches an actual GIS source to the specific city or airport material selected in the activity', () => {
    const routineId = 'parts-purposes-complexities';
    const lessonId = 'lesson-01-03-1';
    const flowState = { [lessonId]: { [routineId]: { actualGisActivity: {
      layers: { cities: false, airports: true }, selectedAirport: actualFeatureKey('airport', { name: '하네다 공항', iata: 'HND', location: null }), airportAttributes: { name: '하네다 공항', iata: 'HND', category: '주요 공항', location: null }, verifiedSelections: { airport: { key: actualFeatureKey('airport', { name: '하네다 공항', iata: 'HND', location: null }), sourceVersion: ACTUAL_GIS_SOURCE_VERSION } }, note: '공항 속성을 살폈다.',
    } } } };
    const { book, unit, lesson, storage } = flowFixture({ unitId: '01-03', index: 1, recordPatch: { lessonFlowState: flowState } });
    lesson.id = lessonId;
    lesson.steps = [{ id: 'd1', type: 'map', caption: '세계 도시 위치' }, { id: 'd3', type: 'map', caption: '세계 공항 위치' }];
    lesson.lessonFlow = { routine: { id: routineId, steps: [] }, digital: { result: 'GIS 기록' } };
    book.routines.items[routineId] = { id: routineId, nameKo: '부분·목적·복잡성' };
    render(lessonContents({ book, unit, lesson, storage }));

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:actual-gis-activity:${lessonId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.getByLabelText('어느 자료에서').value).toBe('d3');
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    expect(saved(storage, '01-03').evidence[0]).toMatchObject({
      stepId: 'd3', note: expect.stringContaining('공항 하네다 공항 · HND · 주요 공항'),
      sourceRef: { kind: 'lesson-flow', responseType: 'actual-gis-activity', dataStepIds: ['d3'] },
    });
  });

  it('rejects a shelter ID and snapshot identity absent from the current shelter data registry', () => {
    const routineId = 'claim-support-question';
    const lessonId = 'lesson-01-03-3';
    const absent = { name: '현재 자료에 없는 옛 장소', category: '학교운동장' };
    const radius = {
      selectedShelterId: shelterFeatureKey(absent), selectedShelter: absent,
      distanceSourceVersion: SHELTER_RADIUS_SOURCE_VERSION, radiusMeters: 500,
      nearbyStops: [{ id: 'stale-stop', name: '옛 정류장', distanceMeters: 120 }],
    };
    const lesson = { id: lessonId, steps: [{ id: 'd1', type: 'map' }, { id: 'd2', type: 'map' }], lessonFlow: { routine: { id: routineId, steps: [] } } };
    const record = { lessonFlowState: { [lessonId]: { [routineId]: { shelterRadiusActivity: radius } } } };
    expect(isVerifiedShelterRadiusAnalysis(radius)).toBe(false);
    expect(lessonAnswerSources(record, lesson, { routines: { items: {} } }).some((source) => source.sourceRef.responseType === 'shelter-radius-activity')).toBe(false);
  });

  it('requires an explicit QFT material link for the shelter-radius comparison', () => {
    const routineId = 'claim-support-question';
    const lessonId = 'lesson-01-03-3';
    const radius = { selectedShelterId: shelterFeatureKey({ name: '삼천초등학교', category: '학교운동장' }), selectedShelter: { name: '삼천초등학교', category: '학교운동장' }, distanceSourceVersion: SHELTER_RADIUS_SOURCE_VERSION, radiusMeters: 500, nearbyStops: [{ id: 'stop-1', name: '안복수길', distanceMeters: 240 }], distanceAssumption: 'WGS84 가정, 검증 필요' };
    const { book, unit, lesson, storage } = flowFixture({ unitId: '01-03', index: 3, recordPatch: { lessonFlowState: { [lessonId]: { [routineId]: { shelterRadiusActivity: radius } } } } });
    lesson.id = lessonId;
    lesson.routines = {};
    lesson.steps = [{ id: 'd1', type: 'map', caption: '대피 장소' }, { id: 'd2', type: 'map', caption: '버스 정류장' }];
    lesson.lessonFlow = { routine: { id: routineId, steps: [] }, digital: { result: '후보 카드' } };
    book.routines.items[routineId] = { id: routineId, nameKo: '주장·근거·질문' };
    render(lessonContents({ book, unit, lesson, storage }));

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:shelter-radius-activity:${lessonId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const materialPicker = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(materialPicker.value).toBe('');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);
    fireEvent.change(materialPicker, { target: { value: 'd2' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    expect(saved(storage, '01-03').evidence[0]).toMatchObject({
      stepId: 'd2', note: expect.stringContaining('안복수길 약 240m'),
      sourceRef: { kind: 'lesson-flow', responseType: 'shelter-radius-activity', dataAssignment: 'unassigned' },
    });
  });

  it('loads external source notes as QFT evidence with an external URL reference and no internal step id', () => {
    const routineId = 'the-3-whys';
    const lessonId = 'lesson-01-01-2';
    const url = 'https://netherlands.iom.int/en/great-stories/voluntary-return/at-least-here-i-am-somebody';
    const source = { id: 'iom-return-story', label: 'IOM · At Least Here, I Am Somebody (영문)', url, note: 'Inês 가명 사례' };
    const { book, unit, lesson, storage } = flowFixture({ recordPatch: { lessonFlowState: { [lessonId]: { [routineId]: { routineId, externalSourceNotes: { [source.id]: '원문에서 별도로 확인한 사실' } } } } } });
    lesson.lessonFlow = { routine: { id: routineId, steps: ['생각한다'] }, data: { sourceLinks: [source] }, digital: { result: '카드' } };
    book.routines.items[routineId] = { id: routineId, name: 'The 3 Whys', nameKo: '세 가지 왜' };
    const sources = lessonAnswerSources(saved(storage), lesson, book);
    expect(sources).toContainEqual(expect.objectContaining({
      label: expect.stringContaining(source.label),
      text: '원문에서 별도로 확인한 사실',
      sourceRef: expect.objectContaining({ kind: 'lesson-flow', responseType: 'external-source-note', externalSourceId: source.id, externalSourceUrl: url, externalSourceLabel: source.label }),
    }));
    const legacySources = lessonAnswerSources({ lessonFlowState: { [lessonId]: { [routineId]: { externalSourceNotes: '이전 형식의 단일 외부 메모' } } } }, lesson, book);
    expect(legacySources).toContainEqual(expect.objectContaining({
      text: '이전 형식의 단일 외부 메모',
      sourceRef: expect.objectContaining({ externalSourceId: source.id, externalSourceUrl: url }),
    }));

    render(lessonContents({ book, unit, lesson, storage }));
    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:external-source-note:${source.id}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.getByText(/내부 자료 ID와 연결되지 않은 외부 출처/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    expect(saved(storage).evidence[0]).toMatchObject({ note: '원문에서 별도로 확인한 사실', sourceRef: { kind: 'lesson-flow', responseType: 'external-source-note', externalSourceId: source.id, externalSourceUrl: url, externalSourceLabel: source.label } });
    expect(saved(storage).evidence[0]).not.toHaveProperty('stepId');
  });

  it('attaches a selected data observation to the same material id it came from', () => {
    const routineId = 'the-3-whys';
    const lessonId = 'lesson-01-01-2';
    const flowState = { [lessonId]: { [routineId]: {
      routineId,
      steps: { 'step-1': '첫 루틴 응답' },
      selectedDataId: 'm2',
      dataNotes: { m2: 'm2 자료의 관찰' },
      result: '결과물',
    } } };
    const { book, unit, lesson, storage } = flowFixture({ recordPatch: { lessonFlowState: flowState } });
    lesson.lessonFlow = { routine: { id: routineId, steps: ['나에게', '지역에', '세계에'] }, digital: { result: '카드' } };
    book.routines.items[routineId] = { id: routineId, name: 'The 3 Whys', nameKo: '세 가지 왜' };
    render(lessonContents({ book, unit, lesson, storage }));

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    const source = screen.getByLabelText('불러올 응답');
    fireEvent.change(source, { target: { value: 'lesson-flow:data-note:m2' } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.getByLabelText('어느 자료에서').value).toBe('m2');
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    const evidence = saved(storage).evidence[0];
    expect(evidence).toMatchObject({
      note: 'm2 자료의 관찰', stepId: 'm2',
      sourceRef: { kind: 'lesson-flow', responseType: 'data-note', routineId, dataStepId: 'm2' },
    });
  });

  it('keeps a result source unassigned even when data notes exist and requires an explicit evidence material', () => {
    const routineId = 'the-3-whys';
    const lessonId = 'lesson-01-01-2';
    const flowState = { [lessonId]: { [routineId]: {
      routineId, steps: { 'step-1': '루틴 응답' }, selectedDataId: 'm2',
      dataNotes: { m1: '관찰 1', m2: '관찰 2' }, result: '질문–근거 결과물',
    } } };
    const { book, unit, lesson, storage } = flowFixture({ recordPatch: { lessonFlowState: flowState } });
    lesson.lessonFlow = { routine: { id: routineId, steps: ['나에게'] }, digital: { result: '질문–근거 카드' } };
    book.routines.items[routineId] = { id: routineId, name: 'The 3 Whys', nameKo: '세 가지 왜' };
    render(lessonContents({ book, unit, lesson, storage }));

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: `lesson-flow:result:${routineId}` } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const materialPicker = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(materialPicker.value).toBe('');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);
    fireEvent.change(materialPicker, { target: { value: 'm1' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    expect(saved(storage).evidence[0]).toMatchObject({
      stepId: 'm1',
      sourceRef: { kind: 'lesson-flow', responseType: 'result', dataAssignment: 'unassigned' },
    });
    expect(saved(storage).evidence[0].sourceRef).not.toHaveProperty('dataStepIds');
  });

  it('drops the loaded answer source reference when the student edits its text', () => {
    const lessonId = 'lesson-01-01-2';
    const activityAnswer = '활동 칸에 쓴 학생 응답';
    const { storage } = renderFlow({ recordPatch: {
      activityState: { [lessonId]: { notes: { 'trade-map': activityAnswer } } },
    } });

    fireEvent.click(screen.getByLabelText('지금 이어갈 질문은 무엇일까?'));
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: 'activity:trade-map' } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const note = screen.getByLabelText('근거 초안 · 자료에서 찾은 것');
    fireEvent.change(note, { target: { value: '학생이 내용을 다시 쓴 근거' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));

    expect(saved(storage).evidence[0]).toMatchObject({ note: '학생이 내용을 다시 쓴 근거' });
    expect(saved(storage).evidence[0]).not.toHaveProperty('sourceRef');
  });

  it('uses the question-centered activity heading and preserves the expanded core task on every unit', () => {
    const { book, unit, lesson, storage } = flowFixture({ unitId: '02-01', index: 2 });
    render(lessonContents({ book, unit, lesson, storage }));
    expect(screen.getByRole('heading', { name: '내 질문으로 자료 읽기' })).toBeTruthy();
    expect(document.querySelector('.routine-card[data-slot="inquiry"]')).toBeTruthy();
    expect(document.querySelector('.activity .activity-task')).toBeTruthy();
    expect(within(document.querySelector('.activity .activity-task')).getByRole('heading', { name: '자료 비교' })).toBeTruthy();
    expect(screen.queryByText('더 살펴보기(선택)')).toBeNull();
  });
});

describe('opening and closing labels', () => {
  it('uses question-centered opening stage labels for every unit', () => {
    const book = makeBook();
    const unit = book.units[0];
    unit.opening.focus.step = { ...unit.opening.focus.step, type: 'text' };
    const record = { ...emptyUnitRecord('01-01'), stageTimes: { rules: 't', produce: 't', improve: 't', prioritize: 't' } };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    render(<BookProvider book={book} storage={storage}><UnitOpening unit={unit} /></BookProvider>);

    expect(screen.getByRole('heading', { name: '자료 활용 계획 세우기' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4. 이어갈 질문' }));
    expect(screen.getByRole('heading', { name: '이어갈 질문 고르기' })).toBeTruthy();
  });

  it('uses question-centered closing wording and keeps malformed saved text intact', () => {
    const book = makeBook();
    const unit = book.units[0];
    const malformed = { old: 'saved value' };
    const record = {
      ...emptyUnitRecord('01-01'),
      questions: [selectedQuestion],
      revisedQuestion: malformed,
      stageTimes: { explain: 't' },
    };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
    render(<BookProvider book={book} storage={storage}><UnitClosing unit={unit} /></BookProvider>);

    expect(screen.getByText(/자료를 살펴본 지금/)).toBeTruthy();
    expect(saved(storage).revisedQuestion).toEqual(malformed);
  });
});
