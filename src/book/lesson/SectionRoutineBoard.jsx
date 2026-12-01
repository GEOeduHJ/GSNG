import { createSectionBoard, isValidSectionBoard, SECTION_BOARD_CONFIG, upgradeSectionBoard } from './sectionBoardModel.js';

function TextField({ label, value, onChange, multiline = false, rows = 2, placeholder = '' }) {
  const id = `board-${label.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-')}`;
  return <label className="section-board-field" htmlFor={id}>{label}{multiline
    ? <textarea id={id} rows={rows} value={value ?? ''} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    : <input id={id} value={value ?? ''} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />}</label>;
}

function OptionFields({ title, label, value, save }) {
  return <fieldset className="section-board-card"><legend>{title}</legend>
    <TextField label={label} value={value.idea} onChange={(idea) => save({ ...value, idea })} />
    <TextField label={`${title} · 성립 조건`} value={value.condition} onChange={(condition) => save({ ...value, condition })} />
    <TextField label={`${title} · 이유와 근거`} value={value.reason} multiline onChange={(reason) => save({ ...value, reason })} />
  </fieldset>;
}

function OptionsDiamond({ board, update }) {
  const specs = [
    ['oppositeA', '관광 확대 쪽 선택지', '극단 선택 A'],
    ['oppositeB', '생활·환경 보호 쪽 선택지', '극단 선택 B'],
    ['compromise', '절충안', '절충안'],
    ['bothBenefit', '양쪽의 이점을 함께 살리는 안', '양쪽의 이점을 함께 살리는 새 안'],
  ];
  return <>
    <p>긴장을 먼저 직접 쓰고, 두 극단과 절충·결합 대안을 모두 작성하세요. 지역 조건은 토론용 가상 설정입니다.</p>
    <TextField label="선택 사이의 긴장" value={board.tension} multiline onChange={(tension) => update({ ...board, tension })} />
    <div className="section-board-grid">{specs.map(([key, label, title]) => <OptionFields key={key} title={title} label={label} value={board[key]} save={(next) => update({ ...board, [key]: next })} />)}</div>
  </>;
}

const strengthPosition = { low: 1, medium: 2, high: 4 };
const strengthLevel = { low: '약함', medium: '중간', high: '강함' };

