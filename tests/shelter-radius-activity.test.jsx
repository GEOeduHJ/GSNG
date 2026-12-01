import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ShelterRadiusActivity from '../src/activities/ShelterRadiusActivity.jsx';
import { clearJsonCache } from '../src/viz/useJson.js';
import { CURRENT_SHELTER_KEYS, isVerifiedShelterRadiusAnalysis, shelterFeatureKey } from '../src/activities/spatialRecordIds.js';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';

const shelters = { type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [127, 36] }, properties: { name: '삼천초등학교', category: '학교운동장' } },
] };
const stops = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'near-stop', geometry: { type: 'Point', coordinates: [127.0005, 36.0004] }, properties: { name: '가까운 정류장', dong: '테스트동', stop_id: 'near-stop', category: '안내 단말기 설치' } },
  { type: 'Feature', id: 'far-stop', geometry: { type: 'Point', coordinates: [127.009, 36] }, properties: { name: '먼 정류장', dong: '테스트동', stop_id: 'far-stop', category: '안내 단말기 미설치' } },
] };

function ControlledActivity({ onChange, initialValue = {} }) {
  const [value, setValue] = useState(initialValue);
  return <ShelterRadiusActivity value={value} onChange={(next) => { setValue(next); onChange(next); }} />;
}

function mockFetch(shelterValue = shelters, stopValue = stops) {
  clearJsonCache();
  vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok: true, json: async () => String(url).includes('shelters.geojson') ? shelterValue : stopValue })));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); clearJsonCache(); });

