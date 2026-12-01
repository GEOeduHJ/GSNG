import { describe, expect, it } from 'vitest';
import { STORAGE_KEY_V4, createStore, emptyUnitRecord, migrateV3, normalizeUnitRecord } from '../src/storage/unitRecords.js';
import { buildResultFile, parseResultFile, resultFileName } from '../src/storage/resultFile.js';
import { newQuestion, lessonBornQuestions } from '../src/book/qft/questions.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; },
    data,
  };
}

const throwingStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
};

const V3_KEY = 'world-citizenship-geography-digital-textbook-v2';

describe('createStore', () => {
  it('survives throwing storage', () => {
    const store = createStore(throwingStorage);
    const loaded = store.load();
    expect(loaded.available).toBe(false);
    expect(loaded.units).toEqual({});
    expect(store.save({ '01-01': emptyUnitRecord('01-01') })).toBe(false);
  });

  it('treats missing storage as unavailable', () => {
    expect(createStore(null).load().available).toBe(false);
  });

  it('round-trips units through storage', () => {
    const storage = memoryStorage();
    const store = createStore(storage);
    const record = {
      ...emptyUnitRecord('01-01'),
      displayName: '3번',
      recordId: 'opaque-record-id',
      prioritySnapshot: { questions: [{ questionId: 'q1', text: '당시 질문' }], reason: '자료로 답할 수 있어서', createdAt: '2026-11-27T00:00:00.000Z' },
      externalAiOpenings: [{ openedAt: '2026-11-27T00:01:00.000Z', selection: { questions: [{ questionId: 'q1', text: '당시 질문' }], reason: '자료로 답할 수 있어서' } }],
      questions: [newQuestion('처음 질문')],
    };
    expect(store.save({ '01-01': record })).toBe(true);
    expect(JSON.parse(storage.data[STORAGE_KEY_V4]).version).toBe(4);
    expect(createStore(storage).load()).toEqual({ units: { '01-01': record }, available: true });
  });

  it('migrates v3 records when no v4 data exists and keeps the v3 key', () => {
    const v3 = { version: 3, records: { '12세지01-01': { questions: [{ id: 'q1', text: '왜?', classification: '열린', convertedType: '', convertedText: '', selectedVersion: 'original', selected: true }], evidencePlan: '통계 보기', evidenceItems: [{ questionId: 'q1', observation: '무역 비중 증가' }], claim: '주장', reasoning: '추론', reflection: '성찰' } } };
    const storage = memoryStorage({ [V3_KEY]: JSON.stringify(v3) });
    const { units } = createStore(storage).load();
    expect(units['01-01'].questions[0]).toMatchObject({ id: 'q1', text: '왜?', selected: true, conceptTags: [] });
    expect(storage.data[V3_KEY]).toBeDefined();
  });
});

describe('migrateV3', () => {
  it('maps module codes and renamed fields', () => {
    const migrated = migrateV3({ version: 3, records: { '12세지01-01': { questions: [], evidencePlan: '계획', evidenceItems: [{ questionId: 'q1', observation: '관찰' }], claim: 'c', reasoning: 'r', reflection: 'f' } } });
    const record = migrated['01-01'];
    expect(record.unitId).toBe('01-01');
    expect(record.nextStepPlan).toBe('계획');
    expect(record.evidence).toEqual([{ id: 'migrated-01-01-1', questionId: 'q1', lessonId: null, stepId: null, note: '관찰' }]);
    expect(record.explanation).toEqual({ questionId: '', claim: 'c', reasoning: 'r', evidenceIds: [] });
    expect(record.reflection).toBe('f');
  });
});

