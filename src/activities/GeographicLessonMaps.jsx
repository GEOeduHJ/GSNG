import { useState } from 'react';
import { BASE_MAP_URL } from '../viz/mapData.js';
import { useJson } from '../viz/useJson.js';
import { EU_ACCESSION_DATA_VERSION, EU_CURRENT_MEMBERS, euAccessionSourceProblem } from './euAccessionData.js';

const WORLD_URL = BASE_MAP_URL;
const EU_URL = '/data/01-02/eu-accession-year-map.json';
const TECTONIC_URLS = [
  '/data/02-02/plate-boundary-points.geojson',
  '/data/02-02/earthquakes-m6-2000-2025.geojson',
  '/data/02-02/holocene-volcanoes.geojson',
];
const VIEW = { width: 960, height: 460, pad: 20 };

function xy(longitude, latitude) {
  return {
    x: VIEW.pad + ((longitude + 180) / 360) * (VIEW.width - VIEW.pad * 2),
    y: VIEW.pad + ((90 - latitude) / 180) * (VIEW.height - VIEW.pad * 2),
  };
}

function ringPath(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return '';
  return ring.map(([longitude, latitude], index) => {
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return '';
    const point = xy(longitude, latitude);
    return `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(' ') + ' Z';
}

function countryPath(geometry) {
  if (!geometry) return '';
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.flatMap((polygon) => polygon.map(ringPath)).filter(Boolean).join(' ');
}

function WorldBase({ countries, fillFor = () => '#e6ebe7' }) {
  return <>
    <rect width={VIEW.width} height={VIEW.height} fill="#f4f7f5" />
    {[-120, -60, 0, 60, 120].map((longitude) => {
      const x = xy(longitude, 0).x;
      return <g key={`lon-${longitude}`}><line x1={x} y1="0" x2={x} y2={VIEW.height} stroke="#dde5e2" /><text x={x} y={VIEW.height - 4} textAnchor="middle" fontSize="11" fill="#536765">{longitude}°</text></g>;
    })}
    {[-60, -30, 0, 30, 60].map((latitude) => {
      const y = xy(0, latitude).y;
      return <g key={`lat-${latitude}`}><line x1="0" y1={y} x2={VIEW.width} y2={y} stroke="#dde5e2" /><text x="2" y={y + 12} fontSize="11" fill="#536765">{latitude}°</text></g>;
    })}
    {(countries?.features ?? []).map((feature, index) => {
      const path = countryPath(feature.geometry);
      return path && <path key={feature.properties?.iso_a3 ?? index} d={path} fill={fillFor(feature)} stroke="#fff" strokeWidth="0.65" />;
    })}
  </>;
}

function LayerStatus({ status, malformed, empty, label }) {
  if (status === 'loading') return <p role="status">{label} 자료를 불러오는 중입니다.</p>;
  if (status === 'error') return <p role="alert">{label} 자료를 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 열어 주세요.</p>;
  if (malformed) return <p role="alert">{label} 자료 형식이 올바르지 않아 지도에 표시하지 않았습니다.</p>;
  if (empty) return <p role="status">{label} 자료에 표시할 항목이 없습니다.</p>;
  return null;
}

function numericPoint(feature) {
  const coordinates = feature?.geometry?.coordinates;
  return feature?.type === 'Feature' && feature.geometry?.type === 'Point' && Array.isArray(coordinates)
    && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])
    && coordinates[0] >= -180 && coordinates[0] <= 180 && coordinates[1] >= -90 && coordinates[1] <= 90;
}

/** Year slider deliberately filters the source's present-day EU members; it is not a historical membership map. */
export function EuAccessionTimeline({ value = {}, onChange = () => {} }) {
  const { status, data } = useJson(WORLD_URL, EU_URL);
  const [world, source] = data ?? [];
  const validWorld = world?.type === 'FeatureCollection' && Array.isArray(world.features);
  const sourceProblem = euAccessionSourceProblem(source);
  const validSource = !sourceProblem;
  const minimum = 1958;
  const maximum = 2026;
  const year = Number.isInteger(value.year) ? Math.max(minimum, Math.min(maximum, value.year)) : maximum;
  const members = EU_CURRENT_MEMBERS.filter(({ year: accessionYear }) => accessionYear <= year);
  const memberCodes = new Set(members.map(({ iso }) => iso));
  const baseCodes = new Set((world?.features ?? []).map((feature) => feature.properties?.iso_a3).filter(Boolean));
  const missingShapes = members.filter(({ iso }) => !baseCodes.has(iso));
  const fillFor = (feature) => memberCodes.has(feature.properties?.iso_a3) ? '#27785e' : '#e6ebe7';
  return <section className="lesson-map-activity" aria-labelledby="eu-timeline-title">
    <h3 id="eu-timeline-title">EU 가입 연도 공간 비교</h3>
    <p className="availability-note">이 지도는 <strong>현재 회원국 중 선택한 연도까지 가입한 국가</strong>를 보여 줍니다. 선택 연도 당시의 전체 회원국 지도가 아닙니다.</p>
    {status === 'loading' && <LayerStatus status={status} label="EU 가입 연도와 세계 지도" />}
    {status === 'error' && <LayerStatus status={status} label="EU 가입 연도 또는 세계 지도" />}
    {status === 'ready' && (!validWorld || !validSource) && <p role="alert">{!validWorld ? '세계 지도 경계 자료 형식이 올바르지 않습니다.' : sourceProblem} 기준 목록: 현재 EU 회원국 27개 · 데이터 버전 {EU_ACCESSION_DATA_VERSION}.</p>}
    {status === 'ready' && validWorld && validSource && <>
      <label className="lesson-map-slider" htmlFor="eu-accession-year">연도: <output htmlFor="eu-accession-year">{year}년 · 현재 회원국 중 {members.length}/27개국</output></label>
      <input id="eu-accession-year" type="range" min={minimum} max={maximum} step="1" value={year} onChange={(event) => {
        const nextYear = Number(event.target.value);
        onChange({ ...value, year: nextYear, memberCount: EU_CURRENT_MEMBERS.filter((member) => member.year <= nextYear).length, sourceVersion: EU_ACCESSION_DATA_VERSION });
      }} aria-valuetext={`${year}년, 현재 회원국 중 ${members.length} / 27개국`} />
      <figure className="lesson-map-figure">
        <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="img" aria-label={`${year}년까지 가입한 현재 EU 회원국 ${members.length}개국의 세계 지도. 1958년부터 2026년까지의 가입 연도를 표시하며 당시 전체 회원국 지도가 아님.`}>
          <WorldBase countries={world} fillFor={fillFor} />
          {missingShapes.filter(({ iso }) => iso === 'MLT').map(({ iso, name, year: accessionYear }) => {
            const point = xy(14.3754, 35.9375);
            const active = accessionYear <= year;
            return <g key={iso} aria-label={`${name} ${accessionYear}년 가입 · 세계 지도 경계 도형 없음 · 좌표 표시${active ? '' : ' · 선택 연도 이후 가입'}`}>
              <circle cx={point.x} cy={point.y} r="6" fill={active ? '#27785e' : '#e6ebe7'} stroke="#163d35" strokeWidth="2" />
              <path d={`M${point.x + 7},${point.y} L${point.x + 48},${point.y - 24}`} stroke="#163d35" strokeWidth="1" />
              <text x={point.x + 50} y={point.y - 26} fontSize="12" fill="#163d35">몰타{active ? '' : ` · ${accessionYear}년`}</text>
            </g>;
          })}
        </svg>
        <figcaption>녹색은 현재 EU 회원국 가운데 가입 연도가 선택 연도 이하인 국가입니다. 회색은 나머지 국가입니다.</figcaption>
      </figure>
      <section aria-label="선택 연도까지 가입한 회원국 목록">
        <h4>현재 회원국 중 {year}년까지 가입한 국가 ({members.length}/27)</h4>
        <ul aria-label="현재 회원국의 국가 이름과 가입 연도">
          {members.map((member) => <li key={member.iso}>{member.name} · {member.year}년 가입{!baseCodes.has(member.iso) ? ' · 세계 지도 경계 도형 없음, 지도 좌표 표시' : ''}</li>)}
        </ul>
      </section>
      <p className="hint">자료: <a href="https://european-union.europa.eu/principles-countries-history/eu-enlargement_en" target="_blank" rel="noreferrer">European Union, EU enlargement history ↗</a>. 수집·기준 시점: 2026-11-27 / 현재 회원국 기준 2026년. 현재 회원국만 수록되어 영국은 빠져 있으며, 1973년 가입부터 2020년 탈퇴까지 역사 변화는 반영하지 않습니다. 1958년은 EEC 창립 참여 시점입니다.</p>
      <label htmlFor="eu-timeline-note">가입 연도와 공간 분포에서 관찰한 점·지도 한계</label>
      <textarea id="eu-timeline-note" rows="3" value={value.note ?? ''} onChange={(event) => onChange({ ...value, year, memberCount: members.length, sourceVersion: EU_ACCESSION_DATA_VERSION, note: event.target.value })} />
    </>}
  </section>;
}

const TECTONIC_LAYERS = [
  { id: 'plates', label: '판 경계 대표점', color: '#d55e00', shape: 'diamond', href: 'https://earthquake.usgs.gov/arcgis/rest/services/eq/map_plateboundaries/MapServer/1', source: 'USGS 판 경계 선 1,175개에서 약 350km 간격으로 뽑은 표본점. 경계선을 따라선 근사 위치이며 지진점이 아님.' },
  { id: 'earthquakes', label: '규모 6 이상 지진', color: '#2166ac', shape: 'circle', href: 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=2000-01-01&endtime=2026-01-01&minmagnitude=6&eventtype=earthquake&catalog=us', source: 'USGS ComCat catalog=us, 2000-01-01부터 2025-12-31까지 달력 연도 기준 규모 6 이상 지진. API 종료 경계는 2026-01-01이며 2026년 자료는 제작 스크립트에서 제외.' },
  { id: 'volcanoes', label: '홀로세 화산', color: '#8a4e8a', shape: 'triangle', href: 'https://doi.org/10.5479/si.GVP.VOTW5-2026.5.4', source: 'Smithsonian GVP Volcanoes of the World v.5.4.1, 2026-11-15 기준. 홀로세 화산 목록이며 현재 분화 중이라는 뜻이 아님.' },
];

function coordinateDescription(feature, layerId) {
  const properties = feature.properties ?? {};
  if (layerId === 'earthquakes') return `규모 ${properties.mag ?? '자료 없음'} · ${properties.year ?? properties.time ?? '날짜 자료 없음'}`;
  if (layerId === 'volcanoes') {
    const name = [properties.Volcano_Name, properties.name].find((value) => typeof value === 'string' && value.trim());
    const number = properties.volcano_number ?? properties.Volcano_Number;
    const elevation = properties.elevation_m ?? properties.Elevation;
    const details = [number != null && `화산 번호 ${number}`, Number.isFinite(Number(elevation)) && `해발 ${Number(elevation).toLocaleString('ko-KR')}m`].filter(Boolean);
    return [name || (number != null ? '' : '이름 미기록'), ...details].filter(Boolean).join(' · ');
  }
  return properties.category ?? properties.boundary_type ?? properties.name ?? '경계 유형 미기록';
}

function CoordinateTable({ features, layer, selectedLayerId, onLayerChange }) {
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(features.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = features.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return <details className="lesson-map-coordinates">
    <summary>스크린리더·표 기반 좌표 탐색</summary>
    <p>지도 점과 같은 원자료의 유효 좌표를 50개씩 표에 표시합니다. 표시 중인 레이어: {layer.label}. 유효한 점 {features.length.toLocaleString('ko-KR')}개.</p>
    <label htmlFor="tectonic-coordinate-layer">표로 탐색할 자료</label>
    <select id="tectonic-coordinate-layer" value={selectedLayerId} onChange={(event) => { onLayerChange(event.target.value); setPage(0); }}>
      {TECTONIC_LAYERS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
    </select>
    <p role="status">{currentPage + 1} / {pageCount}쪽 · {features.length.toLocaleString('ko-KR')}개 중 {Math.min(currentPage * pageSize + 1, features.length)}–{Math.min((currentPage + 1) * pageSize, features.length)}개</p>
    <div className="lesson-map-table-scroll" tabIndex="0" aria-label={`${layer.label} 좌표표 가로 스크롤 영역`}>
      <table>
        <caption>{layer.label} 좌표 · 경도·위도는 원자료 좌표(WGS84), {features.length.toLocaleString('ko-KR')}개 중 현재 쪽</caption>
        <thead><tr><th scope="col">번호</th><th scope="col">위도</th><th scope="col">경도</th><th scope="col">자료 속성</th></tr></thead>
        <tbody>{pageItems.map((feature, index) => {
          const [longitude, latitude] = feature.geometry.coordinates;
          return <tr key={feature.id ?? feature.properties?.event_id ?? feature.properties?.Volcano_Number ?? `${layer.id}-${currentPage}-${index}`}>
            <th scope="row">{currentPage * pageSize + index + 1}</th>
            <td>{latitude.toFixed(4)}</td><td>{longitude.toFixed(4)}</td><td>{coordinateDescription(feature, layer.id)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="row-actions">
      <button type="button" className="button secondary" disabled={currentPage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>이전 좌표</button>
      <button type="button" className="button secondary" disabled={currentPage >= pageCount - 1} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}>다음 좌표</button>
    </div>
  </details>;
}

export function TectonicOverlayMap({ value = {}, onChange = () => {} }) {
  const [coordinateLayerId, setCoordinateLayerId] = useState('plates');
  const { status, data } = useJson(WORLD_URL, ...TECTONIC_URLS);
  const [world, ...sources] = data ?? [];
  const validWorld = world?.type === 'FeatureCollection' && Array.isArray(world.features);
  const collectionValidity = sources.map((item) => item?.type === 'FeatureCollection' && Array.isArray(item.features));
  const layerFeatures = sources.map((item) => (item?.features ?? []).filter(numericPoint));
  const visibility = { plates: true, earthquakes: true, volcanoes: true, ...(value.layers ?? {}) };
  const mapReady = status === 'ready' && validWorld && collectionValidity.every(Boolean);
  const renderPoints = (features, layer) => features.map((feature, index) => {
    const [longitude, latitude] = feature.geometry.coordinates;
    const point = xy(longitude, latitude);
    const key = feature.id ?? feature.properties?.event_id ?? feature.properties?.Volcano_Number ?? `${layer.id}-${index}`;
    if (layer.shape === 'diamond') return <path key={key} d={`M${point.x},${point.y - 2.5} l2.5,2.5 -2.5,2.5 -2.5,-2.5 Z`} fill={layer.color} />;
    if (layer.shape === 'triangle') return <path key={key} d={`M${point.x},${point.y - 2.8} l2.8,5.6 h-5.6 Z`} fill={layer.color} />;
    return <circle key={key} cx={point.x} cy={point.y} r="1.8" fill={layer.color} />;
  });
  const invalidCounts = sources.map((source, index) => (source?.features?.length ?? 0) - (layerFeatures[index]?.length ?? 0));
  return <section className="lesson-map-activity" aria-labelledby="tectonic-overlay-title">
    <h3 id="tectonic-overlay-title">지진·화산·판 경계 겹쳐 보기</h3>
    <p className="availability-note">같은 세계 경위도 좌표에 공개자료 세 레이어를 겹쳐 놓았습니다. 범례별 체크 상자를 키보드로 조작할 수 있습니다.</p>
    {status === 'loading' && <LayerStatus status={status} label="세계 지도와 3개 레이어" />}
    {status === 'error' && <LayerStatus status={status} label="세계 지도 또는 3개 레이어" />}
    {status === 'ready' && (!validWorld || collectionValidity.some((valid) => !valid)) && <p role="alert">세계 지도 또는 하나 이상의 GeoJSON 자료 형식이 올바르지 않습니다. 손상된 자료는 표시하지 않습니다.</p>}
    {status === 'ready' && mapReady && <>
      <fieldset className="lesson-map-layers"><legend>표시할 레이어</legend>
        {TECTONIC_LAYERS.map((layer) => <label key={layer.id}><input type="checkbox" checked={visibility[layer.id] !== false} onChange={(event) => onChange({ ...value, layers: { ...visibility, [layer.id]: event.target.checked } })} />{layer.label} · {layerFeatures[TECTONIC_LAYERS.indexOf(layer)].length.toLocaleString('ko-KR')}개</label>)}
      </fieldset>
      {sources.map((source, index) => (source.features.length === 0 || layerFeatures[index].length === 0) && <p key={`empty-${index}`} role="status">{TECTONIC_LAYERS[index].label}: {source.features.length === 0 ? '자료에 표시할 항목이 없습니다.' : '좌표가 유효한 점이 없어 표시하지 않았습니다.'}</p>)}
      {invalidCounts.map((count, index) => count > 0 && <p className="hint" key={`invalid-${index}`} role="status">{TECTONIC_LAYERS[index].label}: 좌표가 손상된 항목 {count}개를 제외했습니다.</p>)}
      <figure className="lesson-map-figure">
        <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="img" aria-label={`세계 경위도 지도에 켠 지진, 화산, 판 경계 레이어를 겹쳐 표시. 켜진 레이어: ${TECTONIC_LAYERS.filter((layer) => visibility[layer.id] !== false).map((layer) => layer.label).join(', ') || '없음'}`}>
          <WorldBase countries={world} />
          {TECTONIC_LAYERS.map((layer, index) => visibility[layer.id] !== false && <g key={layer.id} aria-label={layer.label}>{renderPoints(layerFeatures[index], layer)}</g>)}
        </svg>
        <figcaption>{TECTONIC_LAYERS.map((layer) => <span key={layer.id}><i style={{ color: layer.color }} aria-hidden="true">{layer.shape === 'diamond' ? '◆' : layer.shape === 'triangle' ? '▲' : '●'}</i> {layer.label}　</span>)}</figcaption>
      </figure>
      <ul className="hint">{TECTONIC_LAYERS.map((layer) => <li key={layer.id}><a href={layer.href} target="_blank" rel="noreferrer">{layer.id === 'volcanoes' ? 'Smithsonian GVP Volcanoes of the World v.5.4.1' : layer.id === 'earthquakes' ? 'USGS ComCat catalog=us' : 'USGS Tectonic Plate Boundaries'} ↗</a> · {layer.source}</li>)}</ul>
      <p className="hint">자료 수집 기준: 지진 2000–2025, 판 경계 USGS 자료 구성 2026-11-27, 화산 목록 2026-11-15. 세 자료의 시점·정의·공간 정밀도는 서로 다릅니다.</p>
      <CoordinateTable
        features={layerFeatures[TECTONIC_LAYERS.findIndex((layer) => layer.id === coordinateLayerId)]}
        layer={TECTONIC_LAYERS.find((layer) => layer.id === coordinateLayerId)}
        selectedLayerId={coordinateLayerId}
        onLayerChange={(layerId) => setCoordinateLayerId(TECTONIC_LAYERS.some((layer) => layer.id === layerId) ? layerId : 'plates')}
      />
      <label htmlFor="tectonic-overlay-note">겹치는 분포와 예외, 자료의 한계에 관한 탐구 기록</label>
      <textarea id="tectonic-overlay-note" rows="3" value={value.note ?? ''} onChange={(event) => onChange({ ...value, note: event.target.value })} />
    </>}
  </section>;
}
