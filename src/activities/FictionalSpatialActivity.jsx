
const CELLS = ['A1', 'B1', 'C1', 'A2', 'B2', 'C2', 'A3', 'B3', 'C3'];
const COMMUNITY_POINTS = [
  { id: 'school', label: '학교', cells: ['A1', 'C1'] },
  { id: 'park', label: '공원', cells: ['A3', 'C3'] },
  { id: 'market', label: '시장', cells: ['B2'] },
  { id: 'crossing', label: '큰 길 건널목', cells: ['C2'] },
  { id: 'clinic', label: '진료소', cells: ['B3'] },
  { id: 'underpass', label: '낮은 지하 통로', cells: ['C3'] },
];
const LAYERS = [
  { id: 'sun', label: '가상 일사 조건', cells: ['A1', 'B1', 'A2', 'B2'] },
  { id: 'wind', label: '가상 바람 조건', cells: ['C1', 'C2', 'B3'] },
  { id: 'protected', label: '가상 보호 구역', cells: ['C3'] },
];
const SITES = [
  { id: 'solar-roof', label: '공공 건물 지붕에 태양광 설비를 둔다' },
  { id: 'wind-hill', label: '능선에 풍력 설비를 둔다' },
];

function selectedLabels(ids, choices) {
  return choices.filter((choice) => ids.includes(choice.id)).map((choice) => choice.label);
}

function CellGrid({ label, getCellLabel, getButtonLabel, isActive, onChoose }) {
  return <div className="fictional-grid" role="group" aria-label={label}>
    {CELLS.map((cell) => <div className="fictional-grid-cell" key={cell}>
      <span className="fictional-grid-coordinate">{cell}</span>
      {getCellLabel(cell) && <span>{getCellLabel(cell)}</span>}
      <button type="button" className={isActive(cell) ? 'is-selected' : ''} aria-label={getButtonLabel(cell, isActive(cell))} aria-pressed={isActive(cell)} onClick={() => onChoose(cell)}>
        {isActive(cell) ? '선택됨' : '선택'}
      </button>
    </div>)}
  </div>;
}

