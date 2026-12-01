import { parse as parseYaml } from 'yaml';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const LESSON_PATH = /\/content\/book\/([^/]+)\/lesson-(\d+)\.md$/;

export function parseLessonMarkdown(text) {
  const match = FRONTMATTER.exec(String(text ?? ''));
  if (!match) return null;
  const metadata = parseYaml(match[1]) ?? {};
  const blocks = [];
  let paragraph = [];
  const flush = () => {
    const value = paragraph.join(' ').replace(/\s+/g, ' ').replace(/\[\[[\w-]+\]\]/g, '').trim();
    if (value) blocks.push({ type: 'paragraph', text: value });
    paragraph = [];
  };

  for (const line of match[2].split(/\r?\n/)) {
    const heading = /^##\s+(.+)$/.exec(line.trim());
    if (heading) {
      flush();
      blocks.push({ type: 'heading', text: heading[1].trim() });
    } else if (line.trim()) {
      paragraph.push(line.trim());
    } else {
      flush();
    }
  }
  flush();

  return {
    title: String(metadata.title ?? ''),
    textbookRef: { pages: Array.isArray(metadata.textbookRef?.pages) ? metadata.textbookRef.pages : [] },
    blocks: blocks.filter((block) => block.text),
  };
}

export function assembleBook(tocText, lessonFiles) {
  const toc = parseYaml(tocText) ?? {};
  const lessons = {};
  for (const [path, text] of Object.entries(lessonFiles)) {
    const match = LESSON_PATH.exec(path.replaceAll('\\', '/'));
    if (!match) continue;
    const content = parseLessonMarkdown(text);
    if (!content) continue;
    const [, unitId, index] = match;
    lessons[unitId] ??= {};
    lessons[unitId][Number(index)] = content;
  }
  return { parts: Array.isArray(toc.parts) ? toc.parts : [], lessons };
}

export function lessonId(unitId, index) {
  return `${unitId}-${index}`;
}

export function flattenLessons(parts) {
  return parts.flatMap((part) => (part.units ?? []).flatMap((unit) => (unit.lessons ?? []).map((lesson) => lessonId(unit.id, lesson.index))));
}

export function findLesson(parts, units, id) {
  for (const part of parts) {
    for (const unit of part.units ?? []) {
      const lessonMeta = unit.lessons?.find((lesson) => lessonId(unit.id, lesson.index) === id);
      if (!lessonMeta) continue;
      const lesson = units[unit.id]?.[lessonMeta.index];
      return lesson ? { ...lessonMeta, ...lesson, part, unit } : null;
    }
  }
  return null;
}

export function adjacentLessonId(parts, currentId, delta) {
  const ids = flattenLessons(parts);
  const index = ids.indexOf(currentId);
  if (index < 0) return null;
  return ids[index + delta] ?? null;
}

export function lessonIdFromHash(hash) {
  try {
    const value = String(hash ?? '').replace(/^#/, '');
    return value.startsWith('lesson/') ? decodeURIComponent(value.slice('lesson/'.length)) : '';
  } catch {
    return '';
  }
}

export function hashForLesson(id) {
  return `#lesson/${encodeURIComponent(id)}`;
}
