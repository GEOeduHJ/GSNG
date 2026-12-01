import { useMemo } from 'react';
import { useJson } from '../viz/useJson.js';
import { ACTUAL_GIS_SOURCE_VERSION, actualFeatureKey } from './spatialRecordIds.js';

const CITY_URL = '/data/01-03/populated-places-top32.geojson';
const AIRPORT_URL = '/data/01-03/world-major-airports.geojson';
const WIDTH = 960;
const HEIGHT = 460;
const PAD = 24;

function usablePoint(feature) {
  const coordinates = feature?.geometry?.coordinates;
  return feature?.type === 'Feature' && feature.geometry?.type === 'Point'
    && Array.isArray(coordinates) && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])
    && coordinates[0] >= -180 && coordinates[0] <= 180 && coordinates[1] >= -90 && coordinates[1] <= 90
    && Boolean(feature.properties?.name);
}

function featuresOf(data) {
  return data?.type === 'FeatureCollection' && Array.isArray(data.features)
    ? data.features.filter(usablePoint)
    : [];
}

function featureId(feature, kind) {
  return actualFeatureKey(kind, feature);
}

function layerMessage(data, label) {
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) return `${label} GeoJSON 형식이 올바르지 않습니다.`;
  const usable = data.features.filter(usablePoint).length;
  const invalid = data.features.length - usable;
  if (!data.features.length) return `${label} 자료에 표시할 점이 없습니다.`;
  if (!usable) return `${label} 자료에 사용할 수 있는 유효한 점이 없습니다. 유효하지 않은 점 ${invalid}개를 제외했습니다.`;
  return invalid ? `${label} GeoJSON에서 유효하지 않은 점 ${invalid}개를 제외했습니다.` : '';
}

function pointPosition(feature) {
  const coordinates = feature.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const [longitude, latitude] = coordinates;
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return {
    x: PAD + ((longitude + 180) / 360) * (WIDTH - PAD * 2),
    y: PAD + ((90 - latitude) / 180) * (HEIGHT - PAD * 2),
  };
}

function featureName(feature) {
  return feature.properties?.name ?? '이름 미기록';
}

function CityDetails({ feature }) {
  if (!feature) return <p className="hint">도시를 선택하면 자료에 기록된 속성이 여기에 나타납니다.</p>;
  const props = feature.properties ?? {};
  return <dl className="actual-gis-details">
    <dt>도시</dt><dd>{featureName(feature)}</dd>
    <dt>국가</dt><dd>{props.country ?? '자료에 없음'}</dd>
    <dt>POP_MAX</dt><dd>{props.pop_max != null && Number.isFinite(Number(props.pop_max)) ? `${Number(props.pop_max).toLocaleString('ko-KR')}명` : '자료에 없음'}</dd>
  </dl>;
}

function AirportDetails({ feature }) {
  if (!feature) return <p className="hint">공항을 선택하면 자료에 기록된 속성이 여기에 나타납니다.</p>;
  const props = feature.properties ?? {};
  return <dl className="actual-gis-details">
    <dt>공항</dt><dd>{featureName(feature)}</dd>
    <dt>IATA 코드</dt><dd>{props.iata ?? '자료에 없음'}</dd>
    <dt>분류</dt><dd>{props.category ?? '자료에 없음'}</dd>
    <dt>자료상 위치</dt><dd>{props.location ?? '자료에 없음'}</dd>
  </dl>;
}

