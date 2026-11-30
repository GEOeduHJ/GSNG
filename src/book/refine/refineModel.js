import { newQuestion, questionText, reviseQuestion, selectedQuestions } from '../qft/questions.js';

export const ANSWERABLE = [
  { value: 'yes', label: '답할 수 있음' },
  { value: 'partial', label: '일부만' },
  { value: 'other', label: '다른 자료 필요' },
];

export const MAP_MATCH = [
  { value: 'match', label: '맞음' },
  { value: 'differ', label: '다름' },
  { value: 'none', label: 'AI가 수치를 말하지 않음' },
];

export const CHANGE_OPTIONS = [
  '장소가 구체화되었다',
  '공간 규모가 분명해졌다',
  '필요한 자료가 드러났다',
];

export function emptyRefineState() {
  return {
    tab: 1,
    maxTab: 1,
    countries: [],
    startQuestionId: null,
    startText: '',
    startOrigin: '',
    noticed: '',
    blanks: {},
    scale: '',
    copies: [],
    aiOpenings: [],
    aiMode: '',
    aiAnswer: '',
    candidates: [],
    final: { text: '', changes: [], other: '', otherSelected: false },
    closing: { used: '', now: '' },
    nextQuestion: '',
    nextQuestionId: null,
    addToPriority: false,
    completedAt: null,
    finalQuestionId: null,
    rounds: [],
  };
}

const textLength = (value) => String(value ?? '').replace(/\s/gu, '').length;

function blankValuesValid(state, config) {
  const blanks = config?.prompt?.blanks ?? [];
  if (!blanks.length) return false;
  return blanks.every((blank) => {
    const value = String(state?.blanks?.[blank.id] ?? '').trim();
    const example = String(blank.example ?? '').replace(/^\(예시\)\s*/u, '').trim();
    return textLength(value) >= 10 && value !== example;
  });
}

export function canCopy(state, config) {
  return blankValuesValid(state, config) && Boolean(String(state?.scale ?? '').trim());
}

export function canAdvance(state, tab, config) {
  if (tab === 1) {
    const minimum = Number(config?.countries?.min ?? 0);
    return (state?.countries?.length ?? 0) >= minimum
      && Boolean(String(state?.startText ?? '').trim())
      && textLength(state?.noticed) >= 10;
  }

  if (tab === 2) {
    if (!canCopy(state, config)) return false;
    if (state?.aiMode === 'ai') return textLength(state.aiAnswer) >= 20;
    if (state?.aiMode === 'none') return (state.candidates ?? []).filter((candidate) => String(candidate?.text ?? '').trim()).length >= 2;
    return false;
  }

  if (tab === 3) {
    return (state?.candidates ?? []).filter((candidate) => Boolean(String(candidate?.text ?? '').trim())
      && Boolean(candidate?.answerable)
      && textLength(candidate?.reason) >= 10).length >= 2;
  }

  return false;
}

function mapValue(country) {
  const value = Number(country?.value);
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : String(country?.value ?? '');
}

export function buildPrompt(config, state) {
  const prompt = config?.prompt ?? {};
  const blanks = new Map((prompt.blanks ?? []).map((blank) => [blank.id, blank]));
  const guess = blanks.get('guess');
  const guessText = `${guess?.lead ? `${guess.lead} ` : ''}${state?.blanks?.guess ?? ''}${guess?.tail ? ` ${guess.tail}` : ''}`.trim();
  const countryText = (state?.countries ?? []).map((country) => `${country.name} ${mapValue(country)}`).join(', ');
  const parts = [
    { text: `[역할] ${prompt.role ?? ''}`, kind: 'auto' },
    { text: `[내 질문] ${state?.startText ?? ''}`, kind: 'auto' },
    { text: `[자료] ${prompt.dataLine ?? ''}`, kind: 'auto' },
    { text: `[지도에서 고른 나라와 값] ${countryText}`, kind: 'auto' },
    { text: `[내가 주목한 차이] ${state?.blanks?.noticed ?? state?.noticed ?? ''}`, kind: 'student' },
    { text: `[내 예상] ${guessText}`, kind: 'student' },
    { text: `[살펴볼 공간 규모] ${state?.scale ?? ''}`, kind: 'student' },
    { text: `[요청] ${prompt.request ?? ''}`, kind: 'auto' },
    { text: `[조건] ${prompt.conditions ?? ''}`, kind: 'auto' },
  ];
  return { text: parts.map((part) => part.text).join('\n'), parts };
}

