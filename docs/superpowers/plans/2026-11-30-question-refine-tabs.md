# 지도로 내 질문 구체화하기(탭 활동) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 01-01 절 1의 「내 질문으로 자료 읽기」와 「내 질문과 이 절」을 탭 4개짜리 「지도로 내 질문 구체화하기」 활동 하나로 바꾼다. 탭은 ① 지도에서 보기, ② AI와 질문 넓히기, ③ 지도로 점검하기, ④ 내 질문 다듬기다.

**Architecture:**
- 절 머리말의 `refine` 블록이 있는 절만 탭 활동을 그린다. 이런 절에서는 `LessonActivity`, 탐구 루틴 카드, `LessonQuestions` 대신 `RefineTabs`를 그린다.
- 상태 계산은 순수 함수 모듈 `refineModel.js`에 모은다. 탭 조건, 프롬프트 조립, 후보 나누기, 마치기 저장이 여기에 들어간다.
- 화면은 이 모듈을 부르기만 한다.
- 기록은 v4의 `refineState[lessonId]`에 저장한다. 결과 파일에는 선택 필드 `refineResponses`로 담는다.

**Tech Stack:** React 19.3, Vite 8, Vitest 5 + jsdom + @testing-library/react(user-event·jest-dom 없음), MapLibre 6.19, yaml

**Spec:** `docs/superpowers/specs/2026-11-30-question-refine-tabs-design.md`

## Global Constraints

- 새 패키지를 설치하지 않는다. 서버, API 키, 기기 안 AI 모델을 쓰지 않는다.
- 외부 AI는 「프롬프트 복사 + 새 창 열기」로만 연결한다. 링크는 `https://gemini.google.com/`이고, 문구는 「학교에서 안내한 계정으로만 씁니다」다.
- 프롬프트에 학생 이름, 별칭, `recordId`를 넣지 않는다.
- 저장 형식, 결과 파일, 피드백 파일의 호환
  - localStorage는 `gsng-textbook-v4`를 유지한다.
  - 결과 파일은 `schema: gsng-unit-result`, `schemaVersion: 1`을 유지한다.
  - 피드백 파일 형식은 바꾸지 않는다.
  - 옛 기록과 옛 파일은 그대로 읽혀야 한다.
- `refine`이 없는 다른 40개 절의 화면과 동작은 바꾸지 않는다.
- CSS 글자 크기는 14px 이상이다(`checkCssFontSizes`).
- 화면 문구는 설계 문서 5장의 문장을 그대로 쓴다. 탭 이름, 버튼 이름, 프롬프트 줄, 선택지가 해당된다.
- 지도 값은 화면에 소수 첫째 자리로 보이고, 기록에는 원래 값을 남긴다(예: KOR 82.258… → 「82.3%」).
- 「AI 없이 진행」 길로도 탭 ①→④를 끝까지 마칠 수 있어야 한다.
- 작업 규칙
  - 실패하는 테스트를 먼저 쓴다.
  - 각 작업 끝에 `npx vitest run`과 `npm run check:book`을 실행한다.
  - 마지막에 `npm run build`를 실행한다.
  - 병합, 푸시, 설치를 하지 않는다.

## Review Focus

1. AI 답이 번호 없는 한 덩어리 문단이면 후보가 1개로 나뉜다. 학생은 후보 칸을 직접 더하고 고쳐 2개 이상을 만들 수 있어야 한다(작업 2·5 테스트).
2. `navigator.clipboard`가 없거나 거부되면 오류 없이 다음과 같이 동작해야 한다(작업 5 테스트).
   - 프롬프트 칸을 선택해 둔다.
   - 「직접 복사하세요」 안내를 보인다.
   - 복사 시도 시각은 기록한다.
3. 중심 질문이 이미 3개면 「중단원 중심 질문에 더하기」가 잠기고 안내가 보인다(작업 2·5 테스트).
4. `refineState`가 없는 옛 기록과 옛 결과 파일, 01-01 절 1의 옛 `activityState`가 있는 기록이 오류 없이 열린다(작업 3 테스트).
5. 「한 번 더 다듬기」로 두 번째 회차를 마쳐도 질문과 근거가 중복되지 않는다(작업 2 테스트).
   - 질문: 같은 질문에 수정 기록만 더해진다.
   - 근거: 같은 후보에서 나온 근거는 바꿔 쓴다.

---

### Task 1: 콘텐츠 형식 — `refine` 해석·검사, 01-01 절 1 설정

