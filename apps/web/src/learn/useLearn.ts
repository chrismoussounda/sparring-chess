import type { LessonUnit } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchLearn } from './api.js';
import { focusUnit } from './path.js';

export function useLearn() {
  const handle = useDevice()?.username;
  const query = useQuery({ queryKey: ['learn', handle], queryFn: fetchLearn, enabled: !!handle });
  const [chosen, setChosen] = useState<LessonUnit | null>(null);
  const view = query.data ?? null;
  return {
    handle,
    view,
    // A failed background reload keeps the cached path, and the lesson running on it.
    failed: query.isError && !view,
    selected: chosen ?? (view ? focusUnit(view) : null),
    select: setChosen,
  };
}
