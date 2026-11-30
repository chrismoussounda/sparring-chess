import type { Job } from 'bullmq';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { processSystemJob } from './system.js';

const log = pino({ level: 'silent' });
const job = (name: string) => ({ id: '1', name }) as Job;

describe('processSystemJob', () => {
  it('answers ping', async () => {
    await expect(processSystemJob(job('ping'), log)).resolves.toMatchObject({ pong: true });
  });

  it('rejects unknown jobs', async () => {
    await expect(processSystemJob(job('nope'), log)).rejects.toThrow('Unknown system job');
  });
});
