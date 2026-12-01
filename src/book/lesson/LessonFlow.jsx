import { useState } from 'react';
import { useBook, useUnitRecord } from '../BookContext.jsx';
import DataStage from './DataStage.jsx';
import LessonReading from './LessonReading.jsx';
import LessonSummary from './LessonSummary.jsx';
import { firstRefId, sectionForStep, stepById } from './lessonData.js';
import LessonQuestions from '../qft/LessonQuestions.jsx';
import LessonQuickQFT from '../qft/LessonQuickQFT.jsx';
import { questionText } from '../qft/questions.js';
import LessonActivity from '../../activities/LessonActivity.jsx';
import FictionalSpatialActivity from '../../activities/FictionalSpatialActivity.jsx';
import ActualGisLayerActivity from '../../activities/ActualGisLayerActivity.jsx';
import ShelterRadiusActivity from '../../activities/ShelterRadiusActivity.jsx';
import PhotoAnnotation from '../../activities/PhotoAnnotation.jsx';
import RelationshipNetworkActivity from '../../activities/RelationshipNetworkActivity.jsx';
import { EuAccessionTimeline, TectonicOverlayMap } from '../../activities/GeographicLessonMaps.jsx';
import RefineTabs from '../refine/RefineTabs.jsx';
import Spread from '../Spread.jsx';
import SectionRoutineBoard from './SectionRoutineBoard.jsx';
import { SECTION_BOARD_CONFIG, sectionBoardAiContext } from './sectionBoardModel.js';
import { buildExplorerRecord, ensureExplorerSelection, explorerLabel, mergeExplorerSelection } from './explorerState.js';

export const LESSON_FLOW_STAGES = [
  '루틴과 절차 확인',
  '본문 내용 읽기 및 학습',
  '자료 탐구',
  '디지털 활동 및 결과물 산출',
];

function InlineText({ children }) {
  const parts = String(children ?? '').split(/\*\*(.+?)\*\*/g);
  return parts.map((part, index) => index % 2 === 1 ? <strong key={index}>{part}</strong> : part);
}

function plainInlineText(text) {
  return String(text ?? '').replace(/\*\*(.+?)\*\*/g, '$1');
}

function safePrompt(prompt, dataNote, result, selectedQuestion, sectionBoardContext = '') {
  const boardSection = sectionBoardContext ? `\n\n내가 직접 작성한 이 절의 구조 보드 (출처·사실 검증 전):\n${sectionBoardContext}` : '';
  return `${plainInlineText(prompt)}\n\n내가 이번 소절에서 선택한 독립 질문:\n${selectedQuestion}\n\n내가 먼저 작성한 자료 관찰과 근거:\n${dataNote}\n\n내가 작성한 결과물:\n${result}${boardSection}\n\n추측하지 말고 확인할 질문이나 빠진 관점을 제안해 줘. 보드의 빈 내용을 채우지 말고, 실제 자료·주민·국가의 발언이나 사실을 만들어내지 마. 개인정보를 쓰지 말고, 답은 출처 자료와 대조할 초안으로 표시해 줘.`;
}