**Files:**
- Modify: `src/content-loader/parse.js`(`parseLesson`)
- Modify: `src/content-loader/validate.js`(`checkLesson` 경로에 `checkRefine`)
- Modify: `content/book/01-01/lesson-1.md`(머리말)
- Test: `tests/parse.test.js`, `tests/validate.test.js`

**Interfaces:**
- Produces: `lesson.refine`. 설정이 없으면 `null`, 있으면 아래 형태다.
  ```
  { title, mapStep, countries:{min,max}, checkSteps:[], scales:[],
    prompt:{ role, dataLine, blanks:[{id,label,lead?,tail?,example}], request, conditions },
    aiLink:{ label, url } }
  ```

- [ ] **Step 1: 실패하는 테스트**
  - `parse.test.js` 「parses refine block」
    - `refine` 머리말이 있는 절에서 `lesson.refine.mapStep === 'd1'`, `countries` = `{min:2,max:3}`
    - `refine`이 없는 절은 `lesson.refine === null`
  - `validate.test.js` 「refine rules」. 다음 각각이 오류 문자열을 낸다.
    - `mapStep`이 map이 아닌 단계를 가리킴
    - `checkSteps`에 없는 단계 id가 있음
    - 빈칸이 0개이거나 4개임
    - 빈칸 `id`가 겹침
    - `aiLink.url`이 http임
    - `refine`과 `activity.template`이 함께 있음
- [ ] **Step 2:** `npx vitest run tests/parse.test.js tests/validate.test.js` → 새 테스트가 FAIL
- [ ] **Step 3: 구현**
  - `parseLesson`에 `refine: isPlainObject(data.refine) ? data.refine : null`을 더한다.
  - `checkRefine(lesson, where, errors)`를 만들어 위 규칙을 검사한다. 오류 접두어는 `${where}: refine`이다.
- [ ] **Step 4: 01-01 lesson-1.md 머리말 수정**
  - `activity` 블록을 지운다.
  - 설계 문서 6장의 `refine` 블록을 그대로 넣는다.
  - `routines`는 그대로 둔다.
- [ ] **Step 5:** `npx vitest run` 전체와 `npm run check:book` → PASS
- [ ] **Step 6: 커밋** `feat(refine): parse and validate lesson refine block; configure 01-01 lesson 1`

### Task 2: 순수 로직 — `src/book/refine/refineModel.js`

**Files:**
- Create: `src/book/refine/refineModel.js`
- Test: `tests/refine-model.test.js`

