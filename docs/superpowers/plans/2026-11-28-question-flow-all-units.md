# Question Flow Across All Units Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the existing question-centered lesson and feedback flow to all 13 units, preserving legacy records and file schemas.

**Architecture:** Remove the two-unit allowlist from shared storage, lesson, closing, and teacher-feedback paths. Use the section index to choose the default routine, keep existing localStorage and JSON versions, and update all 11 remaining teacher guides with 50-minute schedules.

**Tech Stack:** React, JavaScript, Vitest, Markdown/YAML textbook content.

**Spec:** `docs/superpowers/specs/2026-11-28-question-based-pilot-design.md` plus researcher decision B11 in the work order.

## Global Constraints

- No merges, pushes, package installs, or writes outside the work directory.
- Keep localStorage v4, result schemaVersion 1, and feedback schema/version/fields unchanged.
- Read old records with no `recordId`; generate it on first actual update and leave missing origins as “기록 없음”.
- Every lesson section schedule totals 50 minutes; three-section units use five classes, and 02-01/02-02 use six.
- Preserve B8: the inquiry activity remains expanded as the core task.

## Review Focus

- Four-section unit's section 4 uses the inquiry default — test with 02-01 section 4.
- Legacy records preserve absent origin while the first update adds identity — test storage and UI update.
- Feedback remains restricted to matching unit, record, and question IDs — test import round trip.
- External AI link requires completed prioritization, a valid selection, and a reason — test opening flow.
- Every schedule sums to 50 minutes — parse every teacher guide in a test.

---

### Task 1: Generalize record identity and question-flow gates

**Files:** `src/storage/unitRecords.js`, `src/book/BookContext.jsx`, `src/storage/feedbackFile.js`, related unit-record/history/feedback tests.

- [ ] Write failing tests for identity creation on any unit's first real update and unchanged normalization of old records without origin or ID.
- [ ] Run those tests and confirm the allowlist blocks the new cases.
- [ ] Replace pilot-only identity and feedback validation gates with all-unit behavior.
- [ ] Run storage, history, and feedback tests.

### Task 2: Apply the lesson question flow to all sections

**Files:** `src/book/qft/UnitOpening.jsx`, `src/book/qft/LessonQuestions.jsx`, `src/book/lesson/RoutineCard.jsx`, `src/book/lesson/pilotRoutines.js` (rename), `src/activities/LessonActivity.jsx`, CSS and routine/lesson/opening tests.

- [ ] Add failing tests for 02-03 section order and 02-01 section 4's inquiry routine, with selectable routines and expanded activity.
- [ ] Run the tests and confirm the current non-pilot layout fails those expectations.
- [ ] Apply question history, source snapshot, external AI gates, answer reuse, selected-question context, and routine defaults to every unit.
- [ ] Rename pilot-specific module and CSS identifiers to general question-flow names; standardize activity heading.
- [ ] Run lesson, opening, routine, and activity tests.

### Task 3: Generalize closing and teacher feedback round trip

**Files:** `src/book/close/TeacherFeedback.jsx`, `src/book/close/UnitClosing.jsx`, `src/teacher/TeacherPage.jsx`, `src/teacher/summarize.js`, `src/storage/resultFile.js`, closing/teacher/feedback tests.

- [ ] Add failing tests for importing matching feedback on a non-pilot unit and for updating a legacy record before import/export.
- [ ] Confirm failures, then remove unit allowlist behavior while retaining exact schema versions and mismatch validation.
- [ ] Run closing, teacher, feedback, and result-file tests.

### Task 4: Update guidance, documentation, and whole-book schedule checks

**Files:** 11 `content/book/*/teacher.md`, `src/book/HelpPage.jsx`, `README.md`, `docs/superpowers/specs/2026-11-28-question-based-pilot-design.md`, guidance tests.

- [ ] Add failing checks for all 13 schedules, basic/optional routine labels, the question-evidence link, export/import timing, and privacy/file-use guidance.
- [ ] Update the 11 non-example teacher guides to the five- or six-class pattern, keeping each class at 50 minutes.
- [ ] Update README, help, and the spec with B11 and general wording.
- [ ] Run guidance tests and report the per-unit schedule totals.

### Task 5: Full requested verification

**Files:** tests and all changed implementation/content files.

- [ ] Run `npx vitest run`.
- [ ] Run `npm run check:book`.
- [ ] Run `npm run build`.
- [ ] Review changed paths and report test results and renamed files.
