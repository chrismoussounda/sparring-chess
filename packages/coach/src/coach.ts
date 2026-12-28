import { createHash } from 'node:crypto';
import { positionKey, type CoachStage, type CoachStep, type Language } from '@sparring/shared';
import { UNLIMITED_QUOTA, type CoachQuota } from './budget.js';
import type { CoachModel, CoachRequest } from './client.js';
import { factsComment, opponentComment } from './fallback.js';
import { dropFalseRetreat, fixLinePrompt, type FixLineFacts } from './fixLine.js';
import {
  askPrompt,
  formatScore,
  movePrompt,
  reasonPrompt,
  systemPrompt,
  type AskContext,
  type Perspective,
  type PromptOptions,
} from './prompts.js';
import { allowedMoves, type MoveReport } from './report.js';
import { numberedLine } from './san.js';
import { checkSteps, MIN_STEPS, STEPS_SCHEMA, stepsPrompt, stepsText } from './steps.js';
import {
  factsSummary,
  parseLessons,
  summaryMoves,
  summaryPrompt,
  summarySystemPrompt,
  type SummaryGame,
} from './summary.js';
import {
  parseThree,
  threeFacts,
  threeMistakes,
  threeMoves,
  threePrompt,
  threeSystemPrompt,
  type ThreeSentence,
} from './three.js';
import type { KeyValueStore } from './store.js';
import { templateComment } from './templates.js';
import { stripInventedMoves, validateMoves } from './validate.js';

export type CoachSource = 'template' | 'cache' | 'llm' | 'facts';
export interface CoachResult {
  text: string;
  source: CoachSource;
}

export interface StepsResult extends CoachResult {
  /** Absent when the model gave no usable steps and `text` is a plain comment. */
  steps?: CoachStep[];
}

export interface GameSummary {
  lessons: string[];
  source: 'llm' | 'facts';
}

export interface ThreeThings {
  /** Costliest first. */
  things: ThreeSentence[];
  source: 'llm' | 'facts';
}

export interface CoachOptions extends PromptOptions {
  /** Who the daily quota is counted for. */
  subject: string;
}

export interface CoachDeps {
  model: CoachModel | null;
  budget: CoachQuota;
  cache: KeyValueStore;
  models: { fast: string; deep: string };
}

const CACHE_SECONDS = 30 * 24 * 3600;

/** French answers use the typographic apostrophe, like the app's own strings. */
const typography = (lang: Language) => (text: string) =>
  lang === 'fr' ? text.replaceAll("'", '’') : text;

const STEPS_RETRY_NOTE: Record<Language, (errors: string) => string> = {
  en: (errors) =>
    `\n\nYour previous answer had steps that do not hold:\n${errors}\nWrite all the steps again.`,
  fr: (errors) =>
    `\n\nTa réponse précédente avait des étapes fausses :\n${errors}\nRécris toutes les étapes.`,
};

const RETRY_NOTE: Record<Language, (moves: string) => string> = {
  en: (moves) =>
    `\n\nYour previous answer used moves that are not in the lines above (${moves}). Use only the given moves.`,
  fr: (moves) =>
    `\n\nTa réponse précédente utilisait des coups absents des variantes ci-dessus (${moves}). N'utilise que les coups fournis.`,
};

// The text speaks to the player's level: close ratings share it.
const ratingBand = (options: CoachOptions) =>
  options.rating === undefined ? '' : Math.round(options.rating / 200);

export class Coach {
  constructor(private readonly deps: CoachDeps) {}

  /** The same coach on the player's own key: the shared answer cache, but no quota. */
  withOwnKey(model: CoachModel, models: CoachDeps['models']): Coach {
    return new Coach({ ...this.deps, model, models, budget: UNLIMITED_QUOTA });
  }

  get llmEnabled() {
    return this.deps.model !== null;
  }

