import { describe, expect, it } from 'vitest';
import {
  installOnDevice,
  listen,
  onDeviceStatus,
  recognitionCtor,
  type Recognition,
  type RecognitionCtor,
} from './recognition.js';

function fakeRecognizer(
  run: (r: Recognition) => void,
  { available, install }: { available?: string | Error; install?: boolean } = {},
) {
  const made: Recognition[] = [];
  class Fake {
    lang = '';
    continuous = true;
    interimResults = true;
    maxAlternatives = 1;
    processLocally?: boolean;
    phrases?: unknown[];
    onresult: Recognition['onresult'] = null;
    onerror: Recognition['onerror'] = null;
    onend: Recognition['onend'] = null;
    constructor() {
      made.push(this);
    }
    start() {
      queueMicrotask(() => run(this));
    }
    stop() {}
    abort() {}
    static available?: RecognitionCtor['available'];
    static install?: RecognitionCtor['install'];
  }
  if (available !== undefined) {
    Fake.available = () =>
      available instanceof Error ? Promise.reject(available) : Promise.resolve(available);
  }
  if (install !== undefined) Fake.install = () => Promise.resolve(install);
  return { ctor: Fake as RecognitionCtor, made };
}

const say =
  (...alternatives: string[]) =>
  (r: Recognition) => {
    r.onresult?.({ results: [alternatives.map((transcript) => ({ transcript }))] });
    r.onend?.();
  };

describe('recognitionCtor', () => {
  it('finds the standard or the prefixed constructor', () => {
    const { ctor } = fakeRecognizer(() => {});
    expect(recognitionCtor({ SpeechRecognition: ctor })).toBe(ctor);
    expect(recognitionCtor({ webkitSpeechRecognition: ctor })).toBe(ctor);
    expect(recognitionCtor({})).toBeNull();
  });
});

describe('onDeviceStatus', () => {
  it('reports what the browser says, and unavailable without the API', async () => {
    expect(await onDeviceStatus(fakeRecognizer(() => {}).ctor, 'fr')).toBe('unavailable');
    for (const status of ['available', 'downloadable', 'downloading']) {
      expect(await onDeviceStatus(fakeRecognizer(() => {}, { available: status }).ctor, 'en')).toBe(
        status,
      );
    }
    expect(await onDeviceStatus(fakeRecognizer(() => {}, { available: 'nope' }).ctor, 'en')).toBe(
      'unavailable',
    );
    expect(
      await onDeviceStatus(fakeRecognizer(() => {}, { available: new Error('x') }).ctor, 'en'),
    ).toBe('unavailable');
  });

  it('installs the language pack when the browser can', async () => {
    expect(await installOnDevice(fakeRecognizer(() => {}).ctor, 'fr')).toBe(false);
    expect(await installOnDevice(fakeRecognizer(() => {}, { install: true }).ctor, 'fr')).toBe(
      true,
    );
  });
});

describe('listen', () => {
  it('returns every alternative of one phrase in the chosen language', async () => {
    const { ctor, made } = fakeRecognizer(say(' knight f3 ', 'night f3', ''));
    const heard = await listen(ctor, { lang: 'fr', local: false }).result;
    expect(heard).toEqual({ kind: 'heard', alternatives: ['knight f3', 'night f3'] });
    expect(made[0]).toMatchObject({
      lang: 'fr-FR',
      continuous: false,
      interimResults: false,
      maxAlternatives: 5,
    });
    expect(made[0]!.processLocally).toBeUndefined();
  });

  it('biases on-device recognition with phrases, never online recognition', async () => {
    class Phrase {
      constructor(
        readonly phrase: string,
        readonly boost: number,
      ) {}
    }
    const win = { SpeechRecognitionPhrase: Phrase };
    const local = fakeRecognizer(say('e4'));
    await listen(local.ctor, { lang: 'en', local: true, phrases: ['e4', 'd4'] }, win).result;
    expect(local.made[0]!.processLocally).toBe(true);
    expect(local.made[0]!.phrases).toEqual([new Phrase('e4', 5), new Phrase('d4', 5)]);
    const online = fakeRecognizer(say('e4'));
    await listen(online.ctor, { lang: 'en', local: false, phrases: ['e4'] }, win).result;
    expect(online.made[0]!.phrases).toBeUndefined();
  });

  it('treats no speech as silence and reports real errors', async () => {
    const silent = fakeRecognizer((r) => {
      r.onerror?.({ error: 'no-speech' });
      r.onend?.();
    });
    expect(await listen(silent.ctor, { lang: 'en', local: false }).result).toEqual({
      kind: 'silence',
      ms: expect.any(Number),
    });
    const blocked = fakeRecognizer((r) => {
      r.onerror?.({ error: 'not-allowed' });
      r.onend?.();
    });
    expect(await listen(blocked.ctor, { lang: 'en', local: false }).result).toEqual({
      kind: 'error',
      error: 'not-allowed',
    });
  });

  it('reports a recognizer that refuses to start', async () => {
    const { ctor } = fakeRecognizer(() => {});
    ctor.prototype.start = () => {
      throw new Error('already started');
    };
    expect(await listen(ctor, { lang: 'en', local: false }).result).toEqual({
      kind: 'error',
      error: 'start',
    });
  });
});
