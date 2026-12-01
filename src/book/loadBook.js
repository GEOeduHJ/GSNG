import { assembleBook } from './bookData.js';

const tocFiles = import.meta.glob('/content/book/toc.yaml', { query: '?raw', import: 'default', eager: true });
const lessonFiles = import.meta.glob('/content/book/*/lesson-*.md', { query: '?raw', import: 'default', eager: true });

export function getBook() {
  return assembleBook(Object.values(tocFiles)[0] ?? 'parts: []', lessonFiles);
}
