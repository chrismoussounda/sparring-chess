import {
  COACH_LEVELS,
  COACH_SUPPORT_MAX,
  COACH_TONES,
  NATURAL_VOICES,
  pickLanguage,
  PLAYER_LEVELS,
  STREAK_RULES,
  SUPPORTED_LANGUAGES,
  type PlayerLevel,
} from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from './Sheet.js';
import { useAccount } from '../account/useAccount.js';
import { changeLanguage, languageName } from '../i18n/index.js';
import { APP_THEMES, appTheme } from '../appearance.js';
import { ANIMATION_SPEEDS, animationSpeed, COORDINATES, coordinates } from '../boardOptions.js';
import { guidedQuestions, simpleWords } from '../coach/settings.js';
import { setCoachSupport, setPlayerLevel } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { useIsNewPlayer, usePlayer } from '../players/usePlayer.js';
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
import { hapticsSupported, playSample, playSound, SOUND_SETS, soundSet } from '../sound.js';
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
import { Segmented } from './controls/Segmented.js';
import { Select } from './controls/Select.js';
import { Slider } from './controls/Slider.js';
import { Switch } from './controls/Toggle.js';
import { button, primaryButton } from './ui.js';

const swatch =
  'flex flex-col items-center gap-1 rounded-md border-2 border-transparent p-1 text-xs aria-pressed:border-accent';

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
    <div className="flex items-center justify-between gap-3 text-sm">
      {label}
      <Slider
        label={label}
        min={0}
        max={100}
        step={5}
        value={percent}
        valueText={`${percent} %`}
        className="w-1/2"
        onChange={(next) => onChange(next / 100)}
      />
    </div>
  );
}

function SoundSection() {
  const { t } = useTranslation();
  const prefs = usePrefs();
  const chosen = soundSet(prefs.soundSet);
  return (
    <Section title={t('settings.sound')}>
      <Switch
        label={t('settings.soundOn')}
        checked={prefs.sound}
        onChange={(sound) => setPrefs({ sound })}
      />
      {prefs.sound && (
        <>
          <Segmented
            label={t('settings.sound')}
            value={chosen}
            columns={2}
            className="min-[400px]:grid-cols-4!"
            options={SOUND_SETS.map((name) => ({
              value: name,
              label: t(`settings.soundSets.${name}`),
            }))}
            onChange={(name) => {
              setPrefs({ soundSet: name });
              playSound('move', false);
            }}
          />
          <Volume
            label={t('settings.volume')}
            value={prefs.soundVolume}
            onChange={(soundVolume) => {
              setPrefs({ soundVolume });
              playSample();
            }}
          />
        </>
      )}
      {hapticsSupported && (
        <Switch
          label={t('settings.haptics')}
          checked={prefs.haptics}
          onChange={(haptics) => setPrefs({ haptics })}
        />
      )}
    </Section>
  );
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const isNew = useIsNewPlayer();
  const theme = boardTheme(prefs.boardTheme);
  const pieces = pieceSet(prefs.pieceSet);

  return (
    <Sheet title={t('settings.title')} onClose={onClose}>
      <Section title={t('language')}>
        <Segmented
          label={t('language')}
          value={pickLanguage([i18n.language])}
          options={SUPPORTED_LANGUAGES.map((lng) => ({ value: lng, label: languageName(lng) }))}
          onChange={(lng) => void changeLanguage(lng)}
        />
      </Section>

      <Section title={t('settings.appearance')}>
        <Segmented
          label={t('settings.appearance')}
          value={appTheme(prefs.appTheme)}
          options={APP_THEMES.map((name) => ({
            value: name,
            label: t(`settings.appThemes.${name}`),
          }))}
          onChange={(appTheme) => setPrefs({ appTheme })}
        />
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
        <p className="text-xs text-muted">{t('settings.coordinates')}</p>
        <Segmented
          label={t('settings.coordinates')}
          value={coordinates(prefs.coordinates)}
          options={COORDINATES.map((mode) => ({
            value: mode,
            label: t(`settings.coordinateModes.${mode}`),
          }))}
          onChange={(mode) => setPrefs({ coordinates: mode })}
        />
        <p className="text-xs text-muted">{t('settings.animation')}</p>
        <Segmented
          label={t('settings.animation')}
          value={animationSpeed(prefs.animation)}
          options={(Object.keys(ANIMATION_SPEEDS) as (keyof typeof ANIMATION_SPEEDS)[]).map(
            (speed) => ({ value: speed, label: t(`settings.animationSpeeds.${speed}`) }),
          )}
          onChange={(animation) => setPrefs({ animation })}
        />
        <Switch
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
        <p className="text-xs text-muted">{t('coach.level')}</p>
        <Segmented
          label={t('coach.level')}
          value={prefs.coachLevel}
          options={COACH_LEVELS.map((level) => ({
            value: level,
            label: t(`coach.levels.${level}`),
          }))}
          onChange={(coachLevel) => setPrefs({ coachLevel })}
        />
        <p className="text-xs text-muted">{t('coach.tone')}</p>
        <Segmented
          label={t('coach.tone')}
          value={prefs.coachTone}
          options={COACH_TONES.map((tone) => ({ value: tone, label: t(`coach.tones.${tone}`) }))}
          onChange={(coachTone) => setPrefs({ coachTone })}
        />
        <Switch
          label={t('coach.simple')}
          hint={t('coach.simpleHint')}
          checked={simpleWords(prefs, isNew)}
          onChange={(on) => setPrefs({ coachSimple: on ? 'on' : 'off' })}
        />
        <Switch
          label={t('coach.guide')}
          hint={t('coach.guideHint')}
          checked={guidedQuestions(prefs, isNew)}
          onChange={(on) => setPrefs({ coachGuide: on ? 'on' : 'off' })}
        />
        <WarningSwitch />
      </Section>

      <VoiceSection />

      <SoundSection />

      <Section title={t('settings.game')}>
        <Switch
          label={t('settings.evalBar')}
          checked={prefs.evalBar}
          onChange={(evalBar) => setPrefs({ evalBar })}
        />
      </Section>

      <LevelSection onClose={onClose} />
      <StreakRuleSection />

      <button type="button" className={primaryButton} onClick={onClose}>
        {t('settings.close')}
      </button>
    </Sheet>
  );
}

