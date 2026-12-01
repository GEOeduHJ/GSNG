import { useMemo } from 'react';
import { useJson } from './useJson.js';
import { euroTradeYears, normalizeSelection, seriesValueAt, sharedPopulationYears, sharedSeriesYears } from './temporalData.js';

const MONTHS = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];
const number = (value, digits = 1) => typeof value === 'number' && Number.isFinite(value)
  ? value.toLocaleString('ko-KR', { maximumFractionDigits: digits })
  : '원자료 결측';

function LineChart({ data, years, selectedYear, label, valueAt, maxValue, suffix = '' }) {
  const width = 720; const height = 180; const pad = 24;
  const points = years.map((year, index) => {
    const value = valueAt(year);
    return value == null ? null : [pad + (years.length < 2 ? 0 : index * (width - pad * 2) / (years.length - 1)), height - pad - (value / maxValue) * (height - pad * 2)];
  });
  const path = points.flatMap((point, index) => point ? [`${index === 0 || !points[index - 1] ? 'M' : 'L'} ${point[0]} ${point[1]}`] : []).join(' ');
  const selectedIndex = years.findIndex((year) => Number(year) === Number(selectedYear));
  const selectedX = selectedIndex < 0 ? null : pad + (years.length < 2 ? 0 : selectedIndex * (width - pad * 2) / (years.length - 1));
  return <figure className="temporal-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#777" />
      {path && <path d={path} fill="none" stroke="#2f6f5e" strokeWidth="3" />}
      {selectedX != null && <line x1={selectedX} x2={selectedX} y1={pad} y2={height - pad} stroke="#a2574a" strokeWidth="2" strokeDasharray="5 4" />}
      <text x={pad} y={height - 3}>{years[0]}년</text><text x={width - pad} y={height - 3} textAnchor="end">{years.at(-1)}년</text>
      <text x={width - pad} y={pad}>{suffix}</text>
    </svg>
    <figcaption>{label} · 선택한 {selectedYear}년: {number(valueAt(selectedYear))}{suffix}</figcaption>
  </figure>;
}

function EnergyTrend({ data, year, region }) {
  const years = data.years.map(Number); const width = 720; const height = 180; const pad = 24;
  const palette = ['#345f86', '#a2574a', '#2f6f5e', '#7a4f7d', '#9a7b2f', '#5b7d4a'];
  const selectedIndex = years.indexOf(Number(year));
  const selectedX = pad + selectedIndex * (width - pad * 2) / Math.max(1, years.length - 1);
  return <figure className="temporal-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${region} 1980–2025 에너지원별 총에너지 공급 비중 선 그래프, 선택 연도 ${year}년`}>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="#777" />
      {data.series.map((series, seriesIndex) => {
        const points = series.values.map((value, index) => value == null || years[index] >= 2025 ? null : [pad + index * (width - pad * 2) / Math.max(1, years.length - 1), height - pad - (value / 100) * (height - pad * 2)]);
        const path = points.flatMap((point, index) => point ? [`${index === 0 || !points[index - 1] ? 'M' : 'L'} ${point[0]} ${point[1]}`] : []).join(' ');
        const finalIndex = years.indexOf(2025);
        const finalValue = finalIndex >= 0 ? series.values[finalIndex] : null;
        const finalX = finalIndex < 0 ? 0 : pad + finalIndex * (width - pad * 2) / Math.max(1, years.length - 1);
        const finalY = Number.isFinite(finalValue) ? height - pad - (finalValue / 100) * (height - pad * 2) : 0;
        return <g key={series.name}>
          <path d={path} fill="none" stroke={palette[seriesIndex % palette.length]} strokeWidth="2" />
          {Number.isFinite(finalValue) && <circle cx={finalX} cy={finalY} r="4" fill={palette[seriesIndex % palette.length]}><title>{series.name} · 2025년 별도 산정 점 {number(finalValue, 2)}%</title></circle>}
        </g>;
      })}
      <line x1={selectedX} x2={selectedX} y1={pad} y2={height - pad} stroke="#a2574a" strokeWidth="2" strokeDasharray="5 4" />
      <text x={pad} y={height - 3}>{years[0]}</text><text x={width - pad} y={height - 3} textAnchor="end">{years.at(-1)}</text>
    </svg>
    <figcaption>{region} · 0–100% 공통 축 · 세로 점선은 선택한 {year}년 · 결측 구간은 선으로 연결하지 않음 · 2025년은 산정 기준 변경으로 2024년까지의 선과 끊긴 별도 점</figcaption>
    <ul className="temporal-legend" aria-label={`${region} 에너지원 범례`}>{data.series.map((series, index) => <li key={series.name}><span style={{ backgroundColor: palette[index % palette.length] }} />{series.name}</li>)}</ul>
  </figure>;
}

