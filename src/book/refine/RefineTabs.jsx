import { useRef } from 'react';
import { useBook, useUnitRecord } from '../BookContext.jsx';
import { routineForSlot } from '../../content-loader/routines.js';
import { selectedQuestions } from '../qft/questions.js';
import { emptyRefineState, canAdvance, canFinishRefine, finishRefine, resetAfterStart, startNextRound } from './refineModel.js';
import RefineSteps from './RefineSteps.jsx';

const TAB_NAMES = ['지도에서 보기', 'AI와 질문 넓히기', '지도로 점검하기', '내 질문 다듬기'];

function stateFor(record, lesson) {
  const saved = record.refineState?.[lesson.id] ?? {};
  const savedClosing = saved.closing ?? record.routineState?.[lesson.id]?.closing ?? {};
  const tab = Number(saved.tab ?? 1);
  return {
    ...emptyRefineState(),
    ...saved,
    tab,
    maxTab: saved.completedAt ? 4 : Number(saved.maxTab ?? tab),
    final: { ...emptyRefineState().final, ...(saved.final ?? {}) },
    closing: { ...emptyRefineState().closing, ...savedClosing },
  };
}

function hasTabTwoInput(state) {
  return Boolean(String(state.scale ?? '').trim() || String(state.aiMode ?? '').trim() || String(state.aiAnswer ?? '').trim()
    || Object.values(state.blanks ?? {}).some((value) => String(value ?? '').trim())
    || (state.candidates ?? []).some((candidate) => String(candidate.text ?? '').trim())
    || (state.copies ?? []).length || (state.aiOpenings ?? []).length);
}

const CHANGE_WARNING = '처음 질문이나 고른 나라를 바꾸면 탭 ②~④의 입력을 비우고 다시 잠급니다. 계속할까요?';