describe('result files', () => {
  const unit = { id: '01-01', title: '세계화와 세계시민' };

  it('sanitizes display names in file names', () => {
    expect(resultFileName({ displayName: '김 하/나' }, '01-01')).toBe('gsng-01-01-김_하_나.json');
    expect(resultFileName({ displayName: '' }, '01-01')).toBe('gsng-01-01-학생.json');
    expect(resultFileName({ displayName: '  ' }, '01-01')).toBe('gsng-01-01-학생.json');
  });

  it('builds a versioned result file', () => {
    const file = buildResultFile({ ...emptyUnitRecord('01-01'), displayName: '7번' }, unit, new Date('2026-11-27T01:02:03Z'));
    expect(file).toMatchObject({ schema: 'gsng-unit-result', schemaVersion: 1, exportedAt: '2026-11-27T01:02:03.000Z', unitId: '01-01', unitTitle: '세계화와 세계시민', displayName: '7번' });
    expect(file.activityState).toEqual({});
  });

  it('round-trips through JSON', () => {
    const file = buildResultFile({ ...emptyUnitRecord('01-01'), displayName: 'a' }, unit, new Date('2026-11-27T00:00:00Z'));
    expect(parseResultFile(JSON.stringify(file))).toEqual({ ok: true, value: file });
  });

  it('rejects a result file with duplicate question ids', () => {
    const file = buildResultFile({
      ...emptyUnitRecord('01-01'),
      questions: [{ id: 'q1', text: '첫 질문' }, { id: 'q1', text: '다른 질문' }],
    }, unit);

    expect(parseResultFile(JSON.stringify(file))).toEqual({ ok: false, reason: 'bad-shape' });
  });

  it('rejects broken or foreign files', () => {
    expect(parseResultFile('x')).toEqual({ ok: false, reason: 'not-json' });
    expect(parseResultFile('{"schema":"other"}')).toEqual({ ok: false, reason: 'wrong-schema' });
    expect(parseResultFile('null')).toEqual({ ok: false, reason: 'wrong-schema' });
    expect(parseResultFile('{"schema":"gsng-unit-result","schemaVersion":2}')).toEqual({ ok: false, reason: 'unsupported-version' });
  });
});

describe('lesson-born questions', () => {
  const unit = { id: '03-01', title: '인구' };
  it('keeps fromLessonId through normalize and result-file round trip', () => {
    const record = normalizeUnitRecord('03-01', { questions: [newQuestion('왜 줄까?', { fromLessonId: 'lesson-03-01-2' })] });
    expect(record.questions[0].fromLessonId).toBe('lesson-03-01-2');
    const parsed = parseResultFile(JSON.stringify(buildResultFile(record, unit, new Date('2026-11-27T00:00:00Z'))));
    expect(parsed.ok).toBe(true);
    expect(parsed.value.questions[0].fromLessonId).toBe('lesson-03-01-2');
  });
  it('defaults fromLessonId to null for old records', () => {
    expect(normalizeUnitRecord('03-01', { questions: [{ id: 'a', text: 'x' }] }).questions[0].fromLessonId).toBeNull();
  });
  it('lists filled lesson-born questions, optionally for one lesson', () => {
    const record = { questions: [newQuestion('가', { fromLessonId: 'l1' }), newQuestion('나', { fromLessonId: 'l2' }), newQuestion('다'), newQuestion('  ', { fromLessonId: 'l1' })] };
    expect(lessonBornQuestions(record).map((q) => q.text)).toEqual(['가', '나']);
    expect(lessonBornQuestions(record, 'l2').map((q) => q.text)).toEqual(['나']);
  });
});

describe('routine state', () => {
  it('normalizes routineState to an object', () => {
    expect(normalizeUnitRecord('01-01', { routineState: 'x' }).routineState).toEqual({});
    expect(normalizeUnitRecord('01-01', { routineState: { l1: { opener: { see: 'a' } }, l2: 'bad' } }).routineState).toEqual({ l1: { opener: { see: 'a' } } });
  });
});

describe('lesson flow state', () => {
  it('normalizes four-stage responses without overwriting prior routine slots', () => {
    const response = { routineId: 'the-3-whys', steps: { 'step-1': '새 응답' }, dataNote: '관찰', result: '카드' };
    const record = normalizeUnitRecord('01-01', {
      routineState: { 'lesson-01-01-1': { inquiry: { think: '이전 응답' } } },
      lessonFlowState: { 'lesson-01-01-1': { 'the-3-whys': response }, broken: 'skip' },
    });
    expect(record.lessonFlowState).toEqual({ 'lesson-01-01-1': { 'the-3-whys': response } });
    expect(record.routineState['lesson-01-01-1'].inquiry.think).toBe('이전 응답');
  });
});

