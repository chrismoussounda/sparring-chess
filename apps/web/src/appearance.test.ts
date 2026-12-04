import { describe, expect, it } from 'vitest';
import { appTheme, resolveScheme } from './appearance.js';

describe('appTheme', () => {
  it('keeps known themes and falls back to the system one', () => {
    expect(appTheme('dark')).toBe('dark');
    expect(appTheme('light')).toBe('light');
    expect(appTheme('sepia')).toBe('system');
  });
});

describe('resolveScheme', () => {
  it('follows the system only when asked to', () => {
    expect(resolveScheme('system', true)).toBe('dark');
    expect(resolveScheme('system', false)).toBe('light');
    expect(resolveScheme('light', true)).toBe('light');
    expect(resolveScheme('dark', false)).toBe('dark');
  });
});
