import type { NaturalVoice, SpeechRequest } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import { createNaturalReader } from './natural.js';
import { createSpeaker } from './speaker.js';

/** Longer than the wait before a new message is asked for. */
const settle = () => new Promise((done) => setTimeout(done, 300));
const notAllowed = () => Object.assign(new Error('no tap yet'), { name: 'NotAllowedError' });

function setup(voice: NaturalVoice | null = 'Kore', tapped = true) {
  const asked: SpeechRequest[] = [];
  const server = { fails: false, waits: false };
  const clock = { now: 0 };
  const audio = {
    src: '',
    volume: 1,
    playbackRate: 1,
    defaultPlaybackRate: 1,
    onended: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onpause: null as (() => void) | null,
    ended: false,
    paused: false,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
  };
  const reader = createNaturalReader({
    fetchSpeech: async (request) => {
      asked.push(request);
      if (server.waits) await new Promise(() => undefined);
      if (server.fails) throw new Error('down');
      return new Blob(['mp3']);
    },
    voice: () => voice,
    audio: audio as unknown as HTMLAudioElement,
    now: () => clock.now,
  });
  if (tapped) reader.unlock();
  audio.play.mockClear();
  const onDevice: string[] = [];
  const speaker = createSpeaker(
    {
      getVoices: () => [],
      speak: (u: { text: string }) => onDevice.push(u.text),
      cancel: () => undefined,
    } as unknown as SpeechSynthesis,
    class {
      constructor(public text: string) {}
    } as unknown as typeof SpeechSynthesisUtterance,
    () => ({ rate: 1.25, volume: 0.5, voiceUri: () => '' }),
    reader,
  );
  return { speaker, reader, asked, server, clock, audio, onDevice };
}

const LONG = `${'The knight attacks the queen. '.repeat(6)}Then the rook takes on the open file.`;

describe('natural voice', () => {
  it('plays the fetched audio at the chosen speed and volume', async () => {
    const { speaker, asked, audio, onDevice } = setup();
    speaker.speak('Good move.', { lang: 'en' });
    await settle();
    expect(asked).toEqual([{ text: 'Good move.', lang: 'en', voice: 'Kore' }]);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio).toMatchObject({ playbackRate: 1.25, defaultPlaybackRate: 1.25, volume: 0.5 });
    expect(speaker.speaking()).toBe(true);
    audio.onended!();
    expect(speaker.speaking()).toBe(false);
    expect(onDevice).toEqual([]);
  });

  it('asks for the next piece while one plays, and once only', async () => {
    const { speaker, asked, audio } = setup();
    speaker.speak(LONG, { lang: 'en' });
    await settle();
    expect(asked).toHaveLength(2);
    audio.onended!();
    await settle();
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(asked).toHaveLength(2);
  });

  it('hands the same words to the device when it fails, and tries again after a minute', async () => {
    const { speaker, asked, server, clock, onDevice } = setup();
    server.fails = true;
    speaker.speak('Good move.', { lang: 'en' });
    await settle();
    expect(onDevice).toEqual(['Good move.']);
    expect(speaker.speaking()).toBe(true);
    speaker.speak('Bad move.', { lang: 'en' });
    expect(onDevice).toEqual(['Good move.', 'Bad move.']);
    expect(asked).toHaveLength(1);
    server.fails = false;
    clock.now = 60_000;
    speaker.speak('Good move.', { lang: 'en' });
    await settle();
    expect(asked).toHaveLength(2);
    expect(onDevice).toHaveLength(2);
  });

  it('spends nothing before the first tap, and only waits for a tap when refused', async () => {
    const { speaker, reader, asked, audio, onDevice } = setup('Kore', false);
    speaker.speak('One.', { lang: 'en' });
    await settle();
    expect(asked).toEqual([]);
    expect(onDevice).toEqual(['One.']);
    reader.unlock();
    audio.play.mockRejectedValueOnce(notAllowed());
    speaker.speak('Two.', { lang: 'en' });
    await settle();
    expect(onDevice).toEqual(['One.', 'Two.']);
    reader.unlock();
    speaker.speak('Three.', { lang: 'en' });
    await settle();
    expect(asked.map((r) => r.text)).toEqual(['Two.', 'Three.']);
    expect(onDevice).toHaveLength(2);
  });

  it('asks nothing for messages replaced at once', async () => {
    const { speaker, asked } = setup();
    for (const text of ['One.', 'Two.', 'Three.']) speaker.speak(text, { lang: 'en' });
    await settle();
    expect(asked.map((r) => r.text)).toEqual(['Three.']);
  });

  it('stops the message when a headset or a call pauses it', async () => {
    const { speaker, audio, onDevice } = setup();
    speaker.speak(LONG, { lang: 'en' });
    await settle();
    audio.paused = true;
    audio.onpause!();
    expect(speaker.speaking()).toBe(false);
    expect(onDevice).toEqual([]);
  });

  it('stays silent when stopped before the audio arrives', async () => {
    const { speaker, server, audio, onDevice } = setup();
    speaker.speak('Old.', { lang: 'en' });
    speaker.stop();
    await settle();
    expect(audio.play).not.toHaveBeenCalled();
    server.waits = true;
    speaker.speak('Older.', { lang: 'en' });
    speaker.stop();
    expect(speaker.speaking()).toBe(false);
    expect(onDevice).toEqual([]);
  });

  it('asks nothing while the device voice is chosen', () => {
    const { speaker, asked, onDevice } = setup(null);
    speaker.speak('Good move.', { lang: 'en' });
    expect(asked).toEqual([]);
    expect(onDevice).toEqual(['Good move.']);
  });
});