describe('refine state', () => {
  it('defaults refineState to an object, drops non-object values, and keeps old activityState', () => {
    expect(normalizeUnitRecord('01-01', {}).refineState).toEqual({});
    expect(normalizeUnitRecord('01-01', { refineState: 'invalid', activityState: { 'lesson-01-01-1': { old: true } } })).toMatchObject({
      refineState: {}, activityState: { 'lesson-01-01-1': { old: true } },
    });
    expect(normalizeUnitRecord('01-01', { refineState: { 'lesson-01-01-1': { tab: 2 }, broken: 'invalid' } }).refineState).toEqual({ 'lesson-01-01-1': { tab: 2 } });
  });

  it('exports refineResponses and reads older files without them', () => {
    const record = { ...emptyUnitRecord('01-01'), refineState: { 'lesson-01-01-1': { tab: 2, aiAnswer: '답' } } };
    const file = buildResultFile(record, { id: '01-01', title: '세계화' }, new Date('2026-11-27T00:00:00Z'));
    expect(file).toMatchObject({ schemaVersion: 1, refineResponses: record.refineState });
    expect(parseResultFile(JSON.stringify(file)).ok).toBe(true);

    delete file.refineResponses;
    expect(parseResultFile(JSON.stringify(file)).ok).toBe(true);
  });

  it('accepts valid refine question metadata and rejects malformed values', () => {
    const record = {
      ...emptyUnitRecord('01-01'),
      questions: [{ id: 'q1', text: '다듬은 질문', refinedFrom: { questionId: null, text: '처음 질문', origin: 'student' }, refineChanges: ['장소가 구체화되었다'] }],
    };
    const file = buildResultFile(record, { id: '01-01', title: '세계화' });
    expect(parseResultFile(JSON.stringify(file)).ok).toBe(true);
    expect(parseResultFile(JSON.stringify({ ...file, refineResponses: 'x' }))).toEqual({ ok: false, reason: 'bad-shape' });
    expect(parseResultFile(JSON.stringify({ ...file, questions: [{ ...record.questions[0], refinedFrom: { questionId: 3, text: '처음 질문', origin: 'student' } }] }))).toEqual({ ok: false, reason: 'bad-shape' });
  });
});