export default function FictionalSpatialActivity({ mode, value = {}, onChange }) {
  const selected = Array.isArray(value.cells) ? value.cells : [];
  const marks = value.marks && typeof value.marks === 'object' ? value.marks : {};
  const activeCategory = value.activeCategory === 'risk' ? 'risk' : 'convenience';
  const layers = Array.isArray(value.layers) ? value.layers : ['sun', 'wind', 'protected'];
  const sites = Array.isArray(value.sites) ? value.sites : [];
  const placements = value.placements && typeof value.placements === 'object' && !Array.isArray(value.placements) ? value.placements : {};
  const activeSite = SITES.some((site) => site.id === value.activeSite) ? value.activeSite : SITES[0].id;
  const activeSiteLabel = SITES.find((site) => site.id === activeSite)?.label ?? SITES[0].label;
  const update = (patch) => onChange?.({ ...value, ...patch });
  const isCommunity = mode === 'community';
  function toggle(list, id) {
    return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
  }
  function chooseCell(cell) {
    update({ cells: toggle(selected, cell) });
  }
  return <section className="fictional-spatial-activity" aria-labelledby={`fictional-spatial-title-${mode}`}>
    <h3 id={`fictional-spatial-title-${mode}`}>{isCommunity ? '가상 동네 커뮤니티 지도' : '가상 재생에너지 입지 지도'}</h3>
    <p className="fictional-spatial-disclaimer"><strong>가상 자료 안내:</strong> 아래 격자, 위치, 조건은 학습용으로 창작했습니다. 실제 지역의 값이나 현장 적합성 판정이 아닙니다.</p>
    {isCommunity ? <>
      <fieldset>
        <legend>범례 · 표시 종류를 고른 뒤 격자를 누르세요</legend>
        {[{ id: 'convenience', label: '편의 장소' }, { id: 'risk', label: '주의할 장소' }].map((category) => <label className="fictional-spatial-choice" key={category.id}>
          <input type="radio" name="community-spatial-category" checked={activeCategory === category.id} onChange={() => update({ activeCategory: category.id })} />{category.label}
        </label>)}
      </fieldset>
      <p>격자에서 가상 장소를 골라 표시하세요. 한 칸에는 선택한 한 종류가 표시됩니다.</p>
      <CellGrid label="가상 동네 격자 지도" getCellLabel={(cell) => {
        const known = COMMUNITY_POINTS.filter((point) => point.cells.includes(cell)).map((point) => point.label);
        const marked = marks[cell] ? [marks[cell] === 'risk' ? '주의 표시' : '편의 표시'] : [];
        return [...known, ...marked].join(' · ');
      }} getButtonLabel={(cell) => {
        const categoryLabel = activeCategory === 'risk' ? '주의' : '편의';
        const action = marks[cell] === activeCategory ? '표시 해제' : marks[cell] ? `${categoryLabel} 장소로 바꾸기` : `${categoryLabel} 장소로 표시`;
        return `${cell} · ${COMMUNITY_POINTS.filter((point) => point.cells.includes(cell)).map((point) => point.label).join(' · ') || '장소 정보 없음'} · ${action}`;
      }} isActive={(cell) => Boolean(marks[cell])} onChoose={(cell) => update({ marks: { ...marks, [cell]: marks[cell] === activeCategory ? '' : activeCategory } })} />
      <ul className="fictional-spatial-legend" aria-label="가상 동네 지도 범례">
        <li><span className="legend-dot convenience" />편의 장소로 표시할 후보</li><li><span className="legend-dot risk" />주의 장소로 표시할 후보</li>
      </ul>
      <label htmlFor="community-spatial-impact">누가 어떤 영향을 받을 수 있을까? 관찰 또는 가정임을 구분해 기록하세요.</label>
      <textarea id="community-spatial-impact" rows="3" value={value.reason ?? ''} onChange={(event) => update({ reason: event.target.value })} />
      <p className="hint">편의 장소 표시: {Object.entries(marks).filter(([, kind]) => kind === 'convenience').map(([cell]) => cell).join(', ') || '없음'} · 주의 장소 표시: {Object.entries(marks).filter(([, kind]) => kind === 'risk').map(([cell]) => cell).join(', ') || '없음'}</p>
    </> : <>
      <fieldset>
        <legend>가상 레이어 켜기</legend>
        {LAYERS.map((layer) => <label className="fictional-spatial-choice" key={layer.id}>
          <input type="checkbox" checked={layers.includes(layer.id)} onChange={() => update({ layers: toggle(layers, layer.id) })} />{layer.label}
        </label>)}
      </fieldset>
      <p>표시된 가상 조건을 살펴보고 설비 후보 위치를 고른 뒤, 선택 이유와 더 조사할 조건을 적으세요. 격자별 수치나 적합 판정은 제공하지 않습니다.</p>
      <CellGrid label="가상 재생에너지 격자 지도" getCellLabel={(cell) => LAYERS.filter((layer) => layers.includes(layer.id) && layer.cells.includes(cell)).map((layer) => layer.label.replace('가상 ', '')).join(' · ')} getButtonLabel={(cell, active) => {
        const conditions = LAYERS.filter((layer) => layers.includes(layer.id) && layer.cells.includes(cell)).map((layer) => layer.label.replace('가상 ', '')).join(' · ') || '켜진 조건 레이어 없음';
        return `${cell} · ${conditions} · ${placements[cell] ? SITES.find((site) => site.id === placements[cell])?.label ?? '설비 종류 미확인' : active ? '설비 위치 미확인' : `${activeSiteLabel} 위치 선택`}`;
      }} isActive={(cell) => Boolean(placements[cell])} onChoose={(cell) => update({ placements: { ...placements, [cell]: placements[cell] === activeSite ? '' : activeSite } })} />
      <ul className="fictional-spatial-legend" aria-label="가상 재생에너지 지도 범례">
        {LAYERS.filter((layer) => layers.includes(layer.id)).map((layer) => <li key={layer.id}><span className={`legend-dot ${layer.id}`} />{layer.label}</li>)}
      </ul>
      <fieldset>
        <legend>설비 종류를 고른 뒤 격자 위치를 선택하세요</legend>
        {SITES.map((site) => <label className="fictional-spatial-choice" key={site.id}>
          <input type="radio" name="renewable-spatial-site" checked={activeSite === site.id} onChange={() => update({ activeSite: site.id })} />{site.label}
        </label>)}
      </fieldset>
      {(selected.length > 0 || sites.length > 0) && <p className="hint" role="note">이전 기록 · 위치: {selected.join(', ') || '없음'} · 설비: {selectedLabels(sites, SITES).join(', ') || '없음'}. 이전 기록에는 위치와 설비의 연결 정보가 없어 자동으로 짝짓지 않았습니다.</p>}
      <label htmlFor="renewable-spatial-impact">선택 근거와 추가 조사할 조건</label>
      <textarea id="renewable-spatial-impact" rows="3" value={value.reason ?? ''} onChange={(event) => update({ reason: event.target.value })} />
      <p className="hint">위치별 선택: {Object.entries(placements).filter(([, siteId]) => siteId).map(([cell, siteId]) => `${cell} — ${SITES.find((site) => site.id === siteId)?.label ?? '설비 종류 미확인'}`).join(' · ') || '없음'}</p>
    </>}
  </section>;
}
