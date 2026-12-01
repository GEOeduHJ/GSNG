import { useEffect, useMemo, useState } from 'react';
import { adjacentLessonId, findLesson, flattenLessons, hashForLesson, lessonIdFromHash } from './bookData.js';
import './book.css';

function pageLabel(pages = []) {
  if (!pages.length) return '';
  return pages.length === 1 ? `${pages[0]}쪽` : `${pages[0]}–${pages.at(-1)}쪽`;
}

function InlineText({ text }) {
  const chunks = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return chunks.map((chunk, index) => {
    if (chunk.startsWith('**') && chunk.endsWith('**')) return <strong key={index}>{chunk.slice(2, -2)}</strong>;
    if (chunk.startsWith('*') && chunk.endsWith('*')) return <em key={index}>{chunk.slice(1, -1)}</em>;
    return <span key={index}>{chunk}</span>;
  });
}

function Contents({ parts, currentId, onSelect }) {
  return (
    <nav className="contents" aria-label="교과서 목차">
      {parts.map((part) => (
        <details className="contents-part" key={part.id} open={part.units?.some((unit) => unit.lessons?.some((lesson) => `${unit.id}-${lesson.index}` === currentId))}>
          <summary><span className="part-number">{part.numeral}</span><span>{part.title}</span></summary>
          {part.units?.map((unit) => (
            <details className="contents-unit" key={unit.id} open={unit.lessons?.some((lesson) => `${unit.id}-${lesson.index}` === currentId)}>
              <summary>{unit.title}</summary>
              <ol>
                {unit.lessons?.map((lesson) => {
                  const id = `${unit.id}-${lesson.index}`;
                  return (
                    <li key={id}>
                      <button className={id === currentId ? 'contents-lesson is-active' : 'contents-lesson'} type="button" onClick={() => onSelect(id)} aria-current={id === currentId ? 'page' : undefined}>
                        <span className="lesson-number">{String(lesson.index).padStart(2, '0')}</span>
                        <span>{lesson.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </details>
          ))}
        </details>
      ))}
    </nav>
  );
}

function routeId() {
  return lessonIdFromHash(window.location.hash);
}

export default function App({ book }) {
  const parts = book?.parts ?? [];
  const allIds = useMemo(() => flattenLessons(parts), [parts]);
  const [currentId, setCurrentId] = useState(() => routeId());
  const [menuOpen, setMenuOpen] = useState(false);
  const lesson = findLesson(parts, book?.lessons ?? {}, currentId);
  const currentIndex = allIds.indexOf(currentId);

  useEffect(() => {
    const syncHash = () => setCurrentId(routeId());
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
    };
  }, []);

  useEffect(() => {
    document.title = lesson ? `${lesson.title} · 세계시민과 지리` : '차례 · 세계시민과 지리';
  }, [lesson]);

  function selectLesson(id) {
    setCurrentId(id);
    setMenuOpen(false);
    window.history.pushState({}, '', hashForLesson(id));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function move(delta) {
    const target = adjacentLessonId(parts, currentId, delta);
    if (target) selectLesson(target);
  }

  return (
    <div className={`reader-shell${menuOpen ? ' menu-open' : ''}`}>
      <aside className="reader-sidebar">
        <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); setCurrentId(''); window.history.pushState({}, '', '#home'); setMenuOpen(false); }}>
          <span className="brand-mark" aria-hidden="true">지</span>
          <span><strong>세계시민과 지리</strong><small>고등학교 교과서</small></span>
        </a>
        <Contents parts={parts} currentId={currentId} onSelect={selectLesson} />
        <div className="sidebar-note">교과서 차례에 따라 읽기</div>
      </aside>

      {menuOpen && <button className="menu-scrim" type="button" aria-label="목차 닫기" onClick={() => setMenuOpen(false)} />}

      <main className="reading-area">
        <header className="reading-topbar">
          <button className="mobile-menu-toggle" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>차례</button>
          <div className="breadcrumb">
            {lesson ? <><span>{lesson.part.title}</span><span aria-hidden="true">/</span><strong>{lesson.unit.title}</strong></> : <strong>차례</strong>}
          </div>
          {lesson?.textbookRef?.pages?.length > 0 && <span className="page-reference">교과서 {pageLabel(lesson.textbookRef.pages)}</span>}
        </header>

        {lesson ? (
          <article className="lesson-reading">
            <div className="lesson-kicker">{lesson.part.numeral} · {lesson.unit.title}</div>
            <h1>{lesson.title}</h1>
            <div className="reading-rule" />
            {lesson.blocks.map((block, index) => block.type === 'heading'
              ? <h2 key={`${index}-${block.text}`}>{block.text}</h2>
              : <p key={`${index}-${block.text}`}><InlineText text={block.text} /></p>)}
            <nav className="lesson-pagination" aria-label="소절 이동">
              <button type="button" onClick={() => move(-1)} disabled={currentIndex <= 0}><span aria-hidden="true">←</span><span>앞 소절</span></button>
              <span>{String(currentIndex + 1).padStart(2, '0')} / {String(allIds.length).padStart(2, '0')}</span>
              <button type="button" onClick={() => move(1)} disabled={currentIndex < 0 || currentIndex >= allIds.length - 1}><span>다음 소절</span><span aria-hidden="true">→</span></button>
            </nav>
          </article>
        ) : (
          <section className="contents-cover">
            <p className="cover-label">고등학교 교과서</p>
            <h1>세계시민과<br />지리</h1>
            <p className="cover-description">차례를 따라 교과서 본문을 읽습니다.</p>
            <button type="button" className="cover-action" onClick={() => allIds[0] && selectLesson(allIds[0])}>첫 소절 읽기 <span aria-hidden="true">→</span></button>
            <div className="cover-index">4개 대단원 <span>·</span> 13개 중단원 <span>·</span> {allIds.length}개 소절</div>
          </section>
        )}
      </main>
    </div>
  );
}
