export const SECTION_BOARD_CONFIG = {
  'lesson-01-01-2': { type: 'options-diamond', title: 'Options Diamond · 관광과 지역 생활', fictional: true },
  'lesson-02-02-4': { type: 'tug-of-war', title: 'Tug of War · 개발과 보전', fictional: true },
  'lesson-02-03-3': { type: 'perspective-cards', title: '가상 학교 행사 관점 카드', fictional: true },
  'lesson-04-02-2': { type: 'climate-responsibility', title: '가상 기후 회의 · 책임 기준 비교', fictional: true },
  'lesson-02-01-2': { type: 'season-calendar', title: '우기·건기 생활 달력', fictional: false },
  'lesson-02-01-4': { type: 'housing-plan', title: '가상 기후 적응 주거 설계', fictional: true },
};

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const emptyOption = () => ({ idea: '', condition: '', reason: '' });
const emptyMonth = (month) => ({ month, season: 'unassigned', activity: '', evidence: '' });
const TEMPLATE_PERSPECTIVE_ROLES = new Set(['행사 참여를 망설이는 학생', '행사 준비에 참여하는 학생', '행사 담당자']);

export function createSectionBoard(lessonId) {
  const config = SECTION_BOARD_CONFIG[lessonId];
  if (!config) return null;
  switch (config.type) {
    case 'options-diamond': return { type: config.type, contextMode: 'fictional', tension: '', oppositeA: emptyOption(), oppositeB: emptyOption(), compromise: emptyOption(), bothBenefit: emptyOption() };
    case 'tug-of-war': return { type: config.type, contextMode: 'fictional', developmentReasons: [], conservationReasons: [], strongestDevelopment: '', strongestConservation: '', uncertainty: '', decision: '', management: '' };
    case 'perspective-cards': return { type: config.type, contextMode: 'fictional', schemaVersion: 2, cards: [
      { id: 'perspective-student-1', role: '', concern: '', choice: '', rationale: '' },
      { id: 'perspective-student-2', role: '', concern: '', choice: '', rationale: '' },
      { id: 'perspective-organizer', role: '', concern: '', choice: '', rationale: '' },
    ], finalChoice: '', finalRationale: '' };
    case 'climate-responsibility': return { type: config.type, contextMode: 'fictional', claim: '', claimant: '', situation: '', perspectives: [], reassessedClaim: '', reassessmentReason: '', criteria: [''], places: [
      { id: 'place-a', label: '', perCapita: { value: '', evidence: '' }, cumulative: { value: '', evidence: '' }, capability: { value: '', evidence: '' } },
      { id: 'place-b', label: '', perCapita: { value: '', evidence: '' }, cumulative: { value: '', evidence: '' }, capability: { value: '', evidence: '' } },
    ], decision: '', rationale: '' };
    case 'season-calendar': return { type: config.type, months: Array.from({ length: 12 }, (_, index) => emptyMonth(index + 1)), source: '' };
    case 'housing-plan': return { type: config.type, contextMode: 'fictional', conditions: [{ id: 'condition-1', label: '', detail: '' }], features: [{ id: 'feature-1', feature: '', reason: '' }], conclusion: '' };
    default: return null;
  }
}

function validOption(value) {
  return isRecord(value) && ['idea', 'condition', 'reason'].every((key) => typeof value[key] === 'string');
}