describe('shelter approximate radius activity', () => {
  it('keeps the QFT verification key registry aligned with current shelter GeoJSON', () => {
    const current = JSON.parse(readFileSync(path.resolve('public/data/01-03/daejeon-seogu-earthquake-shelters.geojson'), 'utf8'));
    const keys = new Set(current.features.map((feature) => shelterFeatureKey(feature)));
    expect(keys).toEqual(CURRENT_SHELTER_KEYS);
  });

  it('selects a shelter, shows nearby stops in a selected radius, and saves the assumptions with notes', async () => {
    mockFetch();
    const onChange = vi.fn();
    render(<ControlledActivity onChange={onChange} />);
    expect(await screen.findByRole('heading', { name: '대피 장소·정류장 근사 직선거리 탐색' })).toBeTruthy();
    expect(screen.getByText(/좌표 기준계가 확인되지 않았습니다/)).toBeTruthy();
    expect(screen.getByText(/GeoJSON 경위도를 WGS84로 가정해 계산한 근사 직선거리/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('기준 대피 장소'), { target: { value: 'shelter-0-삼천초등학교' } });
    expect(screen.getAllByText(/가까운 정류장/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/먼 정류장/)).toBeNull();
    fireEvent.change(screen.getByLabelText('표시할 근사 반경 · 미터'), { target: { value: '1000' } });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ radiusMeters: 1000 })));
    expect(screen.getAllByText(/먼 정류장/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('추가 조사 후보와 필요한 확인 자료'), { target: { value: '정류장까지 실제 보행 경로를 확인한다.' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ note: '정류장까지 실제 보행 경로를 확인한다.' }));
    fireEvent.click(screen.getByLabelText('정류장 레이어 표시'));
    expect(screen.getByText(/반경 안 분석 정류장: 2곳/)).toBeTruthy();
    expect(screen.getByText(/지도·목록 표시: 끔/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: '반경 안의 정류장 목록' })).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ nearbyStops: expect.arrayContaining([expect.objectContaining({ name: '가까운 정류장' }), expect.objectContaining({ name: '먼 정류장' })]), layers: expect.objectContaining({ stops: false }) }));
    expect(screen.getByText(/보행 거리·접근성·시설 수용력 판정이 아닙니다/)).toBeTruthy();
  });

  it('keeps stale shelter snapshots as unverified history and only records a current analysis after reselection', async () => {
    mockFetch();
    const onChange = vi.fn();
    const previous = {
      selectedShelterId: 'shelter-9-옛 장소',
      selectedShelter: { name: '옛 장소', category: '학교운동장' },
      radiusMeters: 800,
      nearbyStops: [{ id: 'old-stop', name: '옛 정류장', dong: '구 동네', distanceMeters: 320 }],
      distanceAssumption: '이전 좌표 가정',
      note: '이전 후보 메모',
    };
    render(<ControlledActivity onChange={onChange} initialValue={previous} />);
    expect(await screen.findByRole('heading', { name: '대피 장소·정류장 근사 직선거리 탐색' })).toBeTruthy();
    expect(screen.getByText(/이전 대피 장소 선택 ID.*현재 자료와 일치하지 않습니다/)).toBeTruthy();
    expect(screen.getByText(/미검증 이전 기록/)).toBeTruthy();
    expect(screen.getByText(/옛 정류장/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /유효한 기준 대피 장소가 없어 반경을 그리지 않음/ })).toBeTruthy();
    expect(document.querySelector('.shelter-radius-map circle')).toBeNull();

    fireEvent.change(screen.getByLabelText('추가 조사 후보와 필요한 확인 자료'), { target: { value: '현재 장소 자료를 확인한다.' } });
    const editedStale = onChange.mock.calls.at(-1)[0];
    expect(editedStale).toMatchObject({
      selectedShelterId: previous.selectedShelterId,
      selectedShelter: previous.selectedShelter,
      nearbyStops: previous.nearbyStops,
      unverifiedPreviousAnalysis: [expect.objectContaining({ selectedShelter: previous.selectedShelter, nearbyStops: previous.nearbyStops })],
    });
    expect(isVerifiedShelterRadiusAnalysis(editedStale)).toBe(false);
    const staleSource = lessonAnswerSources({ lessonFlowState: { 'lesson-01-03-3': { 'claim-support-question': { shelterRadiusActivity: editedStale } } } }, {
      id: 'lesson-01-03-3', steps: [], lessonFlow: { routine: { id: 'claim-support-question', steps: [] } },
    }, { routines: { items: {} } });
    expect(staleSource.some((source) => source.sourceRef.responseType === 'shelter-radius-activity')).toBe(false);

    const shelterSelect = screen.getByLabelText('기준 대피 장소');
    const currentId = shelterSelect.options[1].value;
    fireEvent.change(shelterSelect, { target: { value: currentId } });
    const current = onChange.mock.calls.at(-1)[0];
    expect(isVerifiedShelterRadiusAnalysis(current)).toBe(true);
    expect(current.selectedShelterId).toBe(shelterFeatureKey({ name: '삼천초등학교', category: '학교운동장' }));
    expect(current.nearbyStops).toEqual(expect.arrayContaining([expect.objectContaining({ name: '가까운 정류장' })]));
    expect(current.unverifiedPreviousAnalysis).toEqual(expect.arrayContaining([expect.objectContaining({ selectedShelterId: previous.selectedShelterId })]));
    const currentSources = lessonAnswerSources({ lessonFlowState: { 'lesson-01-03-3': { 'claim-support-question': { shelterRadiusActivity: current } } } }, {
      id: 'lesson-01-03-3', steps: [], lessonFlow: { routine: { id: 'claim-support-question', steps: [] } },
    }, { routines: { items: {} } });
    expect(currentSources.find((source) => source.sourceRef.responseType === 'shelter-radius-activity').text).toContain('삼천초등학교');
  });

  it('does not show an old snapshot as a current calculation while data is still loading', async () => {
    clearJsonCache();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const previous = { selectedShelterId: 'old-shelter-id', selectedShelter: { name: '옛 장소', category: '학교운동장' }, radiusMeters: 700, nearbyStops: [{ id: 'old-stop', name: '옛 정류장', distanceMeters: 100 }] };
    render(<ControlledActivity onChange={vi.fn()} initialValue={previous} />);
    expect((await screen.findByRole('status')).textContent).toContain('대피 장소와 정류장 위치 자료를 불러오는 중입니다.');
    expect(screen.queryByText(/현재 자료와 대조되지 않음/)).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('reports malformed and empty point layers without drawing an unanchored radius', async () => {
    mockFetch({ type: 'FeatureCollection', features: { broken: true } }, { type: 'FeatureCollection', features: [] });
    render(<ControlledActivity onChange={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: '대피 장소·정류장 근사 직선거리 탐색' })).toBeTruthy();
    expect(screen.getByText(/대피 장소 GeoJSON 형식이 올바르지 않습니다/)).toBeTruthy();
    expect(screen.getByText(/정류장 자료에 사용할 수 있는 유효한 점이 없습니다/)).toBeTruthy();
    expect(screen.getByText(/기준 대피 장소를 찾을 수 없어 반경 분석을 표시하지 않습니다/)).toBeTruthy();
    expect(document.querySelector('.shelter-radius-map circle')).toBeNull();
    expect(screen.getByLabelText('기준 대피 장소').disabled).toBe(true);
  });

  it('rejects invalid coordinate features while keeping a helpful empty shelter state', async () => {
    mockFetch({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: '잘못된 장소' }, geometry: { type: 'Point', coordinates: [500, 100] } }] }, stops);
    render(<ControlledActivity onChange={vi.fn()} />);
    expect(await screen.findByText(/대피 장소 자료에 사용할 수 있는 유효한 점이 없습니다/)).toBeTruthy();
    expect(screen.getByText(/잘못된 점 1개를 제외했습니다/)).toBeTruthy();
    expect(document.querySelector('.shelter-radius-map circle')).toBeNull();
  });
});
