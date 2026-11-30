import { useEffect, useRef, useState } from 'react';
import { Caption } from '../lesson/DataStage.jsx';
import { useBook } from '../BookContext.jsx';
import DataMap from '../../viz/DataMap.jsx';
import { BASE_MAP_URL, countryOptions, formatValue } from '../../viz/mapData.js';
import { useJson } from '../../viz/useJson.js';
import { questionText, selectedQuestions } from '../qft/questions.js';
import { routineForSlot } from '../../content-loader/routines.js';
import { ANSWERABLE, CHANGE_OPTIONS, MAP_MATCH, buildPrompt, canAdvance, canCopy, canFinishRefine, isVerbatim, splitCandidates } from './refineModel.js';

function idForCandidate(text, index, lessonId) {
  const compact = String(text ?? '').trim().toLowerCase().replace(/[\s\p{P}]/gu, '');
  let hash = 2166136261;
  for (const character of compact) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return compact ? `ai-${(hash >>> 0).toString(36)}-${index + 1}` : `manual-${lessonId}-${index + 1}`;
}

const blankCandidate = (id, text = '') => ({ id, text, answerable: '', stepIds: [], mapMatch: '', reason: '' });

function nextManualCandidateId(lessonId, candidates) {
  const ids = new Set((candidates ?? []).map((candidate) => candidate.id));
  let number = 1;
  while (ids.has(`manual-${lessonId}-${number}`)) number += 1;
  return `manual-${lessonId}-${number}`;
}

function RoutineHeading({ routine, extra }) {
  if (!routine?.name) return extra ? <h3>{extra}</h3> : null;
  return <h3 className="refine-routine">생각 루틴 · {routine.name} ({routine.nameKo}){extra && <> · {extra}</>}</h3>;
}

function MapPanel({ step, manifest, selectable = false, selected = [], onSelectCountry, inspectable = false, onInspectCountry }) {
  if (!step) return null;
  const fallback = <div className="figure-alt"><p>{step.alt}</p></div>;
  return (
    <figure className="figure refine-map">
      <DataMap url={step.data} config={step.config} alt={step.alt} fallback={fallback} selectable={selectable} selected={selected} onSelectCountry={onSelectCountry} inspectable={inspectable} onInspectCountry={onInspectCountry} />
      <Caption step={step} manifest={manifest} />
    </figure>
  );
}

function TextField({ label, value, onChange, disabled, rows = 2, id }) {
  const inputId = id ?? `refine-${label.replace(/\s/gu, '-')}`;
  return <><label htmlFor={inputId}>{label}</label><textarea id={inputId} rows={rows} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value)} /></>;
}

