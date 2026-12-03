import {
  clampRating,
  isValidFen,
  MAX_RATING,
  MIN_RATING,
  OPENINGS,
  OPPORTUNITY_MODES,
  PERSONALITIES,
  scoutRating,
  STRENGTH_PRESETS,
  TIME_CONTROL_PRESETS,
  type StrengthPreset,
  type TimeControlPreset,
} from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import {
  CUSTOM_LIMITS,
  timeControlOf,
  type NewGameSettings,
  type RevengeChoice,
  type RevengePick,
  type StartPosition,
} from '../play/settings.js';
import { fetchRevenge, PITFALL_SCAN_REFRESH_MS } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { fetchScout, scoutName } from '../scouts/api.js';
import { PitfallOptionText, RevengeOptionText } from './RevengeOptionText.js';
import { button, choice, primaryButton } from './ui.js';

interface Props {
  initial: NewGameSettings;
  onStart: (settings: NewGameSettings) => void;
  onCancel?: () => void;
  busy: boolean;
  error?: string | null;
}

const REVENGE_KINDS = ['off', 'auto', 'pick'] as const;

const pickRow =
  'flex w-full items-center rounded-md border border-stone-300 px-3 py-2 aria-pressed:border-stone-900 aria-pressed:bg-stone-100 aria-pressed:ring-1 aria-pressed:ring-stone-900 dark:border-stone-700 dark:aria-pressed:border-stone-100 dark:aria-pressed:bg-stone-800 dark:aria-pressed:ring-stone-100';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      {children}
    </fieldset>
  );
}

