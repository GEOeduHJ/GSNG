import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { EuAccessionTimeline, TectonicOverlayMap } from '../src/activities/GeographicLessonMaps.jsx';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';
import { emptyUnitRecord } from '../src/storage/unitRecords.js';
import { EU_ACCESSION_DATA_VERSION, euAccessionSourceProblem } from '../src/activities/euAccessionData.js';
import { clearJsonCache } from '../src/viz/useJson.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const world = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/base/countries-110m.geojson'), 'utf8'));
const accession = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/01-02/eu-accession-year-map.json'), 'utf8'));
const plates = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/02-02/plate-boundary-points.geojson'), 'utf8'));
const quakes = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/02-02/earthquakes-m6-2000-2025.geojson'), 'utf8'));
const volcanoes = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/02-02/holocene-volcanoes.geojson'), 'utf8'));

function mockFetch(overrides = {}) {
  const items = { world, accession, plates, quakes, volcanoes, ...overrides };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const text = String(url);
    const key = text.includes('countries-110m') ? 'world'
      : text.includes('eu-accession-year') ? 'accession'
        : text.includes('plate-boundary') ? 'plates'
          : text.includes('earthquakes-m6') ? 'quakes' : 'volcanoes';
    return { ok: true, json: async () => items[key] };
  }));
}

function Controlled({ Component, initial = {}, onChange = () => {} }) {
  const [value, setValue] = useState(initial);
  return <Component value={value} onChange={(next) => { setValue(next); onChange(next); }} />;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); clearJsonCache(); });