  async commentMove(
    report: MoveReport,
    perspective: Perspective,
    options: CoachOptions,
    onText?: (delta: string) => void,
  ): Promise<CoachResult> {
    if (perspective === 'player') {
      const template = templateComment(report, options.lang);
      if (template) return { text: template, source: 'template' };
    }
    return this.reviewMove(report, perspective, options, onText);
  }

  /** The model's comment on a move the player asked about, even when a template fits. */
  reviewMove(
    report: MoveReport,
    perspective: Perspective,
    options: CoachOptions,
    onText?: (delta: string) => void,
  ): Promise<CoachResult> {
    return this.comment(report, perspective, options, onText, false);
  }

  /** The player's reason for their move, judged against the board, with the move's quality. */
  async judgeReason(
    report: MoveReport,
    reason: string,
    options: CoachOptions,
    onText?: (delta: string) => void,
  ): Promise<CoachResult> {
    const { lang, tone, simple } = options;
    const text = await this.generate(
      {
        model: this.deps.models.fast,
        system: systemPrompt(lang, tone, simple),
        prompt: reasonPrompt(report, reason, options),
        effort: 'medium',
      },
      allowedMoves(report),
      options,
      onText,
    );
    if (text) return { text, source: 'llm' };
    return this.commentMove(report, 'player', options, onText);
  }

  private async comment(
    report: MoveReport,
    perspective: Perspective,
    options: CoachOptions,
    onText: ((delta: string) => void) | undefined,
    followUp: boolean,
  ): Promise<CoachResult> {
    const { lang, tone, simple } = options;
    const facts = () =>
      perspective === 'player' ? factsComment(report, lang) : opponentComment(report, lang);

    const key = `coach:v2:move:${createHash('sha1')
      .update(
        [
          positionKey(report.fen),
          report.played.uci,
          report.classification.class,
          perspective,
          ratingBand(options),
          lang,
          tone,
          ...(simple ? ['simple'] : []),
        ].join('|'),
      )
      .digest('hex')}`;
    const cached = await this.deps.cache.get(key);
    if (cached) return { text: cached, source: 'cache' };

    const text = await this.generate(
      {
        model: this.deps.models.fast,
        system: systemPrompt(lang, tone, simple),
        prompt: movePrompt(report, perspective, options),
        // At low effort the model sometimes wrote its draft and corrections into the answer.
        effort: 'medium',
      },
      allowedMoves(report),
      options,
      onText,
      followUp,
    );
    if (!text) return { text: facts(), source: 'facts' };
    await this.deps.cache.set(key, text, 'EX', CACHE_SECONDS);
    return { text, source: 'llm' };
  }

  /** The move explained in steps on the board; a plain comment when the steps do not hold. */
  async explainSteps(
    report: MoveReport,
    perspective: Perspective,
    options: CoachOptions,
    onText?: (delta: string) => void,
    onStage?: (stage: CoachStage) => void,
  ): Promise<StepsResult> {
    const { lang, tone, simple } = options;
    const key = `coach:v4:steps:${createHash('sha1')
      .update(
        [
          positionKey(report.fen),
          report.played.uci,
          report.classification.class,
          perspective,
          ratingBand(options),
          lang,
          tone,
          ...(simple ? ['simple'] : []),
        ].join('|'),
      )
      .digest('hex')}`;
    const cached = await this.deps.cache.get(key);
    if (cached) {
      const steps = JSON.parse(cached) as CoachStep[];
      return { steps, text: stepsText(steps), source: 'cache' };
    }
    const { model, budget } = this.deps;
    if (!model || (await budget.claim(options.subject)) !== 'ok') {
      return this.comment(report, perspective, options, onText, false);
    }
    const { steps, answered } = await this.generateSteps(
      model,
      report,
      perspective,
      options,
      onStage,
    );
    if (!steps) {
      onStage?.('writing');
      const comment = await this.comment(report, perspective, options, onText, true);
      // The claimed message goes back when the model never answered either try.
      if (!answered && comment.source !== 'llm') await budget.refund(options.subject);
      return comment;
    }
    await this.deps.cache.set(key, JSON.stringify(steps), 'EX', CACHE_SECONDS);
    return { steps, text: stepsText(steps), source: 'llm' };
  }