**Interfaces:**
- Consumes: `newQuestion`, `reviseQuestion`, `selectedQuestions`, `questionText`(`src/book/qft/questions.js`)
- Produces(모두 named export):
  - `emptyRefineState() -> RefineState`
    - `{ tab:1, countries:[], startQuestionId:null, startText:'', startOrigin:'', noticed:'', blanks:{}, scale:'', copies:[], aiOpenings:[], aiMode:'', aiAnswer:'', candidates:[], final:{text:'',changes:[],other:''}, nextQuestion:'', addToPriority:false, completedAt:null, finalQuestionId:null, rounds:[] }`
  - `canAdvance(state, tab, config) -> boolean`
    - tab 1: 나라 `config.countries.min`개 이상, 처음 질문 있음, `noticed` 10자 이상(공백 제외)
    - tab 2: 빈칸마다 10자 이상이고 `example`의 「(예시) 」를 뗀 문장과 다름, `scale` 있음, 그리고 다음 둘 중 하나
      - `aiMode==='ai'`이고 `aiAnswer` 20자 이상
      - `aiMode==='none'`이고 후보 텍스트 2개 이상
    - tab 3: `answerable`과 `reason`(10자 이상)을 채운 후보 2개 이상
  - `canCopy(state, config) -> boolean`: tab 2 조건에서 AI 답 부분만 뺀 것
  - `buildPrompt(config, state) -> { text, parts:[{ text, kind:'auto'|'student' }] }`
    - 줄 순서와 머리표: `[역할]` `[내 질문]` `[자료]` `[지도에서 고른 나라와 값]` `[내가 주목한 차이]` `[내 예상]` `[살펴볼 공간 규모]` `[요청]` `[조건]`
    - 나라와 값의 형식: 「대한민국 82.3%, 미국 24.9%」
  - `splitCandidates(aiAnswer) -> string[]`
    - 「1.」「1)」「-」「•」로 시작하는 줄로 나눈다. 최대 3개다.
    - 바로 뒤의 「필요한 자료」 줄은 앞 후보에 붙인다.
    - 번호가 없으면 전체를 1개로 둔다.
  - `isVerbatim(text, others:string[]) -> boolean`: 공백과 문장부호를 무시하고 비교한다.
  - `resetAfterStart(state) -> RefineState`: tab 1 입력만 남기고 2~4를 비운다. `tab:1`이다.
  - `finishRefine(record, lesson, state, now:Date) -> { record, state }`
    - **1회차**(`finalQuestionId` 없음)
      - `newQuestion(final.text, { fromLessonId: lesson.id, origin: aiMode==='ai'?'external-ai':'student' })`로 새 질문을 만든다.
      - 새 질문에 `refinedFrom:{ questionId: startQuestionId ?? null, text: startText, origin: startOrigin }`과 `refineChanges: final.changes(+other)`를 더한다.
      - `addToPriority`이고 중심 질문이 3개 미만이면 `selected:true`로 둔다.
      - 처음 질문은 바꾸지 않는다.
    - **2회차 이상**(`finalQuestionId` 있음)
      - 그 질문에 `reviseQuestion`을 적용한다(`source`는 같은 규칙, `reason`은 구체화된 점 문장).
      - `refineChanges`를 갱신한다.
    - **근거**
      - 대상: `answerable`이 `yes`/`partial`인 후보
      - 형태: `{ id, questionId: finalId, lessonId, stepId: stepIds[0], note: reason, sourceRef:{ kind:'refine', lessonId, candidateId } }`
      - 같은 `candidateId`의 근거는 바꿔 쓴다.
    - `routineState[lesson.id].closing`에 `{used, now}` 입력이 있으면 저장한다.
    - `nextQuestion`이 4자 이상이면 `newQuestion(…, { fromLessonId, origin:'student' })`로 질문 목록에 더한다. 다시 마칠 때는 중복하지 않는다(`state.nextQuestionId`로 추적).
    - 반환되는 `state`: `completedAt`, `finalQuestionId`를 채운다.
  - `startNextRound(state) -> RefineState`
    - 지금 회차의 내용을 `rounds`에 넣는다.
    - 처음 질문을 앞 최종 질문(`finalQuestionId`, `startOrigin:'refine'`)으로 둔다.
    - 나라는 유지하고, 나머지는 비운다.
  - `ANSWERABLE = [{value:'yes',label:'답할 수 있음'},{value:'partial',label:'일부만'},{value:'other',label:'다른 자료 필요'}]`
  - `MAP_MATCH = [{value:'match',label:'맞음'},{value:'differ',label:'다름'},{value:'none',label:'AI가 수치를 말하지 않음'}]`
  - `CHANGE_OPTIONS = ['장소가 구체화되었다','공간 규모가 분명해졌다','필요한 자료가 드러났다']`(+ 「기타」는 `other`)

- [ ] **Step 1: 실패하는 테스트(`tests/refine-model.test.js`)**
  - `canAdvance`
    - tab 1~3의 경계값: 9자 / 10자
    - 예시 문장을 그대로 쓰면 false
    - `aiMode` 두 길
  - `buildPrompt`
    - `text`에 「대한민국 82.3%, 미국 24.9%」가 있다.
    - 학생 빈칸이 `kind:'student'`다.
    - 이름이나 `recordId`가 들어가지 않는다(record에 `displayName:'홍길동'`을 줘도 `text`에 없음).
  - `splitCandidates`
    - 번호 3개 → 3개
    - 번호 없는 문단 → 1개(Review Focus 1)
  - `isVerbatim`: 띄어쓰기와 마침표만 다르면 true
  - `finishRefine` 1회차
    - 새 질문 1개가 생기고 `origin:'external-ai'`, `refinedFrom.questionId === startQuestionId`다.
    - 처음 질문의 `revisions`는 그대로다.
    - 근거 2개의 `sourceRef.kind === 'refine'`이다.
  - `finishRefine` + `startNextRound` + 다시 `finishRefine`
    - 질문 수는 그대로다.
    - 그 질문의 `revisions.length === 1`이다.
    - 근거가 중복되지 않는다(Review Focus 5).
  - `addToPriority`: 중심 질문이 이미 3개면 `selected`가 false로 남는다(Review Focus 3).
  - `aiMode:'none'` → 새 질문의 `origin === 'student'`
