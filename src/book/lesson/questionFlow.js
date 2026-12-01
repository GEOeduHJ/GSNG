import { routineForSlot } from '../../content-loader/routines.js';
import { isVerifiedActualSelection, isVerifiedShelterRadiusAnalysis } from '../../activities/spatialRecordIds.js';
import { PHOTOS, photoStateFor } from '../../activities/photoAnnotationData.js';
import { EU_ACCESSION_DATA_VERSION, expectedEuMemberCount, verifySavedEuFilter } from '../../activities/euAccessionData.js';
import { normalizeRelationshipNetwork } from '../../activities/relationshipNetworkModel.js';
import { sectionBoardAnswer } from './sectionBoardModel.js';

const DEFAULT_COMPARE_FIELDS = [
  { id: 'same', label: '두 자료에서 같은 점' },
  { id: 'diff', label: '두 자료에서 다른 점' },
  { id: 'link', label: '내 질문과 이어지는 점' },
];
const ROUTINE_SLOT_LABELS = { opener: '생각 열기', inquiry: '탐구하기', closing: '정리' };

export function isDefaultRoutine(lesson, slot) {
  return slot === 'closing' || (lesson.index === 1 && slot === 'opener') || (lesson.index >= 2 && slot === 'inquiry');
}

/** Collect only actual student answers; static prompts and configuration labels are never sources. */
export function lessonAnswerSources(record, lesson, book) {
  const sources = [];
  const lessonId = lesson.id;
  const routineAnswers = record.routineState?.[lessonId] ?? {};
  const lessonFlow = lesson.lessonFlow;
  const flowAnswers = record.lessonFlowState?.[lessonId] ?? {};

  if (lessonFlow?.routine?.id) {
    const routineId = lessonFlow.routine.id;
    const flow = flowAnswers[routineId] ?? {};
    const routineName = book.routines?.items?.[routineId]?.nameKo ?? book.routines?.items?.[routineId]?.name ?? routineId;
    for (const [index, prompt] of (lessonFlow.routine.steps ?? []).entries()) {
      const fieldId = `step-${index + 1}`;
      const text = typeof flow.steps?.[fieldId] === 'string' ? flow.steps[fieldId].trim() : '';
      if (!text) continue;
      sources.push({
        id: `lesson-flow:routine:${routineId}:${fieldId}`,
        label: `소절 루틴 · ${routineName} · ${prompt}`,
        text,
        sourceRef: { kind: 'lesson-flow', responseType: 'routine', lessonId, routineId, fieldId },
      });
    }

    const dataNotes = flow.dataNotes && typeof flow.dataNotes === 'object' && !Array.isArray(flow.dataNotes) ? flow.dataNotes : {};
    for (const [dataStepId, answer] of Object.entries(dataNotes)) {
      const step = lesson.steps.find((item) => item.id === dataStepId && item.type !== 'text');
      const text = typeof answer === 'string' ? answer.trim() : '';
      if (!text) continue;
      const dataLabel = flow.dataLabels?.[dataStepId] || step?.caption || step?.label || dataStepId;
      sources.push({
        id: `lesson-flow:data-note:${dataStepId}`,
        label: `자료 관찰 · ${dataLabel}`,
        text,
        sourceRef: { kind: 'lesson-flow', responseType: 'data-note', lessonId, routineId, dataStepId, dataLabel },
      });
    }

    // Pre-source-ID lessonFlow records keep their original note but cannot be assigned a
    // material retrospectively. Surface them with that limitation instead of guessing.
    const hasUnlinkedNote = typeof flow.dataNote === 'string' && flow.dataNote.trim();
    if (hasUnlinkedNote) sources.push({
      id: `lesson-flow:legacy-data-note:${routineId}`,
      label: '이전 자료 관찰 · 당시 자료 연결 없음',
      text: flow.dataNote.trim(),
      sourceRef: { kind: 'lesson-flow', responseType: 'data-note', lessonId, routineId, dataStepId: null, legacyUnlinked: true },
    });

    const externalLinks = lessonFlow.data?.sourceLinks ?? [];
    const externalNotes = flow.externalSourceNotes;
    const notesBySource = typeof externalNotes === 'string'
      ? (externalLinks.length ? [[externalLinks[0].id || externalLinks[0].url, externalNotes]] : [])
      : externalNotes && typeof externalNotes === 'object' && !Array.isArray(externalNotes)
        ? Object.entries(externalNotes)
        : [];
    for (const [externalSourceId, answer] of notesBySource) {
      const text = typeof answer === 'string' ? answer.trim() : '';
      const source = externalLinks.find((item) => (item.id || item.url) === externalSourceId);
      if (!text || !source?.url || !source?.label) continue;
      sources.push({
        id: `lesson-flow:external-source-note:${externalSourceId}`,
        label: `외부 원문 관찰 · ${source.label}`,
        text,
        sourceRef: {
          kind: 'lesson-flow', responseType: 'external-source-note', lessonId, routineId,
          externalSourceId, externalSourceUrl: source.url, externalSourceLabel: source.label,
        },
      });
    }

    const photo = PHOTOS[lessonId];
    const photoState = photo ? photoStateFor(flow.photoAnnotation, photo.id) : null;
    const photoAnnotations = photoState?.annotations ?? [];
    for (const [index, annotation] of photoAnnotations.entries()) {
      const observation = typeof annotation.observation === 'string' ? annotation.observation.trim() : '';
      const interpretation = typeof annotation.interpretation === 'string' ? annotation.interpretation.trim() : '';
      if (!observation && !interpretation) continue;
      sources.push({
        id: `lesson-flow:photo-annotation:${photo.id}:${annotation.id || index}`,
        label: `사진 주석 · ${photo.title} · ${Math.round(annotation.x)}%, ${Math.round(annotation.y)}%`,
        text: `관찰: ${observation || '미작성'}; 해석 또는 더 확인할 점: ${interpretation || '미작성'}`,
        sourceRef: { kind: 'lesson-flow', responseType: 'photo-annotation', lessonId, routineId, photoId: photo.id, photoTitle: photo.title, sourceUrl: photo.source, license: photo.license, zoom: photoState.zoom, annotationId: annotation.id || String(index) },
      });
    }

    const cardStory = flow.cardStory;
    if (cardStory && typeof cardStory === 'object' && Array.isArray(cardStory.cards)) {
      for (const [index, card] of cardStory.cards.entries()) {
        if (!card || typeof card !== 'object' || Array.isArray(card)) continue;
        const cardId = typeof card.id === 'string' && card.id ? card.id : `legacy-${index + 1}`;
        const cardTitle = typeof card.title === 'string' ? card.title.trim() : '';
        for (const fieldId of ['title', 'body', 'evidence', 'source']) {
          const text = typeof card[fieldId] === 'string' ? card[fieldId].trim() : '';
          if (!text) continue;
          sources.push({
            id: `lesson-flow:card-story:${cardId}:${fieldId}`,
            label: `학생 작성 카드 · ${cardTitle || `카드 ${index + 1}`} · ${{ title: '제목', body: '내용', evidence: '근거 메모', source: '학생이 적은 출처 표기' }[fieldId]}`,
            text,
            sourceRef: {
              kind: 'lesson-flow', responseType: 'card-story', lessonId, routineId,
              cardId, fieldId, dataAssignment: 'unassigned', attribution: 'student-entered',
            },
          });
        }
      }
    }

    const relationshipNetworkLessons = ['lesson-01-01-3', 'lesson-02-02-2', 'lesson-02-04-1', 'lesson-03-02-1', 'lesson-03-03-1', 'lesson-03-03-2'];
    const network = normalizeRelationshipNetwork(flow.relationshipNetwork);
    const substantiveNodes = network.nodes.filter((node) => node.name.trim());
    const substantiveNodeIds = new Set(substantiveNodes.map((node) => node.id));
    const substantiveLinks = network.links.filter((link) => (link.relation.trim() || link.evidence.trim() || link.source.trim())
      && substantiveNodeIds.has(link.from) && substantiveNodeIds.has(link.to));
    if (relationshipNetworkLessons.includes(lessonId) && (substantiveNodes.length || substantiveLinks.length || network.siteRationale.trim())) {
      const nodeSummary = substantiveNodes.map((node) => `${node.name} (${node.type || '유형 미기록'}${node.location ? ` · ${node.location}` : ''} · ${node.reality === 'fictional' ? '가상' : node.reality === 'actual' ? '실제라고 학생이 표시' : '실제·가상 미분류'})`).join('; ');
      const linkSummary = substantiveLinks.map((link) => `${substantiveNodes.find((node) => node.id === link.from)?.name ?? '노드'} → ${substantiveNodes.find((node) => node.id === link.to)?.name ?? '노드'}: ${link.relation || '관계 미기록'}; 근거(${link.basis === 'measured' ? '실측이라고 학생이 분류' : link.basis === 'source-confirmed' ? '출처 확인이라고 학생이 분류' : link.basis === 'hypothesis' ? '가설·출처 미확인' : '유형 미분류'}): ${link.evidence || '미작성'}; 출처: ${link.source || '미기록'}; 구분: ${link.reality === 'fictional' ? '가상' : link.reality === 'actual' ? '실제라고 학생이 표시' : '미분류'}`).join('; ');
      const hasFictionalContent = substantiveNodes.some((node) => node.reality === 'fictional') || substantiveLinks.some((link) => link.reality === 'fictional');
      sources.push({
        id: `lesson-flow:relationship-network:${lessonId}`,
        label: `${hasFictionalContent ? '가상 요소 포함 · ' : ''}학생 작성 관계망 · 출처 자동 귀속 없음`,
        text: `${hasFictionalContent ? '[관계망 전체에 가상 노드 또는 연결이 포함됨 · 실제 자료로 확인되지 않음] ' : ''}노드: ${nodeSummary || '없음'}; 연결: ${linkSummary || '없음'}${network.siteRationale.trim() ? `; 가상 입지 이유: ${network.siteRationale.trim()}` : ''}`,
        sourceRef: {
          kind: hasFictionalContent ? 'fictional' : 'lesson-flow',
          responseType: 'relationship-network', lessonId, routineId,
          attribution: 'student-authored', dataAssignment: 'unassigned',
          ...(hasFictionalContent ? { contentMode: 'fictional' } : {}),
        },
      });
    }

    const shelterRadius = flow.shelterRadiusActivity;
    if (lessonId === 'lesson-01-03-3' && shelterRadius && typeof shelterRadius === 'object' && !Array.isArray(shelterRadius)
      && isVerifiedShelterRadiusAnalysis(shelterRadius)) {
      const analyzedStops = Array.isArray(shelterRadius.nearbyStops) ? shelterRadius.nearbyStops : [];
      const stopSummary = analyzedStops.map((stop) => `${stop.name ?? '이름 미기록'} ${Number.isFinite(stop.distanceMeters) ? `약 ${stop.distanceMeters}m` : '거리 미기록'}`).join(', ');
      const stopsVisible = shelterRadius.layers?.stops !== false;
      const note = typeof shelterRadius.note === 'string' ? shelterRadius.note.trim() : '';
      sources.push({
        id: `lesson-flow:shelter-radius-activity:${lessonId}`,
        label: '대피 장소·정류장 근사 직선거리 탐색',
        text: `선택 대피 장소: ${shelterRadius.selectedShelter?.name ?? shelterRadius.selectedShelterId ?? '미선택'}; 가상 반경: ${Number(shelterRadius.radiusMeters) || 500}m; 반경 안 분석 정류장 ${analyzedStops.length}곳: ${stopSummary || '목록 없음'}; 지도·목록 표시: ${stopsVisible ? '켬' : '끔'}; 거리 가정: ${shelterRadius.distanceAssumption ?? '좌표 기준·검증 상태 미기록'}${note ? `; 추가 조사 기록: ${note}` : ''}`,
        sourceRef: { kind: 'lesson-flow', responseType: 'shelter-radius-activity', lessonId, routineId, dataAssignment: 'unassigned', dataStepIds: [] },
      });
    }

    const actualGis = flow.actualGisActivity;
    if (lessonId === 'lesson-01-03-1' && actualGis && typeof actualGis === 'object' && !Array.isArray(actualGis)) {
      const cityVerified = isVerifiedActualSelection(actualGis, 'city');
      const airportVerified = isVerifiedActualSelection(actualGis, 'airport');
      const selectedData = [
        cityVerified && `도시 ${actualGis.cityAttributes.name}${actualGis.cityAttributes.country ? ` · ${actualGis.cityAttributes.country}` : ''}${Number.isFinite(actualGis.cityAttributes.popMax) ? ` · POP_MAX ${actualGis.cityAttributes.popMax.toLocaleString('ko-KR')}명` : ''} (d1)`,
        airportVerified && `공항 ${actualGis.airportAttributes.name}${actualGis.airportAttributes.iata ? ` · ${actualGis.airportAttributes.iata}` : ''}${actualGis.airportAttributes.category ? ` · ${actualGis.airportAttributes.category}` : ''} (d3)`,
      ].filter(Boolean);
      const unverifiedSelections = [
        actualGis.selectedCity && !cityVerified && `도시 이전 선택 ID ${actualGis.selectedCity}`,
        actualGis.selectedAirport && !airportVerified && `공항 이전 선택 ID ${actualGis.selectedAirport}`,
      ].filter(Boolean);
      const visibleLayers = [actualGis.layers?.cities !== false && '도시', actualGis.layers?.airports !== false && '공항'].filter(Boolean);
      const note = typeof actualGis.note === 'string' ? actualGis.note.trim() : '';
      if (selectedData.length || note || Object.keys(actualGis.layers ?? {}).length) {
        const noteLine = note ? `; 학생의 관계·한계 기록: ${note}` : '';
        const unverifiedLine = unverifiedSelections.length ? `; 현재 자료와 일치 확인 전인 이전 선택(자료에 연결하지 않음): ${unverifiedSelections.join(', ')}` : '';
        sources.push({
          id: `lesson-flow:actual-gis-activity:${lessonId}`,
          label: '실제 공개자료 GIS 활동 · 도시·공항 레이어와 속성',
          text: `켜 둔 레이어: ${visibleLayers.join(', ') || '없음'}; 선택한 실제 자료와 속성: ${selectedData.join(', ') || '없음'}${unverifiedLine}${noteLine}`,
          sourceRef: {
            kind: 'lesson-flow', responseType: 'actual-gis-activity', lessonId, routineId,
            dataAssignment: selectedData.length ? 'selected' : 'unassigned',
            dataStepIds: [cityVerified && 'd1', airportVerified && 'd3'].filter(Boolean),
          },
        });
      }
    }

    const euMap = flow.euAccessionMap;
    if (lessonId === 'lesson-01-02-1' && euMap && typeof euMap === 'object' && !Array.isArray(euMap)) {
      const recordedYear = euMap.year;
      const validYear = Number.isInteger(recordedYear) && recordedYear >= 1958 && recordedYear <= 2026;
      const year = validYear ? recordedYear : null;
      const countVerified = validYear && verifySavedEuFilter(euMap);
      const memberCount = countVerified ? expectedEuMemberCount(year) : null;
      const note = typeof euMap.note === 'string' ? euMap.note.trim() : '';
      if (euMap.year != null || note) sources.push({
        id: `lesson-flow:eu-accession-map:${lessonId}`,
        label: `EU 현재 회원국 연도 필터${validYear ? ` · ${year}년` : ' · 저장 연도 미검증'}${countVerified ? ` · 검증된 회원국 ${memberCount}/27개` : ' · 회원 수 기록 미검증'}`,
        text: `지도 의미: 현재 EU 회원국 중 가입 연도까지 필터하는 자료이며 당시의 전체 회원국 지도가 아님.${validYear ? ` 저장된 선택 연도: ${year}년.` : ` 이전 기록 연도(${String(recordedYear)})는 정수 1958–2026 범위의 선택값이 아니므로 연도로 인정하지 않음.`}${countVerified ? ` 데이터 버전(${EU_ACCESSION_DATA_VERSION})과 선택 연도에 따른 현재 회원국 명단을 대조함: ${memberCount}/27개국.` : ' 저장된 회원 수는 연도 범위·데이터 버전·현재 회원국 명단과 대조되지 않아 근거 수로 인용하지 않음.'} 출처: European Union, EU enlargement history (https://european-union.europa.eu/principles-countries-history/eu-enlargement_en), 자료 수집·현재 회원국 기준 2026-11-27. 현재 회원국 자료라 영국은 제외되며, 1973년 가입과 2020년 탈퇴의 역사 변화는 포함하지 않음.${note ? ` 학생의 관찰·한계 기록: ${note}` : ''}`,
        sourceRef: { kind: 'lesson-flow', responseType: 'eu-accession-map', lessonId, routineId, year, recordedYear: recordedYear ?? null, memberCount, memberCountVerified: countVerified, sourceVersion: euMap.sourceVersion ?? null, dataAssignment: 'unassigned', dataStepIds: ['d2'] },
      });
    }

    const tectonicMap = flow.tectonicOverlayMap;
    if (lessonId === 'lesson-02-02-1' && tectonicMap && typeof tectonicMap === 'object' && !Array.isArray(tectonicMap)) {
      const layers = { plates: true, earthquakes: true, volcanoes: true, ...(tectonicMap.layers ?? {}) };
      const visible = [layers.plates !== false && '판 경계 대표점', layers.earthquakes !== false && '규모 6 이상 지진', layers.volcanoes !== false && '홀로세 화산'].filter(Boolean);
      const note = typeof tectonicMap.note === 'string' ? tectonicMap.note.trim() : '';
      if (note || Object.keys(tectonicMap.layers ?? {}).length) sources.push({
        id: `lesson-flow:tectonic-overlay-map:${lessonId}`,
        label: '공통 경위도 지도 · 지진·화산·판 경계 레이어 겹쳐 보기',
        text: `켜 둔 레이어: ${visible.join(', ') || '없음'}. 출처·범위: USGS 판 경계 선 1,175개를 약 350km 간격으로 표본화한 대표점(2026-11-27 자료 구성; 경계선 위치 근사, 지진 위치 아님); USGS ComCat catalog=us 규모 6 이상 지진(2000–2025); Smithsonian GVP Volcanoes of the World v.5.4.1 홀로세 화산 목록(2026-11-15 기준; 현재 분화 상태를 뜻하지 않음). 레이어별 기간과 위치 정밀도가 다름.${note ? ` 학생의 분포·예외·한계 기록: ${note}` : ''}`,
        sourceRef: { kind: 'lesson-flow', responseType: 'tectonic-overlay-map', lessonId, routineId, dataAssignment: 'unassigned', dataStepIds: ['d1', 'd2', 'd3'], layers },
      });
    }

    const resultText = typeof flow.result === 'string' ? flow.result.trim() : '';
    if (resultText) {
      sources.push({
        id: `lesson-flow:result:${routineId}`,
        label: `학생 결과물 · ${lessonFlow.digital?.result || '이 절의 결과물'} · 참고 자료 미지정`,
        text: resultText,
        sourceRef: { kind: 'lesson-flow', responseType: 'result', lessonId, routineId, dataAssignment: 'unassigned' },
      });
    }

    const sectionBoard = sectionBoardAnswer(lessonId, flow.sectionBoard);
    if (sectionBoard) sources.push(sectionBoard);

    const spatial = flow.spatialActivity;
    if (spatial && typeof spatial === 'object' && !Array.isArray(spatial)) {
      const community = lessonId === 'lesson-01-03-2';
      const placements = Object.entries(spatial.placements ?? {}).filter(([, siteId]) => typeof siteId === 'string' && siteId);
      const legacyCells = Array.isArray(spatial.cells) ? spatial.cells : [];
      const legacySites = Array.isArray(spatial.sites) ? spatial.sites : [];
      const summary = community
        ? `편의 장소 표시: ${Object.entries(spatial.marks ?? {}).filter(([, kind]) => kind === 'convenience').map(([cell]) => cell).join(', ') || '없음'}; 주의 장소 표시: ${Object.entries(spatial.marks ?? {}).filter(([, kind]) => kind === 'risk').map(([cell]) => cell).join(', ') || '없음'}${spatial.reason?.trim() ? `; 영향 기록: ${spatial.reason.trim()}` : ''}`
        : `켜 둔 가상 레이어: ${(spatial.layers ?? ['sun', 'wind', 'protected']).map((id) => ({ sun: '일사', wind: '바람', protected: '보호 구역' })[id] ?? id).join(', ') || '없음'}; 위치별 설비: ${placements.map(([cell, siteId]) => `${cell} — ${{ 'solar-roof': '태양광', 'wind-hill': '풍력' }[siteId] ?? '설비 종류 미확인'}`).join(', ') || '없음'}${legacyCells.length || legacySites.length ? `; 이전 기록(연결 정보 없음): 위치 ${legacyCells.join(', ') || '없음'}, 설비 ${legacySites.map((id) => ({ 'solar-roof': '태양광 설비', 'wind-hill': '능선에 풍력 설비를 둔다' })[id] ?? id).join(', ') || '없음'}` : ''}${spatial.reason?.trim() ? `; 선택 근거와 추가 조사: ${spatial.reason.trim()}` : ''}`;
      const hasCommunityMarks = Object.values(spatial.marks ?? {}).some(Boolean);
      if ((community && (hasCommunityMarks || spatial.reason?.trim())) || (!community && (placements.length || legacyCells.length || legacySites.length || spatial.reason?.trim()))) {
        sources.push({
          id: `lesson-flow:spatial-activity:${lessonId}`,
          label: `가상 지도 활동 · ${community ? '커뮤니티 매핑' : '재생에너지 입지'}`,
          text: summary,
          sourceRef: { kind: 'lesson-flow', responseType: 'spatial-activity', lessonId, routineId },
        });
      }
    }
  }

  for (const slot of ['opener', 'inquiry', 'closing']) {
    const routine = routineForSlot(book, lesson, slot);
    if (!routine) continue;
    const slotAnswers = routineAnswers[slot] ?? {};
    for (const step of routine.steps) {
      const text = typeof slotAnswers[step.id] === 'string' ? slotAnswers[step.id].trim() : '';
      if (!text) continue;
      sources.push({
        id: `routine:${slot}:${step.id}`,
        label: `생각 루틴 · ${ROUTINE_SLOT_LABELS[slot]} · ${step.label}`,
        text,
        sourceRef: { kind: 'routine', lessonId, slot, fieldId: step.id },
      });
    }
  }

  const activity = lesson.activity;
  if (!activity?.template) return sources;
  const template = activity.template;
  const sourceKind = activity.fictional ? 'fictional' : 'activity';
  const config = activity.config ?? {};
  const value = record.activityState?.[lessonId] ?? {};
  const addActivity = (fieldId, label, answer) => {
    const text = typeof answer === 'string' ? answer.trim() : '';
    if (!text) return;
    sources.push({
      id: `activity:${fieldId}`,
      label: `${activity.fictional ? '가상 상황 활동' : '활동'} · ${label}`,
      text,
      sourceRef: { kind: sourceKind, lessonId, template, fieldId },
    });
  };

  if (template === 'layer-compare') {
    const fields = config.fields?.length ? config.fields : DEFAULT_COMPARE_FIELDS;
    for (const field of fields) addActivity(field.id, field.label, value.notes?.[field.id]);
  }

  if (template === 'decision-matrix') {
    const options = config.options ?? [];
    const criteria = config.criteria ?? [];
    const choice = options.find((option) => option.id === value.choice);
    if (choice) addActivity('choice', '고른 대안', `선택한 대안: ${choice.label}`);
    for (const option of options) {
      for (const criterion of criteria) {
        const score = value.scores?.[option.id]?.[criterion.id];
        if (Number.isFinite(score) && score > 0) addActivity(`scores.${option.id}.${criterion.id}`, `${option.label} · ${criterion.label}`, `${option.label} — ${criterion.label}: ${score}점`);
      }
    }
    addActivity('reason', '고른 대안과 그 까닭', value.reason);
  }

  if (template === 'evidence-sort') {
    for (const item of config.items ?? []) {
      const category = (config.categories ?? []).find((candidate) => candidate.id === value.sorted?.[item.id]);
      if (category) addActivity(`sorted.${item.id}`, `분류 응답 · ${item.text}`, `${item.text} → ${category.label}`);
    }
    addActivity('reason', '분류가 가장 어려웠던 항목과 그 까닭', value.reason);
  }

  if (template === 'civic-hearing') {
    const actor = (config.actors ?? []).find((candidate) => candidate.id === value.actorId);
    if (actor) addActivity('actorId', '고른 관점', `선택한 관점: ${actor.label} · ${actor.place}`);
    const level = (config.levels ?? []).find((candidate) => candidate.id === value.levelId);
    if (level) addActivity('levelId', '행동 수준', `선택한 행동 수준: ${level.label} — ${level.action}`);
    addActivity('action', '내가 제안하는 행동', value.action);
  }

  return sources;
}
