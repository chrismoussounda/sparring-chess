import type { GameDetail } from '@sparring/shared';

export const isAnalysing = (game: Pick<GameDetail, 'analysisStatus'>) =>
  game.analysisStatus === 'pending' || game.analysisStatus === 'running';
