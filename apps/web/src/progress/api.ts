import type {
  BadgesResponse,
  ProgressResponse,
  ReadinessResponse,
  SkillsResponse,
} from '@sparring/shared';
import { apiFetch } from '../players/api.js';

const path = (username: string, part: string) => `/players/${encodeURIComponent(username)}/${part}`;

export const fetchProgress = async (username: string) =>
  (await apiFetch<ProgressResponse>(path(username, 'progress')))!;

export const fetchSkills = async (username: string) =>
  (await apiFetch<SkillsResponse>(path(username, 'skills')))!;

export const fetchBadges = async (username: string) =>
  (await apiFetch<BadgesResponse>(path(username, 'badges')))!;

export const fetchReadiness = async (username: string) =>
  (await apiFetch<ReadinessResponse>(path(username, 'readiness')))!;
