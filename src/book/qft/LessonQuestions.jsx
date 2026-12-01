import { forwardRef, useState } from 'react';
import { useBook, useUnitRecord } from '../BookContext.jsx';
import { resolveConceptId } from '../../content-loader/concepts.js';
import { routes } from '../router.js';
import { lessonBornQuestions, newQuestion, questionText, selectedQuestions } from './questions.js';
import RoutineCard from '../lesson/RoutineCard.jsx';
import { routineForSlot } from '../../content-loader/routines.js';
import { lessonAnswerSources } from '../lesson/questionFlow.js';

export function relatedQuestions(record, lesson, concepts) {
  const lessonConcepts = new Set([...(lesson.keyTerms ?? []), ...lesson.steps.flatMap((step) => step.concepts ?? [])]
    .map((id) => resolveConceptId(id, concepts)).filter(Boolean));
  return selectedQuestions(record).filter((question) => question.conceptTags
    .map((id) => resolveConceptId(id, concepts))
    .some((id) => id && lessonConcepts.has(id)));
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `e-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
const UNASSIGNED_STEP = '__unassigned__';

/**
 * 「내 질문과 이 절」: attach evidence from this lesson to the priority questions,
 * then close the lesson by writing the new questions it raised (they join the unit's question list).
 */
const LessonQuestions = forwardRef(function LessonQuestions({ unit, lesson, selectedStepId }, ref) {
  const { book } = useBook();
  const [record, update] = useUnitRecord(unit.id);
  const priority = selectedQuestions(record);
  const related = relatedQuestions(record, lesson, book.concepts);
  const selectedLessonQuestionId = record.lessonFlowState?.[lesson.id]?.[lesson.lessonFlow?.routine?.id]?.qft?.selectedQuestionId;
  const selectedLessonQuestion = record.questions.find((question) => question.id === selectedLessonQuestionId && question.lessonQft === true && question.fromLessonId === lesson.id);
  const shown = [...new Map([...(related.length ? related : priority), ...(selectedLessonQuestion ? [selectedLessonQuestion] : [])].map((question) => [question.id, question])).values()];
  const dataSteps = lesson.steps.filter((step) => step.type !== 'text');
  const [questionId, setQuestionId] = useState('');
  const [stepChoice, setStepChoice] = useState('');
  const [note, setNote] = useState('');
  const [answerSourceId, setAnswerSourceId] = useState('');
  const [draftSourceRef, setDraftSourceRef] = useState(null);
  const [noStepAssignment, setNoStepAssignment] = useState(false);
  const [newText, setNewText] = useState('');
  const born = lessonBornQuestions(record, lesson.id);
  const canAdd = newText.trim().length >= 4;
  const validChoice = dataSteps.some((step) => step.id === stepChoice) ? stepChoice : '';
  const relationshipNetworkDraft = draftSourceRef?.responseType === 'relationship-network';
  const sectionBoardDraft = draftSourceRef?.responseType === 'section-board';
  const externalSourceDraft = draftSourceRef?.kind === 'lesson-flow' && draftSourceRef.responseType === 'external-source-note';
  const photoSourceDraft = draftSourceRef?.kind === 'lesson-flow' && draftSourceRef.responseType === 'photo-annotation';
  const chosen = shown.some((question) => question.id === questionId) ? questionId : '';
  const sourceDataStepId = draftSourceRef?.responseType === 'data-note'
    ? draftSourceRef.dataStepId
    : draftSourceRef?.dataAssignment === 'selected' ? draftSourceRef.dataStepIds?.[0] : '';
  const hasSourceMaterialAssignment = Boolean(sourceDataStepId && dataSteps.some((step) => step.id === sourceDataStepId));
  const requiresMaterialChoice = dataSteps.length > 0 && Boolean(draftSourceRef) && (
    sectionBoardDraft
    || draftSourceRef.dataAssignment === 'unassigned'
    || (draftSourceRef.dataAssignment === 'selected' && !hasSourceMaterialAssignment)
    || draftSourceRef.kind === 'fictional'
    || draftSourceRef.responseType === 'spatial-activity'
    || (relationshipNetworkDraft && !hasSourceMaterialAssignment)
    || (draftSourceRef.responseType === 'data-note' && !hasSourceMaterialAssignment)
  );
  const explicitNoMaterialChoice = requiresMaterialChoice && noStepAssignment && stepChoice === UNASSIGNED_STEP;
  const stepId = noStepAssignment ? '' : relationshipNetworkDraft ? validChoice : validChoice || selectedStepId || dataSteps[0]?.id || '';
  const displayedStepId = relationshipNetworkDraft ? stepId : sectionBoardDraft && noStepAssignment ? '' : requiresMaterialChoice ? validChoice : stepId;
  const canAttach = Boolean(chosen) && note.trim().length >= 4 && (!requiresMaterialChoice || Boolean(validChoice) || explicitNoMaterialChoice);
  const attached = record.evidence.filter((item) => item.lessonId === lesson.id);
  const answerSources = lessonAnswerSources(record, lesson, book);
  const selectedAnswerSource = answerSources.find((source) => source.id === answerSourceId);

  function loadAnswerSource() {
    if (!selectedAnswerSource) return;
    setNote(selectedAnswerSource.text);
    setDraftSourceRef(selectedAnswerSource.sourceRef);
    const responseType = selectedAnswerSource.sourceRef.responseType;
    setStepChoice('');
    setNoStepAssignment(false);
    setNoStepAssignment(['external-source-note', 'photo-annotation'].includes(responseType));
    const assignedStepId = selectedAnswerSource.sourceRef.responseType === 'data-note'
      ? selectedAnswerSource.sourceRef.dataStepId ?? ''
      : selectedAnswerSource.sourceRef.dataAssignment === 'selected'
        ? selectedAnswerSource.sourceRef.dataStepIds?.[0] ?? '' : '';
    if (assignedStepId && dataSteps.some((step) => step.id === assignedStepId)) setStepChoice(assignedStepId);
  }

  function attach() {
    if (!canAttach) return;
    update((current) => ({ ...current, evidence: [...current.evidence, {
      id: newId(), questionId: chosen, lessonId: lesson.id, ...(displayedStepId ? { stepId: displayedStepId } : {}), note: note.trim(),
      ...(draftSourceRef ? { sourceRef: draftSourceRef.responseType === 'relationship-network'
        ? { ...draftSourceRef, dataAssignment: displayedStepId ? 'selected' : 'unassigned', dataStepIds: displayedStepId ? [displayedStepId] : [] }
        : requiresMaterialChoice
          ? { ...draftSourceRef, qftMaterialAssignment: displayedStepId ? 'selected' : 'unassigned', ...(displayedStepId ? { qftMaterialStepId: displayedStepId } : { qftMaterialStepId: null }) }
          : draftSourceRef } : {}),
    }] }));
    setNote('');
    setAnswerSourceId('');
    setDraftSourceRef(null);
    setNoStepAssignment(false);
  }

  function addQuestion() {
    if (!canAdd) return;
    update((current) => ({ ...current, questions: [...current.questions, newQuestion(newText.trim(), { fromLessonId: lesson.id })] }));
    setNewText('');
  }

  const captionOf = (stepId) => dataSteps.find((step) => step.id === stepId)?.caption;
  const lessonFlowSourceLabel = (sourceRef) => {
    if (!sourceRef) return '';
    if (sourceRef.responseType === 'section-board') return `학생 작성 구조 보드 · ${sourceRef.contentMode === 'fictional' ? '가상 맥락' : '학생 기록'} · QFT 자료 연결은 별도 선택`;
    if (sourceRef.responseType === 'relationship-network') return `학생 작성 관계망 · ${sourceRef.contentMode === 'fictional' ? '가상 요소 포함 · 관계망 전체에 가상 요소가 있음' : '학생 작성 · 자료 자동 귀속 없음'}`;
    if (sourceRef.kind !== 'lesson-flow') return '';
    if (sourceRef.responseType === 'routine') {
      const routine = book.routines?.items?.[sourceRef.routineId];
      const index = Number(String(sourceRef.fieldId ?? '').replace('step-', '')) - 1;
      const prompt = lesson.lessonFlow?.routine?.id === sourceRef.routineId ? lesson.lessonFlow.routine.steps[index] : '';
      return `소절 루틴 응답${routine?.nameKo ? ` · ${routine.nameKo}` : ''}${prompt ? ` · ${prompt}` : ''}`;
    }
    if (sourceRef.responseType === 'data-note') {
      const sourceStep = dataSteps.find((step) => step.id === sourceRef.dataStepId);
      return sourceStep ? `자료 관찰 · ${sourceStep.caption || sourceStep.label || sourceStep.id}` : '이전 자료 관찰 · 당시 자료 연결 없음';
    }
    if (sourceRef.responseType === 'result') {
      const names = (sourceRef.dataStepIds ?? []).map((id) => captionOf(id) || id).join(', ');
      return `학생 결과물${sourceRef.dataAssignment === 'selected' && names ? ` · 명시 선택한 참고 자료: ${names}` : ' · 참고 자료 미지정'}`;
    }
    if (sourceRef.responseType === 'card-story') {
      const qftStep = sourceRef.qftMaterialStepId ? captionOf(sourceRef.qftMaterialStepId) || sourceRef.qftMaterialStepId : '';
      return `학생 작성 카드 · 학생 입력 내용 · 자료 자동 귀속 없음${qftStep ? ` · QFT에서 명시 선택한 참고 자료: ${qftStep}` : ''}`;
    }
    if (sourceRef.responseType === 'actual-gis-activity') {
      const names = (sourceRef.dataStepIds ?? []).map((id) => captionOf(id) || id).join(', ');
      return `실제 공개자료 GIS 활동${names ? ` · 명시 선택한 참고 자료: ${names}` : ' · 자료 미지정'}`;
    }
    if (sourceRef.responseType === 'eu-accession-map') return `현재 회원국 중 가입 연도까지 필터 · ${Number.isInteger(sourceRef.year) ? `${sourceRef.year}년` : '저장 연도 미검증'}${sourceRef.memberCountVerified ? ` · 검증된 ${sourceRef.memberCount}/27개국` : ' · 회원 수 기록 미검증'} · 당시 전체 회원국 지도 아님 · ${captionOf('d2') || 'EU 가입 연도 자료'}`;
    if (sourceRef.responseType === 'tectonic-overlay-map') return `공통 경위도 지도 레이어 중첩 · ${['d1', 'd2', 'd3'].map((id) => captionOf(id) || id).join(', ')}`;
    if (sourceRef.responseType === 'shelter-radius-activity') return '대피 장소·정류장 근사 직선거리 활동 · WGS84 가정 자료';
    if (sourceRef.responseType === 'external-source-note') return `외부 원문 관찰 · ${sourceRef.externalSourceLabel} · ${sourceRef.externalSourceUrl}`;
    if (sourceRef.responseType === 'photo-annotation') return `사진 주석 · ${sourceRef.photoTitle} · Wikimedia Commons · ${sourceRef.license} · 사진 근거 (내부 지도 ID와 별도)`;
    return '소절 학습 응답';
  };

  return (
    <section className="my-questions" ref={ref} aria-labelledby={`mq-${lesson.id}`}>
      <h2 id={`mq-${lesson.id}`}>내 질문과 이 절</h2>
      <RoutineCard unit={unit} lesson={lesson} slot="closing" routine={routineForSlot(book, lesson, 'closing')} />
      <h3>여는 쪽에서 고른 질문에 근거 붙이기</h3>
      {priority.length === 0 && !selectedLessonQuestion && <p className="hint">아직 고른 질문이 없습니다. <a href={routes.open(unit.id)}>여는 쪽에서 질문을 먼저 만들어 보세요</a>. {lesson.lessonFlow && '또는 자료 탐구의 짧은 QFT에서 이번 소절 질문을 골라 보세요.'}</p>}
      {priority.length > 0 && related.length === 0 && !selectedLessonQuestion && <p className="hint">이 절과 직접 이어진 개념의 질문은 없습니다. 고른 질문 가운데 이 자료로 답할 수 있는 것이 있다면 근거를 붙여 봅니다.</p>}
      {shown.length > 0 && (
        <fieldset>
          <legend>근거를 붙일 질문</legend>
          {shown.map((question) => (
            <label key={question.id} className="choice">
              <input type="radio" name={`evidence-q-${lesson.id}`} checked={chosen === question.id} onChange={() => setQuestionId(question.id)} />
              {question.lessonQft ? `이번 소절 QFT · ${questionText(question)}` : questionText(question)}
            </label>
          ))}
        </fieldset>
      )}
      {externalSourceDraft && <p className="hint external-source-evidence">
        내부 자료 ID와 연결되지 않은 외부 출처입니다. <a href={draftSourceRef.externalSourceUrl} target="_blank" rel="noreferrer">{draftSourceRef.externalSourceLabel} ↗</a> · {draftSourceRef.externalSourceUrl}
      </p>}
      {dataSteps.length > 0 && !externalSourceDraft && !photoSourceDraft && <>
        <label htmlFor={`evidence-step-${lesson.id}`}>{requiresMaterialChoice ? '근거로 연결할 교과 자료 (명시 선택)' : '어느 자료에서'}</label>
        <select id={`evidence-step-${lesson.id}`} value={requiresMaterialChoice && explicitNoMaterialChoice ? UNASSIGNED_STEP : displayedStepId} onChange={(event) => {
          const noMaterial = requiresMaterialChoice && event.target.value === UNASSIGNED_STEP;
          setStepChoice(noMaterial ? UNASSIGNED_STEP : event.target.value);
          setNoStepAssignment(noMaterial);
        }}>
          <option value="">연결할 자료를 고르세요</option>
          {requiresMaterialChoice && <option value={UNASSIGNED_STEP}>교과 자료에 연결하지 않음</option>}
          {dataSteps.map((step) => <option key={step.id} value={step.id}>{step.caption}</option>)}
        </select>
      </>}
      <div className="answer-reuse">
        <label htmlFor={`answer-source-${lesson.id}`}>불러올 응답</label>
        <select id={`answer-source-${lesson.id}`} value={answerSourceId} onChange={(event) => setAnswerSourceId(event.target.value)}>
          <option value="">응답을 선택하세요</option>
          {answerSources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
        </select>
        <button type="button" className="button secondary" disabled={!selectedAnswerSource} onClick={loadAnswerSource}>응답을 초안에 불러오기</button>
      </div>
      <label htmlFor={`evidence-note-${lesson.id}`}>근거 초안 · 자료에서 찾은 것</label>
      <textarea id={`evidence-note-${lesson.id}`} rows="2" value={note} onChange={(event) => {
        const next = event.target.value;
        setNote(next);
        if (draftSourceRef && draftSourceRef.responseType !== 'relationship-network' && next !== selectedAnswerSource?.text) setDraftSourceRef(null);
      }} />
      <p className="row-actions"><button type="button" className="button" disabled={!canAttach} onClick={attach}>근거로 붙이기</button></p>
      {attached.length > 0 && (
        <ul className="evidence-list">
          {attached.map((item) => <li key={item.id}>{item.note}{captionOf(item.stepId) && <span className="evidence-source"> · 근거로 연결한 자료: {captionOf(item.stepId)}</span>}{item.sourceRef?.kind === 'routine' && <span className="evidence-source"> · 생각 루틴 응답</span>}{item.sourceRef?.kind === 'activity' && <span className="evidence-source"> · 활동 응답</span>}{item.sourceRef?.kind === 'fictional' && item.sourceRef.responseType !== 'relationship-network' && <span className="evidence-source"> · 가상 상황 활동</span>}{item.sourceRef?.kind === 'refine' && <span className="evidence-source"> · 질문 구체화 점검</span>}{(item.sourceRef?.kind === 'lesson-flow' || item.sourceRef?.responseType === 'relationship-network') && <span className="evidence-source"> · {item.sourceRef.responseType === 'external-source-note' ? <a href={item.sourceRef.externalSourceUrl} target="_blank" rel="noreferrer">{lessonFlowSourceLabel(item.sourceRef)}</a> : lessonFlowSourceLabel(item.sourceRef)}</span>}</li>)}
        </ul>
      )}
      <h3>이 절을 마치며</h3>
      <label htmlFor={`new-q-${lesson.id}`}>이 절을 마치며 새로 생긴 질문</label>
      <textarea id={`new-q-${lesson.id}`} rows="2" value={newText} onChange={(event) => setNewText(event.target.value)} />
      <p className="row-actions"><button type="button" className="button secondary" disabled={!canAdd} onClick={addQuestion}>질문 목록에 넣기</button></p>
      {born.length > 0 && (
        <ul className="evidence-list" aria-label="이 절에서 생긴 질문">
          {born.map((question) => <li key={question.id}>{question.lessonQft && <span className="badge">소절 QFT 독립 질문</span>} {question.text}</li>)}
        </ul>
      )}
      <p className="hint">넣은 질문은 여는 쪽 질문 목록과 마무리 쪽 「질문 다시 다듬기」에서 다시 볼 수 있습니다.</p>
    </section>
  );
});

export default LessonQuestions;
