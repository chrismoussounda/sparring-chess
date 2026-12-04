import { describe, expect, it } from 'vitest';
import { chunks, createSpeaker, pickVoice } from './speaker.js';

class FakeUtterance {
  lang = '';
  rate = 1;
  volume = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

const voice = (name: string, lang: string, isDefault = false) =>
  ({ name, lang, voiceURI: name, default: isDefault, localService: true }) as SpeechSynthesisVoice;

const VOICES = [voice('Alex', 'en-US', true), voice('Daniel', 'en-GB'), voice('Thomas', 'fr-FR')];

function setup(rate = 1, uri = '', volume = 1) {
  const playing: FakeUtterance[] = [];
  const synth = {
    getVoices: () => VOICES,
    speak: (u: FakeUtterance) => playing.push(u),
    cancel: () => {
      // Browsers report the cut-off utterance as an error after cancel().
      const last = playing.at(-1);
      queueMicrotask(() => last?.onerror?.());
    },
  };
  const speaker = createSpeaker(
    synth as unknown as SpeechSynthesis,
    FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
    () => ({ rate, volume, voiceUri: () => uri }),
  );
  const finish = () => playing.at(-1)!.onend!();
  return { speaker, playing, finish };
}

describe('chunks', () => {
  it('cuts long text at sentence ends', () => {
    const sentence = 'The knight jumps to f 5 and attacks the queen.';
    const pieces = chunks(Array(6).fill(sentence).join(' '), 100);
    expect(pieces).toHaveLength(3);
    expect(pieces.every((p) => p.length <= 100)).toBe(true);
    expect(pieces.join(' ')).toBe(Array(6).fill(sentence).join(' '));
  });

  it('keeps short text whole and drops blank lines', () => {
    expect(chunks('Good move.\n\nNow defend.')).toEqual(['Good move. Now defend.']);
    expect(chunks('')).toEqual([]);
  });

  it('does not cut decimal numbers', () => {
    expect(chunks('Better was Nf3 (+0.4). Then e4 (-1.25) loses.', 30)).toEqual([
      'Better was Nf3 (+0.4).',
      'Then e4 (-1.25) loses.',
    ]);
  });
});

describe('pickVoice', () => {
  it('uses the chosen voice of the language, else its default', () => {
    expect(pickVoice(VOICES, 'en', 'Daniel')?.name).toBe('Daniel');
    expect(pickVoice(VOICES, 'en', '')?.name).toBe('Alex');
    expect(pickVoice(VOICES, 'fr', 'Daniel')?.name).toBe('Thomas');
    expect(pickVoice([], 'fr', '')).toBeUndefined();
  });
});

describe('createSpeaker', () => {
  it('reads moves as words with the language, voice, rate and volume', () => {
    const { speaker, playing } = setup(1.25, 'Thomas', 0.5);
    speaker.speak('12… Cxe5+ gagne un pion.', { lang: 'fr' });
    expect(playing).toHaveLength(1);
    expect(playing[0]).toMatchObject({
      text: '12, cavalier prend e 5, échec, gagne un pion.',
      lang: 'fr-FR',
      rate: 1.25,
      volume: 0.5,
    });
    expect(playing[0]!.voice?.name).toBe('Thomas');
    expect(speaker.speaking()).toBe(true);
  });

  it('plays messages one after another', () => {
    const { speaker, playing, finish } = setup();
    speaker.speak('First.', { lang: 'en', channel: 'answer' });
    speaker.speak('Second.', { lang: 'en', channel: 'summary' });
    expect(playing.map((u) => u.text)).toEqual(['First.']);
    finish();
    expect(playing.map((u) => u.text)).toEqual(['First.', 'Second.']);
    finish();
    expect(speaker.speaking()).toBe(false);
  });

  it('replaces the playing message of the same channel', async () => {
    const { speaker, playing, finish } = setup();
    speaker.speak('Old move comment.', { lang: 'en', channel: 'move' });
    speaker.speak('New move comment.', { lang: 'en', channel: 'move' });
    expect(playing.map((u) => u.text)).toEqual(['Old move comment.', 'New move comment.']);
    await Promise.resolve();
    // The late error of the cut-off utterance does not end the new one.
    expect(speaker.speaking()).toBe(true);
    finish();
    expect(speaker.speaking()).toBe(false);
  });

  it('drops queued messages of the same channel only', () => {
    const { speaker, playing, finish } = setup();
    speaker.speak('An answer.', { lang: 'en', channel: 'answer' });
    speaker.speak('Move one.', { lang: 'en', channel: 'move' });
    speaker.speak('Move two.', { lang: 'en', channel: 'move' });
    finish();
    finish();
    expect(playing.map((u) => u.text)).toEqual(['An answer.', 'Move two.']);
  });

  it('stops one channel and goes on with the others', () => {
    const { speaker, playing } = setup();
    speaker.speak('Stale review.', { lang: 'en', channel: 'review' });
    speaker.speak('An answer.', { lang: 'en', channel: 'answer' });
    speaker.stop('review');
    expect(playing.map((u) => u.text)).toEqual(['Stale review.', 'An answer.']);
    speaker.stop('review');
    expect(speaker.speaking()).toBe(true);
  });

  it('stops everything and tells listeners', async () => {
    const { speaker, playing } = setup();
    let calls = 0;
    const unsubscribe = speaker.subscribe(() => calls++);
    speaker.speak('One.', { lang: 'en', channel: 'a' });
    speaker.speak('Two.', { lang: 'en', channel: 'b' });
    speaker.stop();
    await Promise.resolve();
    expect(speaker.speaking()).toBe(false);
    expect(playing).toHaveLength(1);
    expect(calls).toBeGreaterThan(0);
    unsubscribe();
  });

  it('says the last message again', () => {
    const { speaker, playing, finish } = setup();
    expect(speaker.repeat()).toBe(false);
    speaker.speak('First.', { lang: 'en', channel: 'a' });
    speaker.speak('Second.', { lang: 'fr', channel: 'b' });
    finish();
    finish();
    expect(speaker.repeat()).toBe(true);
    expect(playing.map((u) => [u.text, u.lang])).toEqual([
      ['First.', 'en-US'],
      ['Second.', 'fr-FR'],
      ['Second.', 'fr-FR'],
    ]);
  });
});
