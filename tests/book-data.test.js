import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { adjacentLessonId, assembleBook, findLesson, flattenLessons, hashForLesson, lessonIdFromHash, parseLessonMarkdown } from '../src/book/bookData.js';

const contentRoot = path.resolve('content/book');
const tocText = readFileSync(path.join(contentRoot, 'toc.yaml'), 'utf8');
const lessonFiles = Object.fromEntries(
  readdirSync(contentRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((unit) => readdirSync(path.join(contentRoot, unit.name))
      .filter((name) => /^lesson-\d+\.md$/.test(name))
      .map((name) => [
        `/content/book/${unit.name}/${name}`,
        readFileSync(path.join(contentRoot, unit.name, name), 'utf8'),
      ])),
);
const book = assembleBook(tocText, lessonFiles);

test('real textbook contents map every TOC entry to one readable lesson', () => {
  const units = book.parts.flatMap((part) => part.units ?? []);
  const tocLessons = book.parts.flatMap((part) => (part.units ?? []).flatMap((unit) => (unit.lessons ?? []).map((lesson) => ({ part, unit, lesson }))));
  const ids = flattenLessons(book.parts);

  assert.equal(book.parts.length, 4, 'four textbook parts');
  assert.equal(units.length, 13, 'thirteen middle units');
  assert.equal(tocLessons.length, 41, 'forty-one TOC lesson entries');
  assert.equal(Object.keys(lessonFiles).length, 41, 'forty-one lesson Markdown files');
  assert.equal(ids.length, 41, 'forty-one navigable lesson IDs');

  for (const { part, unit, lesson: entry } of tocLessons) {
    const id = `${unit.id}-${entry.index}`;
    const content = findLesson(book.parts, book.lessons, id);
    assert.ok(content, `${id} resolves to a lesson file`);
    assert.equal(content.title, entry.title, `${id} title matches the TOC`);
    assert.ok(content.textbookRef.pages.length > 0, `${id} has a printed page reference`);
    assert.ok(content.blocks.length > 0, `${id} has readable body text`);
    assert.ok(content.blocks.every((block) => ['heading', 'paragraph'].includes(block.type)), `${id} contains only headings and paragraphs`);
    assert.equal(content.part.id, part.id);
  }
});

test('lesson navigation follows TOC order across unit boundaries', () => {
  const ids = flattenLessons(book.parts);
  assert.equal(ids[0], '01-01-1');
  assert.equal(ids.at(-1), '04-03-3');
  assert.equal(adjacentLessonId(book.parts, '01-01-3', 1), '01-02-1');
  assert.equal(adjacentLessonId(book.parts, '04-03-3', 1), null);
  assert.equal(adjacentLessonId(book.parts, '01-01-1', -1), null);
  assert.equal(adjacentLessonId(book.parts, 'missing-lesson', 1), null);
});

test('lesson hash navigation round-trips encoded IDs and rejects malformed values', () => {
  const route = hashForLesson('02 unit/lesson 1');
  assert.equal(lessonIdFromHash(route), '02 unit/lesson 1');
  assert.equal(lessonIdFromHash('#home'), '');
  assert.equal(lessonIdFromHash('#lesson/%E0%A4%A'), '');
});

test('lesson parser keeps only title, textbook pages, headings and body paragraphs', () => {
  const parsed = parseLessonMarkdown(`---
title: 예시 소절
textbookRef: { pages: [10, 11] }
steps: [{ id: map, type: map }]
routines: { opener: { id: see-think-wonder } }
---
## 첫째 제목

첫째 문장입니다.
이어지는 문장입니다. [[old-chart]]

## 둘째 제목

둘째 문장입니다.`);

  assert.deepEqual(parsed, {
    title: '예시 소절',
    textbookRef: { pages: [10, 11] },
    blocks: [
      { type: 'heading', text: '첫째 제목' },
      { type: 'paragraph', text: '첫째 문장입니다. 이어지는 문장입니다.' },
      { type: 'heading', text: '둘째 제목' },
      { type: 'paragraph', text: '둘째 문장입니다.' },
    ],
  });
});