describe('lesson-specific public geographic maps', () => {
  it('filters the current-members source at 1958, 2013, and 2020 and states the historic-map limits', async () => {
    mockFetch();
    render(<Controlled Component={EuAccessionTimeline} initial={{ preserved: 'legacy note', year: 1958 }} />);
    const slider = await screen.findByRole('slider', { name: /연도:/ });
    const section = slider.closest('section');
    expect(slider.getAttribute('aria-valuetext')).toBe('1958년, 현재 회원국 중 6 / 27개국');
    expect(section.textContent).toMatch(/선택 연도 당시의 전체 회원국 지도가 아닙니다/);
    expect(section.textContent).toMatch(/영국은 빠져 있으며,.*역사 변화는 반영하지 않습니다/);

    fireEvent.change(slider, { target: { value: '2013' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('2013년, 현재 회원국 중 27 / 27개국');
    fireEvent.change(slider, { target: { value: '2020' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('2020년, 현재 회원국 중 27 / 27개국');
  });

  it('shows Malta as a map marker and includes every selected country and accession year in an accessible list', async () => {
    mockFetch();
    render(<Controlled Component={EuAccessionTimeline} initial={{ year: 2013 }} />);
    await screen.findByRole('slider', { name: /연도:/ });
    expect(screen.getByRole('list', { name: '현재 회원국의 국가 이름과 가입 연도' }).textContent).toContain('몰타 · 2004년 가입 · 세계 지도 경계 도형 없음, 지도 좌표 표시');
    expect(screen.getByRole('img', { name: /27개국의 세계 지도/ }).querySelector('[aria-label*="몰타"]')).toBeTruthy();
    expect(screen.getByText(/현재 회원국 중 2013년까지 가입한 국가 \(27\/27\)/)).toBeTruthy();
  });

  it('rejects incomplete, malformed, or wrong ISO/year membership source files rather than drawing them as complete', async () => {
    const { MLT: omitted, ...truncatedValues } = accession.values;
    expect(omitted).toBe(2004);
    expect(euAccessionSourceProblem({ ...accession, values: truncatedValues })).toMatch(/빠진 현재 회원국 몰타 \(MLT\)/);
    expect(euAccessionSourceProblem({ ...accession, values: { ...accession.values, MLT: undefined } })).toMatch(/가입 연도\(undefined\)/);
    expect(euAccessionSourceProblem({ ...accession, values: Object.fromEntries(Object.entries(accession.values).map(([iso, year]) => [iso, iso === 'MLT' ? '2004' : year])) })).toMatch(/가입 연도\(2004\)/);
    expect(euAccessionSourceProblem({ ...accession, values: { ...accession.values, ZZ: 2004 } })).toMatch(/ISO 코드가 잘못된 항목/);
    const wrongIso = { ...accession.values, XXA: 2004 };
    delete wrongIso.MLT;
    expect(euAccessionSourceProblem({ ...accession, values: wrongIso })).toMatch(/빠진 현재 회원국 몰타.*명단 밖 코드 XXA/);
    const wrongYear = { ...accession.values, MLT: 2007 };
    expect(euAccessionSourceProblem({ ...accession, values: wrongYear })).toMatch(/몰타 \(MLT\)의 가입 연도가 버전 기준\(2004년\)/);
    expect(euAccessionSourceProblem({ ...accession, year: '2026' })).toMatch(/year가 2026년 정수/);
    expect(euAccessionSourceProblem({ ...accession, year: 2025 })).toMatch(/year가 2026년 정수/);

    mockFetch({ accession: { ...accession, values: truncatedValues } });
    render(<EuAccessionTimeline />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/현재 EU 27개 회원국 명단 검증 실패.*몰타/);
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('overlays all three datasets in the same coordinate view and preserves prior state when toggling', async () => {
    mockFetch();
    const onChange = vi.fn();
    render(<Controlled Component={TectonicOverlayMap} initial={{ note: '기존 기록', selectedDataId: 'd2' }} onChange={onChange} />);
    expect(await screen.findByRole('img', { name: /세계 경위도 지도에 켠 지진, 화산, 판 경계 레이어/ })).toBeTruthy();
    expect(screen.getByText(/현재 분화 중이라는 뜻이 아님/)).toBeTruthy();
    const earthquakeSourceUrl = new URL(screen.getByRole('link', { name: /USGS ComCat/ }).getAttribute('href'));
    expect(earthquakeSourceUrl.searchParams.get('starttime')).toBe('2000-01-01');
    expect(earthquakeSourceUrl.searchParams.get('endtime')).toBe('2026-01-01');
    expect(screen.getByText(/2000-01-01부터 2025-12-31까지 달력 연도 기준/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Smithsonian GVP/ }).getAttribute('href')).toContain('doi.org');
    fireEvent.click(screen.getByLabelText(/규모 6 이상 지진 ·/));
    expect(screen.getByRole('img', { name: /켜진 레이어: 판 경계 대표점, 홀로세 화산/ })).toBeTruthy();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      note: '기존 기록', selectedDataId: 'd2', layers: expect.objectContaining({ earthquakes: false }),
    }));
  });

  it('reports empty data and failed requests instead of implying a blank map is evidence', async () => {
    mockFetch({ plates: { type: 'FeatureCollection', features: [] }, quakes: { type: 'FeatureCollection', features: [] }, volcanoes: { type: 'FeatureCollection', features: [] } });
    render(<TectonicOverlayMap />);
    expect(await screen.findAllByText(/자료에 표시할 항목이 없습니다/)).toHaveLength(3);

    cleanup(); clearJsonCache();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => null })));
    render(<TectonicOverlayMap />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('provides a keyboard-accessible coordinate table with layer selection and pagination', async () => {
    mockFetch();
    render(<TectonicOverlayMap />);
    await screen.findByRole('img', { name: /세계 경위도 지도에 켠 지진, 화산, 판 경계 레이어/ });
    fireEvent.click(screen.getByText('스크린리더·표 기반 좌표 탐색'));
    const selector = screen.getByLabelText('표로 탐색할 자료');
    fireEvent.change(selector, { target: { value: 'earthquakes' } });
    expect(selector.value).toBe('earthquakes');
    expect(screen.getByRole('table').caption.textContent).toContain('규모 6 이상 지진 좌표');
    expect(screen.getAllByRole('row')).toHaveLength(51);
    expect(screen.getByRole('status').textContent).toMatch(/1 \/ \d+쪽/);
    fireEvent.click(screen.getByRole('button', { name: '다음 좌표' }));
    expect(screen.getByRole('status').textContent).toMatch(/2 \/ \d+쪽/);
    expect(screen.getByRole('table').textContent).toContain('위도');
    fireEvent.change(selector, { target: { value: 'volcanoes' } });
    expect(selector.value).toBe('volcanoes');
    expect(screen.getByRole('table').caption.textContent).toContain('홀로세 화산 좌표');
    expect(screen.getByRole('table').textContent).toContain('화산 번호 210010 · 해발 600m');
  });

  it('exposes saved map observations as QFT evidence with truthful source and time references', () => {
    const routineId = 'what-makes-you-say-that';
    const lesson = { id: 'lesson-02-02-1', steps: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }], lessonFlow: { routine: { id: routineId, steps: [] } } };
    const book = { routines: { items: {} } };
    const record = { lessonFlowState: { [lesson.id]: { [routineId]: { tectonicOverlayMap: { layers: { plates: true, earthquakes: false, volcanoes: true }, note: '태평양 주변이 겹친다.' } } } } };
    const evidence = lessonAnswerSources(record, lesson, book).find((item) => item.sourceRef.responseType === 'tectonic-overlay-map');
    expect(evidence.text).toContain('2000–2025');
    expect(evidence.text).toContain('2026-11-15');
    expect(evidence.text).toContain('현재 분화 상태를 뜻하지 않음');
    expect(evidence.text).toContain('켜 둔 레이어: 판 경계 대표점, 홀로세 화산');
  });

  it('keeps the legacy single-source QFT record readable and labels new EU evidence as current-member filtering', () => {
    const lessonId = 'lesson-01-02-1';
    const routineId = 'claim-support-question';
    const lesson = { id: lessonId, steps: [{ id: 'd2' }], lessonFlow: { routine: { id: routineId, steps: [] } } };
    const legacy = { lessonFlowState: { [lessonId]: { [routineId]: { dataNotes: { d2: '당시 자료 설명은 별도 기록' }, result: '이전 결과' } } } };
    expect(lessonAnswerSources(legacy, lesson, { routines: { items: {} } }).map((item) => item.text)).toEqual(expect.arrayContaining(['당시 자료 설명은 별도 기록', '이전 결과']));
    const saved = { lessonFlowState: { [lessonId]: { [routineId]: { euAccessionMap: { year: 2020, memberCount: 27, note: '변화 확인', sourceVersion: EU_ACCESSION_DATA_VERSION } } } } };
    const evidence = lessonAnswerSources(saved, lesson, { routines: { items: {} } }).find((item) => item.sourceRef.responseType === 'eu-accession-map');
    expect(evidence.text).toContain('현재 EU 회원국 중 가입 연도까지 필터');
    expect(evidence.text).toContain('당시의 전체 회원국 지도가 아님');
    expect(evidence.text).toContain('1973년 가입과 2020년 탈퇴');
    expect(evidence.text).toContain('대조함: 27/27개국');
    const unverified = { lessonFlowState: { [lessonId]: { [routineId]: { euAccessionMap: { year: 2020, memberCount: 999, note: '이전 기록' } } } } };
    const oldEvidence = lessonAnswerSources(unverified, lesson, { routines: { items: {} } }).find((item) => item.sourceRef.responseType === 'eu-accession-map');
    expect(oldEvidence.text).toContain('저장된 회원 수는 연도 범위·데이터 버전·현재 회원국 명단과 대조되지 않아 근거 수로 인용하지 않음');
    expect(oldEvidence.text).not.toContain('999');
    for (const invalidYear of [1957, 2027, 12.5, '2013']) {
      const invalidSaved = { lessonFlowState: { [lessonId]: { [routineId]: { euAccessionMap: { year: invalidYear, memberCount: 27, note: '기존 기록', sourceVersion: EU_ACCESSION_DATA_VERSION } } } } };
      const untrusted = lessonAnswerSources(invalidSaved, lesson, { routines: { items: {} } }).find((item) => item.sourceRef.responseType === 'eu-accession-map');
      expect(untrusted.text).toContain('저장된 회원 수는 연도 범위·데이터 버전·현재 회원국 명단과 대조되지 않아 근거 수로 인용하지 않음');
      expect(untrusted.sourceRef.year).toBeNull();
    }
    const record = { ...emptyUnitRecord('01-02'), lessonFlowState: saved.lessonFlowState };
    const exported = parseResultFile(JSON.stringify(buildResultFile(record, { id: '01-02', title: '지역 변화' })));
    expect(exported.ok).toBe(true);
    expect(exported.value.lessonFlowResponses[lessonId][routineId].euAccessionMap).toEqual({ year: 2020, memberCount: 27, note: '변화 확인', sourceVersion: EU_ACCESSION_DATA_VERSION });
  });
});
