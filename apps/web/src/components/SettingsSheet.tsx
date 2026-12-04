import { COACH_LEVELS, COACH_TONES, pickLanguage, STREAK_RULES } from '@sparring/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import { APP_THEMES, appTheme } from '../appearance.js';
import { ANIMATION_SPEEDS, animationSpeed, COORDINATES, coordinates } from '../boardOptions.js';
import { useDevice } from '../players/device.js';
import { setPrefs, usePrefs } from '../prefs.js';
import {
  BOARD_THEME_NAMES,
  boardBackground,
  boardTheme,
  PIECE_SETS,
  pieceSet,
  pieceUrl,
  type BoardTheme,
  type PieceSet,
} from '../themes.js';
import { hapticsSupported, playSound, SOUND_SETS, soundSet } from '../sound.js';
import { setStreakRule, usePlan } from '../training/usePlan.js';
import { BLINDFOLDS, effectiveBlindfold } from '../voice/blindfold.js';
import { recognitionCtor } from '../voice/recognition.js';
import {
  speak,
  speechSupported,
  stopSpeaking,
  useSpeaking,
  useVoices,
} from '../voice/useSpeech.js';
import { button, choice, primaryButton } from './ui.js';

const swatch =
  'flex flex-col items-center gap-1 rounded-md border-2 border-transparent p-1 text-xs aria-pressed:border-stone-900 dark:aria-pressed:border-stone-100';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const BACK_RANK = [
  'rook',
  'knight',
  'bishop',
  'queen',
  'king',
  'bishop',
  'knight',
  'rook',
] as const;

