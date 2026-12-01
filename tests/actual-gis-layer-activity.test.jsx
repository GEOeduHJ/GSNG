import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ActualGisLayerActivity from '../src/activities/ActualGisLayerActivity.jsx';
import { ACTUAL_GIS_SOURCE_VERSION, actualFeatureKey } from '../src/activities/spatialRecordIds.js';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { clearJsonCache } from '../src/viz/useJson.js';

const cityData = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: 'city-tokyo', geometry: { type: 'Point', coordinates: [139.75, 35.68] }, properties: { name: '도쿄도', country: '일본', pop_max: 35676000 } }],
};
const airportData = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: 'airport-hnd', geometry: { type: 'Point', coordinates: [139.78, 35.55] }, properties: { name: '하네다 공항', iata: 'HND', category: '주요 공항', location: '도쿄' } }],
};

function ControlledActivity({ onChange }) {
  const [value, setValue] = useState({});
  return <ActualGisLayerActivity value={value} onChange={(next) => { setValue(next); onChange(next); }} />;
}

function mockFetch() {
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => String(url).includes('populated-places') ? cityData : airportData,
  })));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); clearJsonCache(); });

describe('actual GIS layer activity', () => {
  it('uses stable attribute identities rather than array indexes or mutable GeoJSON IDs', () => {
    const first = { id: 'old-id-a', properties: { name: '도쿄도', country: '일본' } };
    const second = { id: 'new-id-b', properties: { name: '도쿄도', country: '일본' } };
    expect(actualFeatureKey('city', first)).toBe(actualFeatureKey('city', second));
    expect(actualFeatureKey('city', first)).not.toBe(actualFeatureKey('city', { properties: { name: '도쿄도', country: '다른 나라' } }));
  });

  it('does not offer old selected IDs without verification as QFT material evidence', () => {
    const routineId = 'parts-purposes-complexities';
    const lessonId = 'lesson-01-03-1';
    const lesson = { id: lessonId, steps: [{ id: 'd1', type: 'map' }, { id: 'd3', type: 'map' }], lessonFlow: { routine: { id: routineId, steps: [] } } };
    const book = { routines: { items: { [routineId]: { nameKo: '부분·목적·복잡성' } } } };
    const record = { lessonFlowState: { [lessonId]: { [routineId]: { actualGisActivity: {
      selectedCity: 'city-removed-previously', cityAttributes: { name: '없어진 도시', country: '일본', popMax: 10 },
    } } } } };
    expect(lessonAnswerSources(record, lesson, book).some((source) => source.sourceRef.responseType === 'actual-gis-activity')).toBe(false);
  });

  it('preserves stale selected IDs and attributes without presenting them as current selections', async () => {
    clearJsonCache();
    mockFetch();
    const onChange = vi.fn();
    const stale = { selectedCity: 'city-99-old-place', cityAttributes: { name: '이전 도시', country: '옛 국가', popMax: 42 } };
    render(<ActualGisLayerActivity value={stale} onChange={onChange} />);
    expect(await screen.findByRole('heading', { name: '실제 공개자료 GIS 레이어 조작' })).toBeTruthy();
    expect(screen.getByLabelText('확인할 도시와 속성').value).toBe('');
    expect(screen.getByText(/이전 도시 선택 ID\(city-99-old-place\).*미검증 상태/)).toBeTruthy();
    expect(screen.getByText(/이전 저장 속성 · 현재 점과 연결되지 않은 기록: 이전 도시/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('도시 위치 레이어 표시'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ selectedCity: stale.selectedCity, cityAttributes: stale.cityAttributes }));
  });

  it('loads linked city and airport points, toggles layers, and records selected attributes', async () => {
    mockFetch();
    const onChange = vi.fn();
    render(<ControlledActivity onChange={onChange} />);

    expect(await screen.findByRole('heading', { name: '실제 공개자료 GIS 레이어 조작' })).toBeTruthy();
    expect(screen.getByText(/가상 커뮤니티 지도와 구분되는 실제 공개자료/)).toBeTruthy();
    expect(screen.getByRole('group', { name: '지도 레이어 켜기·끄기' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /켜진 레이어: 도시·공항/ })).toBeTruthy();

    fireEvent.click(screen.getByLabelText('도시 위치 레이어 표시'));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ layers: expect.objectContaining({ cities: false }) })));
    expect(screen.getByRole('img', { name: /켜진 레이어: 공항/ })).toBeTruthy();

    const cityId = screen.getByLabelText('확인할 도시와 속성').options[1].value;
    fireEvent.change(screen.getByLabelText('확인할 도시와 속성'), { target: { value: cityId } });
    expect(screen.getAllByText('도쿄도').length).toBeGreaterThan(1);
    expect(screen.getByText(/35,676,000/)).toBeTruthy();
    const airportId = screen.getByLabelText('확인할 공항과 속성').options[1].value;
    fireEvent.change(screen.getByLabelText('확인할 공항과 속성'), { target: { value: airportId } });
    expect(screen.getByText('하네다 공항')).toBeTruthy();
    expect(screen.getAllByText(/HND/).length).toBeGreaterThan(1);

    fireEvent.change(screen.getByLabelText('도시·공항 레이어와 속성에서 찾은 관계와 한계'), { target: { value: '도시와 공항 점의 분포를 비교했다.' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ note: '도시와 공항 점의 분포를 비교했다.', cityAttributes: { name: '도쿄도', country: '일본', popMax: 35676000 }, airportAttributes: { name: '하네다 공항', iata: 'HND', category: '주요 공항', location: '도쿄' } }));
    expect(screen.getByText(/공항 자료에는 항공편 수·여객 처리량·현재 운항 여부가 없습니다/)).toBeTruthy();
  });
});