- [ ] **Step 2:** `npx vitest run tests/refine-model.test.js` → FAIL(모듈 없음)
- [ ] **Step 3:** `refineModel.js`를 구현한다.
- [ ] **Step 4:** 실행 → PASS. 이어서 전체 `npx vitest run` → PASS
- [ ] **Step 5: 커밋** `feat(refine): refine state model — gating, prompt, candidates, finish`

### Task 3: 저장·결과 파일 호환

**Files:**
- Modify: `src/storage/unitRecords.js`(`emptyUnitRecord`, `normalizeUnitRecord`)
- Modify: `src/storage/resultFile.js`(`buildResultFile`, `hasValidShape`, `validResultQuestion`)
- Modify: `src/storage/feedbackFile.js`(질문 스냅샷 검사가 `refinedFrom`, `refineChanges`를 허용하도록. 형식 이름·버전은 유지)
- Test: `tests/storage.test.js`, `tests/question-history.test.jsx`(또는 새 `tests/refine-storage.test.js`)

**Interfaces:**
- Produces
  - `record.refineState`: 항상 객체이고, 값은 lessonId별 객체다.
  - 결과 파일의 `refineResponses`
  - 질문의 선택 필드 `refinedFrom:{questionId:string|null,text:string,origin:string}`, `refineChanges:string[]`

- [ ] **Step 1: 실패하는 테스트**
  - `normalizeUnitRecord`
    - `refineState`가 없으면 `{}`다.
    - 객체가 아닌 값은 버린다.
    - 01-01 옛 `activityState`가 있는 기록이 오류 없이 정규화된다(Review Focus 4).
  - `buildResultFile`이 `refineResponses`를 담는다.
  - `parseResultFile`
    - `refineResponses` 없는 옛 파일 → ok
    - `refineResponses:"x"` → 거부
    - `refinedFrom`이 있는 질문 → ok
    - `refinedFrom:{questionId:3}` → 거부
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현한다. `schemaVersion`은 1을 유지한다.
- [ ] **Step 4:** 전체 `npx vitest run` → PASS
- [ ] **Step 5: 커밋** `feat(refine): store refineState and carry refineResponses in result files`

### Task 4: 지도 — 나라 고르기

**Files:**
- Modify: `src/viz/mapData.js`(새 함수 `countryOptions`)
- Modify: `src/viz/DataMap.jsx`(선택 지원 props)
- Test: `tests/refine-map.test.js`(새 파일, 순수 함수만)

**Interfaces:**
- Produces
  - `countryOptions(baseGeojson, payload) -> [{ iso, name, value|null }]`
    - 이름 가나다순으로 정렬한다.
    - 값이 없으면 `null`이다(고를 수 없음 표시용).
  - `formatValue(value, unit) -> string`(예: `82.258, '%'` → 「82.3%」)
  - `DataMap`의 새 선택 props(모두 없으면 지금과 똑같이 동작)
    - `selectable?: boolean`
    - `selected?: string[]`(ISO3)
    - `onSelectCountry?: (iso:string) => void`
  - 구현 방식
    - `countries-fill` 클릭에서 feature의 ISO3를 넘긴다.
    - 선택한 나라는 테두리 강조 레이어(`countries-selected`, 필터 `['in', iso, …selected]`)로 표시한다.
    - 값이 없는 나라는 클릭해도 `onSelectCountry`를 부르지 않는다.

- [ ] **Step 1: 실패하는 테스트**
  - `countryOptions`
    - 대한민국 `value≈82.258`이 나온다.
    - 값 없는 나라의 `value`는 `null`이다.
    - 이름순으로 정렬된다.
  - `formatValue(82.258,'%') === '82.3%'`
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현한다. MapLibre 동작은 jsdom에서 검사하지 않고, Claude가 브라우저에서 확인한다.
- [ ] **Step 4:** 전체 `npx vitest run` → PASS
- [ ] **Step 5: 커밋** `feat(map): country selection on choropleth maps`

### Task 5: 탭 화면 — `RefineTabs`와 절 배치

**Files:**
- Create: `src/book/refine/RefineTabs.jsx`(탭 머리, 진행, 저장)
- Create: `src/book/refine/RefineSteps.jsx`(탭 ①~④ 각 패널. 파일이 커지면 탭별로 나눠도 됨)
- Modify: `src/book/lesson/LessonSpread.jsx`
  - `lesson.refine`이 있으면 `lesson-after`를 `<LessonSummary/>` 다음 `<RefineTabs/>` 순서로 그린다.
  - `LessonActivity`와 `LessonQuestions`는 그리지 않는다.