/** Two back ranks on the chosen squares, so a board and a piece set can be judged together. */
function BoardPreview({ theme, pieces }: { theme: BoardTheme; pieces: PieceSet }) {
  return (
    <div
      className="grid grid-cols-8 overflow-hidden rounded-sm"
      style={{ background: boardBackground(theme, 8, 2) }}
      aria-hidden
      data-testid="board-preview"
    >
      {(['black', 'white'] as const).flatMap((color) =>
        BACK_RANK.map((role, i) => (
          <img key={`${color}${i}`} src={pieceUrl(pieces, color, role)} alt="" className="w-full" />
        )),
      )}
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <input
        type="checkbox"
        className="size-5 accent-stone-900 dark:accent-stone-100"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Volume({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const percent = Math.round(value * 100);
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        aria-valuetext={`${percent} %`}
        className="w-1/2 accent-stone-900 dark:accent-stone-100"
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
    </label>
  );
}

/** A slider sends a change per step: one sample per pause, not a burst of them. */
let lastSample = 0;
function sample() {
  const now = Date.now();
  if (now - lastSample < 150) return;
  lastSample = now;
  playSound('move', false);
}

function SoundSection() {
  const { t } = useTranslation();
  const prefs = usePrefs();
  const chosen = soundSet(prefs.soundSet);
  return (
    <Section title={t('settings.sound')}>
      <Toggle
        label={t('settings.soundOn')}
        checked={prefs.sound}
        onChange={(sound) => setPrefs({ sound })}
      />
      {prefs.sound && (
        <>
          <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
            {SOUND_SETS.map((name) => (
              <button
                key={name}
                type="button"
                className={choice}
                aria-pressed={chosen === name}
                onClick={() => {
                  setPrefs({ soundSet: name });
                  playSound('move', false);
                }}
              >
                {t(`settings.soundSets.${name}`)}
              </button>
            ))}
          </div>
          <Volume
            label={t('settings.volume')}
            value={prefs.soundVolume}
            onChange={(soundVolume) => {
              setPrefs({ soundVolume });
              sample();
            }}
          />
        </>
      )}
      {hapticsSupported && (
        <Toggle
          label={t('settings.haptics')}
          checked={prefs.haptics}
          onChange={(haptics) => setPrefs({ haptics })}
        />
      )}
    </Section>
  );
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const prefs = usePrefs();
  const theme = boardTheme(prefs.boardTheme);
  const pieces = pieceSet(prefs.pieceSet);

  return (
    <Drawer.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[96dvh] w-full max-w-md flex-col rounded-t-xl bg-stone-50 outline-none dark:bg-stone-900"
        >
          <Drawer.Handle className="mt-3 mb-1 !bg-stone-300 dark:!bg-stone-700" />
          <div className="flex flex-col gap-5 overflow-y-auto p-5 pt-2">
            <Drawer.Title className="text-xl font-bold">{t('settings.title')}</Drawer.Title>

            <Section title={t('settings.appearance')}>
              <div className="grid grid-cols-3 gap-2">
                {APP_THEMES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={choice}
                    aria-pressed={appTheme(prefs.appTheme) === name}
                    onClick={() => setPrefs({ appTheme: name })}
                  >
                    {t(`settings.appThemes.${name}`)}
                  </button>
                ))}
              </div>
            </Section>

            <Section title={t('settings.board')}>
              <BoardPreview theme={theme} pieces={pieces} />
              <div className="grid grid-cols-6 gap-1">
                {BOARD_THEME_NAMES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={swatch}
                    aria-pressed={theme === name}
                    onClick={() => setPrefs({ boardTheme: name })}
                  >
                    <span
                      className="size-10 rounded-sm"
                      style={{ background: boardBackground(name, 2, 2) }}
                      aria-hidden
                    />
                    {t(`settings.boardThemes.${name}`)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-stone-500">{t('settings.coordinates')}</p>
              <div className="grid grid-cols-3 gap-2">
                {COORDINATES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={choice}
                    aria-pressed={coordinates(prefs.coordinates) === mode}
                    onClick={() => setPrefs({ coordinates: mode })}
                  >
                    {t(`settings.coordinateModes.${mode}`)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-stone-500">{t('settings.animation')}</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(ANIMATION_SPEEDS) as (keyof typeof ANIMATION_SPEEDS)[]).map(
                  (speed) => (
                    <button
                      key={speed}
                      type="button"
                      className={choice}
                      aria-pressed={animationSpeed(prefs.animation) === speed}
                      onClick={() => setPrefs({ animation: speed })}
                    >
                      {t(`settings.animationSpeeds.${speed}`)}
                    </button>
                  ),
                )}
              </div>
              <Toggle
                label={t('settings.moveDots')}
                checked={prefs.moveDots}
                onChange={(moveDots) => setPrefs({ moveDots })}
              />
            </Section>

            <Section title={t('settings.pieces')}>
              <div className="grid grid-cols-3 gap-2">
                {PIECE_SETS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={swatch}
                    aria-pressed={pieces === name}
                    onClick={() => setPrefs({ pieceSet: name })}
                  >
                    <span
                      className="flex overflow-hidden rounded-sm"
                      style={{ background: boardBackground(theme, 2, 1) }}
                      aria-hidden
                    >
                      <img src={pieceUrl(name, 'white', 'knight')} alt="" className="size-9" />
                      <img src={pieceUrl(name, 'black', 'queen')} alt="" className="size-9" />
                    </span>
                    <span className="capitalize">{name}</span>
                  </button>
                ))}
              </div>
            </Section>

            <Section title={t('coach.title')}>
              <p className="text-xs text-stone-500">{t('coach.level')}</p>
              <div className="grid grid-cols-2 gap-2">
                {COACH_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    className={choice}
                    aria-pressed={prefs.coachLevel === level}
                    onClick={() => setPrefs({ coachLevel: level })}
                  >
                    {t(`coach.levels.${level}`)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-stone-500">{t('coach.tone')}</p>
              <div className="grid grid-cols-3 gap-2">
                {COACH_TONES.map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    className={choice}
                    aria-pressed={prefs.coachTone === tone}
                    onClick={() => setPrefs({ coachTone: tone })}
                  >
                    {t(`coach.tones.${tone}`)}
                  </button>
                ))}
              </div>
            </Section>

            <VoiceSection />

            <SoundSection />

            <Section title={t('settings.game')}>
              <Toggle
                label={t('settings.evalBar')}
                checked={prefs.evalBar}
                onChange={(evalBar) => setPrefs({ evalBar })}
              />
            </Section>

            <StreakRuleSection />

            <button type="button" className={primaryButton} onClick={onClose}>
              {t('settings.close')}
            </button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const RATES = { slow: 0.85, normal: 1, fast: 1.25 } as const;

function VoiceSection() {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const lang = pickLanguage([i18n.language]);
  const voices = useVoices(lang);
  const speaking = useSpeaking();
  const chosen = lang === 'fr' ? prefs.voiceFr : prefs.voiceEn;
  const choose = (uri: string) => setPrefs(lang === 'fr' ? { voiceFr: uri } : { voiceEn: uri });

  return (
    <Section title={t('voice.title')}>
      {speechSupported ? (
        <>
          <Toggle
            label={t('voice.read')}
            checked={prefs.voice}
            onChange={(voice) => {
              if (!voice) stopSpeaking();
              setPrefs({ voice });
            }}
          />
          {prefs.voice && (
            <>
              <label className="flex items-center justify-between gap-3 text-sm">
                {t('voice.voice')}
                <select
                  value={voices.some((v) => v.voiceURI === chosen) ? chosen : ''}
                  onChange={(e) => choose(e.target.value)}
                  className="max-w-[60%] min-w-0 rounded-md border border-stone-300 bg-transparent px-2 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-900"
                >
                  <option value="">{t('voice.automatic')}</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-stone-500">{t('voice.speed')}</p>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(RATES) as (keyof typeof RATES)[]).map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={choice}
                    aria-pressed={prefs.voiceRate === RATES[name]}
                    onClick={() => setPrefs({ voiceRate: RATES[name] })}
                  >
                    {t(`voice.speeds.${name}`)}
                  </button>
                ))}
              </div>
              <Volume
                label={t('voice.volume')}
                value={prefs.voiceVolume}
                onChange={(voiceVolume) => setPrefs({ voiceVolume })}
              />
              <button
                type="button"
                className={button}
                onClick={() =>
                  speaking
                    ? stopSpeaking()
                    : speak(t('voice.sample'), { lang, channel: 'sample' }, true)
                }
              >
                {/* The sheet is modal, so the floating stop button cannot be reached from here. */}
                {speaking ? t('voice.stop') : t('voice.listen')}
              </button>
            </>
          )}
        </>
      ) : (
        <p className="text-sm text-stone-500">{t('voice.unsupported')}</p>
      )}
      {recognitionCtor() && (
        <>
          <Toggle
            label={t('voice.mic.setting')}
            checked={prefs.mic}
            onChange={(mic) => setPrefs({ mic })}
          />
          {prefs.mic && (
            <>
              <Toggle
                label={t('voice.mic.settingOnline')}
                checked={prefs.micOnline}
                onChange={(micOnline) => setPrefs({ micOnline })}
              />
              <Toggle
                label={t('voice.mic.settingHandsFree')}
                checked={prefs.handsFree}
                onChange={(handsFree) => setPrefs({ handsFree })}
              />
            </>
          )}
        </>
      )}
      <BlindfoldChoice />
    </Section>
  );
}