const CANDIDATE_START = /^\s*(?:(?:\d+)[.)]|[0-9]\uFE0F?\u20E3|질문\s*\d+\s*[:：]|[-*•])\s*(.*?)\s*$/u;

function cleanCandidateText(text) {
  return String(text ?? '').replace(/\*\*/gu, '').trim();
}

function candidateStart(line) {
  const clean = String(line ?? '').trim().replace(/^#{1,6}\s*/u, '').replace(/^\*\*/u, '').replace(/\*\*$/u, '').trim();
  const match = CANDIDATE_START.exec(clean);
  return match ? cleanCandidateText(match[1]) : null;
}

function neededMaterial(line) {
  const clean = String(line ?? '').trim()
    .replace(/^[-*•]\s+/u, '')
    .replace(/\*\*/gu, '')
    .replace(/^\(\s*/u, '')
    .replace(/\s*\)\s*$/u, '')
    .trim();
  const match = /^필요한\s*자료\s*[:：]\s*(.*?)\s*$/u.exec(clean);
  return match ? `필요한 자료: ${match[1]}` : null;
}

export function splitCandidates(aiAnswer) {
  const answer = String(aiAnswer ?? '').trim();
  if (!answer) return [];
  const lines = answer.split(/\r?\n/u);
  const starts = lines.map(candidateStart);
  if (!starts.some(Boolean)) return [answer];

  const candidates = [];
  let current = null;
  for (let index = 0; index < lines.length; index += 1) {
    const material = neededMaterial(lines[index]);
    if (current && material) {
      current.push(material);
      continue;
    }
    const match = starts[index];
    if (match) {
      if (current) candidates.push(current.join('\n').trim());
      current = [match];
      continue;
    }
  }
  if (current) candidates.push(current.join('\n').trim());
  return candidates.filter(Boolean).slice(0, 3);
}

function normalizeQuestion(text) {
  return String(text ?? '')
    .split(/\r?\n/u)
    .filter((line) => !/^\s*필요한 자료\s*[:：]/u.test(line))
    .join('\n')
    .replace(/[\s\p{P}]/gu, '');
}

export function isVerbatim(text, others = []) {
  const normalized = normalizeQuestion(text);
  return Boolean(normalized) && others.some((other) => normalized === normalizeQuestion(other));
}

export function resetAfterStart(state) {
  return {
    ...emptyRefineState(),
    tab: 1,
    countries: [...(state?.countries ?? [])],
    startQuestionId: state?.startQuestionId ?? null,
    startText: state?.startText ?? '',
    startOrigin: state?.startOrigin ?? '',
    noticed: state?.noticed ?? '',
    finalQuestionId: state?.finalQuestionId ?? null,
    nextQuestionId: state?.nextQuestionId ?? null,
    rounds: [...(state?.rounds ?? [])],
  };
}

function nextId(prefix) {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function finalChanges(state) {
  const choices = Array.isArray(state?.final?.changes) ? state.final.changes : [];
  const other = String(state?.final?.other ?? '').trim();
  return [...choices, ...(other ? [other] : [])];
}

function finishEvidence(record, lesson, state, questionId) {
  let evidence = Array.isArray(record.evidence) ? [...record.evidence] : [];
  for (const candidate of state.candidates ?? []) {
    if (!['yes', 'partial'].includes(candidate.answerable) || !String(candidate.reason ?? '').trim()) continue;
    const candidateId = String(candidate.id ?? nextId('refine-candidate'));
    const sourceRef = { kind: 'refine', lessonId: lesson.id, candidateId };
    const entry = {
      id: nextId('evidence'),
      questionId,
      lessonId: lesson.id,
      stepId: candidate.stepIds?.[0] ?? null,
      note: String(candidate.reason).trim(),
      sourceRef,
    };
    const existingIndex = evidence.findIndex((item) => item.questionId === questionId
      && item.sourceRef?.kind === 'refine'
      && item.sourceRef.lessonId === lesson.id
      && item.sourceRef.candidateId === candidateId);
    if (existingIndex >= 0) evidence[existingIndex] = { ...evidence[existingIndex], ...entry, id: evidence[existingIndex].id };
    else evidence.push(entry);
  }
  return evidence;
}

function finishQuestion(record, lesson, state, now) {
  const changes = finalChanges(state);
  const origin = state.aiMode === 'ai' ? 'external-ai' : 'student';
  const reason = changes.join(', ') || '질문을 구체화했다';
  let nextRecord = record;
  let finalQuestionId = state.finalQuestionId;

  if (!finalQuestionId) {
    const question = {
      ...newQuestion(state.final?.text, { fromLessonId: lesson.id, origin }),
      refinedFrom: { questionId: state.startQuestionId ?? null, text: state.startText ?? '', origin: state.startOrigin ?? '' },
      refineChanges: changes,
    };
    if (state.addToPriority && selectedQuestions(record).length < 3) question.selected = true;
    finalQuestionId = question.id;
    nextRecord = { ...record, questions: [...(record.questions ?? []), question] };
  } else {
    nextRecord = reviseQuestion(record, { questionId: finalQuestionId, after: state.final?.text, reason, source: origin }, now);
    nextRecord = {
      ...nextRecord,
      questions: (nextRecord.questions ?? []).map((question) => question.id === finalQuestionId
        ? {
          ...question,
          refineChanges: changes,
          ...(state.addToPriority && !question.selected && selectedQuestions(nextRecord).length < 3 ? { selected: true } : {}),
        }
        : question),
    };
  }

  const evidence = finishEvidence(nextRecord, lesson, state, finalQuestionId);
  nextRecord = { ...nextRecord, evidence };

  const closing = state.closing ?? state.routineState?.[lesson.id]?.closing;
  if (closing && (String(closing.used ?? '').trim() || String(closing.now ?? '').trim())) {
    const routineState = nextRecord.routineState ?? {};
    const lessonRoutine = routineState[lesson.id] ?? {};
    nextRecord = {
      ...nextRecord,
      routineState: { ...routineState, [lesson.id]: { ...lessonRoutine, closing: { used: closing.used ?? '', now: closing.now ?? '' } } },
    };
  }

  let nextQuestionId = state.nextQuestionId ?? null;
  const nextQuestionText = String(state.nextQuestion ?? '').trim();
  if (nextQuestionText.length >= 4) {
    const existingNextQuestion = (nextRecord.questions ?? []).find((question) => question.id === nextQuestionId
      && question.fromLessonId === lesson.id && questionText(question) === nextQuestionText)
      ?? (nextRecord.questions ?? []).find((question) => question.fromLessonId === lesson.id && questionText(question) === nextQuestionText);
    if (existingNextQuestion) nextQuestionId = existingNextQuestion.id;
    else {
      const question = newQuestion(nextQuestionText, { fromLessonId: lesson.id, origin: 'student' });
      nextQuestionId = question.id;
      nextRecord = { ...nextRecord, questions: [...nextRecord.questions, question] };
    }
  }

  return {
    record: nextRecord,
    state: { ...state, completedAt: now.toISOString(), finalQuestionId, nextQuestionId },
  };
}

export function finishRefine(record, lesson, state, now = new Date()) {
  return finishQuestion(record, lesson, state, now);
}

export function canFinishRefine(state, config) {
  const text = String(state?.final?.text ?? '').trim();
  const changes = Array.isArray(state?.final?.changes) ? state.final.changes : [];
  const other = String(state?.final?.other ?? '').trim();
  return canAdvance(state, 1, config)
    && canAdvance(state, 2, config)
    && canAdvance(state, 3, config)
    && Boolean(text)
    && !isVerbatim(text, [state?.startText, ...(state?.candidates ?? []).map((candidate) => candidate?.text)])
    && (changes.length > 0 || other.length > 0);
}

export function startNextRound(state) {
  const { rounds = [], ...currentRound } = state;
  return {
    ...emptyRefineState(),
    tab: 1,
    countries: [...(state.countries ?? [])],
    startQuestionId: state.finalQuestionId ?? null,
    startText: state.final?.text ?? '',
    startOrigin: 'refine',
    nextQuestionId: state.nextQuestionId ?? null,
    finalQuestionId: state.finalQuestionId ?? null,
    rounds: [...rounds, currentRound],
  };
}
