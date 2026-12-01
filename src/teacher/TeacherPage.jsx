import { useMemo, useState } from 'react';
import { useBook } from '../book/BookContext.jsx';
import { questionText } from '../book/qft/questions.js';
import { SKIP_REASONS, summarizeResults } from './summarize.js';
import TeacherGuide from './TeacherGuide.jsx';
import { routineForSlot } from '../content-loader/routines.js';
import { buildFeedbackFile, feedbackFileName } from '../storage/feedbackFile.js';
import { lessonAnswerSources } from '../book/lesson/questionFlow.js';
import { formatValue } from '../viz/mapData.js';
import { ANSWERABLE, MAP_MATCH } from '../book/refine/refineModel.js';
import { isVerifiedActualSelection, isVerifiedShelterRadiusAnalysis } from '../activities/spatialRecordIds.js';
import { PHOTOS, photoStateFor } from '../activities/photoAnnotationData.js';
import { normalizeRelationshipNetwork } from '../activities/relationshipNetworkModel.js';
import { sectionBoardReadback, upgradeSectionBoard } from '../book/lesson/sectionBoardModel.js';

function readFile(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function ActivityAnswers({ student, unit, book }) {
  const record = { ...student, routineState: student.routineResponses };
  const answers = (unit?.lessons ?? []).flatMap((lesson) => lessonAnswerSources(record, lesson, book)
    .filter((source) => source.sourceRef.kind === 'activity' || source.sourceRef.kind === 'fictional')
    .map((source) => ({ lessonTitle: lesson.title, ...source })));
  return (
    <>
      <h3>활동 응답</h3>
      {answers.length ? <ul>{answers.map((answer) => <li key={`${answer.sourceRef.lessonId}:${answer.sourceRef.fieldId}`}>
        <strong>{answer.lessonTitle} · {answer.label}</strong> — {answer.text}
      </li>)}</ul> : <p className="hint">활동 응답 없음</p>}
    </>
  );
}

function studentText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function LessonFlowAnswers({ student, unit, book }) {
  const responses = isPlainObject(student.lessonFlowResponses) ? student.lessonFlowResponses : {};
  const entries = (unit?.lessons ?? []).flatMap((lesson) => {
    const routines = responses[lesson.id];
    if (!isPlainObject(routines)) return [];
    return Object.entries(routines).filter(([, value]) => isPlainObject(value)).map(([routineId, value]) => ({ lesson, routineId, value }));
  });
  if (!entries.length) return null;
  return <section aria-label="네 단계 수업 응답">
    <h3>네 단계 수업 응답</h3>
    {entries.map(({ lesson, routineId, value }) => {
      const routine = book.routines?.items?.[routineId];
      const steps = lesson.lessonFlow?.routine?.id === routineId ? lesson.lessonFlow.routine.steps : [];
      const dataStep = (id) => lesson.steps.find((step) => step.id === id && step.type !== 'text');
      const dataNotes = isPlainObject(value.dataNotes) ? Object.entries(value.dataNotes).filter(([, text]) => typeof text === 'string' && text.trim()) : [];
      const selectedData = dataStep(value.selectedDataId);
      const answers = Object.entries(value.steps ?? {}).filter(([, text]) => typeof text === 'string' && text.trim());
      const quickQuestions = (student.questions ?? []).filter((question) => question.lessonQft === true && question.fromLessonId === lesson.id);
      const selectedQuickQuestion = quickQuestions.find((question) => question.id === value.qft?.selectedQuestionId);
      const spatial = isPlainObject(value.spatialActivity) ? value.spatialActivity : null;
      const externalAnswers = lessonAnswerSources({ lessonFlowState: { [lesson.id]: { [routineId]: value } } }, lesson, book)
        .filter((source) => source.sourceRef.responseType === 'external-source-note');
      const photoAnswers = lessonAnswerSources({ lessonFlowState: { [lesson.id]: { [routineId]: value } } }, lesson, book)
        .filter((source) => source.sourceRef.responseType === 'photo-annotation');
      const photoInfo = PHOTOS[lesson.id];
      const photoState = photoInfo ? photoStateFor(value.photoAnnotation, photoInfo.id) : null;
      const cardEntries = Array.isArray(value.cardStory?.cards)
        ? value.cardStory.cards.map((card, index) => ({ card, index })).filter(({ card }) => card && typeof card === 'object' && !Array.isArray(card))
        : [];
      const relationshipNetwork = Object.hasOwn(value, 'relationshipNetwork') ? normalizeRelationshipNetwork(value.relationshipNetwork) : null;
      const sectionBoard = sectionBoardReadback(lesson.id, value.sectionBoard);
      const hasSectionBoard = Object.hasOwn(value, 'sectionBoard');
      const sectionBoardValidation = hasSectionBoard ? upgradeSectionBoard(lesson.id, value.sectionBoard) : null;
      return <section key={`${lesson.id}:${routineId}`} aria-label={`${lesson.title} · ${routine?.nameKo ?? routineId}`}>
        <h4>{lesson.title} · {routine?.nameKo ?? routineId}</h4>
        {answers.length ? <ol>{answers.map(([stepId, text]) => {
          const index = Number(stepId.replace('step-', '')) - 1;
          return <li key={stepId}><strong>{steps[index] ?? stepId}</strong> — {text}</li>;
        })}</ol> : <p className="hint">루틴 응답 없음</p>}
        {selectedData && <p><strong>마지막으로 선택한 자료:</strong> {selectedData.caption || selectedData.label || selectedData.id} ({selectedData.id})</p>}
        {dataNotes.map(([id, text]) => {
          const step = dataStep(id);
          const explorerRecord = isPlainObject(value.explorerSelections) ? value.explorerSelections[id] : undefined;
          const explorerSources = isPlainObject(explorerRecord) && Array.isArray(explorerRecord.sources) ? explorerRecord.sources : [];
          return <div key={id}>
            <p><strong>자료 관찰 · {value.dataLabels?.[id] || step?.caption || step?.label || '알 수 없는 자료'} ({id}):</strong> {text}</p>
            {isPlainObject(explorerRecord) ? <details>
              <summary>선택한 시점과 자료 원본 버전</summary>
              <p>학생 선택 시점: {JSON.stringify(explorerRecord.selection)}</p>
              {explorerSources.length ? <ul>{explorerSources.map((source, index) => <li key={`${source?.sourceId ?? 'source'}-${index}`}>
                <p>출처 ID: {String(source?.sourceId ?? '기록 없음')} · 데이터 파일: {String(source?.data ?? '기록 없음')}</p>
                <p>자료 시점·기간: {String(source?.period ?? '기록 없음')} · 단위: {String(source?.unit ?? '기록 없음')} · 원자료 확인일: {String(source?.retrievedAt ?? '기록 없음')}</p>
              </li>)}</ul> : <p className="hint">저장된 자료 출처 상세가 없습니다.</p>}
            </details> : Object.hasOwn(value.explorerSelections ?? {}, id) ? <details>
              <summary>읽기 전용 · 형식이 올바르지 않은 자료 선택 기록</summary>
              <pre>{typeof explorerRecord === 'string' ? explorerRecord : JSON.stringify(explorerRecord, null, 2)}</pre>
            </details> : null}
          </div>;
        })}
        {quickQuestions.length > 0 && <section aria-label={`${lesson.title} · 짧은 QFT`}>
          <h5>짧은 QFT · 독립 질문</h5>
          <ol>{quickQuestions.map((question) => <li key={question.id}>
            <strong>처음 질문:</strong> {question.initialText || question.text}
            {question.classification && ` · ${question.classification} 질문`}
            {question.convertedText?.trim() && <> · <strong>바꾼 {question.convertedType || '질문'} 질문:</strong> {question.convertedText}</>}
            {selectedQuickQuestion?.id === question.id && <p><strong>이번 소절에서 선택:</strong> {questionText(question)}</p>}
            {Array.isArray(question.conversionHistory) && question.conversionHistory.length > 0 && <details>
              <summary>이전 변환 기록 ({question.conversionHistory.length})</summary>
              <ol>{question.conversionHistory.map((conversion, index) => <li key={`${question.id}-history-${index}`}>
                {conversion.classification} → {conversion.convertedType}: {conversion.convertedText}
                {conversion.selectedVersion === 'converted' && ' · 당시 선택한 표현'}
                {conversion.selectedForLesson === true && ' · 당시 이번 소절에서 선택'}
              </li>)}</ol>
            </details>}
          </li>)}</ol>
        </section>}
        {externalAnswers.length > 0 && <div className="teacher-external-source-notes">
          <h5>외부 원문별 기록</h5>
          <ul>{externalAnswers.map((answer) => <li key={answer.sourceRef.externalSourceId}>
            <p><strong>외부 출처:</strong> <a href={answer.sourceRef.externalSourceUrl} target="_blank" rel="noreferrer">{answer.sourceRef.externalSourceLabel} ↗</a></p>
            <p><strong>URL:</strong> {answer.sourceRef.externalSourceUrl}</p>
            <p><strong>외부 원문 관찰:</strong> {answer.text}</p>
          </li>)}</ul>
        </div>}
        {photoAnswers.length > 0 && <section aria-label="사진 주석 기록">
          <h5>사진 주석 · 사진 출처와 관찰/해석 분리</h5>
          <ul>{photoAnswers.map((answer) => <li key={answer.id}>
            <p><strong>{answer.sourceRef.photoTitle}</strong> · {answer.sourceRef.license} · 저장된 확대 {answer.sourceRef.zoom}×</p>
            <p><a href={answer.sourceRef.sourceUrl} target="_blank" rel="noreferrer">Wikimedia Commons 사진 기록 ↗</a></p>
            <p>{answer.text}</p>
          </li>)}</ul>
          <p className="hint">주석은 사진에만 연결됩니다. 그래프·지도 내부 자료 ID에 자동 귀속하지 않습니다.</p>
        </section>}
        {(photoState?.quarantine.length ?? 0) > 0 && <section aria-label="격리된 사진 기록">
          <h5>격리된 사진 기록 · 원본 보존</h5>
          <p className="hint">형식이 맞지 않거나 다른 photoId에 연결된 값입니다. 현재 사진·QFT 근거와 분리해 읽기 전용으로 보존했습니다.</p>
          <ol>{photoState.quarantine.map((entry, index) => <li key={`photo-quarantine-${index}`}>
            <strong>{entry?.reason ?? '확인할 수 없는 이전 형식'}{Number.isInteger(entry?.index) ? ` · 주석 ${entry.index + 1}` : ''}</strong>
            <pre>{JSON.stringify(entry?.raw, null, 2) ?? String(entry?.raw)}</pre>
          </li>)}</ol>
        </section>}
        {cardEntries.length > 0 && <section className="teacher-card-story" aria-label="학생 작성 카드 결과물">
          <h5>학생 작성 카드 · 자동 자료 연결 없음</h5>
          <p className="hint">각 카드의 근거 메모와 출처 표기는 학생이 입력한 텍스트입니다. 자료 연결은 QFT 근거 선택에서 별도로 기록됩니다.</p>
          <ol>{cardEntries.map(({ card, index }) => <li key={typeof card.id === 'string' && card.id ? card.id : `card-${index}`}>
            <strong>{studentText(card.title) || `카드 ${index + 1}`}</strong>
            {studentText(card.body) && <p>{studentText(card.body)}</p>}
            {studentText(card.evidence) && <p><strong>학생 작성 근거 메모:</strong> {studentText(card.evidence)}</p>}
            {studentText(card.source) && <p><strong>학생이 적은 출처 표기:</strong> {studentText(card.source)}</p>}
          </li>)}</ol>
        </section>}
        {sectionBoard && <section className="teacher-section-board" aria-label="학생 작성 구조 보드">
          <h5>{sectionBoard.title} · 전체 읽기</h5>
          <p className="hint">학생이 입력한 구조 보드입니다. 실제 자료 또는 주민·국가의 입장으로 자동 검증·연결되지 않습니다.</p>
          <ol>{sectionBoard.details.map((detail, index) => <li key={`${index}:${detail}`}>{detail}</li>)}</ol>
        </section>}
        {hasSectionBoard && sectionBoardValidation?.status === 'invalid' && <section aria-label="읽을 수 없는 구조 보드 원본">
          <h5>읽을 수 없는 구조 보드 원본 · 자동 변경하지 않음</h5>
          <pre>{JSON.stringify(value.sectionBoard) ?? String(value.sectionBoard)}</pre>
        </section>}
        {relationshipNetwork && <section aria-label="학생 작성 관계망 기록">
          <h5>학생 작성 관계망 · 자료 자동 귀속 없음</h5>
          {relationshipNetwork.nodes.some((node) => node.reality === 'fictional') || relationshipNetwork.links.some((link) => link.reality === 'fictional')
            ? <p className="hint">가상 노드 또는 연결이 포함되어 있습니다. 전체 관계망은 실제 자료나 경로로 확인되지 않았습니다.</p>
            : <p className="hint">실제라고 표시한 값도 학생 입력이며 이 화면에서 사실로 검증하지 않습니다.</p>}
          <h6>노드</h6>
          {relationshipNetwork.nodes.length ? <ul>{relationshipNetwork.nodes.map((node) => <li key={node.id}>
            <strong>{node.name || '이름 없음 · 편집 중'}</strong> · 유형 {node.type || '미기록'} · 장소 {node.location || '미기록'} · {node.reality === 'fictional' ? '가상·가정' : node.reality === 'actual' ? '실제라고 학생이 표시' : '실제·가상 미분류'}
          </li>)}</ul> : <p className="hint">노드 없음</p>}
          <h6>방향 있는 연결</h6>
          {relationshipNetwork.links.length ? <ul>{relationshipNetwork.links.map((link) => {
            const from = relationshipNetwork.nodes.find((node) => node.id === link.from)?.name || '이름 없는 시작 노드';
            const to = relationshipNetwork.nodes.find((node) => node.id === link.to)?.name || '이름 없는 도착 노드';
            const basis = { measured: '실측이라고 학생이 분류', 'source-confirmed': '출처 확인이라고 학생이 분류', hypothesis: '가설·출처 미확인', unassigned: '근거 유형 미분류' }[link.basis];
            return <li key={link.id}>
              <strong>{from} → {to} · {link.relation || '관계 이름 없음 · 편집 중'}</strong> · {link.reality === 'fictional' ? '가상·가정' : link.reality === 'actual' ? '실제라고 학생이 표시' : '실제·가상 미분류'}
              <p><strong>근거:</strong> {link.evidence || '미작성'} · {basis}{link.basis === 'measured' && !link.source ? ' · 출처 없음, 확인 필요' : ''}</p>
              <p><strong>출처:</strong> {link.source || '미기록'}</p>
            </li>;
          })}</ul> : <p className="hint">연결 없음</p>}
          {lesson.id === 'lesson-03-03-1' && <>
            <h6>가상 기능 배치</h6>
            <p>{relationshipNetwork.nodes.filter((node) => node.location).map((node) => `${node.name || '기능 이름 미기록'} — 가상 지역 ${node.location}`).join(' · ') || '배치된 위치 없음'}</p>
            <p><strong>가상 입지 조건과 이유:</strong> {relationshipNetwork.siteRationale || '미작성'}</p>
            <p className="hint">이 격자는 가상 모식도이며 실제 기업 위치나 공급망이 아닙니다.</p>
          </>}
          {relationshipNetwork.quarantine.length > 0 && <section aria-label="격리된 관계망 원본">
            <h6>격리된 관계망 원본 · 편집 데이터와 분리 보존</h6>
            <p className="hint">형식 오류가 있거나 연결 대상이 없는 값을 자동 삭제하지 않고 원본으로 보존했습니다.</p>
            <ol>{relationshipNetwork.quarantine.map((entry, index) => <li key={`relationship-quarantine-${index}`}>
              <strong>{entry.kind} · {entry.reason}</strong><pre>{JSON.stringify(entry.raw, null, 2) ?? String(entry.raw)}</pre>
            </li>)}</ol>
          </section>}
        </section>}
        {typeof value.dataNote === 'string' && value.dataNote.trim() && <p><strong>이전 자료 관찰 · 당시 자료 연결 없음:</strong> {value.dataNote}</p>}
        {typeof value.result === 'string' && value.result.trim() && <p><strong>학생 결과물 · 참고 자료 미지정:</strong> {value.result}</p>}
        {lesson.id === 'lesson-01-03-3' && value.shelterRadiusActivity && isVerifiedShelterRadiusAnalysis(value.shelterRadiusActivity) && <section aria-label="대피 장소 현재 반경 분석">
          <h5>현재 자료와 대조한 대피 장소·정류장 반경 분석</h5>
          <p><strong>기준 장소:</strong> {value.shelterRadiusActivity.selectedShelter.name} · <strong>반경:</strong> 약 {value.shelterRadiusActivity.radiusMeters ?? 500}m · <strong>반경 안 분석 정류장:</strong> {(value.shelterRadiusActivity.nearbyStops ?? []).length}곳 · <strong>지도·목록 표시:</strong> {value.shelterRadiusActivity.layers?.stops === false ? '끔' : '켬'}</p>
          <ul>{(value.shelterRadiusActivity.nearbyStops ?? []).map((stop) => <li key={stop.id}>{stop.name} · {stop.dong} · 좌표 근사 약 {stop.distanceMeters}m</li>)}</ul>
          {value.shelterRadiusActivity.note?.trim() && <p><strong>추가 조사 후보 기록:</strong> {value.shelterRadiusActivity.note}</p>}
          <p><strong>거리 전제:</strong> {value.shelterRadiusActivity.distanceAssumption ?? '좌표 기준·검증 상태 미기록'}</p>
          <p className="hint">WGS84 가정의 근사 직선거리이며 좌표 기준 검증 전 정확도를 확정하지 않습니다. 보행 접근성이나 대피 장소 수용력 판단이 아닙니다.</p>
        </section>}
        {lesson.id === 'lesson-01-03-3' && value.shelterRadiusActivity && !isVerifiedShelterRadiusAnalysis(value.shelterRadiusActivity) && (value.shelterRadiusActivity.selectedShelter || (value.shelterRadiusActivity.nearbyStops ?? []).length > 0) && <section aria-label="미검증 이전 반경 분석 기록">
          <h5>미검증 이전 반경 기록 · 현재 자료와 대조되지 않음</h5>
          <p><strong>저장 당시 장소:</strong> {value.shelterRadiusActivity.selectedShelter?.name ?? value.shelterRadiusActivity.selectedShelterId ?? '장소 미확인'} · 저장 반경 {value.shelterRadiusActivity.radiusMeters ?? 500}m</p>
          {(value.shelterRadiusActivity.nearbyStops ?? []).length > 0 && <ul>{value.shelterRadiusActivity.nearbyStops.map((stop, index) => <li key={`${stop.id ?? stop.name}:${index}`}>{stop.name ?? '정류장 이름 없음'} · 저장 당시 근사 {stop.distanceMeters ?? '거리 미기록'}m</li>)}</ul>}
          <p className="hint">현재 자료에서 장소 선택을 다시 확인하기 전까지 이 기록은 현 분석 건수나 QFT 자료로 보지 않습니다.</p>
        </section>}
        {lesson.id === 'lesson-01-03-3' && (value.shelterRadiusActivity?.unverifiedPreviousAnalysis ?? []).length > 0 && <section aria-label="보존된 이전 반경 분석 기록">
          <h5>보존된 미검증 이전 반경 기록</h5>
          <ul>{value.shelterRadiusActivity.unverifiedPreviousAnalysis.map((entry, index) => <li key={`${entry.selectedShelterId}:${index}`}>{entry.selectedShelter?.name ?? entry.selectedShelterId ?? '장소 미확인'} · 저장 반경 {entry.radiusMeters ?? 500}m · 현재 자료와 미대조</li>)}</ul>
        </section>}
        {lesson.id === 'lesson-01-03-1' && value.actualGisActivity && <section aria-label="실제 공개자료 GIS 활동 기록">
          <h5>실제 공개자료 GIS 활동 기록</h5>
          {lessonAnswerSources({ lessonFlowState: { [lesson.id]: { [routineId]: value } } }, lesson, book)
            .filter((source) => source.sourceRef.responseType === 'actual-gis-activity')
            .map((source) => <p key={source.id}>{source.text}</p>)}
          <p><strong>도시 레이어:</strong> {value.actualGisActivity.layers?.cities === false ? '끔' : '켬'} · <strong>공항 레이어:</strong> {value.actualGisActivity.layers?.airports === false ? '끔' : '켬'}</p>
          {value.actualGisActivity.cityAttributes && <p><strong>{isVerifiedActualSelection(value.actualGisActivity, 'city') ? '확인된 도시 속성' : '이전 도시 기록 · 현재 자료와 미대조'}:</strong> {value.actualGisActivity.cityAttributes.name} · {value.actualGisActivity.cityAttributes.country ?? '국가 자료 없음'} · POP_MAX {Number.isFinite(value.actualGisActivity.cityAttributes.popMax) ? `${value.actualGisActivity.cityAttributes.popMax.toLocaleString('ko-KR')}명` : '자료 없음'}</p>}
          {value.actualGisActivity.airportAttributes && <p><strong>{isVerifiedActualSelection(value.actualGisActivity, 'airport') ? '확인된 공항 속성' : '이전 공항 기록 · 현재 자료와 미대조'}:</strong> {value.actualGisActivity.airportAttributes.name} · {value.actualGisActivity.airportAttributes.iata ?? 'IATA 자료 없음'} · {value.actualGisActivity.airportAttributes.category ?? '분류 자료 없음'}</p>}
          {Array.isArray(value.actualGisActivity.unverifiedSelectionHistory) && value.actualGisActivity.unverifiedSelectionHistory.length > 0 && <ul aria-label="보존된 미검증 이전 GIS 선택">{value.actualGisActivity.unverifiedSelectionHistory.map((entry, index) => <li key={`${entry.kind}:${entry.id}:${index}`}>{entry.kind === 'city' ? '도시' : '공항'} 이전 선택 ID {entry.id} · 현재 자료와 미대조</li>)}</ul>}
          {value.actualGisActivity.note?.trim() && <p><strong>관계와 한계 기록:</strong> {value.actualGisActivity.note}</p>}
          <p className="hint">Natural Earth 공개자료 기반 활동입니다. POP_MAX의 기준 시점은 미표기이며 공항 운항량 자료는 없습니다.</p>
        </section>}
        {spatial && (lesson.id === 'lesson-01-03-2' || lesson.id === 'lesson-04-01-3') && <section aria-label="가상 지도 활동 기록">
          <h5>가상 지도 활동 기록 · 가상 자료</h5>
          {lesson.id === 'lesson-01-03-2' ? <>
            <p><strong>편의 장소 표시:</strong> {Object.entries(spatial.marks ?? {}).filter(([, kind]) => kind === 'convenience').map(([cell]) => cell).join(', ') || '없음'}</p>
            <p><strong>주의 장소 표시:</strong> {Object.entries(spatial.marks ?? {}).filter(([, kind]) => kind === 'risk').map(([cell]) => cell).join(', ') || '없음'}</p>
          </> : <>
            <p><strong>위치별 설비 연결:</strong> {Object.entries(spatial.placements ?? {}).filter(([, siteId]) => siteId).map(([cell, siteId]) => `${cell} — ${{ 'solar-roof': '태양광 설비', 'wind-hill': '풍력 설비' }[siteId] ?? '종류 미확인 설비'}`).join(' · ') || '없음'}</p>
            {(Array.isArray(spatial.cells) && spatial.cells.length > 0 || Array.isArray(spatial.sites) && spatial.sites.length > 0) && <p><strong>이전 형식 기록 · 위치와 설비 연결 정보 없음:</strong> 위치 {spatial.cells?.join(', ') || '없음'} · 설비 {spatial.sites?.map((id) => ({ 'solar-roof': '태양광', 'wind-hill': '풍력' })[id] ?? id).join(', ') || '없음'}. 자동 연결하지 않았습니다.</p>}
            <p><strong>켜 둔 가상 레이어:</strong> {(spatial.layers ?? ['sun', 'wind', 'protected']).map((id) => ({ sun: '일사', wind: '바람', protected: '보호 구역' })[id] ?? id).join(', ') || '없음'}</p>
          </>}
          {typeof spatial.reason === 'string' && spatial.reason.trim() && <p><strong>{lesson.id === 'lesson-01-03-2' ? '이용자 영향 기록' : '선택 근거와 추가 조사'}:</strong> {spatial.reason}</p>}
          <p className="hint">창작된 가상 지도 기록이며 실제 지역의 관측값이나 입지 적합성 판정이 아닙니다.</p>
        </section>}
        {typeof value.aiReview === 'string' && value.aiReview.trim() && <p><strong>AI 답변 점검:</strong> {value.aiReview}</p>}
      </section>;
    })}
  </section>;
}

function evidenceSourceLabel(item, unit, book) {
  const source = item.sourceRef;
  if (!source) return '';
  const lesson = unit?.lessons.find((entry) => entry.id === source.lessonId);
  const dataName = (id) => {
    const step = lesson?.steps.find((entry) => entry.id === id && entry.type !== 'text');
    return step ? `${step.caption || step.label || id} (${id})` : id;
  };
  const qftLinkedMaterial = item.stepId ? ` · QFT에서 근거로 연결한 자료: ${dataName(item.stepId)}` : '';
  if (source.responseType === 'section-board') return `학생 작성 구조 보드 · ${source.contentMode === 'fictional' ? '가상 맥락' : '학생 기록'} · 원자료 미지정${qftLinkedMaterial}`;
  if (source.responseType === 'relationship-network') return `학생 작성 관계망 · ${source.contentMode === 'fictional' ? '가상 요소 포함 · 실제 자료로 확인되지 않음' : '학생 입력 · 실제 여부 자동 검증 안 됨'} · 자료 자동 귀속 없음${qftLinkedMaterial}`;
  if (source.kind !== 'lesson-flow') return '';
  if (source.responseType === 'routine') {
    const routine = book.routines?.items?.[source.routineId];
    const index = Number(String(source.fieldId ?? '').replace('step-', '')) - 1;
    const prompt = lesson?.lessonFlow?.routine?.id === source.routineId ? lesson.lessonFlow.routine.steps[index] : '';
    return `소절 루틴 응답 · ${routine?.nameKo ?? routine?.name ?? source.routineId}${prompt ? ` · ${prompt}` : ''}`;
  }
  if (source.responseType === 'data-note') {
    const step = lesson?.steps.find((entry) => entry.id === source.dataStepId && entry.type !== 'text');
    const label = source.dataStepId ? `자료 관찰 · ${source.dataLabel || step?.caption || step?.label || source.dataStepId} (${source.dataStepId})` : '이전 자료 관찰 · 당시 자료 연결 없음';
    return `${label}${source.dataStepId ? '' : qftLinkedMaterial}`;
  }
  if (source.responseType === 'result') {
    const names = source.dataAssignment === 'selected' && Array.isArray(source.dataStepIds)
      ? source.dataStepIds.map((id) => `${source.dataLabels?.[id] || dataName(id)}${source.dataLabels?.[id] ? ` (${id})` : ''}`)
      : [];
    const label = `학생 결과물${names.length ? ` · 명시 선택한 참고 자료: ${names.join(', ')}` : ' · 참고 자료 미지정'}`;
    return `${label}${qftLinkedMaterial}`;
  }
  if (source.responseType === 'card-story') {
    if (source.qftMaterialStepId && source.qftMaterialStepId !== item.stepId) return '학생 작성 카드 · QFT 자료 연결 기록이 일치하지 않음 · 다시 확인 필요';
    return `학생 작성 카드 · 학생 입력 출처 표기 · 자료 자동 귀속 없음${qftLinkedMaterial}`;
  }
  if (source.responseType === 'spatial-activity') return `가상 지도 활동 · 학생의 위치 선택과 기록${qftLinkedMaterial}`;
  if (source.responseType === 'shelter-radius-activity') return `대피 장소·정류장 근사 직선거리 활동 · 좌표 검증 전 정확도 미확정${qftLinkedMaterial}`;
  if (source.responseType === 'actual-gis-activity') {
    const names = (source.dataStepIds ?? []).map((id) => dataName(id)).join(', ');
    return `실제 공개자료 GIS 활동${names ? ` · 선택 자료: ${names}` : ' · QFT에서 별도 자료 연결'}${qftLinkedMaterial}`;
  }
  if (source.responseType === 'eu-accession-map') return `EU 현재 회원국 가입 연도 필터 · ${Number.isInteger(source.year) ? `${source.year}년` : '저장 연도 미검증'}${source.memberCountVerified ? ` · 검증된 ${source.memberCount}/27개국` : ' · 회원 수 기록 미검증'} · 당시 전체 회원국 지도 아님 · 자료 수집 2026-11-27${qftLinkedMaterial}`;
  if (source.responseType === 'tectonic-overlay-map') return `공개자료 3개 레이어 공통 좌표 중첩 · 지진 2000–2025 · 화산 기준 2026-11-15${qftLinkedMaterial}`;
  if (source.responseType === 'external-source-note') return `외부 원문 관찰 · ${source.externalSourceLabel} · ${source.externalSourceUrl}`;
  if (source.responseType === 'photo-annotation') return `사진 주석 · ${source.photoTitle} · ${source.license} · 사진은 지도/그래프 자료와 별도${qftLinkedMaterial}`;
  return '소절 학습 응답';
}

const SLOT_LABELS = { opener: '생각 열기', inquiry: '탐구하기', closing: '정리' };
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Routine answers by lesson and slot; labels come from the routine library, the internal `sent` mark is hidden. */
function RoutineAnswers({ student, unit, book }) {
  const byLesson = isPlainObject(student.routineResponses) ? student.routineResponses : {};
  const lessons = (unit?.lessons ?? []).filter((lesson) => isPlainObject(byLesson[lesson.id]));
  if (!lessons.length) return <p className="hint">응답 없음</p>;
  return (
    <ul>
      {lessons.map((lesson) => (
        <li key={lesson.id}>
          <strong>{lesson.title}</strong>
          {['opener', 'inquiry', 'closing'].filter((slot) => isPlainObject(byLesson[lesson.id]?.[slot])).map((slot) => {
            const routine = routineForSlot(book, lesson, slot);
            const answers = byLesson[lesson.id][slot];
            const lines = Object.entries(answers).filter(([key, value]) => key !== 'sent' && typeof value === 'string' && value.trim())
              .map(([key, value]) => `${routine?.steps.find((step) => step.id === key)?.label ?? key}: ${value}`);
            return lines.length ? <p key={slot}>{SLOT_LABELS[slot]}{routine ? ` · ${routine.name}` : ''} — {lines.join(' / ')}</p> : null;
          })}
        </li>
      ))}
    </ul>
  );
}

function FeedbackComposer({ student, unitId }) {
  const [comments, setComments] = useState({});
  const [done, setDone] = useState(false);
  const questions = (student.questions ?? []).filter((question) => typeof question.id === 'string' && question.id && question.text?.trim());
  const hasComment = Object.values(comments).some((text) => typeof text === 'string' && text.trim());
  function download() {
    const file = buildFeedbackFile(student, unitId, Object.entries(comments).map(([questionId, text]) => ({ questionId, text })), new Date());
    if (!file) return;
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = feedbackFileName(student, unitId);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDone(true);
  }
  if (!student.recordId) return (
    <section aria-label="교사 피드백 작성">
      <h3>교사 피드백</h3>
      <p className="hint">이전 형식 결과에는 안정적인 학생 기록 표시가 없습니다. 학생에게 초안을 작성한 같은 기기·브라우저에서 결과 파일을 다시 내보내 달라고 안내해 주세요.</p>
    </section>
  );
  return (
    <section aria-label="교사 피드백 작성">
      <h3>교사 피드백</h3>
      <p className="hint">질문별 코멘트를 적어 별도 피드백 JSON으로 내보냅니다. 파일은 자동 전송되거나 저장되지 않습니다.</p>
      {questions.length ? questions.map((question) => (
        <div key={question.id}>
          <label htmlFor={`teacher-feedback-${student.recordId}-${question.id}`}>교사 코멘트: {questionText(question)}</label>
          <textarea id={`teacher-feedback-${student.recordId}-${question.id}`} rows="3" value={comments[question.id] ?? ''} onChange={(event) => setComments((current) => ({ ...current, [question.id]: event.target.value }))} />
        </div>
      )) : <p className="hint">코멘트를 작성할 질문이 없습니다.</p>}
      <p className="row-actions no-print">
        <button type="button" className="button secondary" disabled={!hasComment} onClick={download}>피드백 파일 내보내기</button>
      </p>
      {done && <p className="hint">학생에게 피드백 JSON 파일을 직접 전달해 주세요.</p>}
    </section>
  );
}

function FeedbackReadback({ student }) {
  const feedbacks = (Array.isArray(student.teacherFeedbacks) ? student.teacherFeedbacks : []).filter((feedback) => typeof feedback?.feedbackId === 'string'
    && Array.isArray(feedback.comments)
    && feedback.comments.every((comment) => typeof comment?.questionId === 'string' && typeof comment?.text === 'string'));
  const questionRevisions = (student.questions ?? []).flatMap((question) => (Array.isArray(question.revisions) ? question.revisions : [])
    .filter((revision) => typeof revision?.id === 'string' && typeof revision.before === 'string' && typeof revision.after === 'string')
    .map((revision) => ({ question, revision })));
  const explanationRevisions = (Array.isArray(student.explanationRevisions) ? student.explanationRevisions : []).filter((revision) => typeof revision?.id === 'string' && isPlainObject(revision.before) && isPlainObject(revision.after));
  const questionRevisionById = new Map(questionRevisions.map(({ question, revision }) => [revision.id, { question, revision }]));
  const explanationRevisionById = new Map(explanationRevisions.map((revision) => [revision.id, revision]));
  const commentsFor = (feedbackIds, questionId) => (Array.isArray(feedbackIds) ? feedbackIds : []).flatMap((feedbackId) => {
    const feedback = feedbacks.find((item) => item.feedbackId === feedbackId);
    const comment = feedback?.comments.find((item) => item.questionId === questionId);
    return comment ? [comment.text] : [];
  });
  const responseQuestionChange = (id) => {
    const change = questionRevisionById.get(id);
    return change ? `질문 수정: ${change.revision.before} → ${change.revision.after}` : '';
  };
  const responseExplanationChange = (id) => {
    const change = explanationRevisionById.get(id);
    if (!change) return '';
    return `설명 수정: ${change.before?.claim || '—'} → ${change.after?.claim || '—'}`;
  };
  const responses = (Array.isArray(student.feedbackResponses) ? student.feedbackResponses : []).filter((response) => typeof response?.feedbackId === 'string' && typeof response.reason === 'string');
  if (!feedbacks.length && !questionRevisions.length && !explanationRevisions.length && !responses.length) return null;
  return (
    <section className="feedback-readback" aria-label="저장한 피드백과 수정 기록">
      {feedbacks.length > 0 && <>
        <h3>받은 교사 코멘트</h3>
        <ul>{feedbacks.flatMap((feedback) => feedback.comments.map((comment) => {
          const sourceQuestion = feedback.sourceSnapshot?.questions?.find((question) => question?.id === comment.questionId);
          const questionLabel = typeof sourceQuestion?.text === 'string' ? sourceQuestion.text : comment.questionId;
          return <li key={`${feedback.feedbackId}:${comment.questionId}`}><strong>{questionLabel}</strong><p>{comment.text}</p></li>;
        }))}</ul>
      </>}
      {questionRevisions.length > 0 && <>
        <h3>질문 수정 기록</h3>
        <ol>{questionRevisions.map(({ question, revision }) => (
          <li key={revision.id}>
            <p>{revision.before} → {revision.after}</p>
            <p>수정한 까닭: {revision.reason || '—'}</p>
            {commentsFor(revision.feedbackIds, question.id).map((comment, index) => <p key={index}>연결한 교사 코멘트: {comment}</p>)}
          </li>
        ))}</ol>
      </>}
      {explanationRevisions.length > 0 && <>
        <h3>설명 수정 기록</h3>
        <ol>{explanationRevisions.map((revision) => (
          <li key={revision.id}>
            <p>주장: {revision.before?.claim || '—'} → {revision.after?.claim || '—'}</p>
            <p>설명: {revision.before?.reasoning || '—'} → {revision.after?.reasoning || '—'}</p>
            <p>수정한 까닭: {revision.reason || '—'}</p>
            {commentsFor(revision.feedbackIds, revision.after?.questionId).map((comment, index) => <p key={index}>연결한 교사 코멘트: {comment}</p>)}
          </li>
        ))}</ol>
      </>}
      {responses.length > 0 && <>
        <h3>피드백 응답</h3>
        <ul>{responses.map((response) => {
          const feedback = feedbacks.find((item) => item.feedbackId === response.feedbackId);
          const questionChanges = (Array.isArray(response.questionRevisionIds) ? response.questionRevisionIds : []).map(responseQuestionChange).filter(Boolean);
          const explanationChanges = (Array.isArray(response.explanationRevisionIds) ? response.explanationRevisionIds : []).map(responseExplanationChange).filter(Boolean);
          return <li key={response.id ?? response.feedbackId}>
            <strong>{response.status === 'applied' ? '반영' : response.status === 'deferred' ? '나중에 살펴보기' : '응답 기록'}</strong> — {response.reason}
            {feedback?.comments?.map((comment) => {
              const snapshotQuestion = feedback.sourceSnapshot?.questions?.find((question) => question?.id === comment.questionId);
              const questionLabel = typeof snapshotQuestion?.text === 'string' ? snapshotQuestion.text : '질문';
              return <p key={comment.questionId}>대상 질문: {questionLabel} · {comment.text}</p>;
            })}
            {[...questionChanges, ...explanationChanges].map((change, index) => <p key={index}>{change}</p>)}
          </li>;
        })}</ul>
      </>}
    </section>
  );
}

function RefineAnswers({ student, unit }) {
  const responses = isPlainObject(student.refineResponses) ? student.refineResponses : {};
  const entries = Object.entries(responses).filter(([, state]) => isPlainObject(state));
  if (!entries.length) return null;

  return <section className="refine-teacher" aria-labelledby={`refine-teacher-${student.recordId || student.displayName}`}>
    <h3 id={`refine-teacher-${student.recordId || student.displayName}`}>질문 구체화</h3>
    {entries.map(([lessonId, state]) => {
      const lesson = unit?.lessons.find((item) => item.id === lessonId);
      const mapStep = lesson?.steps.find((step) => step.id === lesson?.refine?.mapStep);
      const unitLabel = mapStep?.config?.unit ?? '%';
      const blanks = isPlainObject(state.blanks) ? state.blanks : {};
      const final = isPlainObject(state.final) ? state.final : {};
      const changes = [...(Array.isArray(final.changes) ? final.changes.filter((item) => typeof item === 'string') : []), ...(typeof final.other === 'string' && final.other.trim() ? [final.other] : [])];
      const candidates = Array.isArray(state.candidates) ? state.candidates.filter(isPlainObject) : [];
      const rounds = Array.isArray(state.rounds) ? state.rounds.length : 0;
      return <section key={lessonId} aria-label={lesson?.title ?? lessonId}>
        <h4>{lesson?.title ?? lessonId}</h4>
        <p><strong>처음 질문:</strong> {typeof state.startText === 'string' && state.startText.trim() ? state.startText : '—'}</p>
        <h5>고른 나라와 값</h5>
        {(Array.isArray(state.countries) ? state.countries : []).length ? <ul>{state.countries.filter(isPlainObject).map((country, index) => (
          <li key={`${country.iso ?? index}:${index}`}>{country.name || country.iso || '나라'} {formatValue(country.value, unitLabel)}</li>
        ))}</ul> : <p className="hint">고른 나라 없음</p>}
        <h5>빈칸</h5>
        {Object.keys(blanks).length ? <ul>{Object.entries(blanks).map(([id, value]) => {
          const label = lesson?.refine?.prompt?.blanks?.find((blank) => blank.id === id)?.label ?? id;
          return <li key={id}>{label}: {typeof value === 'string' ? value : '—'}</li>;
        })}</ul> : <p className="hint">빈칸 응답 없음</p>}
        <p><strong>AI 사용 여부:</strong> {state.aiMode === 'ai' ? '사용' : state.aiMode === 'none' ? '사용 안 함' : '기록 없음'} · 복사 {Array.isArray(state.copies) ? state.copies.length : 0}회 · 열기 {Array.isArray(state.aiOpenings) ? state.aiOpenings.length : 0}회</p>
        {typeof state.aiAnswer === 'string' && state.aiAnswer && <details><summary>AI 답</summary><p className="refine-teacher-answer">{state.aiAnswer}</p></details>}
        <h5>후보 점검</h5>
        {candidates.length ? <ol>{candidates.map((candidate, index) => <li key={candidate.id ?? index}>
          <p>{typeof candidate.text === 'string' ? candidate.text : '—'}</p>
          <p>이 절의 자료로 답할 수 있나요: {ANSWERABLE.find((item) => item.value === candidate.answerable)?.label ?? '기록 없음'}</p>
          {Array.isArray(candidate.stepIds) && candidate.stepIds.length > 0 && <p>근거가 될 자료: {candidate.stepIds.map((id) => lesson?.steps.find((step) => step.id === id)?.label ?? lesson?.steps.find((step) => step.id === id)?.caption ?? id).join(', ')}</p>}
          {state.aiMode === 'ai' && <p>AI가 말한 나라·수치와 지도 비교: {MAP_MATCH.find((item) => item.value === candidate.mapMatch)?.label ?? '기록 없음'}</p>}
          {typeof candidate.reason === 'string' && candidate.reason && <p>그렇게 판단한 근거: {candidate.reason}</p>}
        </li>)}</ol> : <p className="hint">후보 없음</p>}
        <h5>최종 질문과 구체화된 점</h5>
        <p>{typeof final.text === 'string' && final.text.trim() ? final.text : '—'}</p>
        {changes.length ? <ul>{changes.map((change, index) => <li key={`${change}:${index}`}>{change}</li>)}</ul> : <p className="hint">구체화된 점 없음</p>}
        <p>회차 수: {rounds + 1}</p>
      </section>;
    })}
  </section>;
}

function StudentDetail({ student, unit }) {
  const { book } = useBook();
  const questions = (student.questions ?? []).filter((q) => q.text?.trim());
  const selectedLessonQftIds = new Set(Object.values(student.lessonFlowResponses ?? {}).flatMap((routines) =>
    Object.values(isPlainObject(routines) ? routines : {}).map((value) => value?.qft?.selectedQuestionId).filter((id) => typeof id === 'string' && id)));
  const evidence = student.evidence ?? [];
  const lessonTitle = (id) => unit?.lessons.find((lesson) => lesson.id === id)?.title ?? '';
  const explained = questions.find((q) => q.id === student.explanation?.questionId);
  return (
    <details className="student-detail">
      <summary>{student.displayName}</summary>
      <h3>만든 질문</h3>
      <ol>{questions.map((q) => <li key={q.id}>{q.lessonQft && <span className="badge">소절 QFT 독립 질문</span>} {q.text}{q.classification && ` (${q.classification})`}{q.convertedText && ` → ${q.convertedText}`}{selectedLessonQftIds.has(q.id) && ' · 이번 소절 질문으로 선택'}{q.selected && ' · 중단원 우선 질문 선택'}</li>)}</ol>
      <h3>모은 근거</h3>
      {evidence.length ? <ul>{evidence.map((item) => <li key={item.id}>{item.note}{lessonTitle(item.lessonId) && ` — ${lessonTitle(item.lessonId)}`}{(item.sourceRef?.kind === 'lesson-flow' || item.sourceRef?.responseType === 'relationship-network') && <span className="evidence-source"> · {item.sourceRef.responseType === 'external-source-note' ? <><a href={item.sourceRef.externalSourceUrl} target="_blank" rel="noreferrer">{item.sourceRef.externalSourceLabel} ↗</a> · {item.sourceRef.externalSourceUrl}</> : evidenceSourceLabel(item, unit, book)}</span>}</li>)}</ul> : <p className="hint">근거 없음</p>}
      <h3>설명</h3>
      <p>{explained ? `질문: ${questionText(explained)}` : ''}</p>
      <p>주장: {student.explanation?.claim || '—'}</p>
      <p>설명: {student.explanation?.reasoning || '—'}</p>
      <FeedbackReadback student={student} />
      <RefineAnswers student={student} unit={unit} />
      <h3>다듬은 질문</h3><p>{student.revisedQuestion || '—'}</p>
      <h3>새 사례 적용</h3><p>{student.transferResponse || '—'}</p>
      <h3>돌아보기</h3><p>{student.reflection || '—'}</p>
      <h3>생각 루틴</h3>
      <RoutineAnswers student={student} unit={unit} book={book} />
      <LessonFlowAnswers student={student} unit={unit} book={book} />
      <ActivityAnswers student={student} unit={unit} book={book} />
      <FeedbackComposer student={student} unitId={unit?.id} />
    </details>
  );
}

function Collect({ unitId, unit, concepts }) {
  const [files, setFiles] = useState([]);
  const [over, setOver] = useState(false);
  const summary = useMemo(() => summarizeResults(files, unitId, concepts), [files, unitId, concepts]);

  async function add(list) {
    const read = await Promise.all([...list].map(async (file) => ({ name: file.name, text: await readFile(file).catch(() => '') })));
    setFiles((current) => [...current, ...read]);
  }

  return (
    <section aria-labelledby="collect-title">
      <h2 id="collect-title">학생 결과 파일 모아 보기</h2>
      <p className="hint">파일은 이 브라우저 창 안에서만 읽습니다. 어디에도 올리거나 저장하지 않으며, 창을 닫으면 사라집니다.</p>
      <div
        className={`drop-zone no-print${over ? ' is-over' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files); }}
      >
        <p>학생이 제출한 결과 파일(.json)을 여기에 끌어다 놓거나 고릅니다.</p>
        <label htmlFor="result-files">결과 파일 고르기</label>
        <input id="result-files" type="file" accept=".json,application/json" multiple onChange={(event) => add(event.target.files)} />
      </div>
      {files.length > 0 && <>
        <p className="row-actions no-print">
          <button type="button" className="button secondary" onClick={() => window.print()}>인쇄하기</button>
          <button type="button" className="text-button" onClick={() => setFiles([])}>모두 비우기</button>
        </p>
        <table className="summary-table">
          <tbody>
            <tr><th scope="row">학생 수</th><td>{summary.students.length}</td></tr>
            <tr><th scope="row">닫힌 / 열린 / 미분류 질문</th><td>{summary.closedOpen.closed} / {summary.closedOpen.open} / {summary.closedOpen.unclassified}</td></tr>
            <tr><th scope="row">고른 질문의 개념</th><td>{Object.entries(summary.conceptCounts).sort(([, a], [, b]) => b - a).map(([id, count]) => `${concepts[id]?.label ?? id} ${count}`).join(', ') || '—'}</td></tr>
            <tr><th scope="row">근거 없이 쓴 설명</th><td>{summary.unsupported.join(', ') || '없음'}</td></tr>
          </tbody>
        </table>
        <h3>학생들이 고른 질문</h3>
        <ul>{summary.priorityQuestions.map((item, index) => <li key={index}>{item.text} <span className="hint">— {item.displayName}</span></li>)}</ul>
        <h3>학생별 흐름</h3>
        {summary.students.map((student) => <StudentDetail key={student.recordId ? `record:${student.recordId}` : `legacy:${student.fileName}`} student={student} unit={unit} />)}
        {summary.skipped.length > 0 && <>
          <h3>읽지 않은 파일</h3>
          <ul>{summary.skipped.map((item, index) => <li key={index}>{item.name} — {SKIP_REASONS[item.reason] ?? item.reason}</li>)}</ul>
        </>}
      </>}
    </section>
  );
}

export default function TeacherPage({ unitId }) {
  const { book } = useBook();
  if (!unitId) {
    return (
      <article className="teacher-page">
        <h1>교사용</h1>
        <ul>{book.units.map((unit) => <li key={unit.id}><a href={`#/teacher/${unit.id}`}>{unit.id} {unit.title}</a></li>)}</ul>
      </article>
    );
  }
  const unit = book.units.find((item) => item.id === unitId);
  return (
    <article className="teacher-page">
      <h1>교사용 — {unit?.title ?? unitId}</h1>
      <section aria-labelledby="guide-title">
        <h2 id="guide-title">수업 안내</h2>
        <TeacherGuide text={book.teacher?.[unitId]} />
      </section>
      <Collect unitId={unitId} unit={unit} concepts={book.concepts} />
    </article>
  );
}
