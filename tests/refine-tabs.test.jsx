import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BookProvider } from '../src/book/BookContext.jsx';
import LessonSpread from '../src/book/lesson/LessonSpread.jsx';
import { emptyRefineState } from '../src/book/refine/refineModel.js';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

vi.mock('../src/viz/DataMap.jsx', () => ({
  default: ({ selectable = false, inspectable = false, onSelectCountry, onInspectCountry, alt }) => (
    <div role="img" aria-label={alt}>
      {selectable && <>
        <button type="button" onClick={() => onSelectCountry?.('KOR')}>지도에서 대한민국 선택</button>
        <button type="button" onClick={() => onSelectCountry?.('USA')}>지도에서 미국 선택</button>
        <button type="button" onClick={() => onSelectCountry?.('CAN')}>지도에서 캐나다 선택</button>
      </>}
      {inspectable && <button type="button" onClick={() => onInspectCountry?.({ iso: 'USA', name: '미국', value: 24.929 })}>지도에서 미국 값 확인</button>}
    </div>
  ),
}));

const refineConfig = {
  title: '지도로 내 질문 구체화하기',
  mapStep: 'd1', countries: { min: 2, max: 3 }, checkSteps: ['d1', 'd2', 'd3', 'd4'], scales: ['나', '우리 지역', '국가', '세계'],
  prompt: {
    role: '너는 고등학생의 지리 질문을 더 구체적으로 다듬도록 돕는 조력자다. 답이나 결론은 말하지 마.',
    dataLine: '세계은행 국가별 무역 비중(국내총생산 대비 상품·서비스 수출입), 2023년',
    blanks: [
      { id: 'noticed', label: '내가 주목한 차이', example: '(예시) 무역 비중이 높은 나라가 한 지역에 모여 있다' },
      { id: 'guess', label: '내 예상', lead: '이런 차이가 나타나는 까닭은', tail: '때문일 것 같다.', example: '(예시) 경제 규모와 수출 산업' },
    ],
    request: '내 질문을 지도와 통계 자료로 탐구할 수 있는 더 구체적인 질문 3개로 바꿔 줘. 각 질문 아래에 그 질문에 답하려면 필요한 자료를 한 줄로 적어 줘.',
    conditions: '한국어로, 질문마다 두 줄 이내. 확인되지 않은 수치는 쓰지 말고 「확인 필요」라고 적어 줘.',
  },
  aiLink: { label: 'Gemini', url: 'https://gemini.google.com/' },
};

const baseGeojson = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { iso_a3: 'KOR', name: 'South Korea', name_ko: '대한민국' }, geometry: null },
  { type: 'Feature', properties: { iso_a3: 'USA', name: 'United States', name_ko: '미국' }, geometry: null },
  { type: 'Feature', properties: { iso_a3: 'PRK', name: 'North Korea', name_ko: '조선민주주의인민공화국' }, geometry: null },
  { type: 'Feature', properties: { iso_a3: 'CAN', name: 'Canada', name_ko: '캐나다' }, geometry: null },
] };
const tradePayload = { year: 2023, unit: '%', values: { KOR: 82.258, USA: 24.929, PRK: null, CAN: 65.4 } };

function makeRefineBook() {
  const book = makeBook({ moduleLesson: true });
  const lesson = book.units[0].lessons[0];
  lesson.steps = [
    { id: 'd1', type: 'map', data: '/data/refine-trade-map.json', caption: '국가별 무역 비중 지도', source: '', alt: '국가별 무역 비중 지도', config: { kind: 'choropleth', unit: '%' }, concepts: [] },
    ...['d2', 'd3', 'd4'].map((id) => ({ id, type: 'chart', data: `/data/${id}.json`, caption: `${id} 자료`, source: '', alt: `${id} 자료`, config: { kind: 'line', unit: '%' }, concepts: [] })),
  ];
  lesson.refine = refineConfig;
  lesson.activity = { template: '', config: {}, fictional: false };
  lesson.routines = {
    opener: { id: 'see-think-wonder', prompt: '생각 열기' },
    inquiry: { id: 'three-whys', prompt: '세 가지 왜' },
  };
  book.routines.items['three-whys'] = { id: 'three-whys', name: 'The 3 Whys', nameKo: '세 가지 왜', steps: [{ id: 'why1' }, { id: 'why2' }] };
  book.routines.items['what-makes-you-say-that'] = { id: 'what-makes-you-say-that', name: 'What Makes You Say That?', nameKo: '그렇게 판단한 근거는 무엇인가?', steps: [{ id: 'evidence' }, { id: 'reason' }] };
  book.manifest.items = [];
  return book;
}

