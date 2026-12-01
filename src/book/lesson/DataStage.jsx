import { useMemo } from 'react';
import DataChart from '../../viz/DataChart.jsx';
import DataMap from '../../viz/DataMap.jsx';
import { formatValue } from '../../viz/mapData.js';
import TemporalExplorer from '../../viz/TemporalExplorer.jsx';

function sourceLine(step, manifest) {
  const item = (manifest?.items ?? []).find((entry) => entry.id === step.source);
  const parts = [];
  if (item?.organization) parts.push(item.organization);
  if (step.config?.maxYear != null) parts.push(`${step.config.maxYear}년까지`);
  else if (item?.year) parts.push(`${item.year}년 기준`);
  if (item?.attribution) parts.push(item.attribution);
  return { text: parts.join(', '), summary: item?.summary ?? '' };
}

export function linkedEuroMapNote(year) {
  return `${year}년까지 유로를 도입한 현재 유로 지역 회원만 도입연도로 색칠했습니다. 무색 국가는 선택 연도 이후 도입했거나 현재 회원 연도 자료에 없는 국가입니다. 영국 탈퇴 전과 당시 EU 비유로 회원국 구성은 이 지도에 없습니다. 몰타는 지도 도형과 국가 선택 목록에 없으며, 아래 유로 도입국 표에서 확인할 수 있습니다.`;
}

export function Caption({ step, manifest }) {
  const { text } = sourceLine(step, manifest);
  return (
    <figcaption>
      {step.schematic && <>개념도 · </>}
      <strong>{step.caption}</strong>
      {text && <> · 자료: {text}</>}
    </figcaption>
  );
}

/** One data state on the right page. Falls back to text when data or rendering fails. */
export default function DataStage({ step, manifest, onInteract, motion = 'auto', selectedMapValues = [], onSelectMapValue, explorerValue, onExplorerChange, linkedYear }) {
  const { summary } = sourceLine(step, manifest);
  const fallback = (
    <div className="figure-alt">
      <p>{step.alt}</p>
      {summary && <p>{summary}</p>}
    </div>
  );
  let body = fallback;
  if (step.type === 'chart' && step.config?.explorer) body = <TemporalExplorer config={step.config} value={explorerValue} onChange={onExplorerChange} onInteract={onInteract} />;
  else if (step.type === 'chart' && step.data) body = <DataChart url={step.data} config={step.config} alt={step.alt} fallback={fallback} onInteract={onInteract} reduced={motion === 'none'} />;
  const canSelectCountries = step.type === 'map' && step.config?.kind === 'choropleth';
  const linkedMapConfig = useMemo(() => step.config?.linkToStepId && Number.isFinite(Number(linkedYear)) ? {
    ...step.config,
    temporalYear: Number(linkedYear),
    selectionNote: linkedEuroMapNote(linkedYear),
  } : step.config, [step.config, linkedYear]);
  if (step.type === 'map' && step.data) body = <>
    <DataMap
      url={step.data}
      config={linkedMapConfig}
      alt={linkedMapConfig?.temporalYear ? `${step.alt} ${linkedMapConfig.temporalYear}년까지 도입한 현재 유로 지역 회원을 표시한다.` : step.alt}
      fallback={fallback}
      onInteract={onInteract}
      reduced={motion === 'none'}
      selectable={canSelectCountries}
      selected={selectedMapValues.map((item) => item.iso)}
      onSelectValue={onSelectMapValue}
    />
    {canSelectCountries && <div className="map-value-selection" aria-live="polite">
      <strong>지도에서 확인한 값</strong>
      {selectedMapValues.length ? <ul>{selectedMapValues.map((item) => <li key={item.iso}>
        {item.name}: {formatValue(item.value, item.unit)}{item.year ? ` · ${item.year}년` : ''}
      </li>)}</ul> : <p className="hint">자료에 값이 연결된 국가만 지도나 국가 목록에서 선택할 수 있습니다.</p>}
    </div>}
  </>;
  if (step.type === 'image' && step.data) body = <img className="figure-image" src={step.data} alt={step.alt} />;
  return (
    <div className="stage" data-motion={motion} data-step={step.id}>
      <figure className="figure">
        {body}
        <Caption step={step} manifest={manifest} />
      </figure>
    </div>
  );
}