export function isValidSectionBoard(lessonId, value) {
  const config = SECTION_BOARD_CONFIG[lessonId];
  if (!config || !isRecord(value) || value.type !== config.type) return false;
  switch (config.type) {
    case 'options-diamond': return ['tension'].every((key) => typeof value[key] === 'string') && ['oppositeA', 'oppositeB', 'compromise', 'bothBenefit'].every((key) => validOption(value[key]));
    case 'tug-of-war': return ['developmentReasons', 'conservationReasons'].every((key) => Array.isArray(value[key]) && value[key].every((reason) => isRecord(reason) && ['id', 'reason', 'strength', 'evidence'].every((field) => typeof reason[field] === 'string') && (reason.position == null || (Number.isInteger(reason.position) && reason.position >= 0 && reason.position <= 4)) && (reason.strengthEdited == null || typeof reason.strengthEdited === 'boolean') && (reason.positionEdited == null || typeof reason.positionEdited === 'boolean'))) && ['strongestDevelopment', 'strongestConservation', 'uncertainty', 'decision', 'management'].every((key) => typeof value[key] === 'string');
    case 'perspective-cards': return (value.schemaVersion == null || value.schemaVersion === 2) && Array.isArray(value.cards) && value.cards.every((card) => isRecord(card) && ['id', 'role', 'concern', 'choice', 'rationale'].every((key) => typeof card[key] === 'string') && (card.roleEdited == null || typeof card.roleEdited === 'boolean')) && typeof value.finalChoice === 'string' && typeof value.finalRationale === 'string';
    case 'climate-responsibility': return ['claim', 'claimant', 'situation', 'reassessedClaim', 'reassessmentReason'].every((key) => value[key] == null || typeof value[key] === 'string') && (value.perspectives == null || (Array.isArray(value.perspectives) && value.perspectives.every((entry) => isRecord(entry) && ['id', 'stakeholder', 'perspective', 'reason'].every((key) => typeof entry[key] === 'string')))) && Array.isArray(value.criteria) && value.criteria.every((entry) => typeof entry === 'string') && Array.isArray(value.places) && value.places.every((place) => isRecord(place) && typeof place.id === 'string' && typeof place.label === 'string' && ['perCapita', 'cumulative', 'capability'].every((key) => isRecord(place[key]) && typeof place[key].value === 'string' && typeof place[key].evidence === 'string')) && typeof value.decision === 'string' && typeof value.rationale === 'string';
    case 'season-calendar': return Array.isArray(value.months) && value.months.length === 12 && value.months.every((month, index) => isRecord(month) && month.month === index + 1 && ['wet', 'dry', 'uncertain', 'unassigned'].includes(month.season) && typeof month.activity === 'string' && typeof month.evidence === 'string') && typeof value.source === 'string';
    case 'housing-plan': return Array.isArray(value.conditions) && value.conditions.every((item) => isRecord(item) && ['id', 'label', 'detail'].every((key) => typeof item[key] === 'string')) && Array.isArray(value.features) && value.features.every((item) => isRecord(item) && ['id', 'feature', 'reason'].every((key) => typeof item[key] === 'string')) && typeof value.conclusion === 'string';
    default: return false;
  }
}

function nonblank(value) { return typeof value === 'string' && Boolean(value.trim()); }
function add(values, label, value) { if (nonblank(value)) values.push(`${label}: ${value.trim()}`); }
function boardDetails(lessonId, board) {
  const values = [];
  if (board.type === 'options-diamond') {
    add(values, '선택 사이의 긴장', board.tension);
    const options = [['oppositeA', '관광 확대 쪽'], ['oppositeB', '생활·환경 보호 쪽'], ['compromise', '절충안'], ['bothBenefit', '양쪽 이점 결합안']];
    for (const [key, label] of options) {
      add(values, `${label} 선택`, board[key].idea);
      add(values, `${label} 조건`, board[key].condition);
      add(values, `${label} 이유·근거`, board[key].reason);
    }
  } else if (board.type === 'tug-of-war') {
    for (const [key, label] of [['developmentReasons', '개발·이용'], ['conservationReasons', '보전']]) {
      board[key].forEach((item, index) => {
        const itemLabel = `${label} 이유 ${index + 1}`;
        const hasText = nonblank(item.reason) || nonblank(item.evidence);
        const edited = item.strengthEdited === true || item.positionEdited === true || item.strength !== 'medium';
        if (!hasText && !edited) return;
        add(values, `${itemLabel} 설명`, item.reason);
        if (item.strengthEdited === true || item.strength !== 'medium') add(values, `${itemLabel} 강도`, item.strength);
        if (item.positionEdited === true) add(values, `${itemLabel} 줄 위 위치`, String(item.position));
        add(values, `${itemLabel} 근거·확인할 자료`, item.evidence);
      });
    }
    add(values, '개발·이용 쪽 가장 강한 이유', board.strongestDevelopment);
    add(values, '보전 쪽 가장 강한 이유', board.strongestConservation);
    add(values, '불확실성·추가 질문', board.uncertainty);
    add(values, '판단', board.decision);
    add(values, '관리 방안', board.management);
  } else if (board.type === 'perspective-cards') {
    board.cards.forEach((card, index) => {
      const isLegacyTemplateRole = board.schemaVersion !== 2 && TEMPLATE_PERSPECTIVE_ROLES.has(card.role.trim());
      const role = isLegacyTemplateRole && card.roleEdited !== true ? '' : card.role;
      add(values, `관점 카드 ${index + 1} 역할`, role);
      add(values, `관점 카드 ${index + 1} 우려·필요`, card.concern);
      add(values, `관점 카드 ${index + 1} 실제 선택`, card.choice);
      add(values, `관점 카드 ${index + 1} 학생 작성 이유`, card.rationale);
    });
    add(values, '행사 최종 선택', board.finalChoice);
    add(values, '최종 선택 이유·배려 방안', board.finalRationale);
  } else if (board.type === 'climate-responsibility') {
    add(values, '검토할 주장', board.claim);
    add(values, '주장자·가상 역할', board.claimant);
    add(values, '주장이 적용되는 상황', board.situation);
    (board.perspectives ?? []).forEach((entry, index) => {
      add(values, `다른 이해관계자 ${index + 1}`, entry.stakeholder);
      add(values, `이해관계자 ${index + 1} 관점`, entry.perspective);
      add(values, `이해관계자 ${index + 1} 이유`, entry.reason);
    });
    (board.criteria ?? []).forEach((criterion, index) => add(values, `공정성 기준 ${index + 1}`, criterion));
    (board.places ?? []).forEach((place, index) => {
      const placeName = place.label.trim() || `학생 입력 지역 ${index + 1}`;
      for (const [key, label] of [['perCapita', '1인당 배출'], ['cumulative', '누적 배출'], ['capability', '대응 역량']]) {
        add(values, `${placeName} · ${label} 값·자료 범위`, place[key].value);
        add(values, `${placeName} · ${label} 출처·한계`, place[key].evidence);
      }
    });
    add(values, '원래 판단', board.decision);
    add(values, '원래 판단 이유', board.rationale);
    add(values, '재평가한 주장', board.reassessedClaim);
    add(values, '재평가한 이유·달라진 근거', board.reassessmentReason);
  } else if (board.type === 'season-calendar') {
    board.months.forEach((month) => {
      const label = `${month.month}월`;
      if (month.season !== 'unassigned') add(values, `${label} 계절 분류`, { wet: '우기', dry: '건기', uncertain: '분류 불확실' }[month.season]);
      add(values, `${label} 생활 활동`, month.activity);
      add(values, `${label} 근거·추가 확인`, month.evidence);
    });
    add(values, '자료 출처·기간·지역', board.source);
  } else if (board.type === 'housing-plan') {
    board.conditions.forEach((item, index) => {
      const title = item.label.trim() || `가상 조건 ${index + 1}`;
      add(values, `${title} 내용`, item.detail);
      if (item.label.trim() && !item.detail.trim()) add(values, '가상 조건 이름', item.label);
    });
    board.features.forEach((item, index) => {
      const title = item.feature.trim() || `주거 특징 ${index + 1}`;
      if (item.feature.trim()) add(values, `주거 특징 ${index + 1}`, item.feature);
      add(values, `${title} 이유`, item.reason);
    });
    add(values, '설계의 핵심·더 확인할 점', board.conclusion);
  }
  return values;
}