function setup({ state, questions, routineState, index = 1 } = {}) {
  const book = makeRefineBook();
  const record = { ...emptyUnitRecord('01-01'), ...(questions ? { questions } : {}), ...(routineState ? { routineState } : {}) };
  if (state) record.refineState = { [book.units[0].lessons[0].id]: { ...emptyRefineState(), ...state } };
  const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { '01-01': record } }) });
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => String(url).includes('countries-110m') ? baseGeojson : tradePayload,
  })));
  render(<BookProvider book={book} storage={storage}><LessonSpread unit={book.units[0]} route={{ name: 'lesson', unitId: '01-01', index }} /></BookProvider>);
  return { book, storage, lesson: book.units[0].lessons[index - 1] };
}

function savedRecord(storage) {
  return JSON.parse(storage.data[STORAGE_KEY_V4]).units['01-01'];
}

function startQuestion() {
  return { id: 'q-start', text: '왜 나라별 무역 비중이 다를까?', initialText: '왜 나라별 무역 비중이 다를까?', selected: true, selectedVersion: 'original', origin: 'student', revisions: [] };
}

function chooseCountries() {
  fireEvent.click(screen.getByRole('button', { name: '지도에서 대한민국 선택' }));
  fireEvent.click(screen.getByRole('button', { name: '지도에서 미국 선택' }));
}

function fillTab1({ noticed = '대한민국과 미국의 무역 비중이 서로 다르게 나타난다' } = {}) {
  chooseCountries();
  fireEvent.click(screen.getByLabelText('왜 나라별 무역 비중이 다를까?'));
  fireEvent.change(screen.getByLabelText('지도에서 주목한 점'), { target: { value: noticed } });
}

function openTab2() {
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
}

function fillTab2AI(answer = '1. 어떤 산업이 무역 비중에 영향을 줄까?\n필요한 자료: 산업별 수출 통계\n2. 인구 규모가 비슷한 나라도 차이가 날까?') {
  fireEvent.change(screen.getByLabelText('내가 주목한 차이'), { target: { value: '대한민국과 미국의 무역 비중이 서로 다르게 나타난다' } });
  fireEvent.change(screen.getByLabelText('내 예상'), { target: { value: '산업 구조와 경제 규모가 다르기 때문일 것 같다' } });
  fireEvent.click(screen.getByLabelText('세계'));
  fireEvent.change(screen.getByLabelText('AI 답 붙여 넣기'), { target: { value: answer } });
}

function gradeTwoCandidates() {
  const answerability = screen.getAllByLabelText('답할 수 있음');
  const reasons = screen.getAllByLabelText('그렇게 판단한 근거');
  fireEvent.click(answerability[0]);
  fireEvent.change(reasons[0], { target: { value: '지도에서 나라별 무역 비중의 차이를 확인했다' } });
  fireEvent.click(answerability[1]);
  fireEvent.change(reasons[1], { target: { value: '시계열 자료로 변화 방향을 함께 살펴볼 수 있다' } });
}

function goToTab4() {
  openTab2();
  gradeTwoCandidates();
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  try { delete navigator.clipboard; } catch { /* navigator may not allow deletion */ }
});

