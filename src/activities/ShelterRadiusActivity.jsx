import { useMemo } from 'react';
import { useJson } from '../viz/useJson.js';
import { SHELTER_RADIUS_SOURCE_VERSION, shelterFeatureKey } from './spatialRecordIds.js';

const SHELTER_URL = '/data/01-03/daejeon-seogu-earthquake-shelters.geojson';
const STOP_URL = '/data/01-03/daejeon-seogu-bus-stops.geojson';
const EARTH_RADIUS_METERS = 6371008.8;

function featureId(feature, index, prefix) {
  return prefix === 'shelter' ? shelterFeatureKey(feature) : String(feature.properties?.stop_id ?? feature.id ?? `stop-${feature.properties?.name ?? index}-${feature.properties?.dong ?? ''}`);
}

function coords(feature) {
  const value = feature?.geometry?.coordinates;
  return feature?.type === 'Feature' && feature.geometry?.type === 'Point'
    && Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1])
    && value[0] >= -180 && value[0] <= 180 && value[1] >= -90 && value[1] <= 90
    ? value : null;
}

function parsePointLayer(data, label) {
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    return { features: [], message: `${label} GeoJSON 형식이 올바르지 않습니다.`, severity: 'error' };
  }
  const features = data.features.filter((feature) => coords(feature) && feature.properties && typeof feature.properties === 'object');
  const invalidCount = data.features.length - features.length;
  if (!data.features.length) return { features, message: `${label} 자료에 사용할 수 있는 유효한 점이 없습니다.`, severity: 'empty' };
  if (!features.length) return { features, message: `${label} 자료에 사용할 수 있는 유효한 점이 없습니다. 잘못된 점 ${invalidCount}개를 제외했습니다.`, severity: 'error' };
  return { features, message: invalidCount ? `${label} GeoJSON의 유효하지 않은 점 ${invalidCount}개를 제외했습니다.` : '', severity: invalidCount ? 'warning' : '' };
}