function PopulationPyramid({ data, scaleMax, sideLabel }) {
  const rows = [...data.groups].map((age, index) => ({ age, male: data.male[index], female: data.female[index] })).reverse();
  const center = 220; const labelWidth = 42; const chartHalf = 145; const rowHeight = 16; const top = 30;
  const x = (value) => Math.max(0, Math.min(chartHalf, (value / scaleMax) * chartHalf));
  const chartBottom = top + rows.length * rowHeight;
  return <figure className="population-pyramid-figure">
    <svg viewBox={`0 0 440 ${chartBottom + 42}`} role="img" aria-label={`${data.country} ${data.year}년 인구 피라미드, 남성은 왼쪽, 여성은 오른쪽, 양쪽 축 0에서 ${scaleMax}%`}>
      <text x="140" y="18" textAnchor="middle">남성 ← {sideLabel}</text><text x="300" y="18" textAnchor="middle">여성 →</text>
      <line x1={center} x2={center} y1={top - 2} y2={chartBottom} stroke="#44535a" />
      {rows.map((row, index) => {
        const y = top + index * rowHeight;
        return <g key={row.age}>
          <rect x={center - labelWidth / 2 - x(row.male)} y={y + 1} width={x(row.male)} height={rowHeight - 2} fill="#345f86"><title>{row.age} 남성 {number(row.male, 3)}%</title></rect>
          <rect x={center + labelWidth / 2} y={y + 1} width={x(row.female)} height={rowHeight - 2} fill="#a2574a"><title>{row.age} 여성 {number(row.female, 3)}%</title></rect>
          <text x={center} y={y + 12} textAnchor="middle" className="pyramid-age-label">{row.age}</text>
        </g>;
      })}
      <text x={center - chartHalf} y={chartBottom + 18} textAnchor="middle">{scaleMax}%</text><text x={center} y={chartBottom + 18} textAnchor="middle">0</text><text x={center + chartHalf} y={chartBottom + 18} textAnchor="middle">{scaleMax}%</text>
    </svg>
    <figcaption>{data.country} · {data.year}년 · 파랑 남성, 주홍 여성 · 좌우 같은 0–{scaleMax}% 척도</figcaption>
  </figure>;
}

