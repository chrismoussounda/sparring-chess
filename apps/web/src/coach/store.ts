import type { CoachStage } from '@sparring/shared';
import { create } from 'zustand';
import type { Answer } from '../components/AskCoach.js';

interface CommentDraft {
  text: string;
  stage: CoachStage;
}

interface CoachState {
  /** Answers by what they are about, so they are still there when the player comes back. */
  answers: Record<string, Answer[]>;
  /** Move comments being written, by game and ply. */
  drafts: Record<string, CommentDraft>;
  addAnswer: (scope: string, answer: Answer) => void;
  updateAnswer: (scope: string, id: string, patch: Partial<Answer>) => void;
  setDraft: (key: string, patch: Partial<CommentDraft>) => void;
}

const NEW_DRAFT: CommentDraft = { text: '', stage: 'thinking' };

export const useCoachStore = create<CoachState>()((set) => ({
  answers: {},
  drafts: {},
  addAnswer: (scope, answer) =>
    set((s) => ({ answers: { ...s.answers, [scope]: [...(s.answers[scope] ?? []), answer] } })),
  updateAnswer: (scope, id, patch) =>
    set((s) => ({
      answers: {
        ...s.answers,
        [scope]: (s.answers[scope] ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
      },
    })),
  setDraft: (key, patch) =>
    set((s) => ({
      drafts: { ...s.drafts, [key]: { ...(s.drafts[key] ?? NEW_DRAFT), ...patch } },
    })),
}));
