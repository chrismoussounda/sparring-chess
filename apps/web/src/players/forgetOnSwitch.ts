import { useCoachStore } from '../coach/store.js';
import { GAME_KEY, LOCAL_GAME_KEY } from '../play/gameKeys.js';
import { removeStorage } from '../storage.js';
import { forgetPlan } from '../training/usePlan.js';
import { getDevice, subscribeDevice } from './device.js';

/** What was kept for one player must not show up for the next one on the same device. */
export function forgetOnSwitch() {
  let username = getDevice()?.username;
  // Signing out and back in as the same player keeps their unfinished game.
  let gameOwner = username;
  subscribeDevice(({ merged }) => {
    const next = getDevice()?.username;
    if (next === username) return;
    username = next;
    useCoachStore.setState({ answers: {}, drafts: {} });
    forgetPlan();
    if (!next) return;
    // A game left unfinished would be resumed, and then sent, as the next player's.
    if (!merged && gameOwner && next !== gameOwner) {
      removeStorage(GAME_KEY);
      removeStorage(LOCAL_GAME_KEY);
    }
    gameOwner = next;
  });
}
