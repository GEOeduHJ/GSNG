import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { parseLesson } from '../src/content-loader/parse.js';
import { isDefaultRoutine } from '../src/book/lesson/questionFlow.js';

const bookRoot = resolve('content/book');
const helpSource = readFileSync(resolve('src/book/HelpPage.jsx'), 'utf8');
const readme = readFileSync(resolve('README.md'), 'utf8');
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
        if (lesson.refine) {
          const listing = teacher.split('\n').find((line) => line.startsWith(`- 절 ${lesson.index} 기본:`));
          expect(listing, `${unitId} 절 ${lesson.index}`).toBe('- 절 1 기본: 생각 열기 보고·생각하고·궁금해하기 · 탭 ① 지도에서 보기 See, Think, Wonder(보고·생각하고·궁금해하기) · 탭 ② AI와 질문 넓히기 The 3 Whys(세 가지 왜) · 탭 ③ 지도로 점검하기 What Makes You Say That?(그렇게 판단한 근거는 무엇인가?) · 탭 ④ 내 질문 다듬기 I Used to Think… Now I Think…(예전 생각·지금 생각)');
          continue;
        }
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

  it('uses the 50-minute tab schedule and explains the AI-free option and data privacy', () => {
    const { teacher } = readUnitLessons('01-01');
    const schedule = teacher.split('\n').find((line) => line.startsWith('- 2차시 절 1:'));
    expect(schedule).toBe('- 2차시 절 1: 생각 열기 5분, 본문과 자료 읽기, 핵심 정리 15분, 탭 ① 지도에서 보기 6분, 탭 ② AI와 질문 넓히기 9분, 탭 ③ 지도로 점검하기 9분, 탭 ④ 내 질문 다듬기 6분.');
    expect([...schedule.matchAll(/(\d+)분/gu)].reduce((total, match) => total + Number(match[1]), 0)).toBe(50);
    expect(teacher).toContain('AI 답이 후보로 잘 나뉘지 않으면 학생이 후보 칸을 직접 고치거나 더합니다.');
    expect(teacher).toContain('「AI 없이 진행」을 선택하고 짝과 후보 질문을 만듭니다.');
    expect(teacher).toContain('AI 답은 학생 결과 파일에 담깁니다.');
    expect(teacher).toContain('외부 AI 서비스에는 학생이 직접 붙여 넣은 내용이 전송됩니다.');
    expect(teacher).toContain('링크·복사 시각 기록은 실제 사용의 하한입니다.');
    expect(helpSource).toContain('01-01 절 1');
    expect(helpSource).toContain('빈칸 프롬프트');
    expect(helpSource).toContain('AI 답은 결과 파일에 저장되며');
    expect(helpSource).toContain('외부 AI에는 학생이 직접 붙여 넣은 내용이 전송되므로');
    expect(readme).toContain('4탭 질문 구체화 활동');
  });
});
