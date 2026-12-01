function sourcesFor(step, manifest) {
  return (Array.isArray(step.config?.files) ? step.config.files : []).map((file) => {
    const sourceId = typeof file?.sourceId === 'string' ? file.sourceId : null;
    const manifestSource = sourceId ? (manifest?.items ?? []).find((item) => item.id === sourceId) : null;
    return {
      sourceId,
      data: typeof file?.url === 'string' ? file.url : null,
      period: typeof file?.period === 'string' ? file.period : null,
      unit: typeof file?.unit === 'string' ? file.unit : null,
      retrievedAt: manifestSource?.retrievedAt ?? null,
    };
  });
}

export function buildExplorerRecord(step, manifest, selection) {
  return { selection, sources: sourcesFor(step, manifest) };
}

export function ensureExplorerSelection(selections, step, manifest) {
  if (!step.config?.explorer || !step.config?.defaultSelection) return selections;
  if (selections === undefined || selections === null) selections = {};
  if (typeof selections !== 'object' || Array.isArray(selections)) return selections;
  if (Object.hasOwn(selections, step.id)) return selections;
  return { ...selections, [step.id]: buildExplorerRecord(step, manifest, step.config.defaultSelection) };
}

export function mergeExplorerSelection(previous, stepId, record) {
  if (previous === undefined || previous === null) return { [stepId]: record };
  if (typeof previous === 'object' && !Array.isArray(previous)) return { ...previous, [stepId]: record };
  return { [stepId]: record, legacyExplorerSelections: previous };
}

export function explorerLabel(step, record) {
  const selection = record?.selection;
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) return step.caption || step.label || step.id;
  const period = Object.entries(selection).map(([key, value]) => `${key}=${Array.isArray(value) ? value.join('+') : value}`).join(', ');
  const sourceIds = Array.isArray(record.sources) ? record.sources.map((source) => source.sourceId).filter(Boolean) : [];
  return `${step.caption || step.label || step.id} · ${period}${sourceIds.length ? ` · ${sourceIds.join(', ')}` : ''}`;
}