  private async generateSteps(
    model: CoachModel,
    report: MoveReport,
    perspective: Perspective,
    options: CoachOptions,
    onStage?: (stage: CoachStage) => void,
  ): Promise<{ steps: CoachStep[] | null; answered: boolean }> {
    const { budget } = this.deps;
    let answered = false;
    const request: CoachRequest = {
      model: this.deps.models.fast,
      system: systemPrompt(options.lang, options.tone, options.simple),
      prompt: stepsPrompt(report, perspective, options),
      effort: 'medium',
      format: STEPS_SCHEMA,
    };
    const typo = typography(options.lang);
    const run = async (prompt: string, newMessage: boolean) => {
      onStage?.(newMessage ? 'thinking' : 'retrying');
      const reply = await model.complete({ ...request, prompt });
      answered = true;
      onStage?.('checking');
      await budget.spend(reply.inputTokens + reply.outputTokens);
      if (reply.refused || !reply.text) return null;
      const checked = checkSteps(reply.text, report, perspective, options.lang);
      checked.steps.forEach((step) => (step.text = typo(step.text)));
      return checked;
    };
    try {
      const first = await run(request.prompt, true);
      if (!first) return { steps: null, answered };
      if (first.errors.length === 0) return { steps: first.steps, answered };
      const retry = await run(
        request.prompt + STEPS_RETRY_NOTE[options.lang](first.errors.join('\n')),
        false,
      );
      const best = [retry?.steps ?? [], first.steps].find((steps) => steps.length >= MIN_STEPS);
      return { steps: best ?? null, answered };
    } catch {
      return { steps: null, answered };
    }
  }

  /** Whether a question for this subject would reach the model today. */
  async canAsk(subject: string): Promise<boolean> {
    const { model, budget } = this.deps;
    return !!model && (await budget.check(subject)) === 'ok';
  }

  async ask(
    context: AskContext,
    options: CoachOptions,
    onText?: (delta: string) => void,
  ): Promise<CoachResult> {
    const allowed = [
      ...context.history,
      ...context.lines.flatMap((l) => l.moves),
      ...context.asked.flatMap((m) => [m.move, ...m.reply, ...(m.instead ? [m.instead] : [])]),
      ...context.threats,
      ...(context.threat?.moves ?? []),
      ...(context.study?.line ?? []),
      ...(context.endgame?.keep ?? []),
      ...(context.endgame?.spoil.flatMap(({ move, reply }) => [move, ...reply]) ?? []),
    ];
    const text = await this.generate(
      {
        model: this.deps.models.deep,
        system: systemPrompt(options.lang, options.tone, options.simple),
        prompt: askPrompt(context, options),
        effort: context.endgame ? 'high' : 'medium',
      },
      allowed,
      options,
      onText,
    );
    if (text) return { text, source: 'llm' };
    const best = context.lines[0];
    const line = best
      ? `${numberedLine(context.fen, best.moves.slice(0, 5), options.lang)} (${formatScore(best.score, options.lang)})`
      : '';
    const unavailable =
      options.lang === 'en'
        ? `The coach cannot answer right now.${line ? ` The engine's best line is ${line}.` : ''}`
        : `Le coach ne peut pas répondre pour le moment.${line ? ` La meilleure variante du moteur est ${line}.` : ''}`;
    return { text: unavailable, source: 'facts' };
  }

  async summarizeGame(game: SummaryGame, options: CoachOptions): Promise<GameSummary> {
    const text = await this.generate(
      {
        model: this.deps.models.deep,
        system: summarySystemPrompt(options.lang, options.tone),
        prompt: summaryPrompt(game, options),
        effort: 'medium',
      },
      summaryMoves(game),
      options,
    );
    const lessons = text ? parseLessons(text) : [];
    if (lessons.length > 0) return { lessons, source: 'llm' };
    return { lessons: factsSummary(game, options.lang), source: 'facts' };
  }

