import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startAppearance } from './appearance.js';
import { startI18n } from './i18n/index.js';
import { forgetOnSwitch } from './players/forgetOnSwitch.js';
import { queryClient } from './queryClient.js';
import { router } from './router.js';
import { isDesktopApp } from './whatsNew/desktopUpdate.js';
import '@fontsource-variable/inter';
import './styles.css';

startAppearance();
forgetOnSwitch();

// Games finished offline change the game list, the streak and the dashboard.
void import('./play/outbox.js').then(({ startOutbox }) =>
  startOutbox(() => void queryClient.invalidateQueries()),
);
// Lessons and vision games finished offline change the path, the scores and the review queue.
void import('./learn/outbox.js').then(({ startLearnOutbox }) =>
  startLearnOutbox(() => void queryClient.invalidateQueries()),
);

if (isDesktopApp()) {
  void import('./account/onlineConnection.js').then(({ followSyncs }) => followSyncs(queryClient));
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Render even when a chunk failed to load: the router shows its error page instead of a blank one.
void Promise.allSettled([startI18n(), router.load()]).then(() =>
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  ),
);