function TabOne({ lesson, record, state, readonly, routine, changeStart, changeCountries, onNext }) {
  const { book } = useBook();
  const mapStep = lesson.steps.find((step) => step.id === lesson.refine.mapStep);
  const { data } = useJson(BASE_MAP_URL, mapStep?.data);
  const [base, payload] = data ?? [];
  const options = data ? countryOptions(base, payload) : [];
  const [countryToAdd, setCountryToAdd] = useState('');
  const [countryNotice, setCountryNotice] = useState('');
  const noticeTimeoutRef = useRef(null);
  const choices = selectedQuestions(record);
  const opener = routineForSlot(book, lesson, 'opener');
  const wonderId = opener?.steps?.find((step) => step.toQuestion)?.id;
  const wonder = record.routineState?.[lesson.id]?.opener?.[wonderId] ?? '';
  const isWonder = !state.startQuestionId && state.startOrigin === 'routine';
  const isNew = !state.startQuestionId && !isWonder;
  const selectedIsos = state.countries.map((country) => country.iso);

  useEffect(() => () => {
    if (noticeTimeoutRef.current) clearTimeout(noticeTimeoutRef.current);
  }, []);

  function showCountryNotice(message) {
    if (noticeTimeoutRef.current) clearTimeout(noticeTimeoutRef.current);
    setCountryNotice(message);
    noticeTimeoutRef.current = setTimeout(() => {
      setCountryNotice('');
      noticeTimeoutRef.current = null;
    }, 2500);
  }

  function addCountry(iso) {
    if (readonly) return;
    const option = options.find((item) => item.iso === iso);
    if (!option || option.value == null) return;
    if (state.countries.some((country) => country.iso === iso)) {
      showCountryNotice('이미 고른 나라입니다');
      return;
    }
    const maxCountries = Number(lesson.refine.countries.max ?? 3);
    if (state.countries.length >= maxCountries) {
      showCountryNotice(`최대 ${maxCountries}개까지 고를 수 있습니다`);
      return;
    }
    if (noticeTimeoutRef.current) clearTimeout(noticeTimeoutRef.current);
    noticeTimeoutRef.current = null;
    setCountryNotice('');
    changeCountries([...state.countries, { iso, name: option.name, value: option.value, year: payload?.year ?? null }]);
  }

  function removeCountry(iso) {
    if (readonly) return;
    changeCountries(state.countries.filter((country) => country.iso !== iso));
  }

  function addSelectedCountry() {
    if (!countryToAdd) return;
    addCountry(countryToAdd);
    setCountryToAdd('');
  }

  function updateNoticed(value) {
    changeStart({ noticed: value });
  }

  function chooseQuestion(question) {
    changeStart({ startQuestionId: question.id, startText: questionText(question), startOrigin: question.origin ?? 'student' });
  }

  return (
    <div className="refine-step">
      <RoutineHeading routine={routine} />
      <div className="refine-map-layout">
        <MapPanel step={mapStep} manifest={book.manifest} selectable selected={selectedIsos} onSelectCountry={addCountry} />
        <div className="refine-country-picker">
          <label htmlFor={`refine-country-${lesson.id}`}>나라 목록</label>
          <div className="refine-country-controls">
            <select id={`refine-country-${lesson.id}`} value={countryToAdd} disabled={readonly} onChange={(event) => setCountryToAdd(event.target.value)}>
              <option value="">나라를 선택하세요</option>
              {options.map((option) => <option key={option.iso} value={option.iso} disabled={option.value == null || selectedIsos.includes(option.iso)}>
                {option.name} · {formatValue(option.value, mapStep.config?.unit)}
              </option>)}
            </select>
            <button className="button secondary" type="button" disabled={readonly || !countryToAdd || state.countries.length >= lesson.refine.countries.max} onClick={addSelectedCountry}>나라 고르기</button>
          </div>
          <p className="hint">자료 없음인 나라는 고를 수 없습니다.</p>
          {countryNotice && <p className="notice" role="status">{countryNotice}</p>}
          <ul className="refine-country-list" aria-label="지도에서 고른 나라와 값">
            {state.countries.map((country) => <li key={country.iso}>
              {country.name} {formatValue(country.value, mapStep.config?.unit)}
              <button className="text-button" type="button" disabled={readonly} aria-label={`${country.name} 빼기`} onClick={() => removeCountry(country.iso)}>빼기</button>
            </li>)}
          </ul>
        </div>
      </div>
      <fieldset>
        <legend>처음 질문</legend>
        <p className="hint">여는 쪽에서 고른 질문</p>
        {choices.map((question) => <label className="choice" key={question.id}>
          <input type="radio" name={`refine-start-${lesson.id}`} aria-label={questionText(question)} checked={state.startQuestionId === question.id} disabled={readonly} onChange={() => chooseQuestion(question)} />
          {questionText(question)}
        </label>)}
        {state.startOrigin === 'refine' && state.startQuestionId && !choices.some((question) => question.id === state.startQuestionId) && <label className="choice">
          <input type="radio" name={`refine-start-${lesson.id}`} aria-label="앞 회차의 최종 질문" checked disabled={readonly} readOnly />앞 회차의 최종 질문: {state.startText}
        </label>}
        {wonder && <label className="choice">
          <input type="radio" name={`refine-start-${lesson.id}`} aria-label="생각 열기 「궁금한 것」 응답" checked={isWonder} disabled={readonly} onChange={() => changeStart({ startQuestionId: null, startText: wonder, startOrigin: 'routine' })} />
          생각 열기 「궁금한 것」 응답: {wonder}
        </label>}
        <label className="choice">
          <input type="radio" name={`refine-start-${lesson.id}`} checked={isNew} disabled={readonly} onChange={() => changeStart({ startQuestionId: null, startText: '', startOrigin: 'student' })} />새로 쓰기
        </label>
        {isNew && <TextField label="새 질문" value={state.startText} disabled={readonly} onChange={(value) => changeStart({ startQuestionId: null, startText: value, startOrigin: 'student' })} />}
      </fieldset>
      <TextField label="지도에서 주목한 점" value={state.noticed} disabled={readonly} onChange={updateNoticed} />
      {!readonly && <p className="row-actions"><button className="button" type="button" disabled={!canAdvance(state, 1, lesson.refine)} onClick={onNext}>다음 단계</button></p>}
    </div>
  );
}