export default function ActualGisLayerActivity({ value = {}, onChange = () => {} }) {
  const { status, data } = useJson(CITY_URL, AIRPORT_URL);
  const [cityData, airportData] = data ?? [];
  const cities = useMemo(() => featuresOf(cityData).map((feature) => ({ feature, id: featureId(feature, 'city') })), [cityData]);
  const airports = useMemo(() => featuresOf(airportData).map((feature) => ({ feature, id: featureId(feature, 'airport') })), [airportData]);
  const layerState = value.layers ?? {};
  const citiesVisible = layerState.cities !== false;
  const airportsVisible = layerState.airports !== false;
  const selectedCity = cities.find(({ id }) => id === value.selectedCity)?.feature;
  const selectedAirport = airports.find(({ id }) => id === value.selectedAirport)?.feature;
  const visibleLayerNames = [citiesVisible && '도시', airportsVisible && '공항'].filter(Boolean).join('·') || '없음';

  const cityProblem = layerMessage(cityData, '도시');
  const airportProblem = layerMessage(airportData, '공항');

  function update(patch) {
    const next = { ...value, ...patch };
    const verifiedSelections = { ...(value.verifiedSelections ?? {}) };
    for (const [kind, items, idKey, attributeKey] of [
      ['city', cities, 'selectedCity', 'cityAttributes'],
      ['airport', airports, 'selectedAirport', 'airportAttributes'],
    ]) {
      if (!Object.hasOwn(patch, idKey)) continue;
      const selectedId = next[idKey];
      const selected = items.find(({ id }) => id === selectedId)?.feature;
      if (value[idKey] && !items.some(({ id }) => id === value[idKey]) && (value[attributeKey] || value[idKey] !== selectedId)) {
        next.unverifiedSelectionHistory = [
          ...(Array.isArray(value.unverifiedSelectionHistory) ? value.unverifiedSelectionHistory : []),
          { kind, id: value[idKey], attributes: value[attributeKey] ?? null },
        ];
      }
      if (!selected) {
        next[attributeKey] = null;
        delete verifiedSelections[kind];
        continue;
      }
      const props = selected.properties ?? {};
      next[attributeKey] = kind === 'city' ? {
        name: featureName(selected), country: props.country ?? null,
        popMax: props.pop_max != null && Number.isFinite(Number(props.pop_max)) ? Number(props.pop_max) : null,
      } : {
        name: featureName(selected), iata: props.iata ?? null,
        category: props.category ?? null, location: props.location ?? null,
      };
      verifiedSelections[kind] = { key: selectedId, sourceVersion: ACTUAL_GIS_SOURCE_VERSION };
    }
    next.verifiedSelections = verifiedSelections;
    onChange(next);
  }

  if (status === 'loading') return <section className="actual-gis-activity" aria-labelledby="actual-gis-title"><h3 id="actual-gis-title">실제 공개자료 GIS 레이어 조작</h3><p role="status">도시·공항 위치 자료를 불러오는 중입니다.</p></section>;
  if (status === 'error') return <section className="actual-gis-activity" aria-labelledby="actual-gis-title"><h3 id="actual-gis-title">실제 공개자료 GIS 레이어 조작</h3><p role="alert">자료를 불러오지 못했습니다. 페이지를 새로 고친 뒤 다시 확인하세요.</p></section>;

  return <section className="actual-gis-activity" aria-labelledby="actual-gis-title">
    <h3 id="actual-gis-title">실제 공개자료 GIS 레이어 조작</h3>
    <p className="availability-note">가상 커뮤니티 지도와 구분되는 실제 공개자료입니다. 창작된 지역이나 조건은 사용하지 않습니다. 배경 해안선 없이 경위도 점을 단순 배치한 개략도이며 위치 비교용입니다.</p>
    <p className="hint">도시 출처: <a href="https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/" target="_blank" rel="noreferrer">Natural Earth 1:10m Populated Places v5.1.2 ↗</a>, POP_MAX 상위 32곳(2026-11-27 자료 구성; 인구 기준 연도는 미표기). 공항 출처: <a href="https://www.naturalearthdata.com/downloads/10m-cultural-vectors/airports/" target="_blank" rel="noreferrer">Natural Earth 10m Airports v5.0.0 ↗</a>, scalerank 3 이하·위치 approximate 미표시 90곳(2026-11-27 자료 구성).</p>
    <p className="hint">공항 자료에는 항공편 수·여객 처리량·현재 운항 여부가 없습니다. POP_MAX는 도시마다 정의와 기준 시점이 다를 수 있습니다.</p>
    {(cityProblem || airportProblem) && <ul className="actual-gis-data-problems" aria-label="자료 형식 및 점 검증 안내">{cityProblem && <li role={cityProblem.includes('올바르지 않습니다') || cityProblem.includes('사용할 수 있는') ? 'alert' : 'status'}>{cityProblem}</li>}{airportProblem && <li role={airportProblem.includes('올바르지 않습니다') || airportProblem.includes('사용할 수 있는') ? 'alert' : 'status'}>{airportProblem}</li>}</ul>}
    <fieldset className="actual-gis-layers">
      <legend>지도 레이어 켜기·끄기</legend>
      <label><input type="checkbox" checked={citiesVisible} onChange={(event) => update({ layers: { ...layerState, cities: event.target.checked } })} />도시 위치 레이어 표시</label>
      <label><input type="checkbox" checked={airportsVisible} onChange={(event) => update({ layers: { ...layerState, airports: event.target.checked } })} />공항 위치 레이어 표시</label>
    </fieldset>
    <figure className="actual-gis-map">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`도시와 공항의 실제 공개 위치를 경위도에 단순 배치한 개략도. 켜진 레이어: ${visibleLayerNames}`}>
        <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="#f1f7f6" />
        {[-120, -60, 0, 60, 120].map((longitude) => {
          const x = PAD + ((longitude + 180) / 360) * (WIDTH - PAD * 2);
          return <g key={`lon-${longitude}`}><line x1={x} y1={PAD} x2={x} y2={HEIGHT - PAD} stroke="#d3e0de" /><text x={x} y={HEIGHT - 4} textAnchor="middle" fontSize="11" fill="#536765">{longitude}°</text></g>;
        })}
        {[-60, -30, 0, 30, 60].map((latitude) => {
          const y = PAD + ((90 - latitude) / 180) * (HEIGHT - PAD * 2);
          return <g key={`lat-${latitude}`}><line x1={PAD} y1={y} x2={WIDTH - PAD} y2={y} stroke="#d3e0de" /><text x="2" y={y + 4} fontSize="11" fill="#536765">{latitude}°</text></g>;
        })}
        {citiesVisible && <g aria-label="도시 위치 점">
          {cities.map(({ feature, id }) => {
            const point = pointPosition(feature);
            return point && <circle key={id} cx={point.x} cy={point.y} r="3.2" fill="#2166ac" aria-label={`도시 ${featureName(feature)}`} />;
          })}
        </g>}
        {airportsVisible && <g aria-label="공항 위치 점">
          {airports.map(({ feature, id }) => {
            const point = pointPosition(feature);
            return point && <path key={id} d={`M ${point.x} ${point.y - 4} l 4 4 -4 4 -4 -4 z`} fill="#d55e00" aria-label={`공항 ${featureName(feature)}`} />;
          })}
        </g>}
      </svg>
      <figcaption><span aria-hidden="true" style={{ color: '#2166ac' }}>●</span> 도시 · <span aria-hidden="true" style={{ color: '#d55e00' }}>◆</span> 공항. 경도·위도 눈금에 위치를 단순 배치했습니다.</figcaption>
    </figure>
    <div className="actual-gis-inspectors">
      <fieldset>
        <legend>도시 속성 확인</legend>
        <label htmlFor="actual-gis-city">확인할 도시와 속성</label>
        <select id="actual-gis-city" value={selectedCity ? value.selectedCity : ''} onChange={(event) => update({ selectedCity: event.target.value })}>
          <option value="">도시 선택</option>
          {cities.map(({ feature, id }) => <option key={id} value={id}>{featureName(feature)}</option>)}
        </select>
        {value.selectedCity && !selectedCity && <p className="hint" role="status">이전 도시 선택 ID({value.selectedCity})는 현재 자료와 일치하지 않아 미검증 상태입니다. 이전 기록은 아래에 보존되어 있습니다.</p>}
        <CityDetails feature={selectedCity} />
        {!selectedCity && value.cityAttributes && <p className="hint">이전 저장 속성 · 현재 점과 연결되지 않은 기록: {value.cityAttributes.name} · {value.cityAttributes.country ?? '국가 자료 없음'} · POP_MAX {value.cityAttributes.popMax ?? '자료 없음'}</p>}
      </fieldset>
      <fieldset>
        <legend>공항 속성 확인</legend>
        <label htmlFor="actual-gis-airport">확인할 공항과 속성</label>
        <select id="actual-gis-airport" value={selectedAirport ? value.selectedAirport : ''} onChange={(event) => update({ selectedAirport: event.target.value })}>
          <option value="">공항 선택</option>
          {airports.map(({ feature, id }) => <option key={id} value={id}>{featureName(feature)}{feature.properties?.iata ? ` (${feature.properties.iata})` : ''}</option>)}
        </select>
        {value.selectedAirport && !selectedAirport && <p className="hint" role="status">이전 공항 선택 ID({value.selectedAirport})는 현재 자료와 일치하지 않아 미검증 상태입니다. 이전 기록은 아래에 보존되어 있습니다.</p>}
        <AirportDetails feature={selectedAirport} />
        {!selectedAirport && value.airportAttributes && <p className="hint">이전 저장 속성 · 현재 점과 연결되지 않은 기록: {value.airportAttributes.name} · {value.airportAttributes.iata ?? '코드 자료 없음'}</p>}
      </fieldset>
    </div>
    <label htmlFor="actual-gis-note">도시·공항 레이어와 속성에서 찾은 관계와 한계</label>
    <textarea id="actual-gis-note" rows="3" value={value.note ?? ''} onChange={(event) => update({ note: event.target.value })} />
  </section>;
}