function BlindfoldChoice() {
  const { t } = useTranslation();
  const prefs = usePrefs();
  // Covering the board leaves only the voice to play with.
  const options = BLINDFOLDS.filter(
    (option) => option !== 'board' || effectiveBlindfold('board', prefs.mic) === 'board',
  );
  const chosen = effectiveBlindfold(prefs.blindfold, prefs.mic);
  return (
    <div role="group" aria-labelledby="blindfold-label" className="flex flex-col gap-2">
      <p id="blindfold-label" className="text-sm">
        {t('voice.blind.setting')}
      </p>
      <div className={`grid gap-2 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={choice}
            aria-pressed={chosen === option}
            onClick={() => setPrefs({ blindfold: option })}
          >
            {t(`voice.blind.choices.${option}`)}
          </button>
        ))}
      </div>
      {prefs.mic && recognitionCtor() && (
        <p className="text-xs text-stone-500">{t('voice.blind.help')}</p>
      )}
    </div>
  );
}

function StreakRuleSection() {
  const { t } = useTranslation();
  const device = useDevice();
  const { plan } = usePlan(!!device);
  if (!plan) return null;
  return (
    <Section title={t('streak.rule')}>
      <div className="grid grid-cols-2 gap-2">
        {STREAK_RULES.map((rule) => (
          <button
            key={rule}
            type="button"
            className={choice}
            aria-pressed={plan.streak.rule === rule}
            onClick={() => void setStreakRule(rule).catch(() => undefined)}
          >
            {t(`streak.ruleChoices.${rule}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-stone-500">{t(`streak.rules.${plan.streak.rule}`)}</p>
    </Section>
  );
}
