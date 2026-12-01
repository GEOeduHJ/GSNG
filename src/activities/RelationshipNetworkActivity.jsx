import { useRef, useState } from 'react';
import { deleteNetworkNode, normalizeRelationshipNetwork } from './relationshipNetworkModel.js';

const CELLS = ['A1', 'B1', 'C1', 'A2', 'B2', 'C2', 'A3', 'B3', 'C3'];
const NODE_TYPES = ['사람', '장소', '지형·자연 요소', '시설', '위험', '요인', '기능', '기타'];
const TOPICS = {
  'lesson-01-01-3': {
    title: '행위자와 장소 관계망',
    guide: '가상 학교 구매 협의의 행위자와 장소를 추가하고, 누가 결정하거나 영향을 받는지 연결해 보세요. 역할을 실제 사람의 증언처럼 쓰지 마세요.',
    prompts: ['가상 구매 담당자', '가상 노동자 역할', '구매 지역'],
  },
  'lesson-02-02-2': {
    title: '지형·사람·위험 관계도',
    guide: '지형과 시설, 영향을 받는 사람, 위험 요소를 연결하세요. 함께 나타남과 원인이라고 생각하는 연결을 구분하고, 지도에서 직접 확인하지 못한 설명은 가설로 표시하세요.',
    prompts: ['저지대', '주거 지역', '홍수 위험'],
  },
  'lesson-02-04-1': {
    title: '음식과 장소 연결',
    guide: '내 식생활, 음식 재료, 생산·유통 장소를 연결하세요. 개인 경험과 자료에서 확인한 내용, 아직 출처가 없는 연결을 따로 표시하세요.',
    prompts: ['내 식탁', '음식 재료', '생산 장소'],
  },
  'lesson-03-02-1': {
    title: '식량 체계 관계망',
    guide: '생산·운송·판매·소비 요소와 관련된 사람을 연결하세요. 실제 경로 자료를 확인하지 않은 연결은 가설 또는 출처 미확인으로 남겨 두세요.',
    prompts: ['생산자', '운송', '소비자'],
  },
  'lesson-03-03-1': {
    title: '가상 기업 가치사슬 지도',
    guide: '가상의 연구·생산·판매 기능을 가상 지역 격자에 직접 배치하세요. 입지 조건과 이유를 적고, 이 모식도는 실제 기업이나 공급망의 위치를 나타내지 않음을 확인하세요.',
    prompts: ['연구 기능', '생산 기능', '판매 기능'],
  },
  'lesson-03-03-2': {
    title: '공간적 불균등 요인 관계도',
    guide: '공간적 차이에 영향을 줄 수 있는 역사·교육·노동·투자 등의 요인을 연결하세요. 측정 자료에서 확인한 관계와 자신의 가설을 구분하고, 단일 원인으로 단정하지 마세요.',
    prompts: ['교육 기회', '투자', '지역 소득'],
  },
};

function makeId(kind) {
  return globalThis.crypto?.randomUUID?.() ?? `${kind}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function RelationGraph({ state, title }) {
  const width = 760;
  const height = Math.max(150, Math.ceil(state.nodes.length / 4) * 120 + 30);
  const positions = new Map(state.nodes.map((node, index) => [node.id, {
    x: 95 + (index % 4) * 190,
    y: 58 + Math.floor(index / 4) * 120,
  }]));
  return <svg className="relationship-network-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} 관계망 시각화`}>
    <defs><marker id="relationship-arrow" markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 z" /></marker></defs>
    {state.links.map((link) => {
      const from = positions.get(link.from);
      const to = positions.get(link.to);
      if (!from || !to) return null;
      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2;
      return <g key={link.id} className="relationship-network-edge">
        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} markerEnd="url(#relationship-arrow)" />
        <text x={midX} y={midY - 8}>{link.relation}</text>
      </g>;
    })}
    {state.nodes.map((node) => {
      const position = positions.get(node.id);
      return <g key={node.id} className={`relationship-network-node ${node.reality}`} transform={`translate(${position.x} ${position.y})`}>
        <rect x="-68" y="-28" width="136" height="56" rx="12" />
        <text x="0" y="-2">{node.name}</text>
        <text className="relationship-network-node-meta" x="0" y="17">{node.type || '유형 미기록'} · {node.location || '장소 미기록'}</text>
      </g>;
    })}
    {state.nodes.length === 0 && <text className="relationship-network-empty" x="380" y="82">노드를 추가하면 관계도가 여기에 표시됩니다.</text>}
  </svg>;
}