function Climate({ payloads, selection, onChange, onInteract }) {
  const cities = payloads.map((item) => ({ ...item, checked: selection.cities.includes(item.cityId) }));
  const shown = cities.filter((item) => item.checked);
  const tempMin = 0; const tempMax = 30; const rainMax = 300;
  return <section className="temporal-explorer" aria-label="세 도시 기후 비교">
    <fieldset><legend>비교할 도시 · 모두 같은 1991–2020 ERA5 평년, 같은 축</legend>
      {cities.map((city) => <label key={city.cityId}><input type="checkbox" checked={city.checked} disabled={city.checked && shown.length === 1} onChange={() => {
        const next = city.checked ? selection.cities.filter((id) => id !== city.cityId) : [...selection.cities, city.cityId];
        onInteract?.(); onChange?.({ cities: next });
      }} />{city.name} · {city.period}</label>)}
    </fieldset>
    {shown.length ? <>
      <p className="hint">공통 축: 기온 0–30°C, 월 강수량 0–300mm. 파란 막대는 강수량, 도시별 색 선은 기온입니다. 도시 지점의 관측소 기록이 아니라 ERA5 재분석 격자에서 계산한 월평균값입니다.</p>
      {shown.map((city, cityIndex) => {
        const color = ['#345f86', '#a2574a', '#2f6f5e'][cities.findIndex((item) => item.cityId === city.cityId) % 3];
        const x = (index) => 56 + index * 55;
        const rainfallY = (value) => 190 - (value / rainMax) * 140;
        const temperatureY = (value) => 190 - ((value - tempMin) / (tempMax - tempMin)) * 140;
        const tempPath = city.temperature.map((value, index) => `${index ? 'L' : 'M'} ${x(index)} ${temperatureY(value)}`).join(' ');
        return <figure className="climate-compare-chart" key={city.cityId}>
          <svg viewBox="0 0 720 230" role="img" aria-label={`${city.name} 월별 기후그래프, 강수량 0에서 300mm와 기온 0에서 30도 공통 축`}>
            <text x="12" y="20">강수량 mm</text><text x="708" y="20" textAnchor="end">기온 °C</text>
            <line x1="50" x2="660" y1="190" y2="190" stroke="#777" />
            {city.precipitation.map((value, index) => <g key={index}><rect x={x(index) - 10} y={rainfallY(value)} width="20" height={190 - rainfallY(value)} fill="#345f86" opacity="0.48" /><title>{MONTHS[index]} 강수량 {number(value)} mm</title></g>)}
            <path d={tempPath} fill="none" stroke={color} strokeWidth="3" />
            {city.temperature.map((value, index) => <g key={index}><circle cx={x(index)} cy={temperatureY(value)} r="3.5" fill={color} /><title>{MONTHS[index]} 기온 {number(value)} °C</title></g>)}
            {MONTHS.map((month, index) => <text key={month} x={x(index)} y="215" textAnchor="middle">{month}</text>)}
          </svg>
          <figcaption>{city.name} · 파란 막대: 월평균 강수량 · 도시별 색 선: 월평균 기온 · 좌우 축 범위는 세 도시 모두 동일</figcaption>
        </figure>;
      })}
      <table><caption>월별 기온·강수량 값</caption><thead><tr><th scope="col">도시</th><th scope="col">요소</th>{MONTHS.map((month) => <th key={month} scope="col">{month}</th>)}</tr></thead>
        <tbody>{shown.flatMap((city) => [
          <tr key={`${city.cityId}-temp`}><th scope="row">{city.name} 기온 (°C)</th><td>기온</td>{city.temperature.map((value, index) => <td key={index}>{number(value)}</td>)}</tr>,
          <tr key={`${city.cityId}-rain`}><th scope="row">{city.name} 강수량 (mm)</th><td>강수</td>{city.precipitation.map((value, index) => <td key={index}>{number(value)}</td>)}</tr>,
        ])}</tbody></table>
      <p>자료 범위: {shown.map((city) => `${city.name} (${city.station}; ${city.period})`).join(' · ')}.</p>
      <p className="hint">표가 대체 자료이며, 모든 도시는 고정된 동일 축 범위로 비교합니다. 사용 가능한 실제 기간은 이 30년 평년 하나입니다.</p>
    </> : <p role="status">도시 자료를 표시할 수 없습니다.</p>}
  </section>;
}

function Energy({ payloads, selection, onChange, onInteract }) {
  const [world, korea] = payloads;
  const years = sharedSeriesYears(world, korea);
  if (!years.length) return <p role="status">두 에너지 자료에 같은 연도가 없거나 단위가 달라 함께 비교할 수 없습니다.</p>;
  const year = selection.year;
  return <section className="temporal-explorer" aria-label="세계와 대한민국 에너지 구성 연도 비교">
    <label>공통 기준연도: {year}년 <input type="range" min="0" max={years.length - 1} step="1" value={years.indexOf(year)} aria-label="에너지 비교 연도" onChange={(event) => { onInteract?.(); onChange?.({ year: years[Number(event.target.value)] }); }} /></label>
    <p>두 파일의 공통 연도 {years[0]}–{years.at(-1)}년 · 단위 {world.unit}. 2025년부터 산정 방식이 바뀌어 2024년까지의 선과 연결하지 않고 별도 점으로 표시합니다. 막대 값은 해당 연도의 원자료를 그대로 보여 주며, null은 0으로 바꾸지 않습니다.</p>
    <div className="energy-trend-comparison"><EnergyTrend data={world} year={year} region="세계" /><EnergyTrend data={korea} year={year} region="대한민국" /></div>
    <table><caption>{year}년 에너지원별 총에너지 공급 비중 · 산정 기준은 2025년부터 변경되어 2024년과 직접 비교할 수 없음</caption><thead><tr><th scope="col">에너지원</th><th scope="col">세계 (%)</th><th scope="col">대한민국 (%)</th></tr></thead>
      <tbody>{world.series.map((series) => <tr key={series.name}><th scope="row">{series.name}</th><td>{number(seriesValueAt(world, year, series.name), 2)}</td><td>{number(seriesValueAt(korea, year, series.name), 2)}</td></tr>)}</tbody>
    </table>
    <p className="hint">같은 연도 안에서 두 지역을 비교할 수 있습니다. 2024년과 2025년 사이에는 산정 기준 불연속이 있어 직접 추세 비교를 하지 마세요. 각 series의 null은 자료 결측이고 0은 원자료의 0입니다.</p>
  </section>;
}