function PromptPreview({ config, state }) {
  const prompt = buildPrompt(config, state);
  return <div className="refine-prompt-preview" aria-label="프롬프트 미리보기">
    {prompt.parts.map((part, index) => <p key={index}>{part.kind === 'student' ? <mark>{part.text}</mark> : part.text}</p>)}
  </div>;
}

function TabTwo({ lesson, state, readonly, routine, updateState, onNext }) {
  const [copyFallback, setCopyFallback] = useState(false);
  const promptRef = useRef(null);
  const prompt = buildPrompt(lesson.refine, state).text;
  const promptBlanks = lesson.refine.prompt.blanks ?? [];

  async function copyPrompt() {
    if (readonly) return;
    const copiedAt = new Date().toISOString();
    updateState((current) => ({ ...current, copies: [...current.copies, copiedAt] }));
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(prompt);
      setCopyFallback(false);
    } catch {
      setCopyFallback(true);
      promptRef.current?.select();
    }
  }

  function setAiAnswer(value) {
    const candidates = splitCandidates(value).map((text, index) => blankCandidate(idForCandidate(text, index, lesson.id), text));
    updateState((current) => ({ ...current, aiMode: 'ai', aiAnswer: value, candidates }));
  }

  function setManualCandidate(index, text) {
    updateState((current) => {
      const candidates = [...current.candidates];
      while (candidates.length <= index) candidates.push(blankCandidate(nextManualCandidateId(lesson.id, candidates)));
      candidates[index] = { ...candidates[index], text };
      return { ...current, candidates };
    });
  }

  function chooseAiFree() {
    updateState((current) => ({ ...current, aiMode: 'none', aiAnswer: '', candidates: [] }));
  }

  return (
    <div className="refine-step">
      <RoutineHeading routine={routine} extra="공간 규모" />
      <div className="refine-prompt-fields">
        {promptBlanks.map((blank) => <TextField
          key={blank.id}
          label={blank.label}
          value={state.blanks?.[blank.id] ?? (blank.id === 'noticed' ? state.noticed : '')}
          disabled={readonly}
          onChange={(value) => updateState((current) => ({ ...current, blanks: { ...current.blanks, [blank.id]: value } }))}
        />)}
      </div>
      <fieldset>
        <legend>살펴볼 공간 규모</legend>
        {(lesson.refine.scales ?? []).map((scale) => <label className="choice" key={scale}>
          <input type="radio" name={`refine-scale-${lesson.id}`} value={scale} checked={state.scale === scale} disabled={readonly} onChange={() => updateState((current) => ({ ...current, scale }))} />{scale}
        </label>)}
      </fieldset>
      <PromptPreview config={lesson.refine} state={state} />
      <div className="row-actions refine-actions">
        <button className="button" type="button" disabled={readonly || !canCopy(state, lesson.refine)} onClick={copyPrompt}>프롬프트 복사</button>
        <a role="link" className={readonly ? 'is-disabled' : undefined} href={readonly ? undefined : lesson.refine.aiLink.url} target="_blank" rel="noreferrer noopener" aria-disabled={readonly} tabIndex={readonly ? -1 : undefined} onClick={(event) => {
          if (readonly) {
            event.preventDefault();
            return;
          }
          updateState((current) => ({ ...current, aiOpenings: [...current.aiOpenings, new Date().toISOString()] }));
        }}>
          {lesson.refine.aiLink.label} 열기(새 창)
        </a>
      </div>
      <p className="hint">학교에서 안내한 계정으로만 씁니다</p>
      <textarea
        ref={promptRef}
        className={copyFallback ? 'refine-copy-text' : 'refine-copy-text visually-hidden'}
        aria-label="직접 복사할 프롬프트"
        readOnly
        value={prompt}
        onFocus={(event) => event.currentTarget.select()}
      />
      {copyFallback && <p className="notice" role="status">직접 복사하세요</p>}
      <label className="choice refine-ai-free">
        <input type="radio" name={`refine-mode-${lesson.id}`} checked={state.aiMode === 'none'} disabled={readonly} onChange={chooseAiFree} />AI 없이 진행
      </label>
      {state.aiMode !== 'none' ? <TextField label="AI 답 붙여 넣기" value={state.aiAnswer} disabled={readonly} rows={5} onChange={setAiAnswer} /> : <div className="refine-manual-candidates">
        {[0, 1, 2].map((index) => <TextField
          key={index}
          label={`직접 쓴 후보 질문 ${index + 1}`}
          value={state.candidates[index]?.text ?? ''}
          disabled={readonly}
          onChange={(value) => setManualCandidate(index, value)}
        />)}
      </div>}
      {!readonly && <p className="row-actions"><button className="button" type="button" disabled={!canAdvance(state, 2, lesson.refine)} onClick={onNext}>다음 단계</button></p>}
    </div>
  );
}

