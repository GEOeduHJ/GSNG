import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { BookProvider } from '../src/book/BookContext.jsx';
import LessonSpread from '../src/book/lesson/LessonSpread.jsx';
import FictionalSpatialActivity from '../src/activities/FictionalSpatialActivity.jsx';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { STORAGE_KEY_V4, emptyUnitRecord } from '../src/storage/unitRecords.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';
import { makeBook, memoryStorage } from './fixtures/book.js';

afterEach(() => cleanup());

function ControlledActivity({ mode, initialValue = {} }) {
  const [value, setValue] = useState(initialValue);
  return <FictionalSpatialActivity mode={mode} value={value} onChange={setValue} />;
}

describe('fictional spatial activities', () => {
  it('lets users mark community locations by legend and records impacts', () => {
    render(<ControlledActivity mode="community" />);
    expect(screen.getByText(/창작했습니다/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^A1 · 학교/ }));
    expect(screen.getByText(/편의 장소 표시: A1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A1 · 학교 · 표시 해제' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('주의할 장소'));
    expect(screen.getByRole('button', { name: 'A1 · 학교 · 주의 장소로 바꾸기' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'A1 · 학교 · 주의 장소로 바꾸기' }));
    expect(screen.getByText(/주의 장소 표시: A1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^B1 · 장소 정보/ }));
    expect(screen.getByText(/주의 장소 표시: A1, B1/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/누가 어떤 영향을 받을 수 있을까/), { target: { value: '유모차 이용자는 횡단 조건을 더 확인해야 한다.' } });
    expect(screen.getByLabelText(/누가 어떤 영향을 받을 수 있을까/).value).toContain('유모차 이용자');
  });

  it('toggles fictional renewable layers, selects a site, and saves a rationale', () => {
    render(<ControlledActivity mode="renewable" />);
    fireEvent.click(screen.getByLabelText('가상 보호 구역'));
    expect(screen.queryByText('가상 보호 구역', { selector: 'li' })).toBeNull();
    const solarCell = screen.getByRole('button', { name: /^A1 · 일사 조건 · 공공 건물 지붕에 태양광/ });
    solarCell.focus();
    fireEvent.click(solarCell);
    expect(screen.getByText(/위치별 선택: A1 — 공공 건물 지붕에 태양광/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('능선에 풍력 설비를 둔다'));
    const windCell = screen.getByRole('button', { name: /^C1 · 바람 조건 · 능선에 풍력/ });
    fireEvent.click(windCell);
    expect(screen.getByText(/A1 — 공공 건물 지붕에 태양광.*C1 — 능선에 풍력/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('선택 근거와 추가 조사할 조건'), { target: { value: '그늘과 전력망 연결을 현장에서 확인한다.' } });
    expect(screen.getByLabelText('선택 근거와 추가 조사할 조건').value).toContain('전력망');
    expect(screen.getByText(/격자별 수치나 적합 판정은 제공하지 않습니다/)).toBeTruthy();
  });

  it('preserves old unlinked location and site selections without inventing a relationship', () => {
    render(<ControlledActivity mode="renewable" initialValue={{ cells: ['B2'], sites: ['wind-hill'] }} />);
    expect(screen.getByText(/이전 기록 · 위치: B2 · 설비: 능선에 풍력/)).toBeTruthy();
    expect(screen.getByText(/위치별 선택: 없음/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^A1 · 일사 조건 · 공공 건물 지붕에 태양광/ }));
    expect(screen.getByText(/이전 기록 · 위치: B2 · 설비: 능선에 풍력/)).toBeTruthy();
    expect(screen.getByText(/위치별 선택: A1 — 공공 건물 지붕에 태양광/)).toBeTruthy();
  });

  it('persists the community activity in local storage and exports it for teacher review and QFT reuse', () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[1], id: 'lesson-01-03-2', index: 2, title: '일상의 지리정보기술', lessonFlow: {
      routine: { id: 'the-3-whys', steps: ['관찰', '사람', '영향'], dataStatus: '가상 자료' },
      reading: { instruction: '읽기' }, data: { instruction: '관찰하기', status: '창작된 가상 지도' },
      digital: { activity: '가상 지도 활동', result: '지도 기록', availability: '창작된 가상 지도에서 위치를 표시하고 기록한다.' },
    } };
    book.routines.items['the-3-whys'] = { id: 'the-3-whys', name: 'The 3 Whys', nameKo: '세 가지 왜?' };
    unit.lessons = [lesson];
    const storage = memoryStorage({ [STORAGE_KEY_V4]: JSON.stringify({ version: 4, units: { [unit.id]: emptyUnitRecord(unit.id) } }) });
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    fireEvent.click(screen.getByRole('button', { name: /^A1 · 학교/ }));
    fireEvent.change(screen.getByLabelText(/누가 어떤 영향을 받을 수 있을까/), { target: { value: '야간 이용자는 조명 조건을 더 확인한다.' } });
    const record = JSON.parse(storage.data[STORAGE_KEY_V4]).units[unit.id];
    const spatial = record.lessonFlowState[lesson.id]['the-3-whys'].spatialActivity;
    expect(spatial.marks.A1).toBe('convenience');
    expect(spatial.reason).toContain('야간 이용자');
    const sources = lessonAnswerSources({ lessonFlowState: record.lessonFlowState }, lesson, book);
    expect(sources.find((source) => source.sourceRef.responseType === 'spatial-activity').text).toContain('야간 이용자');
    const exported = buildResultFile(record, unit);
    expect(parseResultFile(JSON.stringify(exported)).value.lessonFlowResponses[lesson.id]['the-3-whys'].spatialActivity).toEqual(spatial);
    cleanup();
    render(<BookProvider book={book} storage={storage}><LessonSpread unit={unit} route={{ index: 2 }} /></BookProvider>);
    fireEvent.click(screen.getByRole('button', { name: '4. 디지털 활동 및 결과물 산출' }));
    expect(screen.getByRole('button', { name: /^A1 · 학교 · 표시 해제/ })).toBeTruthy();
    expect(screen.getByLabelText(/누가 어떤 영향을 받을 수 있을까/).value).toContain('야간 이용자');
  });

  it('exports per-cell renewable equipment links and keeps legacy unlinked fields separate', () => {
    const book = makeBook({ moduleLesson: true });
    const unit = book.units[0];
    const lesson = { ...unit.lessons[1], id: 'lesson-04-01-3', lessonFlow: { routine: { id: 'options-diamond', steps: [] }, digital: {} }, steps: [{ id: 'm1', type: 'map', caption: '가상 일사 레이어' }] };
    const record = {
      ...emptyUnitRecord(unit.id),
      lessonFlowState: { [lesson.id]: { 'options-diamond': { spatialActivity: {
        placements: { A1: 'solar-roof', C2: 'wind-hill' }, cells: ['B2'], sites: ['wind-hill'], layers: ['sun'],
      } } } },
    };
    const source = lessonAnswerSources(record, lesson, book).find((item) => item.sourceRef.responseType === 'spatial-activity');
    expect(source.text).toContain('A1 — 태양광');
    expect(source.text).toContain('C2 — 풍력');
    expect(source.text).toContain('이전 기록(연결 정보 없음): 위치 B2, 설비 능선에 풍력 설비를 둔다');
    const exported = buildResultFile(record, unit);
    expect(parseResultFile(JSON.stringify(exported)).value.lessonFlowResponses[lesson.id]['options-diamond'].spatialActivity).toEqual(record.lessonFlowState[lesson.id]['options-diamond'].spatialActivity);
  });
});