function Population({ payloads, selection, onChange, onInteract }) {
  const [korea, uganda] = payloads;
  const years = sharedPopulationYears(korea, uganda);
  const year = years.includes(Number(selection.year)) ? Number(selection.year) : years.at(-1);
  const seriesFor = (data) => data.series?.find((item) => Number(item.year) === year) ?? (Number(data.year) === year ? data : null);
  const kor = seriesFor(korea); const uga = seriesFor(uganda);
  const valid = Boolean(year != null && kor && uga && korea.unit === uganda.unit && kor.groups?.length && kor.groups.length === uga.groups?.length && kor.groups.every((group, index) => group === uga.groups[index]));
  if (!valid) return <p role="status">한국과 우간다의 같은 기준연도·연령대·단위 자료가 없습니다.</p>;
  const maxValue = Math.max(...kor.male, ...kor.female, ...uga.male, ...uga.female, 0);
  const scaleMax = Math.max(1, Math.ceil(maxValue / 2) * 2);
  return <section className="temporal-explorer" aria-label="대한민국과 우간다 인구 피라미드 비교">
    <label>공통 기준연도 <select aria-label="인구 피라미드 기준연도" value={year} onChange={(event) => { onInteract?.(); onChange?.({ year: Number(event.target.value) }); }}>{years.map((item) => <option key={item} value={item}>{item}년</option>)}</select></label>
    <p>한국·우간다에서 실제 자료가 모두 있는 연도만 선택할 수 있습니다. UN WPP 2024 중위 변이에서 1950–2023년은 추계·역사 자료, 2024년은 중위 전망입니다. 연령대별 남성·여성 인구는 각국 해당 연도 전체 인구 대비 %입니다.</p>
    <p className="hint">두 그래프는 같은 좌우 축 범위입니다. 남성은 왼쪽, 여성은 오른쪽으로 표시하고 연령대는 위쪽이 높은 연령입니다.</p>
    <div className="population-pyramid-comparison"><PopulationPyramid data={{ ...kor, country: korea.country, year }} scaleMax={scaleMax} sideLabel="대한민국" /><PopulationPyramid data={{ ...uga, country: uganda.country, year }} scaleMax={scaleMax} sideLabel="우간다" /></div>
    <table><caption>{year}년 같은 단위·연령대의 성별 연령 구조 비교 · 단위: 전체 인구 중 비율 (%)</caption><thead><tr><th scope="col">연령</th><th scope="col">대한민국 남성</th><th scope="col">대한민국 여성</th><th scope="col">우간다 남성</th><th scope="col">우간다 여성</th></tr></thead>
      <tbody>{kor.groups.map((age, index) => <tr key={age}><th scope="row">{age}</th><td>{number(kor.male[index], 3)}</td><td>{number(kor.female[index], 3)}</td><td>{number(uga.male[index], 3)}</td><td>{number(uga.female[index], 3)}</td></tr>)}</tbody>
    </table>
    <p className="hint">자료에 없는 연도는 보간하지 않습니다. WPP 2024 원자료를 연령 5세 구간으로 구성했습니다.</p>
  </section>;
}