const CARD_STORY_LESSONS = {
  'lesson-01-01-1': ['질문·근거 카드', '지도에서 관찰한 점과 아직 확인하지 못한 점을 카드로 나눠 보세요.'],
  'lesson-01-01-2': ['선택지 카드', '각 선택의 조건, 기대 효과, 확인할 근거를 써 보세요.'],
  'lesson-01-02-2': ['관점 카드', '관점의 주인을 단정하지 말고 자료에서 확인한 내용과 빠진 목소리를 구분하세요.'],
  'lesson-01-03-3': ['조사 후보 카드', '지도에서 확인한 위치와 현장 조사로 더 알아볼 조건을 구분하세요.'],
  'lesson-02-01-1': ['기후 설명 카드', '그래프에서 관찰한 값과 추가로 확인해야 할 원인 자료를 나눠 적으세요.'],
  'lesson-02-01-3': ['생활 사례 카드', '사례의 자료 출처를 확인하고 관찰 내용과 추가로 확인할 점을 구분하세요.'],
  'lesson-02-02-4': ['관리 방안 카드', '개발과 보전의 이유, 관리 조건, 더 필요한 현장 자료를 기록하세요.'],
  'lesson-02-03-3': ['배려 안내 카드', '가상 상황의 관점과 실제 공동체에서 확인해야 할 요구를 구분하세요.'],
  'lesson-02-04-1': ['음식 연결 카드', '개인 경험과 지도에서 확인한 내용, 확인되지 않은 유통 경로를 나눠 적으세요.'],
  'lesson-02-04-2': ['축제 카드 이야기 만들기', '표면에서 보이는 모습, 사람들의 관점, 세계와의 연결, 새롭게 보이는 이야기, 빠진 목소리를 차례로 살펴보세요.'],
  'lesson-02-04-3': ['문화 보존 캠페인 카드', '보존의 기대와 우려, 더 필요한 정보, 공동체 참여를 담은 제안을 작성하세요.'],
  'lesson-03-01-3': ['사례 주석 카드', '공개 사례에서 확인되는 내용과 더 알아야 할 점, 자신의 관점 한계를 구분하세요.'],
  'lesson-03-02-1': ['식량 체계 카드', '생산·운송·소비 요소와 관련 사람, 확인할 연결을 카드로 정리하세요.'],
  'lesson-03-02-3': ['식량 실천 포스터 카드', '가까운 관계, 학교·지역, 세계 규모의 실천과 근거·한계를 연결하세요.'],
  'lesson-03-03-3': ['개발 협력 설명 카드', '지도에서 본 분포와 사업 방식·효과를 판단하는 데 더 필요한 자료를 구분하세요.'],
  'lesson-04-01-2': ['에너지 설명 카드', '생산과 순수입 자료에서 확인한 차이와 실제 거래 경로 질문을 나눠 적으세요.'],
  'lesson-04-01-3': ['에너지 선택지 카드', '가상 입지 레이어와 실제 확인이 필요한 조건을 구분하세요.'],
  'lesson-04-02-2': ['기후 책임 관점 카드', '자료에서 확인한 근거와 공정성 기준, 아직 필요한 자료를 기록하세요.'],
  'lesson-04-02-3': ['생태전환 캠페인 카드', '개인·학교·지역·세계의 실천, 효과 근거와 제도적 조건을 담으세요.'],
  'lesson-04-03-3': ['평화 캠페인 카드', '가까운 관계·지역·세계의 실천과 평화 구축 근거, 남은 질문을 담으세요.'],
};

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function cardStoryHtml(title, cards) {
  const items = cards.map((card) => `<article class="card"><h2>${escapeHtml(card.title || '제목 없음')}</h2><p>${escapeHtml(card.body).replace(/\n/g, '<br>')}</p>${card.evidence ? `<p><strong>근거 메모</strong><br>${escapeHtml(card.evidence).replace(/\n/g, '<br>')}</p>` : ''}${card.source ? `<p class="source"><strong>학생이 적은 출처</strong><br>${escapeHtml(card.source).replace(/\n/g, '<br>')}</p>` : ''}</article>`).join('\n');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:1rem;color:#182b32}h1{font-size:2rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem}.card{break-inside:avoid;border:1px solid #64747a;border-radius:12px;padding:1rem;background:#fffdf7;white-space:normal;overflow-wrap:anywhere;line-height:1.65}.source{font-size:.9rem;color:#4b5d63}@media print{body{margin:0;max-width:none}.card{border-color:#777}}</style></head><body><h1>${escapeHtml(title)}</h1><main class="grid">${items}</main></body></html>`;
}

