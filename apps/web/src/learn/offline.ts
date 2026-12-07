import {
  learnView,
  lessonRecords,
  scoreLesson,
  VISION_GAME_IDS,
  withLessonRun,
  type LearnView,
  type Lesson,
  type LessonAttemptInput,
  type LessonAttemptResult,
  type VisionGameId,
  type VisionGameView,
  type VisionScoreInput,
  type VisionScoreResult,
  type VisionView,
} from '@sparring/shared';
import type { QueryClient } from '@tanstack/react-query';
import { readStorage, writeStorage } from '../storage.js';
import { queueLessonAttempt, queueVisionScore } from './outbox.js';

export type Saved<T> = T & { queued: boolean };

const learnKey = (handle: string) => `sparring.learnView.${handle}`;
const visionKey = (handle: string) => `sparring.visionView.${handle}`;

function readJson(key: string): unknown {
  try {
    return JSON.parse(readStorage(key) ?? 'null');
  } catch {
    return null;
  }
}

/** The last path seen, rebuilt so lessons added since show up in it. */
export function cachedLearnView(handle: string): LearnView | undefined {
  try {
    const view = readJson(learnKey(handle)) as LearnView | null;
    return view ? learnView(lessonRecords(view), view.startUnit) : undefined;
  } catch {
    return undefined;
  }
}

export function keepLearnView(handle: string, view: LearnView): LearnView {
  writeStorage(learnKey(handle), JSON.stringify(view));
  return view;
}

const emptyGame = (game: VisionGameId): VisionGameView => ({
  game,
  best: null,
  last: null,
  plays: 0,
});

export function cachedVisionView(handle: string): VisionView | undefined {
  const view = readJson(visionKey(handle)) as VisionView | null;
  if (!Array.isArray(view?.games)) return undefined;
  return {
    games: VISION_GAME_IDS.map(
      (game) => view.games.find((g) => g?.game === game) ?? emptyGame(game),
    ),
  };
}

export function keepVisionView(handle: string, view: VisionView): VisionView {
  writeStorage(visionKey(handle), JSON.stringify(view));
  return view;
}

/** Queues a lesson run and moves the cached path on as the server will once it gets it. */
export function saveLessonOffline(
  queryClient: QueryClient,
  handle: string,
  lesson: Lesson,
  input: LessonAttemptInput,
): Saved<LessonAttemptResult> {
  const score = scoreLesson(lesson, input.answers);
  if (!score) throw new Error('incomplete lesson run');
  queueLessonAttempt(handle, { id: lesson.id, ...input, at: new Date().toISOString() });
  const before = queryClient.getQueryData<LearnView>(['learn', handle]) ?? cachedLearnView(handle);
  const after = before ? withLessonRun(before, lesson.id, score) : null;
  if (after) queryClient.setQueryData(['learn', handle], keepLearnView(handle, after));
  const status =
    after?.units.flatMap((u) => u.lessons).find((l) => l.id === lesson.id)?.status ??
    (score.passed ? 'passed' : 'open');
  return { right: score.right, total: score.total, passed: score.passed, status, queued: true };
}

export function saveVisionOffline(
  queryClient: QueryClient,
  handle: string,
  game: VisionGameId,
  input: VisionScoreInput,
): Saved<VisionScoreResult> {
  queueVisionScore(handle, { game, ...input, at: new Date().toISOString() });
  const before = queryClient.getQueryData<VisionView>(['vision', handle]) ??
    cachedVisionView(handle) ?? { games: VISION_GAME_IDS.map(emptyGame) };
  const old = before.games.find((g) => g.game === game) ?? emptyGame(game);
  const now: VisionGameView = {
    game,
    best: Math.max(old.best ?? 0, input.score),
    last: input.score,
    plays: old.plays + 1,
  };
  const after = { games: before.games.map((g) => (g.game === game ? now : g)) };
  queryClient.setQueryData(['vision', handle], keepVisionView(handle, after));
  return { ...now, newBest: input.score > 0 && input.score > (old.best ?? 0), queued: true };
}
