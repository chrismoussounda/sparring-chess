import { describe, expect, it } from 'vitest';
import { isAnalysing } from './status.js';

describe('isAnalysing', () => {
  it('is true while the analysis is pending or running', () => {
    expect(isAnalysing({ analysisStatus: 'pending' })).toBe(true);
    expect(isAnalysing({ analysisStatus: 'running' })).toBe(true);
    expect(isAnalysing({ analysisStatus: 'done' })).toBe(false);
    expect(isAnalysing({ analysisStatus: 'failed' })).toBe(false);
  });
});