- Modify: `src/book/book.css`(탭 스타일, 14px 이상)
- Test: `tests/refine-tabs.test.jsx`

**Interfaces:**
- Consumes
  - Task 2의 모든 export
  - Task 4의 `DataMap` 선택 props, `countryOptions`, `formatValue`
  - `useUnitRecord(unit.id)`
  - `routineForSlot`(탭 머리 루틴 이름)
- 화면 규칙(설계 5장)
  - **탭 머리:** `role="tablist"`. 지난 탭은 누를 수 있고, 아직 열리지 않은 탭은 `aria-disabled`다.
  - 탭마다 「생각 루틴 · 영어 이름(우리말 풀이)」 머리를 붙인다. 루틴 대응은 다음과 같다.
    - 탭 ①: opener(see-think-wonder)
    - 탭 ②: inquiry(three-whys) + 「공간 규모」
    - 탭 ③: what-makes-you-say-that(루틴 사전에서 이름을 가져온다)
    - 탭 ④: closing(used-to-think)
  - **탭 ①**
    - 지도와 나라 목록 `<select>`(키보드 대안)
    - 처음 질문 라디오 세 갈래: 여는 쪽에서 고른 질문 / 생각 열기 「궁금한 것」 응답(있을 때) / 새로 쓰기
    - 「지도에서 주목한 점」
  - **탭 ②**
    - 빈칸 입력. `noticed` 빈칸은 탭 ①의 「주목한 점」을 처음 값으로 둔다.
    - 공간 규모 라디오
    - 프롬프트 미리보기: 학생 부분은 `<mark>`로 표시한다.
    - 「프롬프트 복사」 버튼: `canCopy`일 때만 열린다.
      - `navigator.clipboard.writeText`를 쓴다. 실패하거나 없으면 읽기 전용 textarea를 select하고 「직접 복사하세요」를 보인다.
      - 어느 쪽이든 `copies`에 시각을 더한다.
    - 「Gemini 열기(새 창)」 링크: 누르면 `aiOpenings`에 시각을 더한다.
    - 「AI 답 붙여 넣기」 textarea
    - 「AI 없이 진행」 선택 → 후보 질문 입력칸 3개
  - **탭 ③**
    - 후보 목록: `splitCandidates` 결과에서 시작한다. 고치기, 지우기, 더하기(최대 3)가 된다.
    - 후보마다 `ANSWERABLE` 라디오, 근거 자료 체크박스(`refine.checkSteps`의 단계 label), `MAP_MATCH` 라디오(`aiMode==='ai'`일 때만), 「그렇게 판단한 근거」
    - 같은 지도(선택 props 없이 보기만)
  - **탭 ④**
    - 처음 질문 → 후보(점검 결과) → 최종 질문 칸
    - 「처음 질문은 바뀌지 않고, 최종 질문은 새 질문으로 저장됩니다」 한 줄
    - 「후보를 바탕으로 고쳐 쓰기」
    - `isVerbatim`(후보, 처음 질문과 비교)이면 저장을 막고 안내한다.
    - `CHANGE_OPTIONS` 체크와 기타
    - 「중단원 중심 질문에 더하기」: 3개면 잠기고 「여는 쪽에서 하나를 빼면 더할 수 있습니다」를 보인다.
    - 예전 생각·지금 생각
    - 다음에 탐구할 질문
    - 「이 절 마치기」 → `finishRefine`
    - 마친 뒤에는 읽기 전용이고, 「한 번 더 다듬기」 → `startNextRound`
  - **처음 질문이나 나라를 바꿀 때**: 탭 ②에 입력이 있고 아직 마치지 않았으면 `window.confirm`을 띄운다. 확인하면 `resetAfterStart`를 부른다.
  - **저장:** 입력할 때마다 `update`로 `refineState[lesson.id]`에 저장한다. 새로고침하면 `tab`과 입력이 복원된다.

