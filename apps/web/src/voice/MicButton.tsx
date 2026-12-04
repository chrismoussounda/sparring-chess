import { pickLanguage, type Language } from '@sparring/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import { button, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { getPrefs, setPrefs, usePrefs } from '../prefs.js';
import { afterHandsFree } from './handsFree.js';
import { movePhrases, readHeard } from './heard.js';
import { parseVoiceAnswer, type ParsedCommand, type VoiceMove } from './parse.js';
import {
  installOnDevice,
  listen,
  onDeviceStatus,
  recognitionCtor,
  type Heard,
  type Listening,
  type OnDevice,
  type RecognitionCtor,
} from './recognition.js';
import { playTone } from './tones.js';
import { repeatSpeech, stopSpeaking, useSpeaking } from './useSpeech.js';
import { activeVoiceBoard, useActiveVoiceBoard } from './voiceBoard.js';

const recognizer = recognitionCtor();

/** `auto`: opened by hands-free, so the session it leads to is a hands-free one too. */
type Setup = { download: boolean; auto: boolean; installing?: boolean; failed?: boolean };

/** `auto`: started by hands-free listening rather than a tap. */
type Session = Listening & { auto: boolean };

const ERRORS: Record<string, string> = {
  'not-allowed': 'voice.mic.blocked',
  'service-not-allowed': 'voice.mic.blocked',
  'audio-capture': 'voice.mic.blocked',
  network: 'voice.mic.offline',
};

/** Floating microphone on every screen whose board takes moves; hidden where browsers cannot listen. */
export function MicButton() {
  return recognizer ? <Mic ctor={recognizer} /> : null;
}