export default function RelationshipNetworkActivity({ lessonId, value = {}, onChange }) {
  const topic = TOPICS[lessonId] ?? TOPICS['lesson-03-02-1'];
  const state = normalizeRelationshipNetwork(value);
  const latest = useRef(state);
  latest.current = state;
  const [nodeDraft, setNodeDraft] = useState({ name: '', type: '사람', location: '', reality: lessonId === 'lesson-03-03-1' ? 'fictional' : 'unassigned' });
  const [linkDraft, setLinkDraft] = useState({ from: '', to: '', relation: '', evidence: '', source: '', basis: 'unassigned', reality: 'unassigned' });
  const [placementNodeId, setPlacementNodeId] = useState('');
  const prefix = `relationship-network-${lessonId}`;

  function save(next) {
    const normalized = normalizeRelationshipNetwork(next);
    latest.current = normalized;
    onChange?.(normalized);
  }
  function patchNode(nodeId, patch) {
    save({ ...latest.current, nodes: latest.current.nodes.map((node) => node.id === nodeId ? { ...node, ...patch } : node) });
  }
  function addNode(event, presetName = null) {
    event?.preventDefault?.();
    const name = String(presetName ?? nodeDraft.name).trim();
    if (!name) return;
    const node = { id: makeId('node'), name, type: presetName ? '기능' : nodeDraft.type, location: nodeDraft.location, reality: presetName ? 'fictional' : nodeDraft.reality };
    save({ ...latest.current, nodes: [...latest.current.nodes, node] });
    setNodeDraft((draft) => ({ ...draft, name: '' }));
    setPlacementNodeId((current) => current || node.id);
  }
  function addLink(event) {
    event.preventDefault();
    const relation = linkDraft.relation.trim();
    if (!linkDraft.from || !linkDraft.to || linkDraft.from === linkDraft.to || !relation) return;
    save({ ...latest.current, links: [...latest.current.links, { id: makeId('link'), ...linkDraft, relation }] });
    setLinkDraft((draft) => ({ ...draft, relation: '', evidence: '', source: '' }));
  }
  function patchLink(linkId, patch) {
    save({ ...latest.current, links: latest.current.links.map((link) => link.id === linkId ? { ...link, ...patch } : link) });
  }
  function removeNode(nodeId) {
    save(deleteNetworkNode(latest.current, nodeId));
    setPlacementNodeId((current) => current === nodeId ? '' : current);
    setLinkDraft((current) => ({
      ...current,
      from: current.from === nodeId ? '' : current.from,
      to: current.to === nodeId ? '' : current.to,
    }));
  }

  const nodeName = (id) => state.nodes.find((node) => node.id === id)?.name ?? '삭제된 노드';
  const hasFiction = state.nodes.some((node) => node.reality === 'fictional') || state.links.some((link) => link.reality === 'fictional');
  const hasActualLabels = state.nodes.some((node) => node.reality === 'actual') || state.links.some((link) => link.reality === 'actual');
  const basisLabel = (link) => ({ measured: '실측', 'source-confirmed': '출처 확인', hypothesis: '가설·출처 미확인', unassigned: '근거 유형 미분류' })[link.basis] ?? '근거 유형 미분류';

  return <section className="relationship-network" aria-labelledby={`${prefix}-title`}>
    <h3 id={`${prefix}-title`}>{topic.title}</h3>
    <div className="relationship-network-guide">
      <h4>시작 카드</h4>
      <p>{topic.guide}</p>
      <p className="hint">노드와 연결은 학생이 작성한 내용입니다. 내용 자체가 교과서 자료로 검증되거나 자동 귀속되지 않습니다.</p>
    </div>
    {lessonId === 'lesson-03-03-1' && <aside className="fictional-network-notice" aria-label="가상 가치사슬 안내">
      <strong>가상 기업 모식도</strong>
      <p>아래 위치는 학습용으로 만든 가상 격자입니다. 실제 기업의 연구소·공장·판매지 또는 실제 공급망을 표시하지 않습니다.</p>
      <div className="row-actions">
        {topic.prompts.map((name) => <button type="button" className="button secondary" key={name} onClick={() => addNode(null, name)}>{name} 추가</button>)}
      </div>
    </aside>}

    <div className="relationship-network-layout">
      <div className="relationship-network-editor">
        <form onSubmit={addNode}>
          <fieldset>
            <legend>노드 추가</legend>
            <label htmlFor={`${prefix}-new-name`}>새 노드 이름</label>
            <input id={`${prefix}-new-name`} value={nodeDraft.name} onChange={(event) => setNodeDraft((draft) => ({ ...draft, name: event.target.value }))} />
            <label htmlFor={`${prefix}-new-type`}>새 노드 유형</label>
            <select id={`${prefix}-new-type`} value={nodeDraft.type} onChange={(event) => setNodeDraft((draft) => ({ ...draft, type: event.target.value }))}>
              {NODE_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
            <label htmlFor={`${prefix}-new-location`}>새 노드 장소</label>
            {lessonId === 'lesson-03-03-1'
              ? <select id={`${prefix}-new-location`} value={nodeDraft.location} onChange={(event) => setNodeDraft((draft) => ({ ...draft, location: event.target.value }))}>
                <option value="">가상 지역 격자 선택</option>{CELLS.map((cell) => <option key={cell} value={cell}>가상 지역 {cell}</option>)}
              </select>
              : <input id={`${prefix}-new-location`} value={nodeDraft.location} placeholder="장소 또는 모식 위치" onChange={(event) => setNodeDraft((draft) => ({ ...draft, location: event.target.value }))} />}
            <label htmlFor={`${prefix}-new-reality`}>새 노드 실제·가상 구분</label>
            <select id={`${prefix}-new-reality`} value={nodeDraft.reality} onChange={(event) => setNodeDraft((draft) => ({ ...draft, reality: event.target.value }))}>
              <option value="unassigned">아직 분류하지 않음</option><option value="actual">실제라고 표시 (학생 기록)</option><option value="fictional">가상·가정</option>
            </select>
            <button className="button secondary" type="submit" disabled={!nodeDraft.name.trim()}>노드 추가</button>
          </fieldset>
        </form>

        <form onSubmit={addLink}>
          <fieldset>
            <legend>방향 있는 연결 추가</legend>
            <label htmlFor={`${prefix}-from`}>연결 시작 노드</label>
            <select id={`${prefix}-from`} value={linkDraft.from} onChange={(event) => setLinkDraft((draft) => ({ ...draft, from: event.target.value }))}>
              <option value="">시작 노드 선택</option>{state.nodes.map((node) => <option value={node.id} key={node.id}>{node.name}</option>)}
            </select>
            <label htmlFor={`${prefix}-to`}>연결 도착 노드</label>
            <select id={`${prefix}-to`} value={linkDraft.to} onChange={(event) => setLinkDraft((draft) => ({ ...draft, to: event.target.value }))}>
              <option value="">도착 노드 선택</option>{state.nodes.map((node) => <option value={node.id} key={node.id}>{node.name}</option>)}
            </select>
            <label htmlFor={`${prefix}-relation`}>관계 이름</label>
            <input id={`${prefix}-relation`} value={linkDraft.relation} onChange={(event) => setLinkDraft((draft) => ({ ...draft, relation: event.target.value }))} />
            <label htmlFor={`${prefix}-basis`}>근거 구분</label>
            <select id={`${prefix}-basis`} value={linkDraft.basis} onChange={(event) => setLinkDraft((draft) => ({ ...draft, basis: event.target.value }))}>
              <option value="unassigned">근거 유형 미분류</option><option value="measured">실측 사실</option><option value="source-confirmed">출처에서 확인</option><option value="hypothesis">가설·출처 미확인</option>
            </select>
            <label htmlFor={`${prefix}-link-reality`}>연결 실제·가상 구분</label>
            <select id={`${prefix}-link-reality`} value={linkDraft.reality} onChange={(event) => setLinkDraft((draft) => ({ ...draft, reality: event.target.value }))}>
              <option value="unassigned">아직 분류하지 않음</option><option value="actual">실제라고 표시 (학생 기록)</option><option value="fictional">가상·가정</option>
            </select>
            <label htmlFor={`${prefix}-evidence`}>연결 근거</label>
            <textarea id={`${prefix}-evidence`} rows="2" value={linkDraft.evidence} onChange={(event) => setLinkDraft((draft) => ({ ...draft, evidence: event.target.value }))} />
            <label htmlFor={`${prefix}-source`}>근거 출처</label>
            <input id={`${prefix}-source`} placeholder="자료명·쪽수·URL 등 직접 확인한 출처" value={linkDraft.source} onChange={(event) => setLinkDraft((draft) => ({ ...draft, source: event.target.value }))} />
            <button className="button secondary" type="submit" disabled={!linkDraft.from || !linkDraft.to || linkDraft.from === linkDraft.to || !linkDraft.relation.trim()}>연결 추가</button>
          </fieldset>
        </form>
      </div>

      {lessonId === 'lesson-03-03-1' && state.nodes.length > 0 && <fieldset className="relationship-network-placement">
        <legend>가상 기능을 모식 위치에 배치</legend>
        <label htmlFor={`${prefix}-placement-node`}>배치할 기능</label>
        <select id={`${prefix}-placement-node`} value={state.nodes.some((node) => node.id === placementNodeId) ? placementNodeId : state.nodes[0].id} onChange={(event) => setPlacementNodeId(event.target.value)}>
          {state.nodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}
        </select>
        <div className="fictional-grid" role="group" aria-label="가상 기업 모식 위치 격자">
          {CELLS.map((cell) => {
            const placed = state.nodes.filter((node) => node.location === cell);
            const selected = state.nodes.find((node) => node.id === placementNodeId) ?? state.nodes[0];
            return <div className="fictional-grid-cell" key={cell}>
              <span className="fictional-grid-coordinate">{cell}</span><span>{placed.map((node) => node.name).join(' · ') || '비어 있음'}</span>
              <button type="button" className={selected.location === cell ? 'is-selected' : ''} aria-pressed={selected.location === cell} aria-label={`${cell} 가상 위치에 ${selected.name} 배치`} onClick={() => patchNode(selected.id, { location: cell, reality: 'fictional' })}>{selected.location === cell ? '배치됨' : '배치'}</button>
            </div>;
          })}
        </div>
        <label htmlFor={`${prefix}-site-rationale`}>가상 입지 조건과 선택 이유</label>
        <textarea id={`${prefix}-site-rationale`} rows="3" value={state.siteRationale} onChange={(event) => save({ ...latest.current, siteRationale: event.target.value })} placeholder="교통, 인력, 시장 접근 등 가정한 조건과 선택 이유" />
      </fieldset>}

      <div className="relationship-network-view">
        <div className="relationship-network-graph"><RelationGraph state={state} title={topic.title} /></div>
        <h4>노드 편집</h4>
        {state.nodes.length ? <ul className="relationship-node-editor-list">
          {state.nodes.map((node) => <li key={node.id}>
            <fieldset><legend>{node.name || '이름 없는 노드'}</legend>
              <label htmlFor={`${prefix}-node-name-${node.id}`}>노드 이름</label><input id={`${prefix}-node-name-${node.id}`} value={node.name} onChange={(event) => patchNode(node.id, { name: event.target.value })} />
              <label htmlFor={`${prefix}-node-type-${node.id}`}>노드 유형</label><select id={`${prefix}-node-type-${node.id}`} value={NODE_TYPES.includes(node.type) ? node.type : ''} onChange={(event) => patchNode(node.id, { type: event.target.value })}><option value="">유형 선택</option>{NODE_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
              <label htmlFor={`${prefix}-node-location-${node.id}`}>노드 장소</label>
              {lessonId === 'lesson-03-03-1'
                ? <select id={`${prefix}-node-location-${node.id}`} value={node.location} onChange={(event) => patchNode(node.id, { location: event.target.value, reality: 'fictional' })}><option value="">가상 지역 선택</option>{CELLS.map((cell) => <option key={cell} value={cell}>가상 지역 {cell}</option>)}</select>
                : <input id={`${prefix}-node-location-${node.id}`} value={node.location} onChange={(event) => patchNode(node.id, { location: event.target.value })} />}
              <label htmlFor={`${prefix}-node-reality-${node.id}`}>실제·가상 구분</label><select id={`${prefix}-node-reality-${node.id}`} value={node.reality} onChange={(event) => patchNode(node.id, { reality: event.target.value })}><option value="unassigned">아직 분류하지 않음</option><option value="actual">실제라고 표시 (학생 기록)</option><option value="fictional">가상·가정</option></select>
              <button type="button" className="button secondary" onClick={() => removeNode(node.id)}>노드 삭제</button>
            </fieldset>
          </li>)}
        </ul> : <p className="hint">노드를 추가하면 편집할 수 있습니다.</p>}
        <h4>관계망 텍스트 목록</h4>
        {state.links.length ? <ul className="relationship-network-list" aria-label="관계망 텍스트 목록">
          {state.links.map((link) => <li key={link.id}>
            <fieldset><legend>{nodeName(link.from)} → {nodeName(link.to)}</legend>
              <p><strong>{nodeName(link.from)} → {nodeName(link.to)} · {link.relation}</strong></p>
              <p>근거: {link.evidence || '미작성'} · {basisLabel(link)}</p>
              <p>출처: {link.source || '미기록'}</p>
              <label htmlFor={`${prefix}-link-relation-${link.id}`}>관계 이름 편집</label><input id={`${prefix}-link-relation-${link.id}`} value={link.relation} onChange={(event) => patchLink(link.id, { relation: event.target.value })} />
              <label htmlFor={`${prefix}-link-basis-${link.id}`}>근거 구분 편집</label><select id={`${prefix}-link-basis-${link.id}`} value={link.basis} onChange={(event) => patchLink(link.id, { basis: event.target.value })}><option value="unassigned">근거 유형 미분류</option><option value="measured">실측 사실</option><option value="source-confirmed">출처에서 확인</option><option value="hypothesis">가설·출처 미확인</option></select>
              <label htmlFor={`${prefix}-link-reality-${link.id}`}>연결 실제·가상 구분</label><select id={`${prefix}-link-reality-${link.id}`} value={link.reality} onChange={(event) => patchLink(link.id, { reality: event.target.value })}><option value="unassigned">아직 분류하지 않음</option><option value="actual">실제라고 표시 (학생 기록)</option><option value="fictional">가상·가정</option></select>
              <label htmlFor={`${prefix}-link-evidence-${link.id}`}>연결 근거 편집</label><textarea id={`${prefix}-link-evidence-${link.id}`} rows="2" value={link.evidence} onChange={(event) => patchLink(link.id, { evidence: event.target.value })} />
              <label htmlFor={`${prefix}-link-source-${link.id}`}>근거 출처 편집</label><input id={`${prefix}-link-source-${link.id}`} value={link.source} onChange={(event) => patchLink(link.id, { source: event.target.value })} />
              <p className="hint">{basisLabel(link)}{link.basis === 'measured' && !link.source.trim() ? ' · 출처 없음 — 확인 필요' : ''}{link.basis === 'hypothesis' || !link.source.trim() ? ' · 출처 미확인' : ''}</p>
              <button type="button" className="button secondary" onClick={() => save({ ...latest.current, links: latest.current.links.filter((entry) => entry.id !== link.id) })}>연결 삭제</button>
            </fieldset>
          </li>)}
        </ul> : <p className="hint">두 노드를 추가하고 방향을 정해 연결해 보세요.</p>}
      </div>
    </div>
    <p className="relationship-network-provenance" role="note">
      {hasFiction ? '가상 노드 또는 가상 연결이 포함된 학생 작성 관계망입니다. 아래 관계 전체에 가상 요소가 있으며 실제 경로·자료 사실로 확인되지 않았습니다.' : `학생 작성 관계도입니다. ${hasActualLabels ? '실제라고 표기한 노드·연결도 학생 기록이며 자동 검증되지 않았습니다. ' : ''}실제 여부와 출처를 직접 확인하고, 미확인 내용은 사실로 단정하지 마세요.`}
    </p>
    {state.quarantine.length > 0 && <section className="relationship-network-quarantine" aria-label="편집에서 격리된 원본">
      <h4>편집에서 격리된 원본 · 그대로 보존</h4>
      <p>가져온 형식이 맞지 않거나 연결 대상을 찾을 수 없는 항목은 편집 데이터에서 분리해 원본을 보존했습니다. 확인 후 필요한 내용을 새로 입력하세요.</p>
      <ol>{state.quarantine.map((entry, index) => <li key={`network-quarantine-${index}`}>
        <strong>{entry.kind} · {entry.reason}</strong>
        <pre>{JSON.stringify(entry.raw, null, 2) ?? String(entry.raw)}</pre>
      </li>)}</ol>
    </section>}
  </section>;
}