export function NewGameDialog({ initial, onStart, onCancel, busy, error }: Props) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const ids = {
    rating: useId(),
    opening: useId(),
    fen: useId(),
    minutes: useId(),
    inc: useId(),
  };
  const set = (patch: Partial<NewGameSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const setStart = (start: StartPosition) => set({ start });

  const device = useDevice();
  const imitate = settings.imitate;
  const scout = useQuery({
    queryKey: ['scout', imitate?.scoutId],
    queryFn: () => fetchScout(imitate!.scoutId),
    enabled: !!imitate,
  });
  const scoutReady = scout.data?.status === 'ready' && !!scout.data.report;
  const imitateRating =
    imitate && scout.data ? scoutRating(scout.data, timeControlOf(settings)) : null;
  const revenge: RevengeChoice = device && !imitate ? settings.revenge : { kind: 'off' };
  const revengeGame = revenge.kind !== 'off';
  const options = useQuery({
    queryKey: ['revenge', device?.username],
    queryFn: () => fetchRevenge(device!.username),
    enabled: !!device && revengeGame,
    refetchInterval: (query) =>
      query.state.data?.pitfalls.scanning ? PITFALL_SCAN_REFRESH_MS : false,
  });
  const mistakes = options.data?.options ?? [];
  const pitfalls = options.data?.pitfalls;
  const firstPick: RevengePick | null = mistakes[0]
    ? { kind: 'mistake', id: mistakes[0].mistakeId }
    : pitfalls?.options[0]
      ? { kind: 'pitfall', id: pitfalls.options[0].pitfallId }
      : null;
  const picked = revenge.kind === 'pick' ? (revenge.pick ?? firstPick) : undefined;
  const isPicked = (kind: RevengePick['kind'], id: string) =>
    picked?.kind === kind && picked.id === id;
  const pickButton = (pick: RevengePick, text: ReactNode) => (
    <li key={pick.id}>
      <button
        type="button"
        className={pickRow}
        aria-pressed={isPicked(pick.kind, pick.id)}
        onClick={() => set({ revenge: { kind: 'pick', pick } })}
      >
        {text}
      </button>
    </li>
  );

  const fenInvalid =
    !revengeGame && settings.start.kind === 'fen' && !isValidFen(settings.start.fen.trim());
  const blocked = fenInvalid || picked === null || (!!imitate && !scoutReady);

  return (
    <Drawer.Root
      open
      dismissible={!!onCancel}
      onOpenChange={(open) => {
        if (!open) onCancel?.();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[96dvh] w-full max-w-md flex-col rounded-t-xl bg-stone-50 outline-none dark:bg-stone-900"
        >
          <Drawer.Handle className="mt-3 mb-1 !bg-stone-300 dark:!bg-stone-700" />
          <form
            className="flex flex-col gap-5 overflow-y-auto p-5 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (blocked) return;
              onStart(
                imitate
                  ? {
                      ...settings,
                      personality: 'human',
                      rating: clampRating(imitateRating ?? settings.rating),
                    }
                  : { ...settings, revenge: picked ? { kind: 'pick', pick: picked } : revenge },
              );
            }}
          >
            <Drawer.Title className="text-xl font-bold">{t('newGame.title')}</Drawer.Title>

            {imitate && (
              <section className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700">
                {scout.isPending ? (
                  <p className="text-sm text-stone-500">{t('newGame.imitateLoading')}</p>
                ) : scout.isError ? (
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    {t('newGame.imitateFailed')}
                  </p>
                ) : (
                  <>
                    <p className="font-semibold break-words">
                      {t('newGame.imitating', { name: scoutName(scout.data) })}
                    </p>
                    <p className="text-sm text-stone-600 dark:text-stone-400">
                      {scoutReady
                        ? imitateRating !== null
                          ? t('newGame.imitateHint', { rating: clampRating(imitateRating) })
                          : t('newGame.imitateNoRating')
                        : t('newGame.imitateNotReady')}
                    </p>
                  </>
                )}
                <button
                  type="button"
                  className={`${button} self-start`}
                  onClick={() => set({ imitate: null })}
                >
                  {t('newGame.imitateStop')}
                </button>
              </section>
            )}

            {!imitate && (
              <Field label={t('newGame.personality')}>
                <div className="grid grid-cols-3 gap-2">
                  {PERSONALITIES.map((personality) => (
                    <button
                      key={personality}
                      type="button"
                      className={`${choice} px-1`}
                      aria-pressed={settings.personality === personality}
                      onClick={() => set({ personality })}
                    >
                      {t(`newGame.personalities.${personality}`)}
                    </button>
                  ))}
                </div>
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  {t(`newGame.personalityHints.${settings.personality}`)}
                </p>
              </Field>
            )}

            {!imitate && settings.personality !== 'full' && (
              <Field label={t('newGame.strength')}>
                <div className="flex items-center gap-3">
                  <input
                    id={ids.rating}
                    type="range"
                    min={MIN_RATING}
                    max={MAX_RATING}
                    step={50}
                    value={settings.rating}
                    onChange={(e) => set({ rating: Number(e.target.value) })}
                    className="w-full accent-stone-900 dark:accent-stone-100"
                    aria-label={t('newGame.strength')}
                  />
                  <output
                    htmlFor={ids.rating}
                    className="shrink-0 text-right font-mono whitespace-nowrap tabular-nums"
                  >
                    {t('newGame.rating', { rating: settings.rating })}
                  </output>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(Object.entries(STRENGTH_PRESETS) as [StrengthPreset, number][]).map(
                    ([preset, rating]) => (
                      <button
                        key={preset}
                        type="button"
                        className={`${choice} px-1`}
                        aria-pressed={settings.rating === rating}
                        onClick={() => set({ rating })}
                      >
                        {t(`newGame.presets.${preset}`)}
                      </button>
                    ),
                  )}
                </div>
              </Field>
            )}

            {device && !imitate && (
              <Field label={t('newGame.revenge')}>
                <div className="grid grid-cols-3 gap-2">
                  {REVENGE_KINDS.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={`${choice} px-1`}
                      aria-pressed={revenge.kind === kind}
                      onClick={() =>
                        set({ revenge: kind === 'pick' ? { kind, pick: null } : { kind } })
                      }
                    >
                      {t(`newGame.revenges.${kind}`)}
                    </button>
                  ))}
                </div>
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  {t(`newGame.revengeHints.${revenge.kind}`)}
                </p>
                {revengeGame &&
                  (options.isPending ? (
                    <p className="text-sm text-stone-500">{t('newGame.revengeLoading')}</p>
                  ) : options.isError ? (
                    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                      {t('newGame.revengeFailed')}
                    </p>
                  ) : mistakes.length === 0 &&
                    options.data.pitfalls.options.length === 0 &&
                    !options.data.pitfalls.scanning ? (
                    <p className="text-sm text-stone-500">{t('newGame.revengeNone')}</p>
                  ) : (
                    revenge.kind === 'pick' && (
                      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto p-px">
                        {mistakes.length > 0 && (
                          <>
                            <h3 className="text-sm font-semibold">{t('newGame.revengeOwn')}</h3>
                            <ul className="flex flex-col gap-2">
                              {mistakes.map((option) =>
                                pickButton(
                                  { kind: 'mistake', id: option.mistakeId },
                                  <RevengeOptionText option={option} />,
                                ),
                              )}
                            </ul>
                          </>
                        )}
                        <h3 className="mt-1 text-sm font-semibold">{t('revenge.pitfall.group')}</h3>
                        <p className="text-sm text-stone-500">
                          {options.data.pitfalls.options.length > 0
                            ? t('revenge.pitfall.groupText')
                            : options.data.pitfalls.scanning
                              ? t('revenge.pitfall.scanning')
                              : t('revenge.pitfall.none')}
                        </p>
                        {options.data.pitfalls.options.length > 0 && (
                          <ul className="flex flex-col gap-2">
                            {options.data.pitfalls.options.map((option) =>
                              pickButton(
                                { kind: 'pitfall', id: option.pitfallId },
                                <PitfallOptionText option={option} />,
                              ),
                            )}
                          </ul>
                        )}
                        {options.data.pitfalls.options.length > 0 &&
                          options.data.pitfalls.scanning && (
                            <p className="text-sm text-stone-500">
                              {t('revenge.pitfall.scanning')}
                            </p>
                          )}
                      </div>
                    )
                  ))}
              </Field>
            )}

            {!revengeGame && (
              <Field label={t('newGame.color')}>
                <div className="grid grid-cols-3 gap-2">
                  {(['white', 'random', 'black'] as const).map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={choice}
                      aria-pressed={settings.color === color}
                      onClick={() => set({ color })}
                    >
                      {t(`newGame.colors.${color}`)}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            <Field label={t('newGame.timeControl')}>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {[
                  ...(Object.keys(TIME_CONTROL_PRESETS) as TimeControlPreset[]),
                  'custom' as const,
                ].map((tc) => (
                  <button
                    key={tc}
                    type="button"
                    className={`${choice} px-1`}
                    aria-pressed={settings.timeControl === tc}
                    onClick={() => set({ timeControl: tc })}
                  >
                    {tc === 'untimed' || tc === 'custom' ? t(`newGame.${tc}`) : tc}
                  </button>
                ))}
              </div>
              {settings.timeControl === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <label htmlFor={ids.minutes} className="flex flex-col gap-1 text-sm">
                    {t('newGame.minutes')}
                    <input
                      id={ids.minutes}
                      type="number"
                      inputMode="numeric"
                      min={CUSTOM_LIMITS.minMinutes}
                      max={CUSTOM_LIMITS.maxMinutes}
                      value={settings.customMinutes}
                      onChange={(e) => set({ customMinutes: Number(e.target.value) })}
                      className="rounded-md border border-stone-300 bg-transparent px-3 py-2 dark:border-stone-700"
                    />
                  </label>
                  <label htmlFor={ids.inc} className="flex flex-col gap-1 text-sm">
                    {t('newGame.increment')}
                    <input
                      id={ids.inc}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={CUSTOM_LIMITS.maxIncrement}
                      value={settings.customIncrement}
                      onChange={(e) => set({ customIncrement: Number(e.target.value) })}
                      className="rounded-md border border-stone-300 bg-transparent px-3 py-2 dark:border-stone-700"
                    />
                  </label>
                </div>
              )}
            </Field>

            {!revengeGame && (
              <Field label={t('newGame.start')}>
                <div className="grid grid-cols-3 gap-2">
                  {(['standard', 'opening', 'fen'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={choice}
                      aria-pressed={settings.start.kind === kind}
                      onClick={() =>
                        setStart(
                          kind === 'standard'
                            ? { kind }
                            : kind === 'opening'
                              ? { kind, id: OPENINGS[0]?.id ?? '' }
                              : { kind, fen: '' },
                        )
                      }
                    >
                      {t(`newGame.${kind}`)}
                    </button>
                  ))}
                </div>
                {settings.start.kind === 'opening' && (
                  <select
                    id={ids.opening}
                    aria-label={t('newGame.opening')}
                    value={settings.start.id}
                    onChange={(e) => setStart({ kind: 'opening', id: e.target.value })}
                    className="rounded-md border border-stone-300 bg-transparent px-3 py-2 dark:border-stone-700"
                  >
                    {OPENINGS.map((opening) => (
                      <option key={opening.id} value={opening.id}>
                        {opening.eco} · {t(`openings.${opening.id}`)}
                      </option>
                    ))}
                  </select>
                )}
                {settings.start.kind === 'fen' && (
                  <>
                    <input
                      id={ids.fen}
                      aria-label={t('newGame.fen')}
                      placeholder={t('newGame.fenPlaceholder')}
                      value={settings.start.fen}
                      onChange={(e) => setStart({ kind: 'fen', fen: e.target.value })}
                      aria-invalid={fenInvalid && settings.start.fen !== ''}
                      className="rounded-md border border-stone-300 bg-transparent px-3 py-2 font-mono text-xs aria-invalid:border-red-500 dark:border-stone-700"
                      spellCheck={false}
                      autoComplete="off"
                    />
                    {fenInvalid && settings.start.fen !== '' && (
                      <p className="text-sm text-red-600">{t('newGame.invalidFen')}</p>
                    )}
                  </>
                )}
              </Field>
            )}

            <Field label={t('newGame.opportunity')}>
              <div className="grid grid-cols-3 gap-2">
                {OPPORTUNITY_MODES.map((opportunity) => (
                  <button
                    key={opportunity}
                    type="button"
                    className={`${choice} px-1`}
                    aria-pressed={settings.opportunity === opportunity}
                    onClick={() => set({ opportunity })}
                  >
                    {t(`newGame.opportunities.${opportunity}`)}
                  </button>
                ))}
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {t(`newGame.opportunityHints.${settings.opportunity}`)}
              </p>
              {settings.opportunity !== 'off' && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.opportunityLevel === 'beginner'}
                    onChange={(e) =>
                      set({ opportunityLevel: e.target.checked ? 'beginner' : 'normal' })
                    }
                    className="size-4 accent-stone-900 dark:accent-stone-100"
                  />
                  {t('newGame.beginnerGifts')}
                </label>
              )}
            </Field>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.takebacks}
                onChange={(e) => set({ takebacks: e.target.checked })}
                className="size-4 accent-stone-900 dark:accent-stone-100"
              />
              {t('newGame.takebacks')}
            </label>

            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.blunderCheck}
                  onChange={(e) => set({ blunderCheck: e.target.checked })}
                  className="size-4 accent-stone-900 dark:accent-stone-100"
                />
                {t('newGame.blunderCheck')}
              </label>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {t('newGame.blunderCheckHint')}
              </p>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              {onCancel && (
                <button type="button" className={button} onClick={onCancel}>
                  {t('newGame.cancel')}
                </button>
              )}
              <button type="submit" className={primaryButton} disabled={busy || blocked}>
                {t('newGame.play')}
              </button>
            </div>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
