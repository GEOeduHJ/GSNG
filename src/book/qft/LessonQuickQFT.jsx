import { useState } from 'react';
import { useUnitRecord } from '../BookContext.jsx';
import { newQuestion, opposite, questionText } from './questions.js';

/** A small, independent QFT cycle that records lesson-born questions without prioritizing them. */
export default function LessonQuickQFT({ unit, lesson, state, updateState }) {
  const [record, update] = useUnitRecord(unit.id);
  const [draft, setDraft] = useState('');
  const questions = record.questions.filter((question) => question.lessonQft === true && question.fromLessonId === lesson.id);
  const selectedQuestionId = state.qft?.selectedQuestionId ?? '';
  const selectedQuestion = questions.find((question) => question.id === selectedQuestionId);

  function addQuestion() {
    const text = draft.trim();
    if (text.length < 4) return;
    const question = { ...newQuestion(text, { fromLessonId: lesson.id, origin: 'student' }), lessonQft: true, conversionHistory: [] };
    update((current) => ({ ...current, questions: [...current.questions, question] }));
    setDraft('');
  }

  function updateQuestion(questionId, patch) {
    update((current) => ({ ...current, questions: current.questions.map((question) => question.id === questionId ? { ...question, ...patch } : question) }));
  }

  function classify(question, classification) {
    if (question.classification === classification) return;
    const history = Array.isArray(question.conversionHistory) ? question.conversionHistory : [];
    const previousConversion = question.classification && question.convertedText?.trim()
      ? [{ classification: question.classification, convertedType: question.convertedType || opposite(question.classification), convertedText: question.convertedText, selectedVersion: question.selectedVersion === 'converted' ? 'converted' : 'original', selectedForLesson: selectedQuestionId === question.id }]
      : [];
    updateQuestion(question.id, {
      classification,
      convertedType: opposite(classification),
      convertedText: '',
      selectedVersion: 'original',
      conversionHistory: [...history, ...previousConversion],
    });
    if (selectedQuestionId === question.id) updateState({ qft: { ...(state.qft ?? {}), selectedQuestionId: '' } });
  }

  function selectQuestion(question) {
    updateState({ qft: { ...(state.qft ?? {}), selectedQuestionId: question.id } });
  }

  function selectVersion(question, selectedVersion) {
    if (selectedVersion === 'converted' && !question.convertedText?.trim()) return;
    updateQuestion(question.id, { selectedVersion });
    updateState({ qft: { ...(state.qft ?? {}), selectedQuestionId: question.id } });
  }

  return <section className="lesson-quick-qft" aria-labelledby={`lesson-qft-title-${lesson.id}`}>
    <h3 id={`lesson-qft-title-${lesson.id}`}>자료를 보고 질문 만들기 · 짧은 QFT</h3>
    <p>자료 탐구를 마친 뒤 먼저 혼자 질문을 적고, 열린 질문과 닫힌 질문으로 바꾸어 봅니다. 외부 AI의 응답은 독립 질문으로 입력하지 않습니다.</p>
    <label htmlFor={`lesson-qft-draft-${lesson.id}`}>자료를 살펴본 뒤 혼자 만든 질문</label>
    <textarea id={`lesson-qft-draft-${lesson.id}`} rows="2" value={draft} onChange={(event) => setDraft(event.target.value)} />
    <p className="row-actions"><button type="button" className="button secondary" disabled={draft.trim().length < 4} onClick={addQuestion}>소절 QFT 질문 추가</button></p>
    {questions.length > 0 && <ol className="lesson-quick-qft-list">
      {questions.map((question, index) => <li key={question.id}>
        <p><strong>처음 질문 {index + 1}:</strong> {question.initialText || question.text}</p>
        <fieldset>
          <legend>처음 질문의 유형</legend>
          {['닫힌', '열린'].map((classification) => <label key={classification} className="choice">
            <input type="radio" name={`lesson-qft-class-${question.id}`} checked={question.classification === classification} onChange={() => classify(question, classification)} />
            {classification} 질문
          </label>)}
        </fieldset>
        {question.classification && <>
          <label htmlFor={`lesson-qft-convert-${question.id}`}>{opposite(question.classification)} 질문으로 바꾸기</label>
          <textarea id={`lesson-qft-convert-${question.id}`} rows="2" value={question.convertedText ?? ''} onChange={(event) => updateQuestion(question.id, { convertedText: event.target.value })} />
        </>}
        {Array.isArray(question.conversionHistory) && question.conversionHistory.length > 0 && <details className="lesson-qft-history">
          <summary>이전 변환 기록 ({question.conversionHistory.length})</summary>
          <ol>{question.conversionHistory.map((conversion, conversionIndex) => <li key={`${question.id}-conversion-${conversionIndex}`}>
            <strong>{conversion.classification} → {conversion.convertedType} 질문:</strong> {conversion.convertedText}
            {conversion.selectedVersion === 'converted' && <span> · 당시 선택한 표현</span>}
            {conversion.selectedForLesson === true && <span> · 당시 이번 소절에서 선택</span>}
          </li>)}</ol>
        </details>}
        <label className="choice">
          <input type="radio" name={`lesson-qft-choice-${lesson.id}`} checked={selectedQuestionId === question.id} disabled={!question.classification || !question.convertedText?.trim()} onChange={() => selectQuestion(question)} />
          이번 소절에서 이어갈 질문: {questionText(question)}
        </label>
      </li>)}
    </ol>}
    {selectedQuestion && selectedQuestion.convertedText?.trim() && <fieldset>
      <legend>이번 질문으로 이어갈 표현</legend>
      {[['original', `처음 질문: ${selectedQuestion.text}`], ['converted', `바꾼 질문: ${selectedQuestion.convertedText}`]].map(([value, label]) => <label key={value} className="choice">
        <input type="radio" name={`lesson-qft-version-${lesson.id}`} checked={selectedQuestion.selectedVersion === value} onChange={() => selectVersion(selectedQuestion, value)} />
        {label}
      </label>)}
    </fieldset>}
    {questions.length === 0 && <p className="hint">자료를 본 뒤 혼자 만든 질문을 추가하면 유형을 바꾸고 이번 질문을 고를 수 있습니다.</p>}
  </section>;
}
