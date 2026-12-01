import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import RelationshipNetworkActivity from '../src/activities/RelationshipNetworkActivity.jsx';
import { deleteNetworkNode, normalizeRelationshipNetwork } from '../src/activities/relationshipNetworkModel.js';
import { lessonAnswerSources } from '../src/book/lesson/questionFlow.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';
import { makeBook } from './fixtures/book.js';

describe('relationship network records', () => {
  it('recovers valid nodes and links from malformed legacy JSON without inventing sources', () => {
    const state = normalizeRelationshipNetwork({
      nodes: [
        { id: 'farmer', name: '생산자', type: '사람', location: 'A1', reality: 'actual' },
        { id: 'bad', name: { html: '<script>' }, type: 'unknown' },
        null,
      ],
      links: [
        { id: 'l1', from: 'farmer', to: 'market', relation: '공급', evidence: '직접 조사', source: '자료명' },
        { id: 'orphan', from: 'farmer', to: 'missing', relation: '배송' },
      ],
      siteRationale: 5,
    });

    expect(state.nodes).toEqual([{ id: 'farmer', name: '생산자', type: '사람', location: 'A1', reality: 'actual' }]);
    expect(state.links).toEqual([]);
    expect(state.siteRationale).toBe('');
    expect(state.quarantine.map((entry) => entry.raw)).toEqual([
      { id: 'bad', name: { html: '<script>' }, type: 'unknown' },
      null,
      { id: 'l1', from: 'farmer', to: 'market', relation: '공급', evidence: '직접 조사', source: '자료명' },
      { id: 'orphan', from: 'farmer', to: 'missing', relation: '배송' },
      5,
    ]);
    expect(normalizeRelationshipNetwork(JSON.parse(JSON.stringify(state))).quarantine).toEqual(state.quarantine);
  });

  it('removes links touching a deleted node', () => {
    const state = {
      nodes: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
      links: [
        { id: 'ab', from: 'a', to: 'b', relation: '관계' },
        { id: 'bc', from: 'b', to: 'c', relation: '관계' },
        { id: 'ac', from: 'a', to: 'c', relation: '관계' },
      ],
    };

    expect(deleteNetworkNode(state, 'b')).toEqual({
      ...state,
      nodes: [
        { id: 'a', name: 'A', type: '', location: '', reality: 'unassigned' },
        { id: 'c', name: 'C', type: '', location: '', reality: 'unassigned' },
      ],
      links: [{ id: 'ac', from: 'a', to: 'c', relation: '관계', evidence: '', source: '', basis: 'unassigned', reality: 'unassigned' }],
      siteRationale: '',
      quarantine: [],
    });
  });

  it('lets students add nodes and directed links and exposes the saved network as a text list', () => {
    function Harness() {
      const [value, setValue] = useState({ nodes: [], links: [] });
      return <RelationshipNetworkActivity lessonId="lesson-03-02-1" value={value} onChange={setValue} />;
    }
    render(<Harness />);

    fireEvent.change(screen.getByLabelText('새 노드 이름'), { target: { value: '밀 생산지' } });
    fireEvent.change(screen.getByLabelText('새 노드 유형'), { target: { value: '장소' } });
    fireEvent.click(screen.getByRole('button', { name: '노드 추가' }));
    const nodeIds = [...screen.getByLabelText('연결 시작 노드').options].map((option) => option.value).filter(Boolean);
    fireEvent.change(screen.getByLabelText('새 노드 이름'), { target: { value: '제분소' } });
    fireEvent.click(screen.getByRole('button', { name: '노드 추가' }));
    const secondNodeId = [...screen.getByLabelText('연결 시작 노드').options].map((option) => option.value).filter(Boolean)[1];

    fireEvent.change(screen.getByLabelText('연결 시작 노드'), { target: { value: nodeIds[0] } });
    fireEvent.change(screen.getByLabelText('연결 도착 노드'), { target: { value: secondNodeId } });
    fireEvent.change(screen.getByLabelText('관계 이름'), { target: { value: '운송한다' } });
    fireEvent.change(screen.getByLabelText('연결 근거'), { target: { value: '수업에서 든 가상 예' } });
    fireEvent.click(screen.getByRole('button', { name: '연결 추가' }));

    expect(screen.getByRole('img', { name: /관계망 시각화/ })).toBeTruthy();
    const list = screen.getByRole('list', { name: '관계망 텍스트 목록' });
    expect(within(list).getByText(/밀 생산지 → 제분소 · 운송한다/)).toBeTruthy();
    expect(within(list).getByText(/근거: 수업에서 든 가상 예/)).toBeTruthy();
    expect(screen.getByText(/학생 작성 관계도입니다/)).toBeTruthy();
  });

  it('keeps relationship answers student-authored, fictional when relevant, unassigned to data, and intact in JSON', () => {
    const book = makeBook({ moduleLesson: true });
    const lesson = {
      ...book.units[0].lessons[1],
      id: 'lesson-03-03-1',
      unitId: '03-03',
      lessonFlow: { routine: { id: 'claim-support-question', steps: [] } },
    };
    const unit = { ...book.units[0], id: '03-03', lessons: [lesson] };
    const routineId = lesson.lessonFlow.routine.id;
    const record = {
      lessonFlowState: {
        [lesson.id]: {
          [routineId]: {
            relationshipNetwork: {
              nodes: [
                { id: 'research', name: '가상 연구팀', type: '기능', location: 'A1', reality: 'fictional' },
                { id: 'factory', name: '가상 공장', type: '기능', location: 'B2', reality: 'fictional' },
              ],
              links: [{ id: 'link', from: 'research', to: 'factory', relation: '설계 내용을 전달한다', evidence: '상상한 흐름', source: '', basis: 'hypothesis', reality: 'fictional' }],
              siteRationale: '가상 대학 근처라고 가정함',
            },
          },
        },
      },
    };
    const source = lessonAnswerSources(record, lesson, book).find((item) => item.sourceRef.responseType === 'relationship-network');
    expect(source.label).toContain('가상 요소 포함');
    expect(source.text).toContain('관계망 전체에 가상');
    expect(source.sourceRef).toMatchObject({ kind: 'fictional', attribution: 'student-authored', dataAssignment: 'unassigned', contentMode: 'fictional' });

    const exported = buildResultFile({ ...record, displayName: '관계망 학생' }, unit);
    const imported = parseResultFile(JSON.stringify(exported));
    expect(imported.ok).toBe(true);
    expect(imported.value.lessonFlowResponses[lesson.id][routineId].relationshipNetwork.siteRationale).toBe('가상 대학 근처라고 가정함');
  });

  it('places fictional value-chain functions on the schematic grid with a rationale', () => {
    function Harness() {
      const [value, setValue] = useState({ nodes: [], links: [] });
      return <RelationshipNetworkActivity lessonId="lesson-03-03-1" value={value} onChange={setValue} />;
    }
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: '연구 기능 추가' }));
    fireEvent.click(screen.getByRole('button', { name: 'A1 가상 위치에 연구 기능 배치' }));
    fireEvent.change(screen.getByLabelText('가상 입지 조건과 선택 이유'), { target: { value: '가상 연구 인력 접근성을 가정했다.' } });

    expect(screen.getAllByRole('option', { name: '가상 지역 A1' })).toHaveLength(2);
    expect(screen.getByLabelText('가상 입지 조건과 선택 이유').value).toBe('가상 연구 인력 접근성을 가정했다.');
    expect(screen.getByText(/아래 관계 전체에 가상 요소가 있으며/)).toBeTruthy();
    expect(screen.getByText(/실제 기업의 연구소·공장·판매지 또는 실제 공급망을 표시하지 않습니다/)).toBeTruthy();
  });

  it('retains temporarily blank node and relation labels until the student explicitly deletes them', () => {
    const original = {
      nodes: [{ id: 'a', name: '생산지' }, { id: 'b', name: '시장' }],
      links: [{ id: 'ab', from: 'a', to: 'b', relation: '운송한다' }],
    };
    let latest = original;
    function Harness() {
      const [value, setValue] = useState(original);
      return <RelationshipNetworkActivity lessonId="lesson-03-02-1" value={value} onChange={(next) => { latest = next; setValue(next); }} />;
    }
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('노드 이름', { selector: '#relationship-network-lesson-03-02-1-node-name-a' }), { target: { value: '' } });
    expect(latest.nodes.find((node) => node.id === 'a').name).toBe('');
    fireEvent.change(screen.getByLabelText('관계 이름 편집'), { target: { value: '' } });
    expect(latest.links.find((link) => link.id === 'ab').relation).toBe('');

    fireEvent.change(screen.getByLabelText('노드 이름', { selector: '#relationship-network-lesson-03-02-1-node-name-a' }), { target: { value: '농장' } });
    fireEvent.change(screen.getByLabelText('관계 이름 편집'), { target: { value: '시장으로 보낸다' } });
    expect(latest.nodes.map((node) => node.id)).toEqual(['a', 'b']);
    expect(latest.links[0]).toMatchObject({ id: 'ab', from: 'a', to: 'b', relation: '시장으로 보낸다' });

    fireEvent.change(screen.getByLabelText('연결 시작 노드'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('연결 도착 노드'), { target: { value: 'b' } });
    fireEvent.click(screen.getAllByRole('button', { name: '노드 삭제' })[0]);
    expect(latest.nodes.map((node) => node.id)).toEqual(['b']);
    expect(latest.links).toEqual([]);
    expect(screen.getByLabelText('연결 시작 노드').value).toBe('');
    expect(screen.getByLabelText('연결 도착 노드').value).toBe('b');
    fireEvent.change(screen.getByLabelText('새 노드 이름'), { target: { value: '새 생산지' } });
    fireEvent.click(screen.getByRole('button', { name: '노드 추가' }));
    expect(latest.nodes.map((node) => node.name)).toEqual(['시장', '새 생산지']);
  });
});
