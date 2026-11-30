import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { parseLesson } from '../src/content-loader/parse.js';
import { isDefaultRoutine } from '../src/book/lesson/questionFlow.js';

const bookRoot = resolve('content/book');
const routineLibrary = parseYaml(readFileSync(resolve('content/routines.yaml'), 'utf8')).routines;
const book = { routines: { items: Object.fromEntries(Object.entries(routineLibrary).map(([id, routine]) => [id, { ...routine, id }])) } };

function readUnitLessons(unitId) {
  const unitPath = `${bookRoot}/${unitId}`;
  const lessonFiles = readdirSync(unitPath)
    .map((name) => /^lesson-(\d+)\.md$/.exec(name))
    .filter(Boolean)
    .sort((a, b) => Number(a[1]) - Number(b[1]));

  return {
    teacher: readFileSync(`${unitPath}/teacher.md`, 'utf8'),
    lessons: lessonFiles.map(([, index]) => parseLesson(
      readFileSync(`${unitPath}/lesson-${index}.md`, 'utf8'),
      { unitId, index: Number(index) },
    )),
  };
}

describe('teacher guide routine listings', () => {
  it('names the code-selected default routine for every lesson in all 13 units', () => {
    const unitIds = readdirSync(bookRoot).filter((name) => /^\d{2}-\d{2}$/.test(name)).sort();
    expect(unitIds).toHaveLength(13);

    for (const unitId of unitIds) {
      const { teacher, lessons } = readUnitLessons(unitId);
      for (const lesson of lessons) {
        const defaultSlot = ['opener', 'inquiry'].find((slot) => isDefaultRoutine(lesson, slot));
        const selectedSlot = defaultSlot === 'opener' ? 'inquiry' : 'opener';
        const routineId = lesson.routines[defaultSlot]?.id;
        const routineName = book.routines.items[routineId]?.nameKo;
        const selectedRoutineName = book.routines.items[lesson.routines[selectedSlot]?.id]?.nameKo;
        const slotName = defaultSlot === 'opener' ? '생각 열기' : '내 질문으로 자료 읽기';
        const selectedSlotName = selectedSlot === 'opener' ? '생각 열기' : '내 질문으로 자료 읽기';
        const expected = `- 절 ${lesson.index} 기본: ${slotName} ${routineName} · 절 ${lesson.index} 선택: ${selectedSlotName} ${selectedRoutineName}`;
        const listing = teacher.split('\n').find((line) => line.startsWith(`- 절 ${lesson.index} 기본:`));

        expect(listing, `${unitId} 절 ${lesson.index}`).toBe(expected);
      }
    }
  });
});
