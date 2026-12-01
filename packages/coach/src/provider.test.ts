import { describe, expect, it } from 'vitest';
import { createCoachModel } from './provider.js';

describe('createCoachModel', () => {
  it('needs a key for Anthropic', () => {
    expect(createCoachModel({ provider: 'anthropic' })).toBeNull();
    expect(createCoachModel({ provider: 'anthropic', apiKey: 'k' })).not.toBeNull();
  });

  it('takes a key or a local base URL for OpenAI-compatible servers', () => {
    expect(createCoachModel({ provider: 'openai-compatible' })).toBeNull();
    expect(createCoachModel({ provider: 'openai-compatible', apiKey: 'k' })).not.toBeNull();
    expect(
      createCoachModel({ provider: 'openai-compatible', baseURL: 'http://localhost:11434/v1' }),
    ).not.toBeNull();
  });
});