function Mic({ ctor }: { ctor: RecognitionCtor }) {
  const { t, i18n } = useTranslation();
  const lang = pickLanguage([i18n.language]);
  const prefs = usePrefs();
  const board = useActiveVoiceBoard();
  const san = useSan();
  const [listening, setListening] = useState<Session | null>(null);
  const [paused, setPaused] = useState(false);
  const speaking = useSpeaking();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ fen: string; moves: VoiceMove[] } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const onDevice = useRef(new Map<Language, OnDevice>());
  const micRef = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const dropped = useRef(new WeakSet<Session>());
  const starting = useRef(false);
  const toneFor = useRef<string | null>(null);
  const quickSilences = useRef(0);
  const fen = board?.fen;

  // Choices for a position that has since changed are stale, and so is a resignation once the
  // game is over.
  const shownChoices = choices?.fen === fen ? choices : null;
  const shownConfirm = confirming && !!board?.commands.resign && !shownChoices;
  const hasCommands = !!board && Object.keys(board.commands).length > 0;
  const handsFree = prefs.mic && prefs.handsFree && !!board?.handsFree;
  // Hands-free listens on the player's turn, and for the answer to "resign?".
  const handsFreeTurn = handsFree && (!!board?.movable || shownConfirm);
  // Never while the coach speaks: the microphone would hear it.
  const autoListen = handsFreeTurn && !paused && !setup && !speaking;

  // Commands such as "flip" or "resign" can be said while the opponent thinks.
  const usable = !!board?.movable || hasCommands || !!listening || shownConfirm;

  const drop = (session: Session) => {
    dropped.current.add(session);
    session.abort();
  };

  const closeSetup = () => {
    setSetup(null);
    // After the sheet has given focus back to wherever it goes on unmount.
    setTimeout(() => micRef.current?.focus(), 0);
  };

  const closeChoices = () => {
    setChoices(null);
    setConfirming(false);
    micRef.current?.focus();
  };

  const resign = () => {
    closeChoices();
    activeVoiceBoard()?.commands.resign?.();
  };

  const run = (command: ParsedCommand) => {
    const current = activeVoiceBoard();
    if (command.command === 'stop') {
      stopSpeaking();
    } else if (command.command === 'repeat') {
      if (!repeatSpeech()) setMessage(t('voice.mic.nothingToRepeat'));
    } else if (command.command === 'where' || command.command === 'position') {
      setMessage(t('voice.mic.notYet'));
    } else {
      const action = current?.commands[command.command];
      if (!action) {
        playTone('missed');
        setMessage(t('voice.mic.notHere'));
        return;
      }
      playTone('heard');
      if (command.command === 'resign') setConfirming(true);
      else action();
    }
  };

  const play = (move: VoiceMove) => {
    closeChoices();
    playTone('heard');
    activeVoiceBoard()?.onMove(move.from, move.to, move.promotion);
  };

  const understand = (heard: Heard) => {
    const current = activeVoiceBoard();
    if (heard.kind === 'silence') {
      playTone('missed');
      setMessage(t('voice.mic.silence'));
      return;
    }
    if (heard.kind === 'error') {
      playTone('missed');
      setMessage(t(ERRORS[heard.error] ?? 'voice.mic.failed'));
      return;
    }
    if (!current) return;
    if (confirming && current.commands.resign) {
      const answer = heard.alternatives.map((a) => parseVoiceAnswer(a, lang)).find(Boolean);
      if (answer === 'yes') resign();
      else if (answer === 'no') closeChoices();
      else {
        playTone('missed');
        setMessage(t('voice.mic.answerMissed'));
      }
      return;
    }
    const reading = readHeard(heard.alternatives, lang, current.fen, current.dests);
    if (reading.kind === 'command') run(reading.command);
    else if (!current.movable) {
      playTone('missed');
      setMessage(t('voice.mic.notNow'));
    } else if (reading.kind === 'move') play(reading.move);
    else if (reading.kind === 'choices') {
      playTone('heard');
      setChoices({ fen: current.fen, moves: reading.moves });
    } else {
      playTone('missed');
      setMessage(t('voice.mic.missed', { heard: reading.heard }));
    }
  };

  const heardHandsFree = (heard: Heard) => {
    const next = afterHandsFree(quickSilences.current, heard);
    quickSilences.current = next.quickSilences;
    if (next.pause) setPaused(true);
    if (heard.kind !== 'silence') understand(heard);
    else if (next.pause) {
      playTone('missed');
      setMessage(t('voice.mic.handsFreeStuck'));
    }
  };

  const go = (local: boolean, auto = false) => {
    const current = activeVoiceBoard();
    if (!current) return;
    if (setup) closeSetup();
    if (!auto) {
      stopSpeaking();
      setMessage(null);
      setChoices(null);
    }
    // Hands-free beeps once per turn, not on every new session.
    if (!auto || toneFor.current !== current.fen) playTone('listen');
    toneFor.current = current.fen;
    const phrases = local ? movePhrases(current.fen, lang, current.dests) : [];
    const session: Session = { ...listen(ctor, { lang, local, phrases }), auto };
    setListening(session);
    void session.result.then((heard) => {
      setListening((now) => (now === session ? null : now));
      if (dropped.current.has(session)) return;
      if (auto) heardHandsFree(heard);
      else understand(heard);
    });
  };

  const deviceStatus = async () => {
    let status = onDevice.current.get(lang);
    if (!status) {
      status = await onDeviceStatus(ctor, lang);
      // A pack still downloading is asked again next time.
      if (status !== 'downloading') onDevice.current.set(lang, status);
    }
    return status;
  };

  const begin = async (auto: boolean) => {
    const status = await deviceStatus();
    if (status === 'available') go(true, auto);
    else if (getPrefs().micOnline) go(false, auto);
    else setSetup({ download: status !== 'unavailable', auto });
  };

  const start = async () => {
    if (listening) {
      listening.stop();
      return;
    }
    await begin(false);
  };

  const listenHandsFree = useEffectEvent(async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      await begin(true);
    } finally {
      starting.current = false;
    }
  });

  const cancelSetup = () => {
    closeSetup();
    // Otherwise hands-free would open the sheet again at once.
    if (handsFree) setPaused(true);
  };

  const tap = () => {
    if (handsFree && paused) {
      setPaused(false);
      quickSilences.current = 0;
      setMessage(null);
      stopSpeaking();
    } else if (handsFreeTurn) {
      setPaused(true);
      if (listening) drop(listening);
    } else void start();
  };

  const download = async () => {
    if (!setup) return;
    setSetup({ ...setup, installing: true });
    if (await installOnDevice(ctor, lang)) {
      onDevice.current.set(lang, 'available');
      go(true, setup.auto);
    } else setSetup({ ...setup, installing: false, failed: true });
  };

  const allowOnline = () => {
    setPrefs({ micOnline: true });
    go(false, !!setup?.auto);
  };

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => () => listening?.abort(), [listening]);

  useEffect(() => {
    if (!autoListen || listening) return;
    const timer = setTimeout(() => void listenHandsFree(), 400);
    return () => clearTimeout(timer);
  }, [autoListen, listening]);

  // A hands-free session ends with the turn, a pause, the board, or when the coach starts talking.
  useEffect(() => {
    if (listening?.auto && !autoListen) drop(listening);
  }, [listening, autoListen]);

  // Keyboard players land on the choices, and back on the microphone once they are gone.
  const hasChoices = !!shownChoices || shownConfirm;
  useEffect(() => {
    if (hasChoices) firstChoice.current?.focus();
  }, [hasChoices]);

  if (!prefs.mic || !board) return null;

  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-45 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2">
        <div aria-live="polite" className="contents">
          {shownChoices && (
            <div
              role="group"
              aria-label={t('voice.mic.which')}
              className="flex w-80 max-w-full flex-col gap-2 rounded-lg border border-stone-300 bg-stone-50 p-3 shadow-lg dark:border-stone-700 dark:bg-stone-900"
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeChoices();
              }}
            >
              <p className="text-sm font-semibold">{t('voice.mic.which')}</p>
              <div className="flex flex-wrap gap-2">
                {shownChoices.moves.map((move, i) => (
                  <button
                    ref={i === 0 ? firstChoice : undefined}
                    key={move.from + move.to + (move.promotion ?? '')}
                    type="button"
                    className={button}
                    onClick={() => play(move)}
                  >
                    {san(move.san)}
                  </button>
                ))}
                <button type="button" className={button} onClick={closeChoices}>
                  {t('voice.mic.cancel')}
                </button>
              </div>
            </div>
          )}
          {shownConfirm && (
            <div
              role="group"
              aria-label={t('voice.mic.confirmResign')}
              className="flex w-80 max-w-full flex-col gap-2 rounded-lg border border-red-300 bg-stone-50 p-3 shadow-lg dark:border-red-800 dark:bg-stone-900"
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeChoices();
              }}
            >
              <p className="text-sm font-semibold">{t('voice.mic.confirmResign')}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  ref={firstChoice}
                  type="button"
                  className={`${button} border-red-600 text-red-600 dark:border-red-500 dark:text-red-400`}
                  onClick={resign}
                >
                  {t('voice.mic.resign')}
                </button>
                <button type="button" className={button} onClick={closeChoices}>
                  {t('voice.mic.keepPlaying')}
                </button>
              </div>
            </div>
          )}
          {message && !shownChoices && (
            <p className="w-80 max-w-full rounded-lg bg-stone-900 px-3 py-2 text-sm text-stone-50 shadow-lg dark:bg-stone-100 dark:text-stone-900">
              {message}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            ref={micRef}
            type="button"
            aria-label={
              handsFree && paused
                ? t('voice.mic.resumeHandsFree')
                : handsFreeTurn
                  ? t('voice.mic.pauseHandsFree')
                  : listening
                    ? t('voice.mic.stopListening')
                    : t('voice.mic.say')
            }
            aria-pressed={!!listening}
            // Not `disabled`: that would drop a keyboard player's focus after each move.
            aria-disabled={!usable}
            onClick={() => {
              if (usable) tap();
            }}
            className="relative flex size-14 items-center justify-center rounded-full bg-stone-900 text-stone-50 shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 aria-disabled:opacity-40 aria-pressed:bg-red-600 dark:bg-stone-100 dark:text-stone-900 dark:aria-pressed:bg-red-500 dark:aria-pressed:text-stone-50"
          >
            {listening && (
              <span
                aria-hidden
                className="absolute inset-0 animate-ping rounded-full bg-red-500/40 motion-reduce:hidden"
              />
            )}
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
          {(handsFreeTurn || (handsFree && paused)) && (
            <span className="rounded-full bg-stone-900 px-3 py-1.5 text-sm font-medium text-stone-50 shadow-lg dark:bg-stone-100 dark:text-stone-900">
              {paused ? t('voice.mic.handsFreePaused') : t('voice.mic.handsFreeOn')}
            </span>
          )}
        </div>
        {listening && <span className="sr-only">{t('voice.mic.listening')}</span>}
      </div>
      {setup && (
        <Drawer.Root
          open
          onOpenChange={(open) => {
            if (!open) cancelSetup();
          }}
        >
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50" />
            <Drawer.Content
              aria-describedby={undefined}
              className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[96dvh] w-full max-w-md flex-col rounded-t-xl bg-stone-50 outline-none dark:bg-stone-900"
            >
              <Drawer.Handle className="mt-3 mb-1 !bg-stone-300 dark:!bg-stone-700" />
              <div className="flex flex-col gap-4 overflow-y-auto p-5 pt-2">
                <Drawer.Title className="text-xl font-bold">
                  {t('voice.mic.setupTitle')}
                </Drawer.Title>
                {setup.download && (
                  <>
                    <p className="text-sm">
                      {t('voice.mic.localText', { language: t(`voice.mic.languages.${lang}`) })}
                    </p>
                    {setup.failed && (
                      <p className="text-sm text-red-700 dark:text-red-400">
                        {t('voice.mic.downloadFailed')}
                      </p>
                    )}
                    <button
                      type="button"
                      className={primaryButton}
                      disabled={setup.installing}
                      onClick={() => void download()}
                    >
                      {setup.installing ? t('voice.mic.downloading') : t('voice.mic.download')}
                    </button>
                  </>
                )}
                <p className="text-sm">{t('voice.mic.onlineText')}</p>
                <button
                  type="button"
                  className={setup.download ? button : primaryButton}
                  disabled={setup.installing}
                  onClick={allowOnline}
                >
                  {t('voice.mic.useOnline')}
                </button>
                <button type="button" className={button} onClick={cancelSetup}>
                  {t('voice.mic.cancel')}
                </button>
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
    </>
  );
}
