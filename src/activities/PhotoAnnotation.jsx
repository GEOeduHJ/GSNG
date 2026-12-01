import { useId, useState } from 'react';
import { DEFAULT_PHOTO_ZOOM, PHOTOS, normalizePhotoZoom, photoStateFor } from './photoAnnotationData.js';

const clamp = (number) => Math.max(0, Math.min(100, number));
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `photo-note-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function PhotoAnnotation({ lessonId, value = {}, onChange }) {
  const photo = PHOTOS[lessonId];
  const id = useId();
  const [placing, setPlacing] = useState(false);
  const photoState = photoStateFor(value, photo.id);
  const { zoom, annotations } = photoState;
  const save = (next) => onChange({ ...photoState, annotations: next });
  const saveZoom = (next) => onChange({ ...photoState, zoom: normalizePhotoZoom(next) });
  const quarantined = photoState.quarantine;
  const add = (x = 50, y = 50) => {
    const entry = { id: makeId(), x: clamp(x), y: clamp(y), observation: '', interpretation: '' };
    save([...annotations, entry]);
    setPlacing(false);
  };
  const update = (index, patch) => save(annotations.map((item, i) => i === index ? { ...item, ...patch } : item));
  const move = (index, dx, dy) => update(index, { x: clamp(Number(annotations[index].x) + dx), y: clamp(Number(annotations[index].y) + dy) });
  function placeFromPointer(event) {
    if (!placing) return;
    const rect = event.currentTarget.getBoundingClientRect();
    add(((event.clientX - rect.left) / rect.width) * 100, ((event.clientY - rect.top) / rect.height) * 100);
  }

  return <section className="photo-annotation" aria-labelledby={`${id}-heading`}>
    <h3 id={`${id}-heading`}>사진 자세히 보기 · 관찰과 해석 주석</h3>
    <p>{photo.context}</p>
    <p className="hint">사진에서 직접 보이는 내용은 관찰에, 그 의미나 원인에 대한 생각은 해석에 적으세요. 사진만으로 알 수 없는 점도 표시할 수 있습니다.</p>
    <div className="photo-controls no-print">
      <label htmlFor={`${id}-zoom`}>사진 확대</label>
      <input id={`${id}-zoom`} type="range" min="1" max="2.5" step="0.25" value={zoom} onChange={(event) => saveZoom(Number(event.target.value))} />
      <output htmlFor={`${id}-zoom`}>{zoom.toFixed(2)}×</output>
      <button type="button" className="button secondary" onClick={() => saveZoom(DEFAULT_PHOTO_ZOOM)}>확대 초기화</button>
      <button type="button" className="button secondary" aria-pressed={placing} onClick={() => setPlacing((current) => !current)}>{placing ? '사진을 눌러 위치 지정' : '주석 위치 선택'}</button>
      <button type="button" className="button secondary" onClick={() => add()}>가운데에 주석 추가</button>
    </div>
    {placing && <p role="status" className="hint">사진을 누르면 그 위치에 주석을 추가합니다. 키보드 사용 시 ‘가운데에 주석 추가’를 선택한 뒤 목록에서 위치를 조정하세요.</p>}
    <div className={`photo-viewport${placing ? ' is-placing' : ''}`}>
      <div className="photo-plane" style={{ width: `${zoom * 100}%` }} onClick={placeFromPointer}>
        <img src={photo.src} alt={photo.alt} draggable="false" />
        {annotations.map((annotation, index) => <button
          key={annotation.id || index} type="button" className="photo-pin"
          style={{ left: `${clamp(Number(annotation.x) || 0)}%`, top: `${clamp(Number(annotation.y) || 0)}%` }}
          aria-label={`주석 ${index + 1} 위치, 가로 ${Math.round(annotation.x)}퍼센트 세로 ${Math.round(annotation.y)}퍼센트`}
          onClick={(event) => { event.stopPropagation(); document.getElementById(`${id}-observation-${index}`)?.focus(); }}
        >{index + 1}</button>)}
      </div>
    </div>
    <p className="photo-attribution">사진: {photo.title} · {photo.author}, {photo.date} · <a href={photo.source} target="_blank" rel="noreferrer">원본 기록</a> · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a></p>
    <p className="hint">사진은 수업 화면 안에 표시되며 확대와 주석은 이 기기에 저장됩니다. 원본과 이용 조건은 연결된 출처에서 확인할 수 있습니다.</p>
    {quarantined.length > 0 && <details className="photo-quarantine">
      <summary>격리된 이전 사진 기록 {quarantined.length}건 · 현재 사진에 적용되지 않음</summary>
      <p className="hint">출처 사진 ID가 다르거나 형식이 맞지 않은 원본 기록입니다. 데이터 손실을 막기 위해 보존했으며 주석·근거로 사용하지 않습니다.</p>
      <ol>{quarantined.map((entry, index) => <li key={`quarantine-${index}`}>
        <strong>{entry?.reason ?? '확인할 수 없는 이전 형식'}{Number.isInteger(entry?.index) ? ` · 주석 ${entry.index + 1}` : ''}</strong>
        <pre>{JSON.stringify(entry?.raw, null, 2)}</pre>
      </li>)}</ol>
    </details>}
    {annotations.length > 0 && <ol className="photo-annotation-list">{annotations.map((annotation, index) => <li key={annotation.id || index}>
      <fieldset>
        <legend>사진 주석 {index + 1} · 위치 {Math.round(annotation.x)}%, {Math.round(annotation.y)}%</legend>
        <label htmlFor={`${id}-observation-${index}`}>사진에서 직접 관찰한 내용</label>
        <textarea id={`${id}-observation-${index}`} rows="2" value={annotation.observation ?? ''} onChange={(event) => update(index, { observation: event.target.value })} />
        <label htmlFor={`${id}-interpretation-${index}`}>해석 또는 더 확인할 점</label>
        <textarea id={`${id}-interpretation-${index}`} rows="2" value={annotation.interpretation ?? ''} onChange={(event) => update(index, { interpretation: event.target.value })} />
        <div className="row-actions no-print" aria-label={`주석 ${index + 1} 위치 조정`}>
          <button type="button" className="button secondary" aria-label={`주석 ${index + 1} 왼쪽으로 이동`} onClick={() => move(index, -2, 0)}>←</button>
          <button type="button" className="button secondary" aria-label={`주석 ${index + 1} 위로 이동`} onClick={() => move(index, 0, -2)}>↑</button>
          <button type="button" className="button secondary" aria-label={`주석 ${index + 1} 아래로 이동`} onClick={() => move(index, 0, 2)}>↓</button>
          <button type="button" className="button secondary" aria-label={`주석 ${index + 1} 오른쪽으로 이동`} onClick={() => move(index, 2, 0)}>→</button>
          <button type="button" className="button secondary" aria-label={`주석 ${index + 1} 삭제`} onClick={() => save(annotations.filter((_, i) => i !== index))}>주석 삭제</button>
        </div>
      </fieldset>
    </li>)}</ol>}
    <div className="row-actions no-print"><button type="button" className="button secondary" onClick={() => window.print()}>사진과 주석 인쇄 / PDF 저장</button></div>
  </section>;
}

export default PhotoAnnotation;