function Euro({ payloads, selection, onChange, onInteract }) {
  const [trade, accession] = payloads;
  const years = euroTradeYears(trade, accession);
  if (!years.length) return <p role="status">역내 교역 자료와 현재 유로 도입연도 자료의 공통 연도를 찾지 못했습니다.</p>;
  const year = selection.year;
  const index = trade.years.findIndex((item) => Number(item) === year);
  const exports = trade.series?.[0]?.values?.[index];
  const adopters = Object.entries(accession.values ?? {}).filter(([, adopted]) => Number(adopted) <= year);
  const tradeValues = trade.series?.[0]?.values ?? [];
  const maxExports = Math.max(0, ...tradeValues.filter(Number.isFinite));
  return <section className="temporal-explorer" aria-label="유로 도입 연도와 역내 교역 비교">
    <label>역내 교역 기준연도 <select aria-label="유로 도입 비교 연도" value={year} onChange={(event) => { onInteract?.(); onChange?.({ year: Number(event.target.value) }); }}>
      {years.map((item) => <option key={item} value={item}>{item}년</option>)}
    </select></label>
    <p>{year}년 선택 · 역내 재화 수출 {number(exports, 1)} 백만 유로 · 이때까지 유로를 도입한 현재 회원국 {adopters.length}개국</p>
    <LineChart data={trade} years={trade.years.map(Number)} selectedYear={year} label="EU27_2020 고정 구성의 역내 재화 수출 명목 시계열" valueAt={(selectedYear) => {
      const i = trade.years.findIndex((item) => Number(item) === Number(selectedYear));
      const value = trade.series?.[0]?.values?.[i];
      return Number.isFinite(value) ? value : null;
    }} maxValue={maxExports || 1} suffix="백만 유로" />
    <table><caption>{year}년까지 도입한 현재 유로 지역 회원국 · 지도 자료에 있는 국가만</caption><thead><tr><th scope="col">ISO3</th><th scope="col">도입연도</th><th scope="col">선택 시점까지 도입</th></tr></thead>
      <tbody>{Object.entries(accession.values ?? {}).map(([iso, adopted]) => <tr key={iso}><th scope="row">{iso}</th><td>{adopted}</td><td>{Number(adopted) <= year ? '예' : '아직 아님'}</td></tr>)}</tbody>
    </table>
    <p className="hint">선택지는 교역 자료의 실제 이용 가능 연도 2002–2025 전체입니다. 그래프의 기준연도와 지도는 연동해, 해당 연도까지 도입한 현재 회원을 표시합니다. 이 지도는 2026년 현재 회원 21개국의 도입연도 스냅샷이며 당시 EU 구성 지도는 아닙니다. EU27_2020 교역 집계는 2020년 기준 고정 27개국을 과거에 소급 적용합니다. 비유로 EU 회원국과 영국 탈퇴 전후 변화는 이 비교에 포함되지 않습니다. 몰타는 교역 자료에는 포함되지만 지도 도형과 국가 선택 목록에는 없으며, 아래 유로 도입국 표에서 확인할 수 있습니다. 명목 수출액은 물가와 물량 변화를 구분하지 않습니다.</p>
  </section>;
}

export default function TemporalExplorer({ config, value, onChange, onInteract }) {
  const files = useMemo(() => Array.isArray(config?.files) ? config.files.filter((file) => typeof file?.url === 'string') : [], [config?.files]);
  const urls = files.map((file) => file.url);
  const { status, data } = useJson(...urls);
  const payloads = useMemo(() => status === 'ready' && Array.isArray(data) ? data.map((item, index) => ({ ...files[index], ...item })) : [], [status, data, files]);
  const selection = normalizeSelection(config?.explorer, value ?? config?.defaultSelection, payloads);
  if (status === 'loading') return <p className="figure-alt" role="status">실제 로컬 자료를 불러오는 중입니다.</p>;
  if (status === 'error') return <p className="figure-alt" role="status">자료를 불러오지 못했습니다. 연결된 로컬 JSON 파일과 출처·시점 표시는 별도로 보존됩니다.</p>;
  if (!payloads.length || payloads.some((item) => !item || typeof item !== 'object')) return <p className="figure-alt" role="status">비교 자료가 부족합니다.</p>;
  const props = { payloads, selection, onChange, onInteract };
  if (config.explorer === 'climate') return payloads.every((item) => item.months?.length === 12 && item.temperature?.length === 12 && item.precipitation?.length === 12 && item.temperature.every(Number.isFinite) && item.precipitation.every(Number.isFinite) && item.unit?.temperature === '°C' && item.unit?.precipitation === 'mm') ? <Climate {...props} /> : <p role="status">세 도시의 월별 기온·강수 원자료가 모두 있어야 비교할 수 있습니다.</p>;
  if (config.explorer === 'energy') return payloads.every((item) => item.years?.length && item.series?.every((series) => series.values?.length === item.years.length && series.values.every((value) => value == null || Number.isFinite(value)))) ? <Energy {...props} /> : <p role="status">에너지 시계열의 연도·값 배열이 맞지 않아 비교를 멈췄습니다.</p>;
  if (config.explorer === 'population') return payloads.every((item) => (item.years?.length || item.year) && (item.series?.length ? item.series.every((entry) => entry.groups?.length && entry.male?.length === entry.groups.length && entry.female?.length === entry.groups.length) : item.groups?.length && item.male?.length === item.groups.length && item.female?.length === item.groups.length)) ? <Population {...props} /> : <p role="status">두 국가의 피라미드 자료를 같은 연도·연령 단위로 비교할 수 없습니다.</p>;
  if (config.explorer === 'euro') return payloads[0]?.years?.length && payloads[0]?.series?.[0]?.values?.length === payloads[0]?.years.length && payloads[1]?.values && typeof payloads[1].values === 'object' ? <Euro {...props} /> : <p role="status">역내 교역 또는 유로 도입연도 자료가 손상되어 비교할 수 없습니다.</p>;
  return <p className="figure-alt">지원하지 않는 시점 비교 형식입니다.</p>;
}