export function approximateDistanceMeters(a, b) {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const radians = (degrees) => degrees * Math.PI / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLon = radians(lon2 - lon1);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

function displayDistance(meters) {
  return `${Math.round(meters / 10) * 10}m`;
}

function hasPreviousSnapshot(activity) {
  return Boolean(activity?.selectedShelter || activity?.selectedShelterId
    || (Array.isArray(activity?.nearbyStops) && activity.nearbyStops.length));
}

function snapshotForHistory(activity) {
  return {
    selectedShelterId: activity.selectedShelterId ?? '',
    selectedShelter: activity.selectedShelter ?? null,
    radiusMeters: activity.radiusMeters ?? 500,
    nearbyStops: Array.isArray(activity.nearbyStops) ? activity.nearbyStops : [],
    distanceAssumption: activity.distanceAssumption ?? '좌표 기준·검증 상태 미기록',
    distanceSourceVersion: activity.distanceSourceVersion ?? null,
    status: '미검증 이전 기록 · 현재 자료와 대조되지 않음',
  };
}

function appendPreviousSnapshot(activity) {
  if (!hasPreviousSnapshot(activity) || isVerifiedSnapshot(activity)) return activity.unverifiedPreviousAnalysis ?? [];
  const previous = snapshotForHistory(activity);
  const history = Array.isArray(activity.unverifiedPreviousAnalysis) ? activity.unverifiedPreviousAnalysis : [];
  if (history.some((entry) => entry.selectedShelterId === previous.selectedShelterId
    && entry.radiusMeters === previous.radiusMeters
    && JSON.stringify(entry.nearbyStops) === JSON.stringify(previous.nearbyStops))) return history;
  return [...history, previous];
}

function isVerifiedSnapshot(activity) {
  return activity?.distanceSourceVersion === SHELTER_RADIUS_SOURCE_VERSION
    && Boolean(activity.selectedShelterId)
    && activity.selectedShelterId === shelterFeatureKey(activity.selectedShelter);
}

export default function ShelterRadiusActivity({ value = {}, onChange = () => {} }) {
  const { status, data } = useJson(SHELTER_URL, STOP_URL);
  const [shelterData, stopData] = data ?? [];
  const shelterLayer = useMemo(() => parsePointLayer(shelterData, '대피 장소'), [shelterData]);
  const stopLayer = useMemo(() => parsePointLayer(stopData, '정류장'), [stopData]);
  const shelters = useMemo(() => shelterLayer.features.map((feature, index) => ({ feature, id: featureId(feature, index, 'shelter') })), [shelterLayer]);
  const stops = useMemo(() => stopLayer.features.map((feature, index) => ({ feature, id: featureId(feature, index, 'stop') })), [stopLayer]);
  const requestedShelter = typeof value.selectedShelterId === 'string' && value.selectedShelterId;
  const selected = requestedShelter ? shelters.find(({ id }) => id === requestedShelter) : shelters[0];
  const radius = Math.min(2000, Math.max(100, Number(value.radiusMeters) || 500));
  const shelterCoordinates = selected ? coords(selected.feature) : null;
  const nearbyStops = shelterCoordinates ? stops.flatMap(({ feature, id }) => {
    const stopCoordinates = coords(feature);
    if (!stopCoordinates) return [];
    const distance = approximateDistanceMeters(shelterCoordinates, stopCoordinates);
    return distance <= radius ? [{ feature, id, distance }] : [];
  }).sort((a, b) => a.distance - b.distance) : [];
  const sheltersVisible = value.layers?.shelters !== false;
  const stopsVisible = value.layers?.stops !== false;

  function update(patch) {
    const next = { ...value, ...patch };
    const hasNewShelterSelection = Object.hasOwn(patch, 'selectedShelterId');
    const nextShelter = hasNewShelterSelection
      ? shelters.find(({ id }) => id === next.selectedShelterId)
      : selected;
    const nextCenter = nextShelter ? coords(nextShelter.feature) : null;
    const nextRadius = Math.min(2000, Math.max(100, Number(next.radiusMeters) || 500));
    if (hasNewShelterSelection) {
      next.selectedShelterId = nextShelter?.id ?? '';
      next.selectedShelter = nextShelter ? {
        name: nextShelter.feature.properties?.name ?? '이름 미기록',
        category: nextShelter.feature.properties?.category ?? '유형 미기록',
      } : null;
    } else if (nextShelter && !next.selectedShelterId) {
      next.selectedShelterId = nextShelter.id;
      next.selectedShelter = {
        name: nextShelter.feature.properties?.name ?? '이름 미기록',
        category: nextShelter.feature.properties?.category ?? '유형 미기록',
      };
    }
    if (nextShelter && nextCenter) {
      next.selectedShelterId = nextShelter.id;
      next.selectedShelter = {
        name: nextShelter.feature.properties?.name ?? '이름 미기록',
        category: nextShelter.feature.properties?.category ?? '유형 미기록',
      };
      next.radiusMeters = nextRadius;
      next.nearbyStops = stops.flatMap(({ feature, id }) => {
        const stopCoordinates = coords(feature);
        if (!stopCoordinates) return [];
        const distanceMeters = approximateDistanceMeters(nextCenter, stopCoordinates);
        return distanceMeters <= nextRadius ? [{
          id, name: feature.properties?.name ?? '이름 미기록',
          dong: feature.properties?.dong ?? '행정동 미기록',
          distanceMeters: Math.round(distanceMeters / 10) * 10,
        }] : [];
      }).sort((a, b) => a.distanceMeters - b.distanceMeters);
      next.distanceAssumption = 'GeoJSON 경위도를 WGS84로 가정한 근사 직선거리; 원자료 좌표 기준계 확인 및 위치 검증 필요';
      next.distanceSourceVersion = SHELTER_RADIUS_SOURCE_VERSION;
      next.unverifiedPreviousAnalysis = appendPreviousSnapshot(value);
    } else {
      next.unverifiedPreviousAnalysis = appendPreviousSnapshot(value);
    }
    onChange(next);
  }

  if (status === 'loading') return <section className="shelter-radius-activity" aria-labelledby="shelter-radius-title"><h3 id="shelter-radius-title">대피 장소·정류장 근사 직선거리 탐색</h3><p role="status">대피 장소와 정류장 위치 자료를 불러오는 중입니다.</p></section>;
  if (status === 'error') return <section className="shelter-radius-activity" aria-labelledby="shelter-radius-title"><h3 id="shelter-radius-title">대피 장소·정류장 근사 직선거리 탐색</h3><p role="alert">위치 자료를 불러오지 못했습니다. 페이지를 새로 고친 뒤 다시 확인하세요.</p></section>;

  return <section className="shelter-radius-activity" aria-labelledby="shelter-radius-title">
    <h3 id="shelter-radius-title">대피 장소·정류장 근사 직선거리 탐색</h3>
    <p className="availability-note">2026-01-21 대피 장소와 2025-04-24 정류장 자료를 사용합니다. 정류장 원자료의 좌표 기준계가 확인되지 않았습니다. GeoJSON 경위도를 WGS84로 가정해 계산한 근사 직선거리이며, 좌표·계산 정확도는 원자료와 대조해 검증해야 합니다.</p>
    <p className="hint">아래 반경은 지도 점 사이의 대략적인 직선거리 비교입니다. 도로·보행 경로·경사·운행 여부·대피 적합성·시설 수용력을 나타내거나 판정하지 않습니다.</p>
    {!selected && hasPreviousSnapshot(value) && <section className="shelter-radius-unverified-history" aria-label="미검증 이전 반경 분석 기록">
      <h4>미검증 이전 기록 · 현재 자료와 대조되지 않음</h4>
      <p>저장 당시 기준 장소: {value.selectedShelter?.name ?? value.selectedShelterId ?? '장소 이름 없음'} · 저장 반경: {value.radiusMeters ?? 500}m</p>
      {(value.nearbyStops ?? []).length > 0 && <ul>{value.nearbyStops.map((stop, index) => <li key={`${stop.id ?? stop.name}:${index}`}>{stop.name ?? '정류장 이름 없음'} · 저장 당시 좌표 근사 {Number.isFinite(stop.distanceMeters) ? `${stop.distanceMeters}m` : '거리 미기록'}</li>)}</ul>}
      <p className="hint">이전 장소 ID가 현재 자료의 장소와 맞는지 확인되지 않았으므로, 이 스냅샷은 현재 반경 분석·QFT 근거로 사용하지 않습니다.</p>
    </section>}
    {Array.isArray(value.unverifiedPreviousAnalysis) && value.unverifiedPreviousAnalysis.length > 0 && <details className="shelter-radius-unverified-history">
      <summary>보존된 미검증 이전 반경 기록 {value.unverifiedPreviousAnalysis.length}건</summary>
      {value.unverifiedPreviousAnalysis.map((entry, index) => <p key={`${entry.selectedShelterId}:${index}`}>{entry.selectedShelter?.name ?? entry.selectedShelterId ?? '장소 이름 없음'} · 저장 반경 {entry.radiusMeters ?? 500}m · 대조 전 기록</p>)}
    </details>}
    {(shelterLayer.message || stopLayer.message) && <ul className="shelter-radius-data-problems" aria-label="자료 점 검증 및 빈 상태 안내">
      {shelterLayer.message && <li role={shelterLayer.severity === 'error' ? 'alert' : 'status'}>{shelterLayer.message}</li>}
      {stopLayer.message && <li role={stopLayer.severity === 'error' ? 'alert' : 'status'}>{stopLayer.message}</li>}
    </ul>}
    <fieldset className="shelter-radius-layers">
      <legend>지도 레이어 켜기·끄기</legend>
      <label><input type="checkbox" checked={sheltersVisible} onChange={(event) => update({ layers: { ...(value.layers ?? {}), shelters: event.target.checked } })} />대피 장소 레이어 표시</label>
      <label><input type="checkbox" checked={stopsVisible} onChange={(event) => update({ layers: { ...(value.layers ?? {}), stops: event.target.checked } })} />정류장 레이어 표시</label>
    </fieldset>
    <label htmlFor="shelter-radius-center">기준 대피 장소</label>
    <select id="shelter-radius-center" value={selected?.id ?? ''} disabled={!shelters.length} onChange={(event) => update({ selectedShelterId: event.target.value })}>
      {!shelters.length && <option value="">선택할 수 있는 대피 장소 없음</option>}
      {requestedShelter && !selected && <option value="">이전 대피 장소 선택은 현재 자료에서 확인되지 않음</option>}
      {shelters.map(({ feature, id }) => <option key={id} value={id}>{feature.properties?.name ?? '이름 미기록'} · {feature.properties?.category ?? '유형 미기록'}</option>)}
    </select>
    {requestedShelter && !selected && <p className="hint" role="status">이전 대피 장소 선택 ID({requestedShelter})는 현재 자료와 일치하지 않습니다. 이전 기록은 보존하며, 새 장소를 선택해야 분석할 수 있습니다.</p>}
    {!shelters.length && <p className="hint" role={shelterLayer.severity === 'error' ? 'alert' : 'status'}>기준 대피 장소를 찾을 수 없어 반경 분석을 표시하지 않습니다.</p>}
    <label htmlFor="shelter-radius-range">표시할 근사 반경 · 미터</label>
    <div className="shelter-radius-control"><input id="shelter-radius-range" type="range" min="100" max="2000" step="100" disabled={!selected} value={radius} onChange={(event) => update({ radiusMeters: Number(event.target.value) })} /><output htmlFor="shelter-radius-range">{radius}m</output></div>
    <figure className="shelter-radius-map">
      <svg viewBox="0 0 320 240" role="img" aria-label={selected ? `${selected.feature.properties?.name ?? '선택한 대피 장소'} 기준 ${radius}m 근사 직선거리 반경과 반경 안 정류장 ${nearbyStops.length}곳. 지도·목록 표시 ${stopsVisible ? '켬' : '끔'}. WGS84 가정, 좌표 검증 필요` : '유효한 기준 대피 장소가 없어 반경을 그리지 않음'}>
        <rect width="320" height="240" fill="#f1f7f6" />
        {selected && <circle cx="160" cy="120" r="85" fill="#dcebe5" stroke="#477a69" strokeWidth="2" />}
        {selected && <text x="160" y="25" textAnchor="middle" fontSize="13" fill="#334744">근사 {radius}m 반경</text>}
        {stopsVisible && nearbyStops.map(({ feature, id, distance }, index) => {
          const [lon, lat] = coords(feature);
          const [centerLon, centerLat] = shelterCoordinates ?? [lon, lat];
          const east = (lon - centerLon) * Math.PI / 180 * EARTH_RADIUS_METERS * Math.cos(centerLat * Math.PI / 180);
          const north = (lat - centerLat) * Math.PI / 180 * EARTH_RADIUS_METERS;
          const scale = 78 / radius;
          const x = Math.max(74, Math.min(246, 160 + east * scale));
          const y = Math.max(42, Math.min(198, 120 - north * scale));
          return <g key={id}><circle cx={x} cy={y} r="4" fill="#d28e3d" /><title>{`${feature.properties?.name ?? '정류장'} · ${displayDistance(distance)}`}</title></g>;
        })}
        {sheltersVisible && selected && <path d="M 160 108 L 172 120 L 160 132 L 148 120 Z" fill="#477a69"><title>선택한 대피 장소</title></path>}
        {!sheltersVisible && <text x="160" y="224" textAnchor="middle" fontSize="12" fill="#536765">대피 장소 레이어 숨김</text>}
      </svg>
      <figcaption>마름모는 선택한 대피 장소, 원은 반경 안에 계산된 정류장입니다. 점의 위치와 거리는 WGS84 가정 근사입니다.</figcaption>
    </figure>
    <p className="shelter-radius-count" role="status">반경 안 분석 정류장: {nearbyStops.length}곳{selected ? ` · 기준 ${selected.feature.properties?.name ?? '대피 장소'} · ${radius}m` : ''}</p>
    <p className="shelter-radius-layer-visibility">지도·목록 표시: {stopsVisible ? '켬' : '끔'} · 대피 장소 지도 표시: {sheltersVisible ? '켬' : '끔'}</p>
    {stopsVisible && stopLayer.features.length > 0 && <ul className="shelter-radius-stop-list" aria-label="반경 안의 정류장 목록">
      {nearbyStops.map(({ feature, id, distance }) => <li key={id}><strong>{feature.properties?.name ?? '이름 미기록'}</strong> · {feature.properties?.dong ?? '행정동 미기록'} · 좌표 근사 {displayDistance(distance)} · {feature.properties?.category ?? '안내 단말기 정보 없음'}</li>)}
      {nearbyStops.length === 0 && <li>{selected ? '선택 반경 안에 포함된 정류장이 없습니다.' : '유효한 기준 대피 장소가 없습니다.'}</li>}
    </ul>}
    <label htmlFor="shelter-radius-note">추가 조사 후보와 필요한 확인 자료</label>
    <textarea id="shelter-radius-note" rows="3" value={value.note ?? ''} onChange={(event) => update({ note: event.target.value })} />
    <p className="hint">거리 수치는 WGS84 좌표 가정에서 얻은 근사 직선거리입니다. 좌표 기준계와 위치를 검증하기 전에는 결과를 확정하지 마세요. 보행 거리·접근성·시설 수용력 판정이 아닙니다.</p>
  </section>;
}
