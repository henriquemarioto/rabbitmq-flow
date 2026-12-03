import crypto from 'node:crypto';
import type { Clock, IdGenerator } from '@/application/ports';
import type { Randomness } from '@/domain/simulation';

export const systemClock: Clock = { now: () => new Date() };

export const mathRandomness: Randomness = {
  next: () => Math.random(),
  uuid: () => crypto.randomUUID(),
};

/** Ids curtos (8 hex), suficientes para a escala do playground. */
export const shortIdGenerator: IdGenerator = { next: () => crypto.randomUUID().slice(0, 8) };