export function upgradeSectionBoard(lessonId, value) {
  const config = SECTION_BOARD_CONFIG[lessonId];
  if (!config || !isRecord(value) || value.type !== config.type) return { status: 'invalid', value };
  if (config.type === 'climate-responsibility') {
    const upgraded = {
      ...value,
      claim: value.claim ?? '', claimant: value.claimant ?? '', situation: value.situation ?? '',
      perspectives: value.perspectives ?? [], reassessedClaim: value.reassessedClaim ?? '', reassessmentReason: value.reassessmentReason ?? '',
    };
    if (isValidSectionBoard(lessonId, upgraded)) return { status: Object.keys(upgraded).some((key) => !Object.hasOwn(value, key)) ? 'upgraded' : 'valid', value: upgraded };
    return { status: 'invalid', value };
  }
  return isValidSectionBoard(lessonId, value) ? { status: 'valid', value } : { status: 'invalid', value };
}

export function sectionBoardAnswer(lessonId, board) {
  const config = SECTION_BOARD_CONFIG[lessonId];
  if (!config) return null;
  const upgraded = upgradeSectionBoard(lessonId, board);
  if (upgraded.status === 'invalid') return null;
  const details = boardDetails(lessonId, upgraded.value);
  if (!details.length) return null;
  const fictionalNote = config.fictional ? '가상 맥락에서 학생이 작성한 내용이며 실제 주민·국가의 입장이나 사실로 검증되지 않음. ' : '';
  return {
    id: `lesson-flow:section-board:${lessonId}`,
    label: `학생 작성 구조 보드 · ${config.title} · ${config.fictional ? '가상 맥락' : '학생 기록'}`,
    text: `${fictionalNote}${details.join('\n')}`,
    sourceRef: { kind: config.fictional ? 'fictional' : 'lesson-flow', responseType: 'section-board', lessonId, dataAssignment: 'unassigned', attribution: 'student-authored', ...(config.fictional ? { contentMode: 'fictional' } : {}) },
    details,
  };
}

export function sectionBoardAiContext(lessonId, board) {
  const answer = sectionBoardAnswer(lessonId, board);
  if (!answer) return '';
  return `${answer.label}\n${answer.text}\n이 내용은 학생의 기록이며 사실·출처는 별도로 확인해야 합니다. 실제 자료, 주민·국가의 발언이나 사실을 추가로 만들지 말고 질문과 확인할 점만 제안하세요.`;
}

export function sectionBoardReadback(lessonId, board) {
  const answer = sectionBoardAnswer(lessonId, board);
  return answer ? { title: SECTION_BOARD_CONFIG[lessonId].title, text: answer.text, details: answer.details } : null;
}
