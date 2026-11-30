import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const UNIT_IDS = ['01-01', '01-02', '01-03', '02-01', '02-02', '02-03', '02-04', '03-01', '03-02', '03-03', '04-01', '04-02', '04-03'];
const guideFor = (unitId) => readFileSync(resolve(process.cwd(), `content/book/${unitId}/teacher.md`), 'utf8');
const lessonLines = (guide) => {
  const lines = guide.split('\n');
  const start = lines.findIndex((line) => /^## 50분씩 /.test(line));
  const end = lines.findIndex((line, index) => index > start && /^## /.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter((line) => /^- \d+차시 /.test(line));
};

describe.each(UNIT_IDS)('%s teacher guidance', (unitId) => {
  it('states privacy, file handling, research-use conditions, and the lower bound of AI-open logs', () => {
    const guide = guideFor(unitId);

    expect(guide).toMatch(/실명 대신.*별칭/);
    expect(guide).toMatch(/결과 파일에는 질문 이력과 외부 AI 링크를 연 시각/);
    expect(guide).toMatch(/교사 피드백 파일에는 질문.*코멘트/);
    expect(guide).toMatch(/수업이 끝나면.*파일을 삭제/);
    expect(guide).toMatch(/연구 계획.*동의 절차.*기관 심의/);
    expect(guide).toMatch(/가운데 클릭.*새 탭.*기록되지 않을 수/);
    expect(guide).toMatch(/실제 링크 열기의 하한/);
  });

  it('plans the whole unit in 50-minute classes with the question-flow handoffs', () => {
    const guide = guideFor(unitId);
    const classes = lessonLines(guide);
    const sectionCount = ['02-01', '02-02'].includes(unitId) ? 4 : 3;
    expect(classes).toHaveLength(sectionCount + 2);
    for (const classLine of classes) {
      const minutes = [...classLine.matchAll(/(\d+)분/g)].map((match) => Number(match[1]));
      expect(minutes.reduce((sum, minute) => sum + minute, 0), classLine).toBe(50);
    }
    expect(classes[0]).toMatch(/여는 펼침면 QFT/);
    expect(classes.at(-2)).toMatch(/초안 JSON 내보내/);
    expect(classes.at(-1)).toMatch(/교사 피드백 파일 가져오기/);
    expect(classes.at(-1)).toMatch(/질문과 설명 다시 쓰기/);
    const lessonClasses = classes.slice(1, -1);
    if (unitId === '01-01') {
      expect(lessonClasses[0]).toMatch(/탭 ① 지도에서 보기.*탭 ② AI와 질문 넓히기.*탭 ③ 지도로 점검하기.*탭 ④ 내 질문 다듬기/);
      expect(lessonClasses.slice(1).every((line) => /기본 루틴/.test(line) && /활동/.test(line) && /근거/.test(line))).toBe(true);
    } else {
      expect(lessonClasses.every((line) => /기본 루틴/.test(line) && /활동/.test(line) && /근거/.test(line))).toBe(true);
    }

    const routineGuide = guide.slice(guide.indexOf('## 생각 루틴'));
    for (let section = 1; section <= sectionCount; section += 1) {
      expect(routineGuide).toMatch(new RegExp(`절 ${section} 기본`));
      if (unitId === '01-01' && section === 1) expect(routineGuide).toMatch(/절 1 기본:.*탭 ①.*탭 ④/);
      else expect(routineGuide).toMatch(new RegExp(`절 ${section} 선택`));
    }
  });
});
