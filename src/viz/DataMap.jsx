import { useEffect, useMemo, useRef, useState } from 'react';
import { BASE_MAP_URL, MAP_COLORS, NO_DATA_COLOR, classBreaks, joinValues, legendLabels, mapOptions, pointCategories, POINT_COLOR, BELOW_COLOR, SPECIAL_COLOR, topValues, countryNames, pointsView, COUNTRY_HIT_RADII, pickNearestCountry, countryOptions, formatValue, finiteNumber } from './mapData.js';
import { useJson } from './useJson.js';
import { ValueTable } from './DataChart.jsx';
import { currentEuroMembersByYear } from './temporalData.js';

let maplibrePromise;
function loadMaplibre() {
  maplibrePromise ??= Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(([maplibre, worker]) => {
    maplibre.setWorkerUrl(worker.default);
    return maplibre;
  });
  return maplibrePromise;
}

const emptyStyle = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef2f3' } }] };

function stepExpression(breaks) {
  const expression = ['step', ['get', 'value'], MAP_COLORS[0]];
  breaks.forEach((value, index) => expression.push(value, MAP_COLORS[index + 1]));
  return ['case', ['==', ['get', 'special'], true], SPECIAL_COLOR, ['==', ['get', 'below'], true], BELOW_COLOR, ['==', ['get', 'value'], null], NO_DATA_COLOR, expression];
}

function selectedCountryFilter(selected = []) {
  return selected.length ? ['in', 'iso_a3', ...selected] : ['==', 'iso_a3', ''];
}

function Legend({ breaks, unit, belowLabel, specialLabel }) {
  if (!breaks.length) return null;
  const labels = legendLabels(breaks);
  return (
    <ul className="map-legend" aria-label={`범례 (${unit ?? ''})`}>
      {labels.map((text, index) => <li key={text}><span style={{ background: MAP_COLORS[index] }} />{text}</li>)}
      {belowLabel && <li><span style={{ background: BELOW_COLOR }} />{belowLabel}</li>}
      {specialLabel && <li><span style={{ background: SPECIAL_COLOR }} />{specialLabel}</li>}
      <li><span style={{ background: NO_DATA_COLOR }} />자료 없음</li>
    </ul>
  );
}