function CardStory({ lesson, state, updateState }) {
  const lessonParts = lesson.id.split('-');
  const normalizedLessonId = lessonParts.length === 4 ? `${lessonParts.slice(0, 3).join('-')}-${Number(lessonParts[3])}` : lesson.id;
  const [kind, prompt] = CARD_STORY_LESSONS[normalizedLessonId] ?? ['학생 작성 카드', '각 카드에 자신의 설명, 관찰 근거, 출처 표기를 적으세요.'];
  const cardStory = state.cardStory && typeof state.cardStory === 'object' ? state.cardStory : {};
  const cards = Array.isArray(cardStory.cards) ? cardStory.cards : [{ id: 'card-1', title: '', body: '', evidence: '', source: '' }];
  function saveCards(next) { updateState({ cardStory: { ...cardStory, cards: next } }); }
  function updateCard(index, patch) { saveCards(cards.map((card, cardIndex) => cardIndex === index ? { ...card, ...patch } : card)); }
  function addCard() {
    const id = globalThis.crypto?.randomUUID?.() ?? `card-${Date.now()}-${cards.length + 1}`;
    saveCards([...cards, { id, title: '', body: '', evidence: '', source: '' }]);
  }
  function moveCard(index, offset) {
    const target = index + offset;
    if (target < 0 || target >= cards.length) return;
    const next = [...cards];
    [next[index], next[target]] = [next[target], next[index]];
    saveCards(next);
  }
  function downloadHtml() {
    const html = cardStoryHtml(`${lesson.title} · ${kind}`, cards);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${lesson.title}-${kind.replaceAll(' ', '')}.html`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }
  return <section className="card-story" aria-labelledby={`card-story-title-${lesson.id}`}>
    <h3 id={`card-story-title-${lesson.id}`}>{kind}</h3>
    <p>{prompt}</p>
    <p className="hint">카드는 학생이 직접 작성합니다. 근거 메모와 출처 표기는 사용자가 입력한 내용이며 교과서 자료에 자동 연결되지 않습니다.</p>
    <div className="no-print">
    <div className="card-story-editor">
      {cards.map((card, index) => <fieldset className="card-story-edit" key={card.id}>
        <legend>카드 {index + 1} 편집</legend>
        <label htmlFor={`card-story-${lesson.id}-${card.id}-title`}>카드 {index + 1} 제목</label>
        <input id={`card-story-${lesson.id}-${card.id}-title`} value={card.title ?? ''} onChange={(event) => updateCard(index, { title: event.target.value })} />
        <label htmlFor={`card-story-${lesson.id}-${card.id}-body`}>카드 {index + 1} 내용</label>
        <textarea id={`card-story-${lesson.id}-${card.id}-body`} rows="4" value={card.body ?? ''} onChange={(event) => updateCard(index, { body: event.target.value })} />
        <label htmlFor={`card-story-${lesson.id}-${card.id}-evidence`}>카드 {index + 1} 근거 메모</label>
        <textarea id={`card-story-${lesson.id}-${card.id}-evidence`} rows="2" value={card.evidence ?? ''} onChange={(event) => updateCard(index, { evidence: event.target.value })} />
        <label htmlFor={`card-story-${lesson.id}-${card.id}-source`}>카드 {index + 1} 출처 표기</label>
        <input id={`card-story-${lesson.id}-${card.id}-source`} placeholder="직접 확인한 자료명, 작성자, URL 등" value={card.source ?? ''} onChange={(event) => updateCard(index, { source: event.target.value })} />
        <div className="row-actions">
          <button type="button" className="button secondary" disabled={index === 0} aria-label={`카드 ${index + 1} 위로 이동`} onClick={() => moveCard(index, -1)}>위로</button>
          <button type="button" className="button secondary" disabled={index === cards.length - 1} aria-label={`카드 ${index + 1} 아래로 이동`} onClick={() => moveCard(index, 1)}>아래로</button>
          <button type="button" className="button secondary" aria-label={`카드 ${index + 1} 삭제`} onClick={() => saveCards(cards.filter((_, cardIndex) => cardIndex !== index))}>카드 삭제</button>
        </div>
      </fieldset>)}
    </div>
    <button type="button" className="button secondary" onClick={addCard}>카드 추가</button>
    </div>
    <h4>카드 순서 미리보기</h4>
    <div className="card-story-preview" aria-label="카드 순서 미리보기">
      {cards.length ? cards.map((card, index) => <article className="card-story-preview-card" key={card.id}>
        <span className="card-story-number">{index + 1}</span><h5>{card.title || `카드 ${index + 1}`}</h5>
        <p>{card.body || '내용을 입력하면 여기에 미리 보입니다.'}</p>
        {card.evidence && <p><strong>근거 메모:</strong> {card.evidence}</p>}
        {card.source && <p className="card-story-source"><strong>학생이 적은 출처:</strong> {card.source}</p>}
      </article>) : <p className="hint">카드를 추가해 이야기를 구성하세요.</p>}
    </div>
    <div className="row-actions no-print"><button type="button" className="button secondary" onClick={() => window.print()}>인쇄 / PDF로 저장</button>
      <button type="button" className="button secondary" onClick={downloadHtml}>카드 HTML 다운로드</button></div>
  </section>;
}

function RoutineProcedure({ lesson, routines }) {
  const flow = lesson.lessonFlow;
  const routine = flow?.routine;
  if (!routine) return <p className="hint">이 절의 중심 루틴 정보가 없습니다.</p>;
  const info = routines?.[routine.id];
  return (
    <>
      <div className="lesson-flow-context">
        <h2>생각 루틴 · {info?.nameKo ?? info?.name ?? '중심 루틴'}</h2>
        {info?.name && info?.nameKo && <p>{info.name}</p>}
        {info?.url && <p><a href={info.url} target="_blank" rel="noreferrer">Project Zero 원문 절차 보기</a></p>}
        <p><InlineText>{routine.dataStatus}</InlineText></p>
      </div>
      <ol className="lesson-flow-procedure">
        {routine.steps.map((step, index) => <li key={`step-${index + 1}`}><InlineText>{step}</InlineText></li>)}
      </ol>
      <p className="hint">먼저 절차를 확인합니다. 이 절차에 따른 답변은 3단계에서 자료를 살펴본 뒤 작성합니다.</p>
    </>
  );
}

function RoutineResponses({ lesson, routines, state, updateState }) {
  const routine = lesson.lessonFlow?.routine;
  if (!routine) return null;
  const info = routines?.[routine.id];
  const answers = state.routineId === routine.id ? (state.steps ?? {}) : {};
  return <section className="lesson-routine-responses" aria-labelledby={`lesson-routine-title-${lesson.id}`}>
    <h3 id={`lesson-routine-title-${lesson.id}`}>자료를 보고 루틴 수행 · {info?.nameKo ?? info?.name ?? '중심 루틴'}</h3>
    <ol className="lesson-flow-procedure">
      {routine.steps.map((step, index) => {
        const stepId = `step-${index + 1}`;
        const fieldId = `lesson-flow-${lesson.id}-${routine.id}-${stepId}`;
        return <li key={stepId}>
          <label htmlFor={fieldId}><InlineText>{step}</InlineText></label>
          <textarea id={fieldId} rows="2" value={answers[stepId] ?? ''} onChange={(event) => updateState({ routineId: routine.id, steps: { ...answers, [stepId]: event.target.value } })} />
        </li>;
      })}
    </ol>
  </section>;
}

function DataExploration({ unit, lesson, manifest, selectedId, onSelect, motion, state, updateState, routines }) {
  const steps = (lesson.steps ?? []).filter((step) => step.type !== 'text');
  const externalSourceLinks = lesson.lessonFlow?.data?.sourceLinks ?? [];
  const externalNotes = state.externalSourceNotes && typeof state.externalSourceNotes === 'object' && !Array.isArray(state.externalSourceNotes)
    ? state.externalSourceNotes
    : typeof state.externalSourceNotes === 'string' && externalSourceLinks.length
      ? { [externalSourceLinks[0].id || externalSourceLinks[0].url]: state.externalSourceNotes }
      : {};
  const selected = stepById(lesson, selectedId) ?? steps[0];
  const comparableSteps = steps;
  const savedCompareIds = Array.isArray(state.compareDataIds)
    ? state.compareDataIds.filter((id) => comparableSteps.some((step) => step.id === id))
    : [];
  const compareIds = savedCompareIds.length ? savedCompareIds : (comparableSteps.some((step) => step.id === selected?.id) ? [selected.id] : []);
  const activeSteps = comparableSteps.length ? comparableSteps.filter((step) => compareIds.includes(step.id)) : (selected ? [selected] : []);
  const showSourceSelector = comparableSteps.length > 0;
  function toggleComparedStep(step) {
    const nextIds = compareIds.includes(step.id) ? compareIds.filter((id) => id !== step.id) : [...compareIds, step.id];
    const nextActive = nextIds.includes(selected?.id) ? selected : (steps.find((item) => item.id === nextIds.at(-1)) ?? steps.find((item) => item.id === nextIds[0]));
    updateState({
      compareDataIds: nextIds,
      ...(nextActive ? { selectedDataId: nextActive.id, dataLabels: { ...(state.dataLabels ?? {}), [nextActive.id]: nextActive.caption || nextActive.label || nextActive.id } } : {}),
    });
    if (nextActive) onSelect(nextActive.id);
  }
  function saveObservation(step, value) {
    const explorerSelections = step.config?.explorer
      ? ensureExplorerSelection(state.explorerSelections, step, manifest)
      : undefined;
    const explorerRecord = explorerSelections?.[step.id];
    updateState({
      selectedDataId: step.id,
      ...(explorerSelections !== undefined ? { explorerSelections } : {}),
      dataLabels: { ...(state.dataLabels ?? {}), [step.id]: explorerRecord ? explorerLabel(step, explorerRecord) : step.caption || step.label || step.id },
      dataNotes: { ...(state.dataNotes ?? {}), [step.id]: value },
    });
  }
  function selectMapValue(step, value) {
    const current = state.mapSelections?.[step.id] ?? [];
    const next = current.some((item) => item.iso === value.iso)
      ? current.filter((item) => item.iso !== value.iso)
      : [...current, value];
    updateState({ mapSelections: { ...(state.mapSelections ?? {}), [step.id]: next } });
  }
  return (
    <section className="lesson-flow-stage-content" aria-labelledby={`lesson-data-title-${lesson.id}`}>
      <h2 id={`lesson-data-title-${lesson.id}`}>자료 탐구</h2>
      <p><InlineText>{lesson.lessonFlow?.data?.instruction}</InlineText></p>
      <p className="availability-note"><strong>자료 준비 상태:</strong> <InlineText>{lesson.lessonFlow?.data?.status}</InlineText></p>
      {['lesson-02-02-3', 'lesson-02-03-2'].includes(lesson.id) && <PhotoAnnotation
        lessonId={lesson.id}
        value={state.photoAnnotation}
        onChange={(photoAnnotation) => updateState({ photoAnnotation })}
      />}
      {externalSourceLinks.length > 0 && <aside className="lesson-external-sources" aria-label="보조 외부 원문">
        <h3>보조 외부 원문 링크</h3>
        <ul>{externalSourceLinks.map((source) => {
          const sourceId = source.id || source.url;
          return <li key={sourceId}>
          <a href={source.url} target="_blank" rel="noreferrer">{source.label} ↗</a>
          <p>{source.note}</p>
          <label htmlFor={`lesson-flow-external-notes-${lesson.id}-${sourceId}`}>외부 원문에서 확인한 내용 · {source.label} · 내부 자료 기록과 별도</label>
          <textarea
            id={`lesson-flow-external-notes-${lesson.id}-${sourceId}`}
            rows="3"
            value={typeof externalNotes[sourceId] === 'string' ? externalNotes[sourceId] : ''}
            onChange={(event) => updateState({ externalSourceNotes: { ...externalNotes, [sourceId]: event.target.value } })}
          />
        </li>;
        })}</ul>
        <p className="hint">원문은 외부 사이트에서 엽니다. 아래 내부 자료별 관찰과 분리해 기록하세요. 외부 원문과 사진은 교과서에 복사·내장하지 않습니다.</p>
      </aside>}
      {steps.length > 0 ? <>
        {showSourceSelector ? <fieldset className="lesson-data-choices">
          <legend>함께 살펴볼 자료 선택</legend>
          {comparableSteps.map((step) => <label key={step.id}>
            <input type="checkbox" value={step.id} checked={compareIds.includes(step.id)} onChange={() => toggleComparedStep(step)} />
            {step.label || step.caption || step.id}
          </label>)}
        </fieldset> : <fieldset className="lesson-data-choices">
          <legend>살펴볼 자료 선택</legend>
          {steps.map((step, index) => <label key={step.id}>
            <input type="radio" name={`lesson-data-${lesson.id}`} value={step.id} checked={(selected?.id ?? '') === step.id} onChange={() => onSelect(step.id)} />
            {step.label || step.caption || `자료 ${index + 1}`}
          </label>)}
        </fieldset>}
        {showSourceSelector && activeSteps.length > 1 && <p className="hint" role="status">자료 비교 · {activeSteps.length}개</p>}
        {showSourceSelector && activeSteps.length === 0 && <p className="hint">비교할 지도를 하나 이상 선택하세요.</p>}
        {activeSteps.length > 0 && <div className={activeSteps.length > 1 ? 'lesson-data-comparison' : ''}>
          {activeSteps.map((step) => {
            const topic = sectionForStep(lesson, step.id);
            const mapSelections = state.mapSelections?.[step.id] ?? [];
            const linkedYear = step.config?.linkToStepId
              ? state.explorerSelections?.[step.config.linkToStepId]?.selection?.year ?? step.config.linkDefaultYear
              : undefined;
            return <article className="lesson-data-source" key={step.id}>
              {topic?.title && <p className="data-panel-head">자료 · {topic.title}</p>}
              <div className="lesson-data-explorer" aria-live="polite">
                <DataStage
                  step={step}
                  manifest={manifest}
                  motion={motion}
                  selectedMapValues={mapSelections}
                  onSelectMapValue={(value) => selectMapValue(step, value)}
                  explorerValue={state.explorerSelections?.[step.id]?.selection}
                  onExplorerChange={(selection) => {
                    const explorerRecord = buildExplorerRecord(step, manifest, selection);
                    updateState({
                      explorerSelections: mergeExplorerSelection(state.explorerSelections, step.id, explorerRecord),
                      dataLabels: { ...(state.dataLabels ?? {}), [step.id]: explorerLabel(step, explorerRecord) },
                    });
                  }}
                  linkedYear={linkedYear}
                  onInteract={() => updateState({ interactions: { ...(state.interactions ?? {}), [step.id]: true } })}
                />
              </div>
              <label htmlFor={`lesson-flow-data-${lesson.id}-${step.id}`}>자료에서 확인한 관찰과 근거 · {step.caption || step.label || step.id}</label>
              <textarea
                id={`lesson-flow-data-${lesson.id}-${step.id}`}
                rows="4"
                value={state.dataNotes?.[step.id] ?? ''}
                onChange={(event) => saveObservation(step, event.target.value)}
              />
            </article>;
          })}
        </div>}
      </> : <p className="figure-alt">이 절에 연결된 시각 자료가 없습니다. 본문 자료를 바탕으로 기록하세요.</p>}
      {steps.length > 0 && <p className="hint">각 자료의 관찰은 해당 자료 아래에 따로 기록됩니다. 관찰한 값·장소·시점을 적고, 자료만으로 확인할 수 없는 점도 덧붙이세요.</p>}
      {typeof state.dataNote === 'string' && state.dataNote.trim() && <aside className="legacy-data-note" aria-label="출처를 알 수 없는 이전 자료 관찰">
        <strong>이전 자료 관찰 · 당시 자료 연결 없음</strong>
        <p>{state.dataNote}</p>
        <p className="hint">기존 기록을 보존했습니다. 어느 자료에서 작성했는지 확인할 수 없어 특정 자료에 자동 연결하지 않습니다.</p>
      </aside>}
      <RoutineResponses lesson={lesson} routines={routines} state={state} updateState={updateState} />
      <LessonQuickQFT unit={unit} lesson={lesson} state={state} updateState={updateState} />
    </section>
  );
}

function DigitalResult({ lesson, state, updateState, questions }) {
  const [copyStatus, setCopyStatus] = useState('');
  const digital = lesson.lessonFlow?.digital ?? {};
  const spatialMode = lesson.id === 'lesson-01-03-2' ? 'community'
    : lesson.id === 'lesson-04-01-3' ? 'renewable' : null;
  const relationshipNetworkLessons = ['lesson-01-01-3', 'lesson-02-02-2', 'lesson-02-04-1', 'lesson-03-02-1', 'lesson-03-03-1', 'lesson-03-03-2'];
  const dataContext = Object.entries(state.dataNotes ?? {}).flatMap(([dataStepId, text]) => {
    if (typeof text !== 'string' || !text.trim()) return [];
    const step = lesson.steps.find((item) => item.id === dataStepId);
    return [`${state.dataLabels?.[dataStepId] || step?.caption || step?.label || dataStepId}: ${text}`];
  }).join('\n');
  const selectedQuestion = questions.find((question) => question.id === state.qft?.selectedQuestionId
    && question.lessonQft === true && question.fromLessonId === lesson.id);
  const promptReady = Boolean(Object.values(state.steps ?? {}).some((value) => String(value ?? '').trim())
    && dataContext && String(state.result ?? '').trim() && digital.aiPrompt
    && selectedQuestion?.classification && selectedQuestion.convertedText?.trim() && questionText(selectedQuestion));
  const prompt = promptReady ? safePrompt(digital.aiPrompt, dataContext, state.result, questionText(selectedQuestion), sectionBoardAiContext(lesson.id, state.sectionBoard)) : '';
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopyStatus('AI 요청 예시를 복사했습니다.');
    } catch {
      setCopyStatus('복사할 수 없습니다. 아래 글상자에서 요청 예시를 선택해 복사하세요.');
    }
  }
  return (
    <section className="lesson-flow-stage-content" aria-labelledby={`lesson-digital-title-${lesson.id}`}>
      <h2 id={`lesson-digital-title-${lesson.id}`}>디지털 활동 및 결과물 산출</h2>
      <p><InlineText>{digital.activity}</InlineText></p>
      <p className="availability-note"><strong>준비 상태:</strong> <InlineText>{digital.availability}</InlineText></p>
      {lesson.id === 'lesson-01-03-1' && <ActualGisLayerActivity value={state.actualGisActivity ?? {}} onChange={(actualGisActivity) => updateState({ actualGisActivity })} />}
      {lesson.id === 'lesson-01-03-3' && <ShelterRadiusActivity value={state.shelterRadiusActivity ?? {}} onChange={(shelterRadiusActivity) => updateState({ shelterRadiusActivity })} />}
      {lesson.id === 'lesson-01-02-1' && <EuAccessionTimeline value={state.euAccessionMap ?? {}} onChange={(euAccessionMap) => updateState({ euAccessionMap })} />}
      {lesson.id === 'lesson-02-02-1' && <TectonicOverlayMap value={state.tectonicOverlayMap ?? {}} onChange={(tectonicOverlayMap) => updateState({ tectonicOverlayMap })} />}
      {SECTION_BOARD_CONFIG[lesson.id] && <SectionRoutineBoard lessonId={lesson.id} value={Object.hasOwn(state, 'sectionBoard') ? state.sectionBoard : undefined} onChange={(sectionBoard) => updateState({ sectionBoard })} />}
      {spatialMode && <FictionalSpatialActivity mode={spatialMode} value={state.spatialActivity ?? {}} onChange={(spatialActivity) => updateState({ spatialActivity })} />}
      {relationshipNetworkLessons.includes(lesson.id) && <RelationshipNetworkActivity lessonId={lesson.id} value={Object.hasOwn(state, 'relationshipNetwork') ? state.relationshipNetwork : {}} onChange={(relationshipNetwork) => updateState({ relationshipNetwork })} />}
      {CARD_STORY_LESSONS[lesson.id.replace(/-(\d+)$/, (_, number) => `-${Number(number)}`)] && <CardStory lesson={lesson} state={state} updateState={updateState} />}
      <label htmlFor={`lesson-flow-result-${lesson.id}`}>{digital.result || '이 절의 결과물'}</label>
      <textarea id={`lesson-flow-result-${lesson.id}`} rows="6" value={state.result ?? ''} onChange={(event) => updateState({ result: event.target.value })} />
      <p className="hint">위 입력란은 학생이 작성하고 이 기기에 저장하는 결과물입니다. 자동 생성이나 자동 채점은 하지 않습니다.</p>

      {promptReady ? <section className="optional-ai" aria-labelledby={`lesson-ai-title-${lesson.id}`}>
        <h3 id={`lesson-ai-title-${lesson.id}`}>선택 AI 점검</h3>
        <p>독립 기록을 마친 뒤에만 사용할 수 있는 선택 활동입니다. AI 답변은 근거가 아니므로 원자료와 비교하세요.</p>
        <label htmlFor={`lesson-ai-prompt-${lesson.id}`}>복사할 요청 예시</label>
        <textarea id={`lesson-ai-prompt-${lesson.id}`} rows="7" readOnly value={prompt} />
        <p className="row-actions">
          <button type="button" className="button secondary" onClick={copyPrompt}>요청 예시 복사</button>
          <a className="button secondary" href="https://chatgpt.com/" target="_blank" rel="noreferrer">외부 AI 열기</a>
        </p>
        {copyStatus && <p className="hint" role="status">{copyStatus}</p>}
        <label htmlFor={`lesson-ai-check-${lesson.id}`}>AI 답변을 원자료와 대조한 기록(선택)</label>
        <textarea id={`lesson-ai-check-${lesson.id}`} rows="3" value={state.aiReview ?? ''} onChange={(event) => updateState({ aiReview: event.target.value })} />
      </section> : <p className="hint">AI는 선택입니다. 루틴 응답, 자료 관찰, 결과물을 먼저 작성하면 요청 예시를 사용할 수 있습니다. AI 없이도 이 절을 마칠 수 있습니다.</p>}
    </section>
  );
}

export default function LessonFlow({ unit, lesson, wide, motion }) {
  const { book } = useBook();
  const [record, update] = useUnitRecord(unit.id);
  const [stage, setStage] = useState(0);
  const routineId = lesson.lessonFlow?.routine?.id;
  const routineLibrary = book.routines?.items ?? {};
  const lessonState = record.lessonFlowState?.[lesson.id] ?? {};
  const state = (routineId && lessonState[routineId]) || {};
  const savedDataId = (lesson.steps ?? []).some((step) => step.id === state.selectedDataId && step.type !== 'text') ? state.selectedDataId : firstRefId(lesson);
  const [selectedId, setSelectedId] = useState(() => savedDataId);
  function updateState(patch) {
    update((current) => {
      const currentLesson = current.lessonFlowState?.[lesson.id] ?? {};
      const currentRoutine = currentLesson[routineId] ?? { routineId };
      return {
        ...current,
        lessonFlowState: {
          ...(current.lessonFlowState ?? {}),
          [lesson.id]: { ...currentLesson, [routineId]: { ...currentRoutine, ...patch, routineId } },
        },
      };
    });
  }
  function chooseData(id) {
    setSelectedId(id);
    const step = lesson.steps.find((item) => item.id === id);
    updateState({ selectedDataId: id, dataLabels: { ...(state.dataLabels ?? {}), [id]: step?.caption || step?.label || id } });
  }
  const motionValue = motion ?? 'auto';
  const selected = stepById(lesson, selectedId);
  const stageTitleId = `lesson-flow-stage-${lesson.id}-${stage + 1}`;
  function onNavKeyDown(event) {
    let next = stage;
    if (event.key === 'ArrowRight') next = Math.min(LESSON_FLOW_STAGES.length - 1, stage + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, stage - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = LESSON_FLOW_STAGES.length - 1;
    else return;
    event.preventDefault();
    setStage(next);
    event.currentTarget.querySelectorAll('button')[next]?.focus();
  }
  return <div className="lesson-flow">
    <nav className="lesson-flow-nav" aria-label="소절 학습 단계" onKeyDown={onNavKeyDown}>
      {LESSON_FLOW_STAGES.map((title, index) => <button key={title} type="button" aria-current={stage === index ? 'step' : undefined} aria-controls={`lesson-flow-panel-${lesson.id}`} onClick={() => setStage(index)}>
        {index + 1}. {title}
      </button>)}
    </nav>
    <section id={`lesson-flow-panel-${lesson.id}`} className="lesson-flow-panel" aria-labelledby={stageTitleId} tabIndex="-1">
      <h1 className="lesson-flow-stage-title" id={stageTitleId}>{stage + 1}. {LESSON_FLOW_STAGES[stage]}</h1>
      {stage === 0 && <RoutineProcedure lesson={lesson} routines={routineLibrary} />}
      {stage === 1 && <div className="lesson-flow-reading">
        {lesson.lessonFlow?.reading?.instruction && <p className="lesson-reading-instruction"><InlineText>{lesson.lessonFlow.reading.instruction}</InlineText></p>}
        <Spread left={<LessonReading unit={unit} lesson={lesson} wide={wide} selectedId={selectedId} onSelect={chooseData} motion={motionValue} />} right={wide && selected ? <div className="stage-sticky data-panel" id="lesson-data-panel"><DataStage key={selected.id} step={selected} manifest={book.manifest} motion={motionValue} /></div> : null} rightSticky={wide} label={`${unit.title} 절 ${lesson.index}`} />
      </div>}
      {stage === 2 && <DataExploration unit={unit} lesson={lesson} manifest={book.manifest} selectedId={selectedId} onSelect={chooseData} motion={motionValue} state={state} updateState={updateState} routines={routineLibrary} />}
      {stage === 3 && <>
        {lesson.refine ? <RefineTabs unit={unit} lesson={lesson} /> : <LessonActivity unit={unit} lesson={lesson} />}
        <DigitalResult lesson={lesson} state={state} updateState={updateState} questions={record.questions} />
        <LessonSummary items={lesson.summary} />
        <LessonQuestions unit={unit} lesson={lesson} selectedStepId={selected?.id} />
      </>}
    </section>
    <div className="lesson-flow-pagination" aria-label="단계 이동">
      <button type="button" className="button secondary" disabled={stage === 0} onClick={() => setStage((current) => Math.max(0, current - 1))}>이전 단계</button>
      <button
        type="button"
        className="button"
        aria-disabled={stage === LESSON_FLOW_STAGES.length - 1}
        onClick={() => { if (stage < LESSON_FLOW_STAGES.length - 1) setStage((current) => current + 1); }}
      >{stage === LESSON_FLOW_STAGES.length - 1 ? '마지막 단계' : '다음 단계'}</button>
      {stage === LESSON_FLOW_STAGES.length - 1 && <span className="hint" role="status">결과물은 이 기기에 저장됩니다.</span>}
    </div>
  </div>;
}
