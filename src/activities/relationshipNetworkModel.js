const ownObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
const clean = (value) => typeof value === 'string' ? value : '';

export function normalizeRelationshipNetwork(value) {
  const quarantine = Array.isArray(value?.quarantine)
    ? value.quarantine.map((entry) => ownObject(entry) ? entry : { kind: 'quarantine-entry', reason: '격리 항목 형식 확인 필요', raw: entry })
    : [];
  if (!ownObject(value)) return {
    nodes: [], links: [], siteRationale: '',
    quarantine: [{ kind: 'network', reason: '관계망 최상위 형식 확인 필요', raw: value }],
  };
  if (value.quarantine != null && !Array.isArray(value.quarantine)) {
    quarantine.push({ kind: 'quarantine', reason: '격리 목록 형식 확인 필요', raw: value.quarantine });
  }
  for (const field of ['nodes', 'links']) {
    if (Object.hasOwn(value, field) && !Array.isArray(value[field])) {
      quarantine.push({ kind: field, reason: `${field === 'nodes' ? '노드' : '연결'} 목록 형식 확인 필요`, raw: value[field] });
    }
  }

  const nodes = [];
  const nodeIds = new Set();
  for (const node of Array.isArray(value.nodes) ? value.nodes : []) {
    const valid = ownObject(node) && typeof node.id === 'string' && node.id.trim()
      && typeof node.name === 'string' && (node.type == null || typeof node.type === 'string') && (node.location == null || typeof node.location === 'string')
      && (node.reality == null || ['actual', 'fictional', 'unassigned'].includes(node.reality));
    if (!valid || nodeIds.has(node.id)) {
      quarantine.push({ kind: 'node', reason: valid ? '중복 노드 ID' : '노드 형식 확인 필요', raw: node });
      continue;
    }
    nodeIds.add(node.id);
    nodes.push({
      id: node.id,
      name: node.name,
      type: clean(node.type),
      location: clean(node.location),
      reality: ['actual', 'fictional', 'unassigned'].includes(node.reality) ? node.reality : 'unassigned',
    });
  }

  const links = [];
  const linkIds = new Set();
  for (const link of Array.isArray(value.links) ? value.links : []) {
    const valid = ownObject(link) && typeof link.id === 'string' && link.id.trim()
      && nodeIds.has(link.from) && nodeIds.has(link.to) && link.from !== link.to
      && typeof link.relation === 'string'
      && (link.evidence == null || typeof link.evidence === 'string')
      && (link.source == null || typeof link.source === 'string')
      && (link.basis == null || ['measured', 'source-confirmed', 'hypothesis', 'unassigned'].includes(link.basis))
      && (link.reality == null || ['actual', 'fictional', 'unassigned'].includes(link.reality));
    if (!valid || linkIds.has(link.id)) {
      quarantine.push({ kind: 'link', reason: valid ? '중복 연결 ID' : '연결 형식 또는 끝점 확인 필요', raw: link });
      continue;
    }
    linkIds.add(link.id);
    links.push({
      id: link.id,
      from: link.from,
      to: link.to,
      relation: link.relation,
      evidence: clean(link.evidence),
      source: clean(link.source),
      basis: ['measured', 'source-confirmed', 'hypothesis', 'unassigned'].includes(link.basis) ? link.basis : 'unassigned',
      reality: ['actual', 'fictional', 'unassigned'].includes(link.reality) ? link.reality : 'unassigned',
    });
  }
  const siteRationale = typeof value.siteRationale === 'string' || value.siteRationale == null ? clean(value.siteRationale) : '';
  if (value.siteRationale != null && typeof value.siteRationale !== 'string') {
    quarantine.push({ kind: 'site-rationale', reason: '입지 이유 형식 확인 필요', raw: value.siteRationale });
  }
  return {
    nodes,
    links,
    siteRationale,
    quarantine,
  };
}

export function deleteNetworkNode(value, nodeId) {
  const state = normalizeRelationshipNetwork(value);
  return {
    ...state,
    nodes: state.nodes.filter((node) => node.id !== nodeId),
    links: state.links.filter((link) => link.from !== nodeId && link.to !== nodeId),
  };
}