- [ ] **Step 1: 실패하는 테스트(`tests/refine-tabs.test.jsx`)**
  - 기존 테스트의 `BookProvider` 렌더 방식을 따른다. 지도는 `countryOptions` 목록 `<select>`로 고른다.
  - 「AI 길 끝까지」
    - 나라 2개, 여는 쪽 질문, 주목한 점 → 다음
    - 빈칸·규모 → 복사(`navigator.clipboard` mock) → AI 답 붙여 넣기 → 다음
    - 후보 2개 점검 → 다음
    - 최종 질문 → 마치기
    - 확인: 질문 목록에 `origin:'external-ai'` 새 질문이 생기고, 처음 질문 문장은 그대로이며, `refineState.completedAt`이 있다.
  - 「AI 없이 진행 길」: 후보 2개를 직접 쓰고 마치면 `origin:'student'`다.
  - 「다음 단계 잠김」: 주목한 점 9자에서 버튼이 `disabled`다.
  - 「복사 실패」: `navigator.clipboard` 없음 → 「직접 복사하세요」가 보이고 `copies.length===1`이다(Review Focus 2).
  - 「후보 직접 더하기」: 번호 없는 AI 답 → 후보 1개 → 「후보 더하기」로 2개 → 다음 단계가 열린다(Review Focus 1).
  - 「그대로 복사 막기」: 최종 질문이 후보와 같으면 「이 절 마치기」가 disabled다.
  - 「중심 질문 3개 잠금」(Review Focus 3)
  - 「처음 질문 바꾸면 확인 후 초기화」(`window.confirm` mock true → 탭 ② 입력이 비워짐)
  - 「다른 절은 그대로」: 01-01 절 2에 탭 목록이 없고 「내 질문으로 자료 읽기」·「내 질문과 이 절」이 그대로다.
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** 전체 `npx vitest run`, `npm run check:book` → PASS. 01-01 절 1을 전제한 기존 테스트가 깨지면 새 구조에 맞게 고치고 보고에 적는다.
- [ ] **Step 5: 커밋** `feat(refine): four-tab question refining activity for refine lessons`

### Task 6: 근거 표시와 교사 쪽

**Files:**
- Modify: `src/book/close/UnitClosing.jsx`, `src/book/qft/LessonQuestions.jsx`
  - 근거 목록의 출처 표시에 `sourceRef.kind==='refine'` → 「질문 구체화 점검」을 더한다.
- Modify: `src/teacher/summarize.js`(`refineResponses`를 학생 행에 실음), `src/teacher/TeacherPage.jsx`
  - `StudentDetail`에 「질문 구체화」 칸을 둔다. 절마다 다음을 보여 준다.
    - 처음 질문
    - 고른 나라와 값
    - 빈칸
    - AI 사용 여부(`aiMode`, 복사·열기 횟수)
    - AI 답(`<details>` 접힘)
    - 후보 점검
    - 최종 질문과 구체화된 점
    - 회차 수
- Test: `tests/teacher.test.jsx`, `tests/closing.test.jsx`

- [ ] **Step 1: 실패하는 테스트**
  - 교사 쪽에서 `refineResponses`가 있는 결과 파일을 불러오면 「질문 구체화」, 최종 질문 문장, 「AI 답」 접힘이 보인다.
  - 옛 파일은 이 칸 없이 그대로 보인다.
  - 마무리 쪽 근거 목록에 「질문 구체화 점검」이 표시된다.
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** 전체 `npx vitest run` → PASS
- [ ] **Step 5: 커밋** `feat(refine): show refine evidence and responses on closing and teacher pages`

### Task 7: 교사용 안내·도움말

**Files:**
- Modify: `content/book/01-01/teacher.md`
- Modify: `src/book/HelpPage.jsx`
- Modify: `README.md`
- Test: `tests/teacher-content.test.js`(기존 차시 합계 검사가 계속 통과)

- [ ] **Step 1: teacher.md**
  - 2차시 줄을 설계 9장 배분으로 바꾼다: 생각 열기 5분, 본문·핵심 정리 15분, 탭 ① 6분, ② 9분, ③ 9분, ④ 6분 = 50분.
  - 「생각 루틴」 절 1 줄을 탭별 루틴으로 고친다.
  - AI 계정이 없는 학급 운영을 적는다: 「AI 없이 진행」으로 짝과 후보 만들기.
  - 개인정보 문장을 더한다: AI 답이 결과 파일에 담김, 외부 AI에는 학생이 붙여 넣은 내용이 전송됨, 링크·복사 기록은 실제 사용의 하한.
- [ ] **Step 2: 도움말** 「질문 기반 수업 흐름과 피드백」 구역에 다음을 한두 문장으로 더한다.
  - 01-01 절 1의 탭 활동
  - 빈칸 프롬프트
  - 개인정보 안내
- [ ] **Step 3: README** 기능 목록에 한 줄을 더한다.
- [ ] **Step 4:** `npx vitest run`, `npm run check:book`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `docs(refine): teacher plan, help and README for 01-01 lesson 1 tab activity`