export default function RefineTabs({ unit, lesson }) {
  const { book } = useBook();
  const [record, update] = useUnitRecord(unit.id);
  const state = stateFor(record, lesson);
  const tabRefs = useRef([]);
  const priorityCount = selectedQuestions(record).length;
  const locked = state.completedAt != null;

  function updateState(change) {
    update((currentRecord) => {
      const currentState = stateFor(currentRecord, lesson);
      const nextState = typeof change === 'function' ? change(currentState) : { ...currentState, ...change };
      const routineState = currentRecord.routineState ?? {};
      const existingRoutine = routineState[lesson.id] ?? {};
      const closing = nextState.closing ?? {};
      const currentClosing = currentState.closing ?? {};
      const closingChanged = ['used', 'now'].some((key) => String(currentClosing[key] ?? '') !== String(closing[key] ?? ''));
      const hasClosingText = Boolean(String(closing.used ?? '').trim() || String(closing.now ?? '').trim());
      const existingClosingHasText = Boolean(String(existingRoutine.closing?.used ?? '').trim() || String(existingRoutine.closing?.now ?? '').trim());
      const nextRoutineState = hasClosingText || closingChanged || existingClosingHasText
        ? { ...routineState, [lesson.id]: { ...existingRoutine, closing: { used: closing.used ?? '', now: closing.now ?? '' } } }
        : routineState;
      return {
        ...currentRecord,
        routineState: nextRoutineState,
        refineState: { ...(currentRecord.refineState ?? {}), [lesson.id]: nextState },
      };
    });
  }

  function changeStart(values) {
    if (locked) return;
    const changesQuestion = ['startQuestionId', 'startText', 'startOrigin'].some((key) => key in values && values[key] !== state[key]);
    const shouldReset = changesQuestion && hasTabTwoInput(state);
    if (shouldReset && !window.confirm(CHANGE_WARNING)) return;
    updateState((current) => {
      const next = shouldReset ? resetAfterStart(current) : current;
      const noticed = Object.hasOwn(values, 'noticed') ? values.noticed : next.noticed ?? current.noticed;
      const existingBlank = values.blanks?.noticed ?? next.blanks?.noticed;
      const blankNoticed = existingBlank === undefined || existingBlank === current.noticed ? noticed : existingBlank;
      return {
        ...next,
        ...values,
        noticed,
        tab: 1,
        maxTab: shouldReset ? 1 : Math.max(1, current.maxTab ?? current.tab),
        blanks: { ...next.blanks, ...values.blanks, noticed: blankNoticed },
      };
    });
  }

  function changeCountries(countries) {
    if (locked) return;
    if (countries.length === state.countries.length && countries.every((country, index) => country.iso === state.countries[index]?.iso)) return;
    const shouldReset = hasTabTwoInput(state);
    if (shouldReset && !window.confirm(CHANGE_WARNING)) return;
    updateState((current) => {
      const next = shouldReset ? resetAfterStart(current) : current;
      return { ...next, countries, tab: 1, maxTab: shouldReset ? 1 : Math.max(1, current.maxTab ?? current.tab) };
    });
  }

  const opener = routineForSlot(book, lesson, 'opener');
  const inquiry = routineForSlot(book, lesson, 'inquiry');
  const evidenceRoutine = book.routines?.items?.['what-makes-you-say-that'] ?? null;
  const closing = routineForSlot(book, lesson, 'closing');
  const routines = [opener, inquiry, evidenceRoutine, closing];
  const maxTab = locked ? 4 : Math.max(1, state.maxTab ?? state.tab);

  function openTab(tab) {
    if (tab > maxTab) return;
    updateState((current) => ({ ...current, tab }));
  }

  function onTabKeyDown(event) {
    const enabledTabs = Array.from({ length: maxTab }, (_, index) => index + 1);
    const currentIndex = enabledTabs.indexOf(state.tab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % enabledTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + enabledTabs.length) % enabledTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = enabledTabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = enabledTabs[nextIndex];
    tabRefs.current[nextTab - 1]?.focus();
    openTab(nextTab);
  }

  function nextTab() {
    if (locked || state.tab > 3 || !canAdvance(state, state.tab, lesson.refine)) return;
    const next = state.tab + 1;
    updateState((current) => ({
      ...current,
      tab: next,
      maxTab: Math.max(current.maxTab ?? current.tab, next),
      ...(current.tab === 1 && current.blanks?.noticed === undefined
        ? { blanks: { ...current.blanks, noticed: current.noticed ?? '' } }
        : {}),
    }));
  }

  function finish() {
    if (locked) return;
    update((currentRecord) => {
      const currentState = stateFor(currentRecord, lesson);
      if (!canFinishRefine(currentState, lesson.refine)) return currentRecord;
      const result = finishRefine(currentRecord, lesson, currentState);
      return { ...result.record, refineState: { ...(result.record.refineState ?? {}), [lesson.id]: result.state } };
    });
  }

  function nextRound() {
    updateState((current) => startNextRound(current));
  }

  return (
    <section className="refine-activity" aria-labelledby={`refine-title-${lesson.id}`}>
      <h2 id={`refine-title-${lesson.id}`}>{lesson.refine.title}</h2>
      <div className="refine-progress" aria-live="polite">{state.tab} / 4</div>
      <div className="refine-tabs" role="tablist" aria-label={lesson.refine.title} onKeyDown={onTabKeyDown}>
        {TAB_NAMES.map((name, index) => {
          const tab = index + 1;
          const isLocked = tab > maxTab;
          return (
            <button
              className="refine-tab"
              id={`refine-tab-${lesson.id}-${tab}`}
              key={name}
              type="button"
              role="tab"
              aria-selected={state.tab === tab}
              aria-controls={`refine-panel-${lesson.id}`}
              aria-disabled={isLocked}
              disabled={isLocked}
              tabIndex={state.tab === tab ? 0 : -1}
              ref={(element) => { tabRefs.current[index] = element; }}
              onClick={() => openTab(tab)}
            >
              <span aria-hidden="true">{['①', '②', '③', '④'][index]}</span> {name}
            </button>
          );
        })}
      </div>
      <div
        id={`refine-panel-${lesson.id}`}
        className="refine-tabpanel"
        role="tabpanel"
        aria-labelledby={`refine-tab-${lesson.id}-${state.tab}`}
        tabIndex="0"
      >
        <RefineSteps
          unit={unit}
          lesson={lesson}
          record={record}
          state={state}
          readonly={locked}
          routine={routines[state.tab - 1]}
          changeStart={changeStart}
          changeCountries={changeCountries}
          updateState={updateState}
          onNext={nextTab}
          onFinish={finish}
          onNextRound={nextRound}
          priorityCount={priorityCount}
        />
      </div>
    </section>
  );
}