const RATES = { slow: 0.85, normal: 1, fast: 1.25 } as const;
const rateNames = Object.keys(RATES) as (keyof typeof RATES)[];

function VoiceSection() {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const lang = pickLanguage([i18n.language]);
  const voices = useVoices(lang);
  const speaking = useSpeaking();
  const chosen = lang === 'fr' ? prefs.voiceFr : prefs.voiceEn;
  const choose = (uri: string) => setPrefs(lang === 'fr' ? { voiceFr: uri } : { voiceEn: uri });
  const { account } = useAccount();
  const natural = NATURAL_VOICES.find((name) => name === prefs.voiceNatural);
  const offered = account?.naturalVoice === true;

  return (
    <Section title={t('voice.title')}>
      {speechSupported ? (
        <>
          <Switch
            label={t('voice.read')}
            checked={prefs.voice}
            onChange={(voice) => {
              if (!voice) stopSpeaking();
              setPrefs({ voice });
            }}
          />
          {prefs.voice && (
            <>
              {offered && (
                <>
                  <Segmented
                    label={t('voice.kind')}
                    value={natural ? 'natural' : 'device'}
                    options={(['device', 'natural'] as const).map((kind) => ({
                      value: kind,
                      label: t(`voice.kinds.${kind}`),
                    }))}
                    onChange={(kind) =>
                      setPrefs({ voiceNatural: kind === 'natural' ? NATURAL_VOICES[0] : '' })
                    }
                  />
                  <p className="text-xs text-muted">{t('voice.naturalHelp')}</p>
                </>
              )}
              <div className="flex items-center justify-between gap-3 text-sm">
                {t('voice.voice')}
                {offered && natural ? (
                  <Select
                    label={t('voice.voice')}
                    value={natural}
                    options={NATURAL_VOICES.map((name) => ({
                      value: name,
                      label: t(`voice.natural.${name}`),
                    }))}
                    onChange={(voiceNatural) => setPrefs({ voiceNatural })}
                    className="max-w-[60%]"
                  />
                ) : (
                  <Select
                    label={t('voice.voice')}
                    value={voices.some((v) => v.voiceURI === chosen) ? chosen : ''}
                    options={[
                      { value: '', label: t('voice.automatic') },
                      ...voices.map((v) => ({ value: v.voiceURI, label: v.name })),
                    ]}
                    onChange={choose}
                    className="max-w-[60%]"
                  />
                )}
              </div>
              <p className="text-xs text-muted">{t('voice.speed')}</p>
              <Segmented
                label={t('voice.speed')}
                value={rateNames.find((name) => RATES[name] === prefs.voiceRate) ?? null}
                options={rateNames.map((name) => ({
                  value: name,
                  label: t(`voice.speeds.${name}`),
                }))}
                onChange={(name) => setPrefs({ voiceRate: RATES[name] })}
              />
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
        <p className="text-sm text-muted">{t('voice.unsupported')}</p>
      )}
      {recognitionCtor() && (
        <>
          <Switch
            label={t('voice.mic.setting')}
            checked={prefs.mic}
            onChange={(mic) => setPrefs({ mic })}
          />
          {prefs.mic && (
            <>
              <Switch
                label={t('voice.mic.settingOnline')}
                checked={prefs.micOnline}
                onChange={(micOnline) => setPrefs({ micOnline })}
              />
              <Switch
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
    <div className="flex flex-col gap-2">
      <p className="text-sm">{t('voice.blind.setting')}</p>
      <Segmented
        label={t('voice.blind.setting')}
        value={chosen}
        options={options.map((option) => ({
          value: option,
          label: t(`voice.blind.choices.${option}`),
        }))}
        onChange={(blindfold) => setPrefs({ blindfold })}
      />
      {prefs.mic && recognitionCtor() && (
        <p className="text-xs text-muted">{t('voice.blind.help')}</p>
      )}
    </div>
  );
}

function WarningSwitch() {
  const { t } = useTranslation();
  const handle = useDevice()?.username;
  const player = usePlayer(handle);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (on: boolean) => setCoachSupport(handle!, on ? COACH_SUPPORT_MAX : 0),
    onSuccess: (view) => queryClient.setQueryData(['player', handle], view),
  });
  if (!player.data?.canEdit) return null;
  const on = save.isPending ? save.variables : player.data.coachSupport > 0;
  return (
    <Switch
      label={t('moveWarning.setting')}
      hint={save.error ? t('moveWarning.failed') : t('moveWarning.settingHint')}
      checked={on}
      onChange={(value) => save.mutate(value)}
    />
  );
}

function LevelSection({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const handle = useDevice()?.username;
  const player = usePlayer(handle);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (level: PlayerLevel) => setPlayerLevel(handle!, level),
    onSuccess: (view) => queryClient.setQueryData(['player', handle], view),
  });
  if (!player.data?.canEdit) return null;
  const level = save.isPending ? save.variables : player.data.level;
  return (
    <Section title={t('level.title')}>
      <Segmented
        label={t('level.title')}
        value={level}
        options={PLAYER_LEVELS.map((value) => ({ value, label: t(`level.choices.${value}`) }))}
        onChange={(value) => save.mutate(value)}
      />
      <p className="text-xs text-muted" role={save.error ? 'alert' : undefined}>
        {save.error ? t('level.failed') : t(`level.help.${level}`)}
      </p>
      <Link to="/start" onClick={onClose} className="self-start text-sm font-semibold underline">
        {t('placement.retake')}
      </Link>
    </Section>
  );
}

function StreakRuleSection() {
  const { t } = useTranslation();
  const device = useDevice();
  const { plan } = usePlan(!!device);
  if (!plan) return null;
  return (
    <Section title={t('streak.rule')}>
      <Segmented
        label={t('streak.rule')}
        value={plan.streak.rule}
        options={STREAK_RULES.map((rule) => ({
          value: rule,
          label: t(`streak.ruleChoices.${rule}`),
        }))}
        onChange={(rule) => void setStreakRule(rule).catch(() => undefined)}
      />
      <p className="text-xs text-muted">{t(`streak.rules.${plan.streak.rule}`)}</p>
    </Section>
  );
}