describe('refine tabs', () => {
  it('completes the external AI path and preserves the original question', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { storage, lesson } = setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    expect(screen.getByRole('heading', { name: '지도로 내 질문 구체화하기' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('option', { name: /북한.*자료 없음/ }).disabled).toBe(true);
    fillTab1();
    openTab2();
    expect(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }).disabled).toBe(false);
    expect(screen.getByLabelText('내가 주목한 차이').value).toBe('대한민국과 미국의 무역 비중이 서로 다르게 나타난다');
    fireEvent.keyDown(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: /지도에서 보기/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }));
    fillTab2AI();
    fireEvent.click(screen.getByRole('button', { name: '프롬프트 복사' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    goToTab4();
    fireEvent.change(screen.getByLabelText('최종 질문'), { target: { value: '산업 구조에 따라 대한민국과 미국의 무역 비중은 어떻게 달라질까?' } });
    fireEvent.click(screen.getByLabelText('장소가 구체화되었다'));
    fireEvent.click(screen.getByRole('button', { name: '이 절 마치기' }));

    await waitFor(() => expect(savedRecord(storage).refineState[lesson.id].completedAt).toBeTruthy());
    const saved = savedRecord(storage);
    expect(saved.questions).toHaveLength(2);
    expect(saved.questions[0].text).toBe('왜 나라별 무역 비중이 다를까?');
    expect(saved.questions[1]).toMatchObject({ origin: 'external-ai', refinedFrom: { questionId: 'q-start' } });
  });

  it('completes the AI-free path with a student-origin question', async () => {
    const { storage } = setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI();
    fireEvent.click(screen.getByLabelText('AI 없이 진행'));
    fireEvent.change(screen.getByLabelText('직접 쓴 후보 질문 1'), { target: { value: '산업 구조가 무역 비중에 어떤 차이를 만들까?' } });
    fireEvent.change(screen.getByLabelText('직접 쓴 후보 질문 2'), { target: { value: '무역 비중은 시기별로 어떻게 달라졌을까?' } });
    goToTab4();
    fireEvent.change(screen.getByLabelText('최종 질문'), { target: { value: '두 나라의 산업 구조는 무역 비중 차이를 어떻게 만들까?' } });
    fireEvent.click(screen.getByLabelText('필요한 자료가 드러났다'));
    fireEvent.click(screen.getByRole('button', { name: '이 절 마치기' }));

    await waitFor(() => expect(savedRecord(storage).questions.at(-1).origin).toBe('student'));
  });

  it('keeps the next tab locked when the observation has only nine characters', async () => {
    setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1({ noticed: '123456789' });
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(true);
  });

  it('does not remove a country on map click and briefly reports a duplicate selection', async () => {
    const countries = [{ iso: 'KOR', name: '대한민국', value: 82.258 }];
    const { storage } = setup({ state: { countries } });
    await screen.findByLabelText('나라 목록');
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('button', { name: '지도에서 대한민국 선택' }));

    expect(savedRecord(storage).refineState['lesson-01-01-1'].countries).toEqual(countries);
    expect(screen.getByRole('status').textContent).toBe('이미 고른 나라입니다');
    act(() => vi.advanceTimersByTime(2500));
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '대한민국 빼기' }));
    expect(savedRecord(storage).refineState['lesson-01-01-1'].countries).toEqual([]);
  });

  it('shows the country limit when a map click attempts to add another country', async () => {
    const countries = [
      { iso: 'KOR', name: '대한민국', value: 82.258 },
      { iso: 'USA', name: '미국', value: 24.929 },
      { iso: 'CHN', name: '중국', value: 46.2 },
    ];
    const { storage } = setup({ state: { countries } });
    await screen.findByLabelText('나라 목록');

    fireEvent.click(screen.getByRole('button', { name: '지도에서 캐나다 선택' }));

    expect(savedRecord(storage).refineState['lesson-01-01-1'].countries).toEqual(countries);
    expect(screen.getByRole('status').textContent).toBe('최대 3개까지 고를 수 있습니다');
  });

  it('selects the prompt for direct copy and records the failed copy attempt', async () => {
    const { storage, lesson } = setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI('');
    delete navigator.clipboard;
    fireEvent.click(screen.getByRole('button', { name: '프롬프트 복사' }));
    const prompt = await screen.findByLabelText('직접 복사할 프롬프트');
    await waitFor(() => expect(prompt.selectionEnd).toBeGreaterThan(0));
    expect(screen.getByText('직접 복사하세요')).toBeTruthy();
    expect(savedRecord(storage).refineState[lesson.id].copies).toHaveLength(1);
  });

  it('blocks Gemini opening after completion and allows it again in a new round', async () => {
    const lessonId = 'lesson-01-01-1';
    const previousOpenings = ['2026-11-30T01:00:00.000Z'];
    const { storage } = setup({ questions: [startQuestion()], state: { tab: 2, completedAt: '2026-11-30T01:05:00.000Z', aiOpenings: previousOpenings } });

    fireEvent.click(screen.getByRole('link', { name: 'Gemini 열기(새 창)' }));

    expect(screen.getByRole('button', { name: '프롬프트 복사' }).disabled).toBe(true);
    expect(savedRecord(storage).refineState[lessonId].aiOpenings).toEqual(previousOpenings);

    fireEvent.click(screen.getByRole('tab', { name: /내 질문 다듬기/ }));
    fireEvent.click(screen.getByRole('button', { name: '한 번 더 다듬기' }));
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    const link = screen.getByRole('link', { name: 'Gemini 열기(새 창)' });
    expect(link.getAttribute('aria-disabled')).toBe('false');
    const openingsAtNewRound = savedRecord(storage).refineState[lessonId].aiOpenings.length;
    fireEvent.click(link);
    expect(savedRecord(storage).refineState[lessonId].aiOpenings).toHaveLength(openingsAtNewRound + 1);
  });

  it('lets a student add a second candidate from an unnumbered AI answer', async () => {
    setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI('무역 비중은 왜 나라마다 다를까? 산업 구조가 어떤 영향을 줄까?');
    openTab2();
    expect(screen.getByLabelText('후보 질문 1').value).toContain('무역 비중은 왜 나라마다 다를까?');
    fireEvent.click(screen.getByRole('button', { name: '후보 더하기' }));
    fireEvent.change(screen.getByLabelText('후보 질문 2'), { target: { value: '산업 구조가 무역 비중에 어떤 영향을 줄까?' } });
    gradeTwoCandidates();
    expect(screen.getByRole('button', { name: '다음 단계' }).disabled).toBe(false);
  });

  it('lets a student inspect a country value while checking AI suggestions', async () => {
    setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI();
    openTab2();
    fireEvent.click(screen.getByRole('button', { name: '지도에서 미국 값 확인' }));
    expect(screen.getByText('미국 24.9%')).toBeTruthy();
    expect(screen.getByLabelText('나라 값 확인 목록')).toBeTruthy();
  });

  it('allocates a new candidate id after an earlier manual candidate is removed', () => {
    const lessonId = 'lesson-01-01-1';
    const state = {
      tab: 3, maxTab: 3,
      candidates: [1, 2, 3].map((id) => ({ id: `manual-${lessonId}-${id}`, text: `후보 질문 ${id}`, answerable: 'yes', stepIds: [], mapMatch: '', reason: `후보 ${id}의 근거 문장` })),
    };
    const { storage } = setup({ state });
    fireEvent.click(screen.getByRole('button', { name: '후보 지우기 1' }));
    fireEvent.click(screen.getByRole('button', { name: '후보 더하기' }));
    const ids = savedRecord(storage).refineState[lessonId].candidates.map((candidate) => candidate.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('blocks an unchanged candidate copied into the final question', async () => {
    const state = {
      tab: 4, maxTab: 4, startQuestionId: 'q-start', startText: '처음 질문', startOrigin: 'student',
      candidates: [{ id: 'c1', text: '자료로 확인할 질문은 무엇일까?', answerable: 'yes', stepIds: ['d1'], reason: '자료에서 차이를 확인했다' }],
      final: { text: '자료로 확인할 질문은 무엇일까?', changes: ['장소가 구체화되었다'], other: '' },
    };
    setup({ state, questions: [startQuestion()] });
    expect(screen.getByRole('button', { name: '이 절 마치기' }).disabled).toBe(true);
  });

  it('blocks a candidate question copied without its attached material line', () => {
    const state = {
      tab: 4, maxTab: 4, startQuestionId: 'q-start', startText: '처음 질문', startOrigin: 'student',
      candidates: [{ id: 'c1', text: '자료로 확인할 질문은 무엇일까?\n필요한 자료: 무역 비중 지도', answerable: 'yes', stepIds: ['d1'], reason: '지도에서 차이를 확인했다' }],
      final: { text: '자료로 확인할 질문은 무엇일까?', changes: ['장소가 구체화되었다'], other: '' },
    };
    setup({ state, questions: [startQuestion()] });
    expect(screen.getByText('처음 질문이나 후보 질문과 같은 문장은 저장할 수 없습니다.')).toBeTruthy();
  });

  it('labels candidate judgments, evidence, map comparisons, and reasons on tab four', () => {
    const state = {
      tab: 4, maxTab: 4, aiMode: 'ai', startText: '처음 질문은 무엇일까?',
      candidates: [{ id: 'c1', text: '두 나라의 차이는 왜 생길까?', answerable: 'partial', stepIds: ['d1'], mapMatch: 'differ', reason: '지도에 두 나라 값의 차이가 드러난다' }],
      final: { text: '새 최종 질문', changes: ['장소가 구체화되었다'], other: '' },
    };
    setup({ state });

    expect(screen.getByText('판단: 일부만')).toBeTruthy();
    expect(screen.getByText('근거 자료: 국가별 무역 비중 지도')).toBeTruthy();
    expect(screen.getByText('지도 대조: 다름')).toBeTruthy();
    expect(screen.getByText('판단 근거: 지도에 두 나라 값의 차이가 드러난다')).toBeTruthy();
  });

  it('locks the central-question option when three questions are already selected', async () => {
    const state = { tab: 4, maxTab: 4, final: { text: '새 최종 질문', changes: ['장소가 구체화되었다'], other: '' } };
    const questions = [1, 2, 3].map((id) => ({ id: `q${id}`, text: `중심 질문 ${id}`, selected: true }));
    setup({ state, questions });
    expect(screen.getByLabelText('중단원 중심 질문에 더하기').disabled).toBe(true);
    expect(screen.getByText('여는 쪽에서 하나를 빼면 더할 수 있습니다')).toBeTruthy();
  });

  it('shows an already-added final question as selected instead of showing the full-list notice', async () => {
    const secondPriorityQuestion = { id: 'q-second', text: '두 번째 중심 질문은 무엇일까?', selected: true, origin: 'student', revisions: [] };
    const { storage, lesson } = setup({ questions: [startQuestion(), secondPriorityQuestion] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI();
    goToTab4();
    fireEvent.change(screen.getByLabelText('최종 질문'), { target: { value: '산업 구조에 따라 두 나라의 무역 비중은 어떻게 달라질까?' } });
    fireEvent.click(screen.getByLabelText('장소가 구체화되었다'));
    fireEvent.click(screen.getByLabelText('중단원 중심 질문에 더하기'));
    fireEvent.click(screen.getByRole('button', { name: '이 절 마치기' }));

    await waitFor(() => expect(savedRecord(storage).refineState[lesson.id].completedAt).toBeTruthy());
    expect(screen.getByLabelText('중단원 중심 질문에 더하기').checked).toBe(true);
    expect(screen.queryByText('여는 쪽에서 하나를 빼면 더할 수 있습니다')).toBeNull();
    expect(screen.getByText('중단원 중심 질문에 더했습니다')).toBeTruthy();
  });

  it('does not let a student finish after clearing earlier candidate work', async () => {
    setup({ questions: [startQuestion()] });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fillTab2AI();
    goToTab4();
    fireEvent.change(screen.getByLabelText('최종 질문'), { target: { value: '자료 범위와 공간 규모를 함께 살펴보면 어떤 차이가 나타날까?' } });
    fireEvent.click(screen.getByLabelText('필요한 자료가 드러났다'));
    fireEvent.click(screen.getByRole('tab', { name: /AI와 질문 넓히기/ }));
    fireEvent.click(screen.getByLabelText('AI 없이 진행'));
    fireEvent.click(screen.getByRole('tab', { name: /내 질문 다듬기/ }));
    expect(screen.getByRole('button', { name: '이 절 마치기' }).disabled).toBe(true);
  });

  it('allows the other refinement option to be selected and written', () => {
    const state = {
      tab: 4, maxTab: 4, countries: [{ iso: 'KOR', name: '대한민국', value: 82.258 }, { iso: 'USA', name: '미국', value: 24.929 }],
      startText: '처음 질문은 무엇일까?', startOrigin: 'student', noticed: '나라별 차이가 다르게 보인다',
      blanks: { noticed: '나라별 차이가 다르게 보인다', guess: '산업 구조에 차이가 있기 때문이다' }, scale: '세계', aiMode: 'none',
      candidates: [
        { id: 'c1', text: '첫 후보 질문은 무엇일까?', answerable: 'yes', stepIds: ['d1'], reason: '자료에서 나라별 차이를 확인했다' },
        { id: 'c2', text: '둘째 후보 질문은 무엇일까?', answerable: 'partial', stepIds: ['d2'], reason: '시계열에서 변화 방향을 확인했다' },
      ],
      final: { text: '새로 다듬은 질문은 무엇일까?', changes: [], other: '' },
    };
    setup({ state });
    fireEvent.click(screen.getByRole('checkbox', { name: '기타(직접 쓰기)' }));
    fireEvent.change(screen.getByLabelText('기타'), { target: { value: '자료의 시점을 구체화했다' } });
    expect(screen.getByRole('checkbox', { name: '기타(직접 쓰기)' }).checked).toBe(true);
    expect(screen.getByLabelText('기타').value).toBe('자료의 시점을 구체화했다');
  });

  it('clearing both reflection fields clears their saved routine response', () => {
    const lessonId = 'lesson-01-01-1';
    const closing = { used: '처음에는 무역 비중만 보았다', now: '이제는 자료의 범위도 살핀다' };
    const state = { tab: 4, maxTab: 4, closing };
    const { storage } = setup({ state, routineState: { [lessonId]: { closing } } });
    fireEvent.change(screen.getByLabelText('예전 생각'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('지금 생각'), { target: { value: '' } });
    expect(savedRecord(storage).routineState[lessonId].closing).toEqual({ used: '', now: '' });
  });

  it('confirms and resets tab 2 when the starting question changes', async () => {
    const lessonId = 'lesson-01-01-1';
    const { storage } = setup({ questions: [startQuestion()], routineState: { [lessonId]: { opener: { wonder: '생각 열기에서 나온 궁금한 점은 무엇일까?' } } } });
    await screen.findByLabelText('나라 목록');
    fillTab1();
    openTab2();
    fireEvent.change(screen.getByLabelText('AI 답 붙여 넣기'), { target: { value: '이전 AI 응답을 붙여 넣었다.' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('tab', { name: /지도에서 보기/ }));
    fireEvent.click(screen.getByLabelText('생각 열기 「궁금한 것」 응답'));
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(savedRecord(storage).refineState[lessonId]).toMatchObject({ tab: 1, maxTab: 1, aiAnswer: '', candidates: [] });
  });

  it('keeps other lessons on the existing question and evidence layout', () => {
    setup({ index: 2 });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('heading', { name: '내 질문으로 자료 읽기' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '내 질문과 이 절' })).toBeTruthy();
  });
});
