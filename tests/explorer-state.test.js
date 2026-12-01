import { describe, expect, it } from 'vitest';
import { buildExplorerRecord, ensureExplorerSelection, explorerLabel, mergeExplorerSelection } from '../src/book/lesson/explorerState.js';
import { buildResultFile, parseResultFile } from '../src/storage/resultFile.js';

const step = {
  id: 'd2',
  caption: '세계와 한국 에너지 구성',
  config: {
    explorer: 'energy',
    defaultSelection: { year: 2025 },
    files: [{ sourceId: 'energy-world', url: '/data/world.json', period: '1980–2025', unit: '% of total energy supply' }],
  },
};
const manifest = { items: [{ id: 'energy-world', retrievedAt: '2026-12-01' }] };

describe('explorer state records source and selected period with learner notes', () => {
  it('stores the actual default period and source version when a learner writes a note first', () => {
    const saved = ensureExplorerSelection(undefined, step, manifest);
    expect(saved.d2).toEqual({
      selection: { year: 2025 },
      sources: [{ sourceId: 'energy-world', data: '/data/world.json', period: '1980–2025', unit: '% of total energy supply', retrievedAt: '2026-12-01' }],
    });
    expect(explorerLabel(step, saved.d2)).toContain('year=2025');
    expect(explorerLabel(step, saved.d2)).toContain('energy-world');
  });

  it('does not replace a previously saved value when saving a note', () => {
    const prior = { d2: { selection: { year: 2000 }, sources: [{ sourceId: 'old-source' }], extra: 'keep me' } };
    const saved = ensureExplorerSelection(prior, step, manifest);
    expect(saved).toBe(prior);
    expect(saved.d2).toEqual(prior.d2);
  });

  it('preserves malformed prior state when a student deliberately changes the selection', () => {
    const current = mergeExplorerSelection('older malformed value', step.id, buildExplorerRecord(step, manifest, { year: 2020 }));
    expect(current.d2.selection).toEqual({ year: 2020 });
    expect(current.legacyExplorerSelections).toBe('older malformed value');
  });

  it('round-trips the source period and version through the existing student JSON format', () => {
    const explorer = ensureExplorerSelection(undefined, step, manifest);
    const result = buildResultFile({
      displayName: '자료 비교 학생',
      lessonFlowState: { 'lesson-04-01-1': { 'projecting-across-time': {
        routineId: 'projecting-across-time', explorerSelections: explorer, dataNotes: { d2: '2025년 한국과 세계를 비교했다.' },
      } } },
    }, { id: '04-01', title: '에너지' }, new Date('2026-12-01T00:00:00.000Z'));
    const imported = parseResultFile(JSON.stringify(result));
    expect(imported.ok).toBe(true);
    expect(imported.value.lessonFlowResponses['lesson-04-01-1']['projecting-across-time'].explorerSelections.d2).toEqual(explorer.d2);
  });
});
