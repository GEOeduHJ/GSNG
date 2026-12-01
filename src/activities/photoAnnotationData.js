export const PHOTOS = {
  'lesson-02-02-3': {
    id: 'sagarmatha-lobuche-gorak-shep',
    title: '사가르마타 국립공원 · 로부체에서 고락 셉으로 가는 길',
    src: '/images/annotated-sources/sagarmatha-lobuche-gorak-shep.jpg',
    alt: '사가르마타 지역의 고산 암석 지대와 빙하, 눈 덮인 산들이 보인다. 전경에는 돌무더기와 여러 색의 천 조각이 놓여 있다.',
    author: 'Thomas Fuhrmann', date: '2013-05-05', license: 'CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:Sagarmatha_National_Park-Lobuche_to_Gorak_Shep_2013-05-05_12-37-25.jpg',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    context: '네팔 사가르마타 국립공원 안 로부체–고락 셉 경로의 사진이다. 사진은 촬영 순간의 한 장면이며 방문객 수, 변화 추세, 주민의 경험을 직접 보여 주지 않는다.',
  },
  'lesson-02-03-2': {
    id: 'mahabodhi-bodh-gaya',
    title: '인도 보드가야 · 마하보디 사원',
    src: '/images/annotated-sources/mahabodhi-bodh-gaya.jpg',
    alt: '인도 보드가야의 마하보디 사원 전경. 중앙에 높은 탑 모양의 사원 건축물이 있고 아래쪽에 작은 탑과 나무, 방문객들이 보인다.',
    author: "Franx'", date: '2011-11-04', license: 'CC BY 2.0',
    source: 'https://commons.wikimedia.org/wiki/File:Mahabodhi_Temple_,_Bodh_Gaya.jpg',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
    context: '인도 비하르주 보드가야의 마하보디 사원 사례다. 불교 전통과 연결된 장소라는 설명은 사진 자체가 아니라 지리·종교 자료와 함께 확인한다.',
  },
};

export const PHOTO_ZOOM_MIN = 1;
export const PHOTO_ZOOM_MAX = 2.5;
export const DEFAULT_PHOTO_ZOOM = 1;
export const isPlainRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
export const validCoordinate = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
export const isPhotoAnnotation = (value) => isPlainRecord(value)
  && validCoordinate(value.x) && validCoordinate(value.y)
  && (value.id == null || typeof value.id === 'string')
  && (value.observation == null || typeof value.observation === 'string')
  && (value.interpretation == null || typeof value.interpretation === 'string');

export function normalizePhotoZoom(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_PHOTO_ZOOM;
  const bounded = Math.max(PHOTO_ZOOM_MIN, Math.min(PHOTO_ZOOM_MAX, value));
  return Math.round(bounded * 4) / 4;
}

const quarantineEntry = (reason, raw, index) => ({ reason, ...(Number.isInteger(index) ? { index } : {}), raw });

/** Keeps usable records separate from invalid raw records without discarding either. */
export function normalizePhotoState(value, photoId) {
  const quarantine = [];
  if (!isPlainRecord(value)) {
    if (value !== undefined) quarantine.push(quarantineEntry('invalid-photo-state', value));
    return { photoId, zoom: DEFAULT_PHOTO_ZOOM, annotations: [], quarantine };
  }
  if (Object.keys(value).length === 0) {
    return { photoId, zoom: DEFAULT_PHOTO_ZOOM, annotations: [], quarantine };
  }
  if (value.photoId !== photoId) {
    quarantine.push(quarantineEntry('different-photo', value));
    return { photoId, zoom: DEFAULT_PHOTO_ZOOM, annotations: [], quarantine };
  }

  if (Array.isArray(value.quarantine)) quarantine.push(...value.quarantine);
  else if (value.quarantine !== undefined) quarantine.push(quarantineEntry('invalid-quarantine-list', value.quarantine));

  const zoom = normalizePhotoZoom(value.zoom);
  if (value.zoom !== undefined && value.zoom !== zoom) quarantine.push(quarantineEntry('invalid-zoom', value.zoom));
  let annotations = [];
  if (Array.isArray(value.annotations)) {
    annotations = value.annotations.filter(isPhotoAnnotation);
    value.annotations.forEach((entry, index) => {
      if (!isPhotoAnnotation(entry)) quarantine.push(quarantineEntry('invalid-annotation', entry, index));
    });
  } else if (value.annotations !== undefined) {
    quarantine.push(quarantineEntry('invalid-annotation-list', value.annotations));
  }
  return { ...value, photoId, zoom, annotations, quarantine };
}

/** Returns valid state for this exact photo and retains invalid source data read-only. */
export function photoStateFor(value, photoId) {
  return normalizePhotoState(value, photoId);
}

/** Normalize photo states in unit/result JSON while retaining unrelated lesson responses. */
export function normalizePhotoResponses(value) {
  if (!isPlainRecord(value)) return value;
  const next = { ...value };
  for (const [lessonId, photo] of Object.entries(PHOTOS)) {
    const lessonState = next[lessonId];
    if (!isPlainRecord(lessonState)) continue;
    let changed = false;
    const routines = { ...lessonState };
    for (const [routineId, response] of Object.entries(routines)) {
      if (!isPlainRecord(response) || !Object.hasOwn(response, 'photoAnnotation')) continue;
      routines[routineId] = { ...response, photoAnnotation: normalizePhotoState(response.photoAnnotation, photo.id) };
      changed = true;
    }
    if (changed) next[lessonId] = routines;
  }
  return next;
}