function TabThree({ lesson, state, readonly, routine, updateState, onNext }) {
  const { book } = useBook();
  const mapStep = lesson.steps.find((step) => step.id === lesson.refine.mapStep);
  const { data } = useJson(BASE_MAP_URL, mapStep?.data);
  const [base, payload] = data ?? [];
  const countryValues = data ? countryOptions(base, payload) : [];
  const [inspectedCountry, setInspectedCountry] = useState(null);

  function changeCandidate(index, change) {
    updateState((current) => ({
      ...current,
      candidates: current.candidates.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, ...change } : candidate),
    }));
  }

  function addCandidate() {
    updateState((current) => ({ ...current, candidates: [...current.candidates, blankCandidate(nextManualCandidateId(lesson.id, current.candidates))] }));
  }

  function inspectCountry(iso) {
    const country = countryValues.find((item) => item.iso === iso);
    if (country) setInspectedCountry(country);
  }

  function removeCandidate(index) {
    updateState((current) => ({ ...current, candidates: current.candidates.filter((_, candidateIndex) => candidateIndex !== index) }));
  }

  return (
    <div className="refine-step">
      <RoutineHeading routine={routine} />
      <MapPanel step={mapStep} manifest={book.manifest} inspectable onInspectCountry={setInspectedCountry} />
      <div className="refine-country-inspector">
        <label htmlFor={`refine-country-inspect-${lesson.id}`}>나라 값 확인 목록</label>
        <select id={`refine-country-inspect-${lesson.id}`} value={inspectedCountry?.iso ?? ''} onChange={(event) => inspectCountry(event.target.value)}>
          <option value="">나라를 선택하세요</option>
          {countryValues.map((country) => <option key={country.iso} value={country.iso}>{country.name} · {formatValue(country.value, mapStep.config?.unit)}</option>)}
        </select>
        {inspectedCountry && <p className="notice" role="status">{inspectedCountry.name} {formatValue(inspectedCountry.value, mapStep.config?.unit)}</p>}
      </div>
      <div className="refine-candidate-list">
        {(state.candidates ?? []).map((candidate, index) => (
          <fieldset className="refine-candidate" key={candidate.id}>
            <legend>후보 질문 {index + 1}</legend>
            <TextField label={`후보 질문 ${index + 1}`} value={candidate.text} disabled={readonly} onChange={(text) => changeCandidate(index, { text })} />
            {!readonly && <p className="row-actions"><button className="text-button" type="button" onClick={() => removeCandidate(index)}>후보 지우기 {index + 1}</button></p>}
            <fieldset>
              <legend>이 절의 자료로 답할 수 있나요</legend>
              {ANSWERABLE.map((option) => <label className="choice" key={option.value}>
                <input type="radio" name={`answerable-${lesson.id}-${candidate.id}`} value={option.value} checked={candidate.answerable === option.value} disabled={readonly} onChange={() => changeCandidate(index, { answerable: option.value })} />{option.label}
              </label>)}
            </fieldset>
            <fieldset>
              <legend>근거가 될 자료</legend>
              {lesson.refine.checkSteps.map((stepId) => {
                const step = lesson.steps.find((item) => item.id === stepId);
                if (!step) return null;
                return <label className="choice" key={stepId}>
                  <input type="checkbox" checked={(candidate.stepIds ?? []).includes(stepId)} disabled={readonly} onChange={(event) => changeCandidate(index, {
                    stepIds: event.target.checked ? [...(candidate.stepIds ?? []), stepId] : (candidate.stepIds ?? []).filter((id) => id !== stepId),
                  })} />{step.label || step.caption}
                </label>;
              })}
            </fieldset>
            {state.aiMode === 'ai' && <fieldset>
              <legend>AI가 말한 나라·수치와 지도 비교</legend>
              {MAP_MATCH.map((option) => <label className="choice" key={option.value}>
                <input type="radio" name={`map-match-${lesson.id}-${candidate.id}`} value={option.value} checked={candidate.mapMatch === option.value} disabled={readonly} onChange={() => changeCandidate(index, { mapMatch: option.value })} />{option.label}
              </label>)}
            </fieldset>}
            <TextField id={`refine-reason-${lesson.id}-${candidate.id}`} label="그렇게 판단한 근거" value={candidate.reason} disabled={readonly} onChange={(reason) => changeCandidate(index, { reason })} />
          </fieldset>
        ))}
      </div>
      {!readonly && state.candidates.length < 3 && <p className="row-actions"><button className="button secondary" type="button" onClick={addCandidate}>후보 더하기</button></p>}
      {!readonly && <p className="row-actions"><button className="button" type="button" disabled={!canAdvance(state, 3, lesson.refine)} onClick={onNext}>다음 단계</button></p>}
    </div>
  );
}