/** config.kind: 'choropleth' (url → {year, unit, values: {ISO3: n}}) or 'points' (url → GeoJSON points). config.unit overrides the file's unit for display. */
export default function DataMap({ url, config = {}, alt, fallback, onInteract, reduced = false, selectable = false, selected = [], onSelectCountry, onSelectValue, inspectable = false, onInspectCountry }) {
  const { status, data } = useJson(BASE_MAP_URL, url);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const interactRef = useRef(onInteract);
  const selectedRef = useRef(selected);
  const selectCountryRef = useRef(onSelectCountry);
  const inspectCountryRef = useRef(onInspectCountry);
  const selectValueRef = useRef(onSelectValue);
  interactRef.current = onInteract;
  selectedRef.current = selected;
  selectCountryRef.current = onSelectCountry;
  inspectCountryRef.current = onInspectCountry;
  selectValueRef.current = onSelectValue;
  const [renderFailed, setRenderFailed] = useState(false);
  const [base, rawPayload] = data ?? [];
  const points = config.kind === 'points';
  const payload = useMemo(() => config.temporalYear != null && rawPayload
    ? { ...rawPayload, values: currentEuroMembersByYear(rawPayload, config.temporalYear), year: config.temporalYear }
    : rawPayload, [rawPayload, config.temporalYear]);
  const breaks = useMemo(() => (payload && !points ? classBreaks(Object.values(payload.values ?? {})) : []), [payload, points]);
  const names = useMemo(() => countryNames(base), [base]);

  useEffect(() => {
    if (status !== 'ready' || !containerRef.current) return undefined;
    let map;
    let disposed = false;
    loadMaplibre().then((maplibre) => {
      if (disposed || !containerRef.current) return;
      try {
        map = new maplibre.Map({ container: containerRef.current, style: emptyStyle, ...mapOptions(config, { reduced, view: points ? pointsView(payload) : null }) });
        mapRef.current = map;
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.on('dragstart', () => interactRef.current?.());
        map.on('zoomstart', (event) => { if (event.originalEvent) interactRef.current?.(); });
        map.on('load', () => {
          const countries = points ? base : joinValues(base, payload.values, payload.below, payload.special);
          map.addSource('countries', { type: 'geojson', data: countries });
          map.addLayer({ id: 'countries-fill', type: 'fill', source: 'countries', paint: { 'fill-color': points ? '#e8e4da' : stepExpression(breaks), 'fill-opacity': 0.95 } });
          map.addLayer({ id: 'countries-line', type: 'line', source: 'countries', paint: { 'line-color': '#ffffff', 'line-width': 0.5 } });
          if (selectable && !points) {
            map.addLayer({
              id: 'countries-selected', type: 'line', source: 'countries', filter: selectedCountryFilter(selectedRef.current),
              paint: { 'line-color': '#163d35', 'line-width': 2.5 },
            });
          }
          if ((selectable || inspectable) && !points) {
            const reportCountry = (feature) => {
              const iso = feature?.properties?.iso_a3;
              if (!iso) return;
              const value = finiteNumber(feature.properties.value);
              const country = {
                iso: String(iso),
                name: names[String(iso)] ?? feature.properties.name_ko ?? feature.properties.name ?? String(iso),
                value,
              };
              if (selectable && value != null) selectCountryRef.current?.(country.iso);
              if (selectable && value != null) selectValueRef.current?.({ ...country, unit, year: payload?.year ?? config.maxYear ?? null });
              if (inspectable) inspectCountryRef.current?.(country);
            };
            if (selectable) {
              map.on('click', (event) => {
                const { x, y } = event.point;
                const hitsByRadius = COUNTRY_HIT_RADII.map((radius) => {
                  const geometry = radius === 0 ? event.point : [[x - radius, y - radius], [x + radius, y + radius]];
                  return map.queryRenderedFeatures(geometry, { layers: ['countries-fill'] });
                });
                const pointIso = hitsByRadius[0]?.[0]?.properties?.iso_a3;
                const feature = pickNearestCountry(hitsByRadius, pointIso);
                if (feature) reportCountry(feature);
              });
            } else if (inspectable) {
              map.on('click', 'countries-fill', (event) => reportCountry(event.features?.[0]));
            }
            map.on('mouseenter', 'countries-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', 'countries-fill', () => { map.getCanvas().style.cursor = ''; });
          }
          if (points) {
            map.addSource('points', { type: 'geojson', data: payload });
            map.addLayer({ id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': 7, 'circle-color': ['coalesce', ['get', 'color'], POINT_COLOR], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
            map.addLayer({ id: 'points-label', type: 'symbol', source: 'points', layout: { 'text-field': ['get', 'name'], 'text-size': 14, 'text-offset': [0, 1.2] }, paint: { 'text-color': '#23231f', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
          }
        });
      } catch {
        setRenderFailed(true);
      }
    }).catch(() => setRenderFailed(true));
    return () => {
      disposed = true;
      map?.remove();
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [status, base, payload, breaks, points, config, reduced, selectable, inspectable, names]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer('countries-selected')) map.setFilter('countries-selected', selectedCountryFilter(selected));
  }, [selected]);

  if (status === 'error') return fallback;
  const unit = config.unit ?? payload?.unit;
  const rows = payload && !points ? topValues(payload.values, names) : [];
  const selectableCountries = selectable && !points ? countryOptions(base, payload).filter((country) => country.value != null) : [];
  function reportSelection(iso) {
    const name = names[iso] ?? iso;
    const value = finiteNumber(payload?.values?.[iso]);
    if (value == null) return;
    onInteract?.();
    onSelectCountry?.(iso);
    onSelectValue?.({ iso, name, value, unit, year: payload?.year ?? config.maxYear ?? null });
  }
  return (
    <>
      {renderFailed ? fallback : <div ref={containerRef} className="figure-canvas map-canvas" role="img" aria-label={alt} />}
      {config.selectionNote && <p className="hint" role="status">{config.selectionNote}</p>}
      {!points && <Legend breaks={breaks} unit={unit} belowLabel={payload?.below && Object.keys(payload.below).length ? payload.belowLabel ?? '기준값 미만' : ''} specialLabel={payload?.special && Object.keys(payload.special).length ? payload.specialLabel ?? '별도 집계 지역' : ''} />}
      {points && pointCategories(payload).length > 0 && (
        <ul className="map-legend" aria-label="범례">
          {pointCategories(payload).map((item) => <li key={item.label}><span style={{ background: item.color, borderRadius: '50%' }} />{item.label}</li>)}
        </ul>
      )}
      {selectableCountries.length > 0 && <label className="map-country-picker">
        지도에서 고를 국가
        <select aria-label="지도에서 고를 국가" value="" onChange={(event) => { if (event.target.value) reportSelection(event.target.value); }}>
          <option value="">국가를 골라 값 확인</option>
          {selectableCountries.map((country) => <option key={country.iso} value={country.iso}>
            {country.name} · {formatValue(country.value, unit)}{payload?.year ? ` · ${payload.year}년` : ''}
          </option>)}
        </select>
        <span className="hint">지도에서 고르거나 이 목록을 사용하세요. 같은 국가를 다시 고르면 선택에서 빠집니다.</span>
      </label>}
      {selectable && !points && status === 'ready' && selectableCountries.length === 0 && <p className="hint" role="status">이 지도에는 선택할 수 있는 국가 값이 없습니다.</p>}
      <ValueTable header={['국가', unit ?? '값']} rows={rows} />
    </>
  );
}
