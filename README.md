# 세계시민과 지리 교과서 읽기

교과서 목차에 따라 본문을 읽는 React + Vite 앱입니다.

## 실행

```sh
npm install
npm run dev
```

## 콘텐츠 형식

- `content/book/toc.yaml`은 대단원·중단원·소절의 목차를 담습니다.
- `content/book/<중단원>/lesson-<번호>.md`는 소절 본문입니다.
- 본문 파일은 YAML front matter의 `title`, `textbookRef.pages`와 `##` 소제목, 일반 단락으로 구성합니다.

앱은 차례와 읽기 이동만 제공합니다. 본문 저장·질문·자료 탐색·교사 기능은 포함하지 않습니다.

## 확인

```sh
npm test
npm run build
```