function TabFour({ lesson, state, readonly, routine, updateState, onFinish, onNextRound, priorityCount, finalQuestionSelected }) {
  const text = state.final?.text ?? '';
  const copiedQuestion = isVerbatim(text, [state.startText, ...(state.candidates ?? []).map((candidate) => candidate.text)]);
  const changes = state.final?.changes ?? [];
  const canFinish = canFinishRefine(state, lesson.refine);
  const priorityFull = priorityCount >= 3 && !finalQuestionSelected;

  function setFinal(change) {
    updateState((current) => ({ ...current, final: { ...current.final, ...change } }));
  }

  return (
    <div className="refine-step">
      <RoutineHeading routine={routine} />
      <div className="refine-question-flow">
        <section><h3>처음 질문</h3><p>{state.startText}</p></section>
        <section><h3>후보 질문</h3>
          <ul>{(state.candidates ?? []).map((candidate) => <li key={candidate.id}>
            <p>{candidate.text}</p>
            {candidate.answerable && <p>판단: {ANSWERABLE.find((item) => item.value === candidate.answerable)?.label}</p>}
            {candidate.stepIds?.length > 0 && <p>근거 자료: {candidate.stepIds.map((stepId) => {
              const step = lesson.steps.find((item) => item.id === stepId);
              return step?.label || step?.caption;
            }).filter(Boolean).join(' · ')}</p>}
            {state.aiMode === 'ai' && candidate.mapMatch && <p>지도 대조: {MAP_MATCH.find((item) => item.value === candidate.mapMatch)?.label}</p>}
            {candidate.reason && <p>판단 근거: {candidate.reason}</p>}
            {!readonly && <button className="button secondary" type="button" onClick={() => setFinal({ text: candidate.text })}>후보를 바탕으로 고쳐 쓰기</button>}
          </li>)}</ul>
        </section>
      </div>
      <p className="hint">처음 질문은 바뀌지 않고, 최종 질문은 새 질문으로 저장됩니다</p>
      <TextField label="최종 질문" value={text} disabled={readonly} onChange={(value) => setFinal({ text: value })} />
      {copiedQuestion && <p className="notice" role="status">처음 질문이나 후보 질문과 같은 문장은 저장할 수 없습니다.</p>}
      <fieldset>
        <legend>무엇이 더 구체적이 되었나요</legend>
        {CHANGE_OPTIONS.map((option) => <label className="choice" key={option}>
          <input type="checkbox" checked={changes.includes(option)} disabled={readonly} onChange={(event) => setFinal({ changes: event.target.checked ? [...changes, option] : changes.filter((item) => item !== option) })} />{option}
        </label>)}
        <label className="choice"><input type="checkbox" aria-label="기타(직접 쓰기)" checked={Boolean(state.final?.otherSelected || state.final?.other)} disabled={readonly} onChange={(event) => setFinal({ otherSelected: event.target.checked, other: event.target.checked ? state.final?.other ?? '' : '' })} />기타(직접 쓰기)</label>
        {Boolean(state.final?.otherSelected || state.final?.other) && <TextField label="기타" value={state.final.other} disabled={readonly} onChange={(value) => setFinal({ other: value })} />}
      </fieldset>
      <div className="refine-reflection">
        <h3>예전 생각·지금 생각</h3>
        <TextField label="예전 생각" value={state.closing?.used} disabled={readonly} onChange={(used) => updateState((current) => ({ ...current, closing: { ...current.closing, used } }))} />
        <TextField label="지금 생각" value={state.closing?.now} disabled={readonly} onChange={(now) => updateState((current) => ({ ...current, closing: { ...current.closing, now } }))} />
      </div>
      <TextField label="다음에 탐구할 질문" value={state.nextQuestion} disabled={readonly} onChange={(nextQuestion) => updateState((current) => ({ ...current, nextQuestion }))} />
      <label className="choice refine-priority-choice">
        <input type="checkbox" aria-label="중단원 중심 질문에 더하기" checked={Boolean(state.addToPriority || finalQuestionSelected)} disabled={readonly || priorityFull} onChange={(event) => updateState((current) => ({ ...current, addToPriority: event.target.checked }))} />중단원 중심 질문에 더하기
      </label>
      {readonly && finalQuestionSelected && <p className="notice" role="status">중단원 중심 질문에 더했습니다</p>}
      {priorityFull && <p className="hint">여는 쪽에서 하나를 빼면 더할 수 있습니다</p>}
      {readonly ? <>
        <p className="hint">마무리 쪽 「학습 중 생긴 질문」과 「질문 다시 다듬기」에서 다시 볼 수 있습니다</p>
        <p className="row-actions"><button className="button" type="button" onClick={onNextRound}>한 번 더 다듬기</button></p>
      </> : <p className="row-actions"><button className="button" type="button" disabled={!canFinish} onClick={onFinish}>이 절 마치기</button></p>}
    </div>
  );
}

export default function RefineSteps(props) {
  const { lesson, state } = props;
  if (state.tab === 1) return <TabOne {...props} />;
  if (state.tab === 2) return <TabTwo {...props} />;
  if (state.tab === 3) return <TabThree {...props} />;
  const finalQuestionSelected = (props.record.questions ?? []).some((question) => question.id === state.finalQuestionId && question.selected);
  return <TabFour {...props} finalQuestionSelected={finalQuestionSelected} />;
}
