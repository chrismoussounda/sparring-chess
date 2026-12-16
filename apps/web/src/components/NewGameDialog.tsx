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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CUSTOM_LIMITS,
  timeControlOf,
  type NewGameSettings,
  type RevengeChoice,
  type RevengePick,
  type StartPosition,
} from '../play/settings.js';
import { fetchAdaptive, saveAdaptive } from '../adaptive/api.js';
import { fetchRevenge, PITFALL_SCAN_REFRESH_MS } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { fetchScout, scoutName } from '../scouts/api.js';
import { PitfallOptionText, RevengeOptionText } from './RevengeOptionText.js';
import { NumberField } from './controls/NumberField.js';
import { Select } from './controls/Select.js';
import { Slider } from './controls/Slider.js';
import { Checkbox } from './controls/Toggle.js';
import { button, field, primaryButton } from './ui.js';
import { Sheet } from './Sheet.js';
import { Segmented } from './controls/Segmented.js';
import { presetOf } from '../play/settings.js';

interface Props {
  initial: NewGameSettings;
  onStart: (settings: NewGameSettings) => void;
  onCancel?: () => void;
  busy: boolean;
  error?: string | null;
  /** Part of the page instead of a dialog over it. */
  inline?: boolean;
}

const REVENGE_KINDS = ['off', 'auto', 'pick'] as const;
const LEVEL_MODES = ['fixed', 'adaptive'] as const;

const pickRow =
  'flex w-full items-center rounded-xl border border-line px-3 py-2 text-left hover:bg-soft aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold text-ink">{label}</legend>
      {children}
    </fieldset>
  );
}

