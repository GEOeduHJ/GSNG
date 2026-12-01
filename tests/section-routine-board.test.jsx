import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import LessonSpread from '../src/book/lesson/LessonSpread.jsx';
import SectionRoutineBoard from '../src/book/lesson/SectionRoutineBoard.jsx';
import TeacherPage from '../src/teacher/TeacherPage.jsx';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';
import { emptyUnitRecord, STORAGE_KEY_V4 } from '../src/storage/unitRecords.js';
import { makeBook, memoryStorage } from './fixtures/book.js';
import { createSectionBoard, sectionBoardAnswer, sectionBoardAiContext, upgradeSectionBoard } from '../src/book/lesson/sectionBoardModel.js';

afterEach(cleanup);

function renderControlledBoard(lessonId) {
  let value;
  let view;
  const save = (next) => {
    value = next;
    view.rerender(<SectionRoutineBoard lessonId={lessonId} value={value} onChange={save} />);
  };
  view = render(<SectionRoutineBoard lessonId={lessonId} value={value} onChange={save} />);
  return view;
}

describe('section routine boards', () => {
  it('does not expose untouched templates, unassigned months, or blank default reasons as student evidence', () => {
    for (const lessonId of ['lesson-01-01-2', 'lesson-02-02-4', 'lesson-02-03-3', 'lesson-04-02-2', 'lesson-02-01-2', 'lesson-02-01-4']) {
      expect(sectionBoardAnswer(lessonId, createSectionBoard(lessonId))).toBeNull();
    }
    const tug = createSectionBoard('lesson-02-02-4');
    tug.developmentReasons.push({ id: 'blank', reason: '', strength: 'medium', evidence: '', position: 2, strengthEdited: false, positionEdited: false });
    expect(sectionBoardAnswer('lesson-02-02-4', tug)).toBeNull();
  });

  it('upgrades a legacy climate board while preserving its criteria, place notes, and decision', () => {
    const legacy = { type: 'climate-responsibility', contextMode: 'fictional', criteria: ['역사적 기여'], places: [{ id: 'x', label: '지역 X', perCapita: { value: '기존값', evidence: '기존 출처' }, cumulative: { value: '', evidence: '' }, capability: { value: '', evidence: '' } }], decision: '기존 선택', rationale: '기존 이유' };
    const upgraded = upgradeSectionBoard('lesson-04-02-2', legacy);
    expect(upgraded.status).toBe('upgraded');
    expect(upgraded.value).toMatchObject({ claim: '', claimant: '', situation: '', perspectives: [], reassessedClaim: '', reassessmentReason: '' });
    expect(upgraded.value).toMatchObject({ criteria: legacy.criteria, places: legacy.places, decision: legacy.decision, rationale: legacy.rationale });
    expect(sectionBoardAnswer('lesson-04-02-2', upgraded.value)).toBeTruthy();
  });

  it('includes only student-entered board content in the optional AI context', () => {
    const board = createSectionBoard('lesson-02-03-3');
    board.cards[0].choice = '행사 시간 조정';
    const context = sectionBoardAiContext('lesson-02-03-3', board);
    expect(context).toContain('행사 시간 조정');
    expect(context).toContain('가상');
    expect(context).not.toContain('행사 참여를 망설이는 학생');
    expect(context).not.toContain('행사 준비에 참여하는 학생');
  });

  it('filters legacy perspective template roles but includes the same text when explicitly entered on a current board', () => {
    const legacy = createSectionBoard('lesson-02-03-3');
    delete legacy.schemaVersion;
    legacy.cards = [
      { id: 'a', role: '행사 참여를 망설이는 학생', concern: '', choice: '', rationale: '' },
      { id: 'b', role: '행사 준비에 참여하는 학생', concern: '', choice: '', rationale: '' },
      { id: 'c', role: '행사 담당자', concern: '', choice: '', rationale: '' },
    ];
    expect(sectionBoardAnswer('lesson-02-03-3', legacy)).toBeNull();
    const current = createSectionBoard('lesson-02-03-3');
    current.cards[0].role = '행사 담당자';
    current.cards[0].roleEdited = true;
    expect(sectionBoardAnswer('lesson-02-03-3', current).text).toContain('관점 카드 1 역할: 행사 담당자');
  });

  it('does not show a valid untouched board as a teacher answer or malformed raw JSON', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-02-03-3';
    lesson.lessonFlow = { routine: { id: 'circle-of-viewpoints', steps: ['관점'] } };
    const board = createSectionBoard(lesson.id);
    const file = JSON.stringify(buildResultFile({ ...emptyUnitRecord('01-01'), displayName: '빈 보드 학생', lessonFlowState: { [lesson.id]: { 'circle-of-viewpoints': { sectionBoard: board } } } }, book.units[0]));
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([file], 'empty-board.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('빈 보드 학생'));
    expect(screen.queryByRole('heading', { name: /가상 학교 행사 관점 카드 · 전체 읽기/ })).toBeNull();
    expect(screen.queryByRole('region', { name: '읽을 수 없는 구조 보드 원본' })).toBeNull();
  });

  it('keeps blank climate perspectives out of answers and removes a deleted authored perspective', () => {
    const lessonId = 'lesson-04-02-2';
    const lesson = { id: lessonId, title: '환경 문제 해결', lessonFlow: { routine: { id: 'true-for-who' } } };
    const book = { routines: { items: {} } };
    let board = createSectionBoard(lessonId);
    let view;
    const save = (next) => { board = next; view.rerender(<SectionRoutineBoard lessonId={lessonId} value={board} onChange={save} />); };
    view = render(<SectionRoutineBoard lessonId={lessonId} value={board} onChange={save} />);
    fireEvent.click(screen.getByRole('button', { name: '다른 이해관계자 추가' }));
    expect(sectionBoardAnswer(lessonId, board)).toBeNull();
    fireEvent.change(screen.getByLabelText('다른 관점 1 이해관계자'), { target: { value: '가상 역할 C' } });
    fireEvent.change(screen.getByLabelText('다른 관점 1 이유'), { target: { value: '학생이 작성한 이유' } });
    const answer = sectionBoardAnswer(lessonId, board);
    expect(answer.text).toContain('가상 역할 C');
    expect(answer.text).toContain('학생이 작성한 이유');
    fireEvent.click(screen.getByRole('button', { name: '다른 관점 삭제' }));
    expect(board.perspectives).toEqual([]);
    expect(sectionBoardAnswer(lessonId, board)).toBeNull();
    expect(lessonAnswerSources({ lessonFlowState: { [lessonId]: { 'true-for-who': { sectionBoard: board } } } }, lesson, book)).toEqual([]);
  });

  it('keeps blank defaults out of sources after item addition, and removes deleted tug reasons', () => {
    const lesson = { id: 'lesson-02-02-4', title: '지형의 지속가능한 활용', lessonFlow: { routine: { id: 'tug-of-war' } } };
    const book = { routines: { items: {} } };
    let board = createSectionBoard(lesson.id);
    let view;
    const save = (next) => { board = next; view.rerender(<SectionRoutineBoard lessonId={lesson.id} value={board} onChange={save} />); };
    view = render(<SectionRoutineBoard lessonId={lesson.id} value={board} onChange={save} />);
    fireEvent.click(screen.getByRole('button', { name: '개발·이용 이유 추가' }));
    expect(sectionBoardAnswer(lesson.id, board)).toBeNull();
    fireEvent.change(screen.getByLabelText('개발·이용 쪽 이유 1'), { target: { value: '개발 측 학생 이유' } });
    expect(sectionBoardAnswer(lesson.id, board).text).toContain('개발 측 학생 이유');
    expect(sectionBoardAnswer(lesson.id, board).text).not.toContain('중간');
    fireEvent.change(screen.getByLabelText('개발·이용 이유 1의 강도'), { target: { value: 'high' } });
    expect(sectionBoardAnswer(lesson.id, board).text).toContain('개발·이용 이유 1 강도: high');
    const position = screen.getByLabelText('개발·이용 이유 1의 줄 위 위치');
    expect(position.value).toBe('4');
    fireEvent.keyDown(position, { key: 'ArrowLeft' });
    expect(board.developmentReasons[0].position).toBe(3);
    const marker = screen.getByText('개발 측 학생 이유', { selector: 'strong' }).closest('.tug-reason-marker');
    expect(marker.style.marginLeft).toBe('7%');
    fireEvent.click(screen.getByRole('button', { name: '이 이유 삭제' }));
    expect(board.developmentReasons).toEqual([]);
    expect(sectionBoardAnswer(lesson.id, board)).toBeNull();
    expect(lessonAnswerSources({ lessonFlowState: { [lesson.id]: { 'tug-of-war': { sectionBoard: board } } } }, lesson, book)).toEqual([]);
  });

  it('preserves a malformed board through result JSON and teacher import without rendering it as markup', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-01-01-2';
    lesson.title = '지역 대응';
    lesson.lessonFlow = { routine: { id: 'options-diamond', steps: ['선택'] }, digital: { result: '선택 카드' } };
    const malformed = { type: 'options-diamond', oppositeA: '<script>unsafe()</script>', opaque: { keep: true } };
    const fileText = JSON.stringify(buildResultFile({ ...emptyUnitRecord('01-01'), displayName: '오류 보존 학생', lessonFlowState: { [lesson.id]: { 'options-diamond': { sectionBoard: malformed } } } }, book.units[0]));
    const parsed = parseResultFile(fileText);
    expect(parsed.value.lessonFlowResponses[lesson.id]['options-diamond'].sectionBoard).toEqual(malformed);
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([fileText], 'malformed.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('오류 보존 학생'));
    expect(screen.getByRole('region', { name: '읽을 수 없는 구조 보드 원본' }).textContent).toContain(JSON.stringify(malformed));
    expect(document.querySelector('script')).toBeNull();
  });

  it('includes authored climate claim, stakeholder reasons, and reassessment in QFT and teacher readback', async () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[1], id: 'lesson-04-02-2', index: 2, title: '환경 문제 해결의 어려움', lessonFlow: { routine: { id: 'true-for-who', steps: ['주장을 읽는다'], dataStatus: '실제 배출 통계와 가상 회의' }, reading: { instruction: '환경 정의를 읽습니다.' }, data: { instruction: '자료를 비교합니다.', status: '누적·1인당 배출' }, digital: { activity: '기후 책임을 논의합니다.', result: '회의 기록', availability: '학생 작성 보드', aiPrompt: '내 판단을 검토할 질문을 제안해 줘.' } } };
    unit.lessons = [lesson];
    const legacyBoard = { type: 'climate-responsibility', contextMode: 'fictional', claim: '기후 부담은 같은 몫으로 나누어야 한다.', claimant: '가상 회의 역할 A', situation: '지원이 필요한 상황', perspectives: [{ id: 's1', stakeholder: '가상 역할 B', perspective: '역량이 낮은 지역의 지원이 필요하다', reason: '대응 기반이 다르기 때문이다' }], reassessedClaim: '책임과 역량을 함께 고려해야 한다.', reassessmentReason: '다른 역할의 필요와 자료 범위를 살폈다.', criteria: ['형평성'], places: [{ id: 'a', label: '', perCapita: { value: '', evidence: '' }, cumulative: { value: '', evidence: '' }, capability: { value: '', evidence: '' } }], decision: '', rationale: '' };
    const record = { ...emptyUnitRecord(unit.id), displayName: '기후 학생', lessonFlowState: { [lesson.id]: { 'true-for-who': { routineId: 'true-for-who', steps: { 'step-1': '독립 루틴 기록' }, dataNotes: { m1: '학생이 살핀 실제 자료 관찰' }, result: '학생 회의 결과', sectionBoard: legacyBoard, qft: { selectedQuestionId: 'q-climate' } } } }, questions: [{ id: 'q-climate', text: '누구에게 공정한 책임일까?', classification: '열린', convertedType: '열린', convertedText: '어떤 기준이 공정한 책임 배분을 만들까?', selectedVersion: 'converted', selected: false, lessonQft: true, fromLessonId: lesson.id, conceptTags: [] }] };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unit.id]: record } }) });
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    const view = render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByLabelText('검토할 구체적 주장').value).toBe(legacyBoard.claim);
    const aiPrompt = screen.getByLabelText('복사할 요청 예시').value;
    expect(aiPrompt).toContain(legacyBoard.claim);
    expect(aiPrompt).toContain('가상 역할 B');
    expect(aiPrompt).toContain(legacyBoard.reassessmentReason);
    expect(aiPrompt).toContain('사실·출처는 별도로 확인해야 합니다');
    expect(aiPrompt).not.toContain('미작성');
    const qftSource = lessonAnswerSources(record, lesson, book).find((entry) => entry.sourceRef.responseType === 'section-board');
    expect(qftSource.text).toContain(legacyBoard.claim);
    expect(qftSource.text).toContain(legacyBoard.reassessedClaim);
    const exported = buildResultFile(record, unit);
    expect(exported.lessonFlowResponses[lesson.id]['true-for-who'].sectionBoard).toEqual(legacyBoard);
    view.unmount();
    const incompleteRecord = { ...record, lessonFlowState: { ...record.lessonFlowState, [lesson.id]: { 'true-for-who': { ...record.lessonFlowState[lesson.id]['true-for-who'], steps: {}, dataNotes: {} } } } };
    const incompleteStorage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unit.id]: incompleteRecord } }) });
    const incompleteView = render(<BookProvider book={book} storage={incompleteStorage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.queryByRole('heading', { name: '선택 AI 점검' })).toBeNull();
    incompleteView.unmount();
    const teacherFile = JSON.stringify(exported);
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([teacherFile], 'climate.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('기후 학생'));
    expect(screen.getByText(/검토할 주장: 기후 부담은 같은 몫으로 나누어야 한다/)).toBeTruthy();
    expect(screen.getByText(/이해관계자 1 이유: 대응 기반이 다르기 때문이다/)).toBeTruthy();
    expect(screen.getByText(/재평가한 이유·달라진 근거: 다른 역할의 필요와 자료 범위를 살폈다/)).toBeTruthy();
  });

  it('captures both poles, compromise, and both-benefits options as editable student work', () => {
    let value = undefined;
    const onChange = (next) => { value = next; rerenderBoard(next); };
    const { rerender } = render(<SectionRoutineBoard lessonId="lesson-01-01-2" value={value} onChange={onChange} />);
    function rerenderBoard(next) { rerender(<SectionRoutineBoard lessonId="lesson-01-01-2" value={next} onChange={onChange} />); }

    expect(screen.getByLabelText('관광 확대 쪽 선택지')).toBeTruthy();
    expect(screen.getByLabelText('생활·환경 보호 쪽 선택지')).toBeTruthy();
    expect(screen.getByLabelText('절충안')).toBeTruthy();
    expect(screen.getByLabelText('양쪽의 이점을 함께 살리는 안')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('관광 확대 쪽 선택지'), { target: { value: '<학생 입력>' } });
    fireEvent.change(screen.getByLabelText('생활·환경 보호 쪽 선택지'), { target: { value: '반대 선택' } });
    fireEvent.change(screen.getByLabelText('절충안'), { target: { value: '계절별 제한' } });
    fireEvent.change(screen.getByLabelText('양쪽의 이점을 함께 살리는 안'), { target: { value: '주민 운영 예약제' } });
    expect(value).toMatchObject({ type: 'options-diamond', oppositeA: { idea: '<학생 입력>' }, oppositeB: { idea: '반대 선택' }, compromise: { idea: '계절별 제한' }, bothBenefit: { idea: '주민 운영 예약제' } });
    expect(screen.getByLabelText('관광 확대 쪽 선택지').value).toBe('<학생 입력>');
    const lesson = { id: 'lesson-01-01-2', title: '지역 대응', lessonFlow: { routine: { id: 'options-diamond' }, digital: { result: '선택지 카드' } } };
    const book = { routines: { items: {} } };
    const record = { lessonFlowState: { [lesson.id]: { 'options-diamond': { sectionBoard: value } } } };
    const source = lessonAnswerSources(record, lesson, book).find((item) => item.sourceRef.responseType === 'section-board');
    expect(source.sourceRef).toMatchObject({ dataAssignment: 'unassigned', attribution: 'student-authored' });
    const exported = parseResultFile(JSON.stringify(buildResultFile({ ...record, unitId: '01-01' }, { id: '01-01', title: '단원' })));
    expect(exported.value.lessonFlowResponses[lesson.id]['options-diamond'].sectionBoard).toEqual(value);
  });

  it('preserves malformed nested board JSON and exposes the original for readback', () => {
    const malformed = { type: 'options-diamond', oppositeA: 'legacy text', opaque: { keep: true } };
    let value = { type: 'options-diamond', oppositeA: 'legacy text', opaque: { keep: true } };
    render(<SectionRoutineBoard lessonId="lesson-01-01-2" value={value} onChange={(next) => { value = next; }} />);
    expect(screen.getByRole('alert').textContent).toContain('원본을 보존');
    expect(screen.getByText(JSON.stringify(malformed))).toBeTruthy();
    expect(value).toEqual(malformed);
  });

  it('offers editable choices in the tug-of-war, fictional perspective, climate, calendar, and housing boards', () => {
    const tug = { type: 'tug-of-war', contextMode: 'fictional', developmentReasons: [], conservationReasons: [], strongestDevelopment: '', strongestConservation: '', uncertainty: '', decision: '', management: '' };
    const addReason = vi.fn();
    render(<SectionRoutineBoard lessonId="lesson-02-02-4" value={tug} onChange={addReason} />);
    fireEvent.click(screen.getByRole('button', { name: '개발·이용 이유 추가' }));
    expect(addReason.mock.calls.at(-1)[0].developmentReasons).toHaveLength(1);
    cleanup();

    renderControlledBoard('lesson-02-03-3');
    fireEvent.change(screen.getByLabelText('관점 카드 1 실제 선택'), { target: { value: '행사 시간 조정' } });
    expect(screen.getByLabelText('관점 카드 1 실제 선택').value).toBe('행사 시간 조정');
    expect(screen.getByText(/가상 학교 행사 상황/)).toBeTruthy();
    cleanup();

    renderControlledBoard('lesson-04-02-2');
    fireEvent.change(screen.getByLabelText('공정성 기준 1'), { target: { value: '역사적 기여' } });
    fireEvent.change(screen.getByLabelText('1번 기록 · 1인당 배출에 대해 확인한 값 또는 자료 범위'), { target: { value: '학생이 확인한 수치와 단위' } });
    expect(screen.getByText(/실제 국가별 수치를 생성하지 않습니다/)).toBeTruthy();
    cleanup();

    renderControlledBoard('lesson-02-01-2');
    expect(screen.getByLabelText('12월 계절 분류')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('1월 계절 분류'), { target: { value: 'wet' } });
    fireEvent.change(screen.getByLabelText('달력에 사용한 자료의 출처·기간·지역'), { target: { value: '마나우스 평년 기후 그래프' } });
    expect(screen.getByLabelText('1월 계절 분류').value).toBe('wet');
    cleanup();

    renderControlledBoard('lesson-02-01-4');
    fireEvent.change(screen.getByLabelText('가상 주거 조건 1 이름'), { target: { value: '물 공급 제한' } });
    fireEvent.click(screen.getByRole('button', { name: '주거 특징 추가' }));
    expect(screen.getByLabelText('주거 특징 2 · 이유')).toBeTruthy();
    expect(screen.getByText(/가상 주거 설계/)).toBeTruthy();
  });

  it('persists the editable wet/dry calendar through lesson storage and result JSON reload', () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[1], id: 'lesson-02-01-2', index: 2, title: '열대 기후 생활', lessonFlow: {
      routine: { id: 'claim-support-question', steps: ['주장', '근거', '질문'], dataStatus: '기후 그래프 자료와 학생 작성 생활 사례' },
      reading: { instruction: '계절별 기후와 생활을 읽습니다.' }, data: { instruction: '기후 그래프를 살핍니다.', status: '마나우스·뭄바이 평년 그래프' },
      digital: { activity: '월별 생활 달력을 작성합니다.', result: '우기·건기 생활 달력', availability: '월별 입력 보드' },
    } };
    unit.lessons = [lesson];
    const record = { ...emptyUnitRecord(unit.id),
      lessonFlowState: { [lesson.id]: { 'claim-support-question': { dataNotes: { m1: 'm1에서 본 값과 범위' } } } },
      questions: [{ id: 'q-climate', text: '기후 책임은 누구에게 있을까?', selected: true, selectedVersion: 'original', conceptTags: [] }] };
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unit.id]: record } }) });
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    const renderBook = () => render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    const view = renderBook();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    fireEvent.change(screen.getByLabelText('1월 계절 분류'), { target: { value: 'wet' } });
    fireEvent.change(screen.getByLabelText('1월 생활 활동'), { target: { value: '활동은 학생이 조사해 입력' } });
    fireEvent.change(screen.getByLabelText('1월 근거·추가 확인'), { target: { value: '기후 그래프와 출처 기록' } });
    fireEvent.change(screen.getByLabelText('달력에 사용한 자료의 출처·기간·지역'), { target: { value: '마나우스 · 1991–2020' } });
    const saved = JSON.parse(storage.data[STORAGE_KEY_V4]).units[unit.id];
    const calendar = saved.lessonFlowState[lesson.id]['claim-support-question'].sectionBoard;
    expect(calendar.months[0]).toMatchObject({ season: 'wet', activity: '활동은 학생이 조사해 입력', evidence: '기후 그래프와 출처 기록' });
    expect(buildResultFile(saved, unit).lessonFlowResponses[lesson.id]['claim-support-question'].sectionBoard).toEqual(calendar);
    fireEvent.click(screen.getByLabelText('기후 책임은 누구에게 있을까?'));
    const sourcePicker = screen.getByLabelText('불러올 응답');
    const m1NoteOption = [...sourcePicker.options].find((option) => option.textContent.includes('자료 관찰 ·'));
    expect(m1NoteOption).toBeTruthy();
    fireEvent.change(sourcePicker, { target: { value: m1NoteOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    expect(screen.getByLabelText('어느 자료에서').value).toBe('m1');

    const boardOption = [...sourcePicker.options].find((option) => option.textContent.includes('학생 작성 구조 보드'));
    expect(boardOption).toBeTruthy();
    fireEvent.change(sourcePicker, { target: { value: boardOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    const materialPicker = screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)');
    expect(materialPicker.value).toBe('');
    expect(screen.getByRole('button', { name: '근거로 붙이기' }).disabled).toBe(true);
    fireEvent.change(materialPicker, { target: { value: '__unassigned__' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    const qftEvidence = JSON.parse(storage.data[STORAGE_KEY_V4]).units[unit.id].evidence.at(-1);
    expect(qftEvidence).not.toHaveProperty('stepId');
    expect(qftEvidence.sourceRef).toMatchObject({ responseType: 'section-board', dataAssignment: 'unassigned', attribution: 'student-authored', qftMaterialAssignment: 'unassigned', qftMaterialStepId: null });
    fireEvent.change(screen.getByLabelText('불러올 응답'), { target: { value: boardOption.value } });
    fireEvent.click(screen.getByRole('button', { name: '응답을 초안에 불러오기' }));
    fireEvent.change(screen.getByLabelText('근거로 연결할 교과 자료 (명시 선택)'), { target: { value: 'm2' } });
    fireEvent.click(screen.getByRole('button', { name: '근거로 붙이기' }));
    const linkedQftEvidence = JSON.parse(storage.data[STORAGE_KEY_V4]).units[unit.id].evidence.at(-1);
    expect(linkedQftEvidence).toMatchObject({ stepId: 'm2', sourceRef: { responseType: 'section-board', dataAssignment: 'unassigned', qftMaterialStepId: 'm2' } });
    view.unmount();
    renderBook();
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByLabelText('1월 생활 활동').value).toBe('활동은 학생이 조사해 입력');
    expect(screen.getByLabelText('달력에 사용한 자료의 출처·기간·지역').value).toBe('마나우스 · 1991–2020');
  });

  it('shows all authored structured fields in teacher readback', async () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = book.units[0].lessons[1];
    lesson.id = 'lesson-02-03-3';
    lesson.title = '종교와 생활';
    lesson.lessonFlow = { routine: { id: 'circle-of-viewpoints', steps: ['관점'] }, digital: { result: '안내 카드' } };
    const board = { type: 'perspective-cards', contextMode: 'fictional', cards: [{ id: 'p1', role: '가상 학생', concern: '참여 조건', choice: '행사 시간 조정', rationale: '함께 참여할 수 있음' }], finalChoice: '선택적 대안 마련', finalRationale: '강제하지 않고 선택권 보장' };
    const fileText = JSON.stringify(buildResultFile({ ...emptyUnitRecord('01-01'), displayName: '보드 학생', lessonFlowState: { [lesson.id]: { 'circle-of-viewpoints': { sectionBoard: board } } } }, book.units[0]));
    render(<BookProvider book={book} storage={memoryStorage()}><TeacherPage unitId="01-01" /></BookProvider>);
    fireEvent.change(screen.getByLabelText('결과 파일 고르기'), { target: { files: [new File([fileText], 'board.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByText('보드 학생'));
    expect(screen.getByRole('heading', { name: /가상 학교 행사 관점 카드 · 전체 읽기/ })).toBeTruthy();
    expect(screen.getByText(/관점 카드 1 역할: 가상 학생/)).toBeTruthy();
    expect(screen.getByText(/관점 카드 1 학생 작성 이유: 함께 참여할 수 있음/)).toBeTruthy();
    expect(screen.getByText(/선택적 대안 마련/)).toBeTruthy();
    expect(screen.getByText(/실제 자료 또는 주민·국가의 입장으로 자동 검증·연결되지 않습니다/)).toBeTruthy();
  });
});
