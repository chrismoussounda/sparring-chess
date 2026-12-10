import { useCoachStore } from '../coach/store.js';
import { forgetPlan } from '../training/usePlan.js';
import { getDevice, subscribeDevice } from './device.js';

/** What was kept for one player must not show up for the next one on the same device. */
export function forgetOnSwitch() {
  let username = getDevice()?.username;
  subscribeDevice(() => {
    const next = getDevice()?.username;
    if (next === username) return;
    username = next;
    useCoachStore.setState({ answers: {}, drafts: {} });
    forgetPlan();
  });
}