export function NewGameDialog({ initial, onStart, onCancel, busy, error, inline }: Props) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const formId = useId();
  const ids = {
    fen: useId(),
    minutes: useId(),
    inc: useId(),
  };
  const set = (patch: Partial<NewGameSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const setStart = (start: StartPosition) => set({ start });

  const device = useDevice();
  const imitate = settings.imitate;
  const queryClient = useQueryClient();
  const adaptive = !!device && !imitate && settings.adaptive;
  const levelKey = ['adaptive', device?.username];
  const level = useQuery({ queryKey: levelKey, queryFn: fetchAdaptive, enabled: adaptive });
  const [byHand, setByHand] = useState<number | null>(null);
  const saveLevel = useMutation({
    mutationFn: saveAdaptive,
    onSuccess: (view) => {
      queryClient.setQueryData(levelKey, view);
      setByHand(null);
    },
  });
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
        onClick={() => set({ revenge: { kind: 'pick', pick: { ...pick, jump: picked?.jump } } })}
      >
        {text}
      </button>
    </li>
  );

  const fenInvalid =
    !revengeGame && settings.start.kind === 'fen' && !isValidFen(settings.start.fen.trim());
  const blocked = fenInvalid || picked === null || (!!imitate && !scoutReady);

  const form = (
    <form
      id={formId}
      className="contents"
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
            : {
                ...settings,
                adaptive: !!device && settings.adaptive,
                revenge: picked ? { kind: 'pick', pick: picked } : revenge,
              },
        );
      }}
    >
      {imitate && (
        <section className="flex flex-col gap-2 rounded-xl border border-line p-3">
          {scout.isPending ? (
            <p className="text-sm text-muted">{t('newGame.imitateLoading')}</p>
          ) : scout.isError ? (
            <p role="alert" className="text-sm text-danger">
              {t('newGame.imitateFailed')}
            </p>
          ) : (
            <>
              <p className="font-semibold break-words">
                {t('newGame.imitating', { name: scoutName(scout.data) })}
              </p>
              <p className="text-sm text-muted">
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
          <Segmented
            label={t('newGame.personality')}
            value={settings.personality}
            options={PERSONALITIES.map((personality) => ({
              value: personality,
              label: t(`newGame.personalities.${personality}`),
            }))}
            onChange={(personality) => set({ personality })}
          />
          <p className="text-sm text-muted">
            {t(`newGame.personalityHints.${settings.personality}`)}
          </p>
        </Field>
      )}

      {!imitate && settings.personality !== 'full' && (
        <Field label={t('newGame.strength')}>
          {device && (
            <Segmented
              label={t('newGame.strength')}
              value={adaptive ? 'adaptive' : 'fixed'}
              options={LEVEL_MODES.map((mode) => ({
                value: mode,
                label: t(`newGame.levelModes.${mode}`),
              }))}
              onChange={(mode) => set({ adaptive: mode === 'adaptive' })}
            />
          )}
          {adaptive ? (
            level.isPending ? (
              <p className="text-sm text-muted">{t('newGame.adaptiveLoading')}</p>
            ) : level.isError ? (
              <p role="alert" className="text-sm text-danger">
                {t('newGame.adaptiveFailed')}
              </p>
            ) : (
              <>
                <p className="text-sm text-muted">
                  {t('newGame.adaptiveHint', { rating: level.data.rating })}
                </p>
                {byHand === null ? (
                  <button
                    type="button"
                    className={`${button} self-start`}
                    onClick={() => setByHand(level.data.rating)}
                  >
                    {t('newGame.adaptiveSet')}
                  </button>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <Slider
                        label={t('newGame.adaptiveSet')}
                        min={MIN_RATING}
                        max={MAX_RATING}
                        step={50}
                        value={byHand}
                        valueText={t('newGame.rating', { rating: byHand })}
                        onChange={setByHand}
                        className="w-full"
                      />
                      <output
                        aria-hidden
                        className="shrink-0 text-right whitespace-nowrap tabular-nums"
                      >
                        {t('newGame.rating', { rating: byHand })}
                      </output>
                    </div>
                    <button
                      type="button"
                      className={`${button} self-start`}
                      disabled={saveLevel.isPending}
                      onClick={() => saveLevel.mutate(byHand)}
                    >
                      {t('newGame.adaptiveSave')}
                    </button>
                    {saveLevel.isError && (
                      <p role="alert" className="text-sm text-danger">
                        {t('newGame.adaptiveSaveFailed')}
                      </p>
                    )}
                  </>
                )}
              </>
            )
          ) : (
            <>
              <div className="flex items-center gap-3">
                <Slider
                  label={t('newGame.strength')}
                  min={MIN_RATING}
                  max={MAX_RATING}
                  step={50}
                  value={settings.rating}
                  valueText={t('newGame.rating', { rating: settings.rating })}
                  onChange={(rating) => set({ rating })}
                  className="w-full"
                />
                <output aria-hidden className="shrink-0 text-right whitespace-nowrap tabular-nums">
                  {t('newGame.rating', { rating: settings.rating })}
                </output>
              </div>
              <Segmented
                label={t('newGame.strength')}
                value={presetOf(settings.rating)}
                options={(Object.keys(STRENGTH_PRESETS) as StrengthPreset[]).map((preset) => ({
                  value: preset,
                  label: t(`newGame.presets.${preset}`),
                }))}
                onChange={(preset) => set({ rating: STRENGTH_PRESETS[preset] })}
              />
            </>
          )}
        </Field>
      )}

      {device && !imitate && (
        <Field label={t('newGame.revenge')}>
          <Segmented
            label={t('newGame.revenge')}
            value={revenge.kind}
            options={REVENGE_KINDS.map((kind) => ({
              value: kind,
              label: t(`newGame.revenges.${kind}`),
            }))}
            onChange={(kind) => set({ revenge: kind === 'pick' ? { kind, pick: null } : { kind } })}
          />
          <p className="text-sm text-muted">{t(`newGame.revengeHints.${revenge.kind}`)}</p>
          {revengeGame &&
            (options.isPending ? (
              <p className="text-sm text-muted">{t('newGame.revengeLoading')}</p>
            ) : options.isError ? (
              <p role="alert" className="text-sm text-danger">
                {t('newGame.revengeFailed')}
              </p>
            ) : mistakes.length === 0 &&
              options.data.pitfalls.options.length === 0 &&
              !options.data.pitfalls.scanning ? (
              <p className="text-sm text-muted">{t('newGame.revengeNone')}</p>
            ) : (
              revenge.kind === 'pick' && (
                <>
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
                    <p className="text-sm text-muted">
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
                    {options.data.pitfalls.options.length > 0 && options.data.pitfalls.scanning && (
                      <p className="text-sm text-muted">{t('revenge.pitfall.scanning')}</p>
                    )}
                  </div>
                  {picked && (
                    <Checkbox
                      label={t('newGame.revengeJump')}
                      hint={t('newGame.revengeJumpHint')}
                      checked={!!picked.jump}
                      onChange={(jump) =>
                        set({ revenge: { kind: 'pick', pick: { ...picked, jump } } })
                      }
                    />
                  )}
                </>
              )
            ))}
        </Field>
      )}

      {!revengeGame && (
        <Field label={t('newGame.color')}>
          <Segmented
            label={t('newGame.color')}
            value={settings.color}
            options={(['white', 'random', 'black'] as const).map((color) => ({
              value: color,
              label: t(`newGame.colors.${color}`),
            }))}
            onChange={(color) => set({ color })}
          />
        </Field>
      )}

      <Field label={t('newGame.timeControl')}>
        <Segmented
          label={t('newGame.timeControl')}
          value={settings.timeControl}
          options={[
            ...(Object.keys(TIME_CONTROL_PRESETS) as TimeControlPreset[]),
            'custom' as const,
          ].map((tc) => ({
            value: tc,
            label: tc === 'untimed' || tc === 'custom' ? t(`newGame.${tc}`) : tc,
          }))}
          onChange={(timeControl) => set({ timeControl })}
        />
        {settings.timeControl === 'custom' && (
          <div className="grid grid-cols-2 gap-3">
            <label htmlFor={ids.minutes} className="flex flex-col gap-1 text-sm">
              {t('newGame.minutes')}
              <NumberField
                id={ids.minutes}
                label={t('newGame.minutes')}
                min={CUSTOM_LIMITS.minMinutes}
                max={CUSTOM_LIMITS.maxMinutes}
                value={settings.customMinutes}
                onChange={(customMinutes) => set({ customMinutes })}
              />
            </label>
            <label htmlFor={ids.inc} className="flex flex-col gap-1 text-sm">
              {t('newGame.increment')}
              <NumberField
                id={ids.inc}
                label={t('newGame.increment')}
                min={0}
                max={CUSTOM_LIMITS.maxIncrement}
                value={settings.customIncrement}
                onChange={(customIncrement) => set({ customIncrement })}
              />
            </label>
          </div>
        )}
      </Field>

      {!revengeGame && (
        <Field label={t('newGame.start')}>
          <Segmented
            label={t('newGame.start')}
            value={settings.start.kind}
            options={(['standard', 'opening', 'fen'] as const).map((kind) => ({
              value: kind,
              label: t(`newGame.${kind}`),
            }))}
            onChange={(kind) =>
              setStart(
                kind === 'standard'
                  ? { kind }
                  : kind === 'opening'
                    ? { kind, id: OPENINGS[0]?.id ?? '' }
                    : { kind, fen: '' },
              )
            }
          />
          {settings.start.kind === 'opening' && (
            <Select
              label={t('newGame.opening')}
              value={settings.start.id}
              options={OPENINGS.map((opening) => ({
                value: opening.id,
                label: `${opening.eco} · ${t(`openings.${opening.id}`)}`,
              }))}
              onChange={(id) => setStart({ kind: 'opening', id })}
            />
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
                className={`${field} text-xs aria-invalid:border-danger`}
                spellCheck={false}
                autoComplete="off"
              />
              {fenInvalid && settings.start.fen !== '' && (
                <p className="text-sm text-danger">{t('newGame.invalidFen')}</p>
              )}
            </>
          )}
        </Field>
      )}

      <Field label={t('newGame.opportunity')}>
        <Segmented
          label={t('newGame.opportunity')}
          value={settings.opportunity}
          options={OPPORTUNITY_MODES.map((opportunity) => ({
            value: opportunity,
            label: t(`newGame.opportunities.${opportunity}`),
          }))}
          onChange={(opportunity) => set({ opportunity })}
        />
        <p className="text-sm text-muted">
          {t(`newGame.opportunityHints.${settings.opportunity}`)}
        </p>
        {settings.opportunity !== 'off' && (
          <Checkbox
            label={t('newGame.beginnerGifts')}
            checked={settings.opportunityLevel === 'beginner'}
            onChange={(on) => set({ opportunityLevel: on ? 'beginner' : 'normal' })}
          />
        )}
      </Field>

      <Checkbox
        label={t('newGame.takebacks')}
        checked={settings.takebacks}
        onChange={(takebacks) => set({ takebacks })}
      />

      <Checkbox
        label={t('newGame.blunderCheck')}
        hint={t('newGame.blunderCheckHint')}
        checked={settings.blunderCheck}
        onChange={(blunderCheck) => set({ blunderCheck })}
      />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
  const play = (
    <button
      type="submit"
      form={formId}
      className={`${primaryButton} ${inline ? 'w-full' : ''}`}
      disabled={busy || blocked}
    >
      {t('newGame.play')}
    </button>
  );
  if (inline)
    return (
      <section
        aria-label={t('newGame.title')}
        className="flex flex-col rounded-2xl border border-line bg-surface md:min-h-0"
      >
        <div className="flex flex-col gap-5 p-5 md:min-h-0 md:overflow-y-auto">{form}</div>
        <div className="sticky bottom-[calc(var(--nav-h)+var(--guide-h,0px))] rounded-b-2xl border-t border-line bg-surface px-5 py-3 md:static">
          {play}
        </div>
      </section>
    );
  return (
    <Sheet
      title={t('newGame.title')}
      onClose={onCancel}
      footer={
        <div className="flex justify-end gap-2">
          {onCancel && (
            <button type="button" className={button} onClick={onCancel}>
              {t('newGame.cancel')}
            </button>
          )}
          {play}
        </div>
      }
    >
      {form}
    </Sheet>
  );
}