describe('result file routine fields', () => {
  const unit = { id: '01-01', title: '세계화' };
  const at = new Date('2026-11-27T00:00:00Z');
  it('exports routineResponses and activityState', () => {
    const record = { ...emptyUnitRecord('01-01'), routineState: { 'lesson-01-01-2': { opener: { see: '본 것' } } }, activityState: { 'lesson-01-01-2': { sorted: { a: 'x' } } } };
    const file = buildResultFile(record, unit, at);
    expect(file.routineResponses).toEqual(record.routineState);
    expect(file.activityState).toEqual(record.activityState);
    expect(parseResultFile(JSON.stringify(file)).ok).toBe(true);
  });
  it('preserves lesson-flow evidence source references and source-specific notes', () => {
    const sourceRef = { kind: 'lesson-flow', responseType: 'data-note', lessonId: 'lesson-01-01-2', routineId: 'the-3-whys', dataStepId: 'm2' };
    const record = {
      ...emptyUnitRecord('01-01'),
      lessonFlowState: { 'lesson-01-01-2': { 'the-3-whys': { selectedDataId: 'm2', dataLabels: { m2: 'm2 그래프' }, dataNotes: { m2: '관찰' }, result: '카드' } } },
      evidence: [
        { id: 'e-flow', questionId: 'q1', lessonId: 'lesson-01-01-2', stepId: 'm2', note: '관찰', sourceRef },
        { id: 'e-flow-result', questionId: 'q1', lessonId: 'lesson-01-01-2', stepId: 'm1', note: '새 결과물 초안', sourceRef: { kind: 'lesson-flow', responseType: 'result', lessonId: 'lesson-01-01-2', routineId: 'the-3-whys', dataAssignment: 'unassigned' } },
        { id: 'e-legacy-result', questionId: 'q1', lessonId: 'lesson-01-01-2', stepId: 'm1', note: '옛 결과물', sourceRef: { kind: 'lesson-flow', responseType: 'result', lessonId: 'lesson-01-01-2', routineId: 'the-3-whys', dataStepIds: ['m1', 'm2'], dataLabels: { m1: 'm1 그래프', m2: 'm2 그래프' } } },
      ],
    };
    const file = buildResultFile(record, unit, at);
    const parsed = parseResultFile(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    expect(parsed.value.lessonFlowResponses).toEqual(record.lessonFlowState);
    expect(parsed.value.evidence[0].sourceRef).toEqual(sourceRef);
    expect(parsed.value.evidence[1].sourceRef).toEqual({ kind: 'lesson-flow', responseType: 'result', lessonId: 'lesson-01-01-2', routineId: 'the-3-whys', dataAssignment: 'unassigned' });
    expect(parsed.value.evidence[2].sourceRef.dataStepIds).toEqual(['m1', 'm2']);
  });
  it('normalizes imported photo annotation JSON and isolates state from a different photo', () => {
    const file = buildResultFile(emptyUnitRecord('02-03'), { id: '02-03', title: '자연환경과 문화' }, at);
    file.lessonFlowResponses = {
      'lesson-02-03-2': { 'looking-ten-times-two': { photoAnnotation: {
        photoId: 'mahabodhi-bodh-gaya', zoom: 99,
        annotations: [null, '문자', { x: 25, y: 50, observation: 42 }, { id: 'valid', x: 25, y: 50, observation: '관찰', interpretation: '해석' }],
      } } },
      'lesson-02-02-3': { 'beauty-and-truth': { photoAnnotation: {
        photoId: 'mahabodhi-bodh-gaya', zoom: 2, annotations: [{ id: 'stale', x: 50, y: 50, observation: '다른 사진', interpretation: '' }],
      } } },
    };
    const parsed = parseResultFile(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    expect(parsed.value.lessonFlowResponses['lesson-02-03-2']['looking-ten-times-two'].photoAnnotation).toEqual({
      photoId: 'mahabodhi-bodh-gaya', zoom: 2.5,
      annotations: [{ id: 'valid', x: 25, y: 50, observation: '관찰', interpretation: '해석' }],
      quarantine: [
        { reason: 'invalid-zoom', raw: 99 },
        { reason: 'invalid-annotation', index: 0, raw: null },
        { reason: 'invalid-annotation', index: 1, raw: '문자' },
        { reason: 'invalid-annotation', index: 2, raw: { x: 25, y: 50, observation: 42 } },
      ],
    });
    const isolated = parsed.value.lessonFlowResponses['lesson-02-02-3']['beauty-and-truth'].photoAnnotation;
    expect(isolated).toMatchObject({ photoId: 'sagarmatha-lobuche-gorak-shep', zoom: 1, annotations: [], quarantine: [{ reason: 'different-photo' }] });
    expect(isolated.quarantine[0].raw).toEqual({
      photoId: 'mahabodhi-bodh-gaya', zoom: 2, annotations: [{ id: 'stale', x: 50, y: 50, observation: '다른 사진', interpretation: '' }],
    });
    const reexported = parseResultFile(JSON.stringify(buildResultFile({
      ...emptyUnitRecord('02-03'), lessonFlowState: parsed.value.lessonFlowResponses,
    }, { id: '02-03', title: '자연환경과 문화' }, at)));
    expect(reexported.value.lessonFlowResponses['lesson-02-03-2']['looking-ten-times-two'].photoAnnotation.quarantine).toEqual(
      parsed.value.lessonFlowResponses['lesson-02-03-2']['looking-ten-times-two'].photoAnnotation.quarantine,
    );
    expect(reexported.value.lessonFlowResponses['lesson-02-02-3']['beauty-and-truth'].photoAnnotation.quarantine[0].raw).toEqual(isolated.quarantine[0].raw);
  });
  it('reads old files without the new fields', () => {
    const file = buildResultFile(emptyUnitRecord('01-01'), unit, at);
    delete file.routineResponses; delete file.activityState;
    expect(parseResultFile(JSON.stringify(file)).ok).toBe(true);
  });
  it('rejects non-object routineResponses as bad-shape', () => {
    const file = { ...buildResultFile(emptyUnitRecord('01-01'), unit, at), routineResponses: ['x'] };
    expect(parseResultFile(JSON.stringify(file))).toEqual({ ok: false, reason: 'bad-shape' });
  });
});