function ReasonSide({ title, side, update }) {
  const add = () => update([...side, { id: `reason-${Date.now()}-${side.length}`, reason: '', strength: 'medium', evidence: '', position: 2, strengthEdited: false, positionEdited: false }]);
  const setItem = (index, patch) => update(side.map((entry, i) => i === index ? { ...entry, ...patch } : entry));
  const positionOf = (item) => Number.isInteger(item.position) ? item.position : (strengthPosition[item.strength] ?? 2);
  const movePositionByKey = (event, item, index) => {
    const delta = ['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const position = Math.max(0, Math.min(4, positionOf(item) + delta));
    setItem(index, { position, positionEdited: true });
  };
  return <fieldset className="section-board-card"><legend>{title} 쪽 이유</legend>
    {side.map((item, index) => <fieldset className="section-board-subcard" key={item.id || index}>
      <legend>이유 {index + 1}</legend>
      <TextField label={`${title} 쪽 이유 ${index + 1}`} value={item.reason} multiline onChange={(reason) => setItem(index, { reason })} />
      <label className="section-board-field">이유 강도 · {title} {index + 1}<select aria-label={`${title} 이유 ${index + 1}의 강도`} value={item.strength} onChange={(event) => {
        const strength = event.target.value;
        setItem(index, { strength, strengthEdited: true, ...(!item.positionEdited ? { position: strengthPosition[strength] } : {}) });
      }}><option value="low">약함</option><option value="medium">중간</option><option value="high">강함</option></select></label>
      <label className="section-board-field">줄 위 위치 · {title} {index + 1}<input type="range" min="0" max="4" step="1" aria-label={`${title} 이유 ${index + 1}의 줄 위 위치`} value={positionOf(item)} onChange={(event) => setItem(index, { position: Number(event.target.value), positionEdited: true })} onKeyDown={(event) => movePositionByKey(event, item, index)} /><span className="hint">0 줄 중심 쪽 · 4 {title} 쪽 바깥</span></label>
      <TextField label={`${title} 이유 ${index + 1} · 근거 또는 확인할 자료`} value={item.evidence} multiline onChange={(evidence) => setItem(index, { evidence })} />
      <button className="button secondary" type="button" onClick={() => update(side.filter((_, i) => i !== index))}>이 이유 삭제</button>
    </fieldset>)}
    <button className="button secondary" type="button" onClick={add}>{title} 이유 추가</button>
  </fieldset>;
}

function TugOfWar({ board, update }) {
  return <>
    <p>실제 지역 주민의 발언이 아니라 학습자가 작성하는 이유입니다. 실제 관광 관리 정보는 별도 자료 탐구에 기록하세요.</p>
    <div className="tug-rope" role="group" aria-label="개발·이용과 보전의 이유 줄">
      {['developmentReasons', 'conservationReasons'].map((key) => {
        const isDevelopment = key === 'developmentReasons';
        const title = isDevelopment ? '개발·이용' : '보전';
        return <div key={key} className={`tug-team tug-team-${isDevelopment ? 'development' : 'conservation'}`}>
          <h4>{title} 쪽</h4>
          {board[key].length ? board[key].map((item, index) => {
            const position = Number.isInteger(item.position) ? item.position : (strengthPosition[item.strength] ?? 2);
            const margin = `${(4 - position) * 7}%`;
            return <article key={item.id || index} className={`tug-reason-marker tug-strength-${item.strength}`} style={isDevelopment ? { marginLeft: margin } : { marginRight: margin }}>
              <strong>{item.reason.trim() || `이유 ${index + 1} · 작성 중`}</strong><span>{strengthLevel[item.strength] ?? '강도 미분류'}</span>
            </article>;
          }) : <p className="hint">이유를 추가하면 이쪽 줄에 나타납니다.</p>}
        </div>;
      })}
      <div className="tug-center-line" aria-hidden="true">줄 중심</div>
    </div>
    <div className="section-board-grid"><ReasonSide title="개발·이용" side={board.developmentReasons} update={(developmentReasons) => update({ ...board, developmentReasons })} /><ReasonSide title="보전" side={board.conservationReasons} update={(conservationReasons) => update({ ...board, conservationReasons })} /></div>
    <div className="section-board-grid">
      <TextField label="개발·이용 쪽에서 가장 강한 이유" value={board.strongestDevelopment} multiline onChange={(strongestDevelopment) => update({ ...board, strongestDevelopment })} />
      <TextField label="보전 쪽에서 가장 강한 이유" value={board.strongestConservation} multiline onChange={(strongestConservation) => update({ ...board, strongestConservation })} />
    </div>
    <TextField label="판단을 바꿀 수 있는 불확실성·추가 질문" value={board.uncertainty} multiline onChange={(uncertainty) => update({ ...board, uncertainty })} />
    <TextField label="나의 판단" value={board.decision} multiline onChange={(decision) => update({ ...board, decision })} />
    <TextField label="양쪽 이유를 반영한 관리 방안" value={board.management} multiline onChange={(management) => update({ ...board, management })} />
  </>;
}

function PerspectiveCards({ board, update }) {
  const saveCard = (index, patch) => update({ ...board, cards: board.cards.map((card, i) => i === index ? { ...card, ...patch } : card) });
  const addCard = () => update({ ...board, cards: [...board.cards, { id: `perspective-${Date.now()}`, role: '', concern: '', choice: '', rationale: '' }] });
  return <>
    <p><strong>가상 학교 행사 상황</strong>입니다. 역할은 실제 종교 공동체나 학생의 경험을 대표하지 않습니다. 관점을 학생이 편집하고, 각 카드에서 실제 선택과 이유를 작성하세요.</p>
    {board.cards.map((card, index) => <fieldset className="section-board-card" key={card.id || index}><legend>관점 카드 {index + 1}</legend>
      <TextField label={`관점 카드 ${index + 1} 역할`} value={card.role} placeholder="학생이 직접 관점을 정해 입력" onChange={(role) => saveCard(index, { role, roleEdited: true })} />
      <TextField label={`관점 카드 ${index + 1} 우려·필요`} value={card.concern} multiline onChange={(concern) => saveCard(index, { concern })} />
      <TextField label={`관점 카드 ${index + 1} 실제 선택`} value={card.choice} onChange={(choice) => saveCard(index, { choice })} />
      <TextField label={`관점 카드 ${index + 1} 학생이 쓴 이유`} value={card.rationale} multiline onChange={(rationale) => saveCard(index, { rationale })} />
      <button type="button" className="button secondary" onClick={() => update({ ...board, cards: board.cards.filter((_, i) => i !== index) })}>관점 카드 삭제</button>
    </fieldset>)}
    <button type="button" className="button secondary" onClick={addCard}>관점 카드 추가</button>
    <TextField label="행사에 대한 최종 선택" value={board.finalChoice} onChange={(finalChoice) => update({ ...board, finalChoice })} />
    <TextField label="최종 선택의 이유와 배려 방안" value={board.finalRationale} multiline onChange={(finalRationale) => update({ ...board, finalRationale })} />
  </>;
}

function ClimateResponsibility({ board, update }) {
  const updatePlace = (index, patch) => update({ ...board, places: board.places.map((place, i) => i === index ? { ...place, ...patch } : place) });
  const addPlace = () => update({ ...board, places: [...board.places, { id: `place-${Date.now()}`, label: '', perCapita: { value: '', evidence: '' }, cumulative: { value: '', evidence: '' }, capability: { value: '', evidence: '' } }] });
  const updatePerspective = (index, patch) => update({ ...board, perspectives: board.perspectives.map((entry, i) => i === index ? { ...entry, ...patch } : entry) });
  const addPerspective = () => update({ ...board, perspectives: [...board.perspectives, { id: `stakeholder-${Date.now()}`, stakeholder: '', perspective: '', reason: '' }] });
  const updateMetric = (place, metric, key, value) => ({ ...place, [metric]: { ...place[metric], [key]: value } });
  return <>
    <p><strong>가상 회의 역할극</strong>입니다. 이 보드는 실제 국가별 수치를 생성하지 않습니다. 1인당·누적 배출 등 제공된 실제 통계는 보조 근거일 뿐이며, 선택한 기준과 출처를 직접 적으세요. 대응 역량 자료가 없으면 추정하지 말고 비워 두세요.</p>
    <fieldset className="section-board-card"><legend>True for Who? · 주장과 상황</legend>
      <TextField label="검토할 구체적 주장" value={board.claim} multiline onChange={(claim) => update({ ...board, claim })} />
      <TextField label="주장자·가상 역할" value={board.claimant} onChange={(claimant) => update({ ...board, claimant })} />
      <TextField label="주장이 적용되는 상황" value={board.situation} multiline onChange={(situation) => update({ ...board, situation })} />
    </fieldset>
    <fieldset className="section-board-card"><legend>다른 이해관계자의 관점과 이유</legend>
      {board.perspectives.map((entry, index) => <fieldset className="section-board-subcard" key={entry.id || index}><legend>다른 관점 {index + 1}</legend>
        <TextField label={`다른 관점 ${index + 1} 이해관계자`} value={entry.stakeholder} onChange={(stakeholder) => updatePerspective(index, { stakeholder })} />
        <TextField label={`다른 관점 ${index + 1} 시각`} value={entry.perspective} multiline onChange={(perspective) => updatePerspective(index, { perspective })} />
        <TextField label={`다른 관점 ${index + 1} 이유`} value={entry.reason} multiline onChange={(reason) => updatePerspective(index, { reason })} />
        <button type="button" className="button secondary" onClick={() => update({ ...board, perspectives: board.perspectives.filter((_, i) => i !== index) })}>다른 관점 삭제</button>
      </fieldset>)}
      <button type="button" className="button secondary" onClick={addPerspective}>다른 이해관계자 추가</button>
    </fieldset>
    <fieldset className="section-board-card"><legend>내가 적용할 공정성 기준</legend>
      {board.criteria.map((criterion, index) => <div key={index} className="section-board-row"><TextField label={`공정성 기준 ${index + 1}`} value={criterion} onChange={(next) => update({ ...board, criteria: board.criteria.map((entry, i) => i === index ? next : entry) })} />{board.criteria.length > 1 && <button type="button" className="button secondary" onClick={() => update({ ...board, criteria: board.criteria.filter((_, i) => i !== index) })}>기준 삭제</button>}</div>)}
      <button type="button" className="button secondary" onClick={() => update({ ...board, criteria: [...board.criteria, ''] })}>기준 추가</button>
    </fieldset>
    <div className="section-board-grid">{board.places.map((place, index) => <fieldset className="section-board-card" key={place.id || index}><legend>비교 기록 {index + 1} · 지역명은 학생 입력</legend>
      <TextField label={`자료에서 선택한 국가·지역 ${index + 1}`} value={place.label} onChange={(label) => updatePlace(index, { label })} />
      {[["perCapita", '1인당 배출'], ["cumulative", '누적 배출'], ["capability", '대응 역량']].map(([metric, label]) => <fieldset className="section-board-subcard" key={metric}><legend>{label} · 보조 근거</legend>
        <TextField label={`${index + 1}번 기록 · ${label}에 대해 확인한 값 또는 자료 범위`} value={place[metric].value} onChange={(value) => updatePlace(index, updateMetric(place, metric, 'value', value))} />
        <TextField label={`${index + 1}번 기록 · ${label}의 출처와 한계`} value={place[metric].evidence} multiline onChange={(evidence) => updatePlace(index, updateMetric(place, metric, 'evidence', evidence))} />
      </fieldset>)}
      {board.places.length > 1 && <button type="button" className="button secondary" onClick={() => update({ ...board, places: board.places.filter((_, i) => i !== index) })}>비교 기록 삭제</button>}
    </fieldset>)}</div>
    <button type="button" className="button secondary" onClick={addPlace}>비교 기록 추가</button>
    <TextField label="회의에서 선택한 책임·대응 방안 · 처음 판단" value={board.decision} multiline onChange={(decision) => update({ ...board, decision })} />
    <TextField label="처음 판단에 적용한 기준과 이유" value={board.rationale} multiline onChange={(rationale) => update({ ...board, rationale })} />
    <fieldset className="section-board-card"><legend>주장 다시 평가하기</legend>
      <TextField label="자료와 다른 관점을 본 뒤 다시 쓴 주장" value={board.reassessedClaim} multiline onChange={(reassessedClaim) => update({ ...board, reassessedClaim })} />
      <TextField label="무엇이 달라졌거나 그대로인지 · 근거와 이유" value={board.reassessmentReason} multiline onChange={(reassessmentReason) => update({ ...board, reassessmentReason })} />
    </fieldset>
  </>;
}

function SeasonCalendar({ board, update }) {
  const saveMonth = (index, patch) => update({ ...board, months: board.months.map((month, i) => i === index ? { ...month, ...patch } : month) });
  return <>
    <p>월별 우기·건기 분류와 활동·근거는 학생이 작성합니다. 기후 그래프가 보여 주는 평년값과 생활 사례를 구분하고, 확인 자료의 출처를 적으세요.</p>
    <div className="season-calendar-table" role="group" aria-label="월별 우기 건기 달력">{board.months.map((month, index) => <fieldset className="section-board-card" key={month.month}><legend>{month.month}월</legend>
      <label className="section-board-field">{month.month}월 계절 분류<select aria-label={`${month.month}월 계절 분류`} value={month.season} onChange={(event) => saveMonth(index, { season: event.target.value })}><option value="unassigned">분류 전</option><option value="wet">우기</option><option value="dry">건기</option><option value="uncertain">자료로 분류하기 어려움</option></select></label>
      <TextField label={`${month.month}월 생활 활동`} value={month.activity} onChange={(activity) => saveMonth(index, { activity })} />
      <TextField label={`${month.month}월 근거·추가 확인`} value={month.evidence} multiline onChange={(evidence) => saveMonth(index, { evidence })} />
    </fieldset>)}</div>
    <TextField label="달력에 사용한 자료의 출처·기간·지역" value={board.source} multiline onChange={(source) => update({ ...board, source })} />
  </>;
}

function HousingPlan({ board, update }) {
  const updateArrayItem = (key, index, patch) => update({ ...board, [key]: board[key].map((item, i) => i === index ? { ...item, ...patch } : item) });
  const add = (key, item) => update({ ...board, [key]: [...board[key], { id: `${key}-${Date.now()}`, ...item }] });
  return <>
    <p><strong>가상 주거 설계</strong>입니다. 실제 가구·지역의 조건을 나타내지 않습니다. 주어진 조건과 생활·생산 요구, 설계 특징과 이유를 직접 입력하세요.</p>
    <fieldset className="section-board-card"><legend>가상 조건</legend>{board.conditions.map((condition, index) => <div className="section-board-subcard" key={condition.id || index}>
      <TextField label={`가상 주거 조건 ${index + 1} 이름`} value={condition.label} onChange={(label) => updateArrayItem('conditions', index, { label })} />
      <TextField label={`가상 주거 조건 ${index + 1} 내용`} value={condition.detail} multiline onChange={(detail) => updateArrayItem('conditions', index, { detail })} />
      {board.conditions.length > 1 && <button type="button" className="button secondary" onClick={() => update({ ...board, conditions: board.conditions.filter((_, i) => i !== index) })}>조건 삭제</button>}
    </div>)}<button type="button" className="button secondary" onClick={() => add('conditions', { label: '', detail: '' })}>조건 추가</button></fieldset>
    <fieldset className="section-board-card"><legend>주거 특징과 이유</legend>{board.features.map((feature, index) => <div className="section-board-subcard" key={feature.id || index}>
      <TextField label={`주거 특징 ${index + 1}`} value={feature.feature} onChange={(next) => updateArrayItem('features', index, { feature: next })} />
      <TextField label={`주거 특징 ${index + 1} · 이유`} value={feature.reason} multiline onChange={(reason) => updateArrayItem('features', index, { reason })} />
      {board.features.length > 1 && <button type="button" className="button secondary" onClick={() => update({ ...board, features: board.features.filter((_, i) => i !== index) })}>특징 삭제</button>}
    </div>)}<button type="button" className="button secondary" onClick={() => add('features', { feature: '', reason: '' })}>주거 특징 추가</button></fieldset>
    <TextField label="설계의 핵심과 더 확인할 점" value={board.conclusion} multiline onChange={(conclusion) => update({ ...board, conclusion })} />
  </>;
}

export default function SectionRoutineBoard({ lessonId, value, onChange }) {
  const config = SECTION_BOARD_CONFIG[lessonId];
  if (!config) return null;
  const upgraded = value === undefined ? { status: 'valid', value: createSectionBoard(lessonId) } : upgradeSectionBoard(lessonId, value);
  const board = upgraded.value;
  if (upgraded.status === 'invalid' || !isValidSectionBoard(lessonId, board)) return <section className="section-routine-board" aria-labelledby={`section-board-title-${lessonId}`}>
    <h3 id={`section-board-title-${lessonId}`}>{config.title}</h3>
    <p className="hint" role="alert">저장된 구조 보드 형식을 읽지 못했습니다. 원본을 보존하고 편집을 잠갔습니다. JSON을 확인해 이전 응답을 옮기세요.</p>
    <pre className="section-board-raw">{JSON.stringify(board) ?? String(board)}</pre>
  </section>;
  const update = (next) => onChange(next);
  const views = {
    'options-diamond': <OptionsDiamond board={board} update={update} />,
    'tug-of-war': <TugOfWar board={board} update={update} />,
    'perspective-cards': <PerspectiveCards board={board} update={update} />,
    'climate-responsibility': <ClimateResponsibility board={board} update={update} />,
    'season-calendar': <SeasonCalendar board={board} update={update} />,
    'housing-plan': <HousingPlan board={board} update={update} />,
  };
  return <section className="section-routine-board" aria-labelledby={`section-board-title-${lessonId}`}>
    <h3 id={`section-board-title-${lessonId}`}>{config.title}</h3>
    <p className="hint">학생이 직접 작성하는 구조 활동입니다. 입력 내용은 자료 사실이나 주민 발언으로 자동 연결·검증되지 않습니다. QFT 근거에 연결하려면 자료를 별도로 선택하세요.</p>
    {views[config.type]}
  </section>;
}