  async threeThings(game: SummaryGame, options: CoachOptions): Promise<ThreeThings> {
    const count = threeMistakes(game).length;
    if (count === 0) return { things: [], source: 'facts' };
    const text = await this.generate(
      {
        model: this.deps.models.deep,
        system: threeSystemPrompt(options.lang, options.tone, count),
        prompt: threePrompt(game, options),
        effort: 'medium',
      },
      threeMoves(game),
      options,
    );
    const things = text ? parseThree(text, game) : null;
    if (things) return { things, source: 'llm' };
    return { things: threeFacts(game, options.lang), source: 'facts' };
  }

  /**
   * Runs the model, checks its moves, retries once, then drops what is still invented.
   * A follow-up answers a question already counted (the steps fell through), so it is not checked
   * against the quota again.
   */
  /**
   * Why a habit's fix and each line after it work, null where the coach cannot answer.
   * The lines are one question for the player's budget, whatever their number, and none
   * when no new text came back.
   */
  async explainFixLines(
    list: readonly FixLineFacts[],
    options: CoachOptions,
  ): Promise<(CoachResult | null)[]> {
    const { lang, tone, simple } = options;
    const keys = list.map(
      (facts) =>
        `coach:v1:fixline:${createHash('sha1')
          .update(
            [
              positionKey(facts.fen),
              facts.habit,
              facts.line.join(' '),
              facts.kind,
              facts.share === null ? '' : Math.round(facts.share * 100),
              facts.rank ?? '',
              ratingBand(options),
              lang,
              tone,
              ...(simple ? ['simple'] : []),
            ].join('|'),
          )
          .digest('hex')}`,
    );
    const cached = await Promise.all(keys.map((key) => this.deps.cache.get(key)));
    const results: (CoachResult | null)[] = cached.map((text) =>
      text ? { text, source: 'cache' } : null,
    );
    if (results.every(Boolean)) return results;
    const { model, budget } = this.deps;
    if (!model || (await budget.claim(options.subject)) !== 'ok') return results;
    await Promise.all(
      list.map(async (facts, i) => {
        if (results[i]) return;
        const text = await this.generate(
          {
            model: this.deps.models.fast,
            system: systemPrompt(lang, tone, simple),
            prompt: fixLinePrompt(facts, options),
            effort: 'medium',
          },
          [...facts.before, facts.habit, ...facts.line],
          options,
          undefined,
          true,
        );
        const kept = text && dropFalseRetreat(text, facts, lang);
        if (!kept) return;
        await this.deps.cache.set(keys[i]!, kept, 'EX', CACHE_SECONDS);
        results[i] = { text: kept, source: 'llm' };
      }),
    );
    if (!results.some((result) => result?.source === 'llm')) await budget.refund(options.subject);
    return results;
  }

  private async generate(
    request: CoachRequest,
    allowed: readonly string[],
    options: CoachOptions,
    onText?: (delta: string) => void,
    followUp = false,
  ): Promise<string | null> {
    const { model, budget } = this.deps;
    if (!model || (!followUp && (await budget.claim(options.subject)) !== 'ok')) return null;
    const typo = typography(options.lang);
    let answered = false;
    try {
      const first = await model.complete(request, onText && ((delta) => onText(typo(delta))));
      answered = true;
      await budget.spend(first.inputTokens + first.outputTokens);
      if (first.refused || !first.text) return null;
      const checked = validateMoves(first.text, allowed, options.lang);
      if (checked.ok) return typo(first.text);

      const retry = await model.complete({
        ...request,
        prompt: request.prompt + RETRY_NOTE[options.lang](checked.invented.join(', ')),
      });
      await budget.spend(retry.inputTokens + retry.outputTokens);
      if (retry.refused || !retry.text) return null;
      const again = validateMoves(retry.text, allowed, options.lang);
      return typo(stripInventedMoves(retry.text, again.invented)) || null;
    } catch {
      if (!followUp && !answered) await budget.refund(options.subject);
      return null;
    }
  }
}
