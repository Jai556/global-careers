import { JobSourceAdapter } from './types';
import { RemotiveAdapter } from './remotive';
import { ArbeitnowAdapter } from './arbeitnow';
import { GreenhouseAdapter } from './greenhouse';
import { LeverAdapter } from './lever';
import { AdzunaAdapter } from './adzuna';

export const adapters: JobSourceAdapter[] = [
  RemotiveAdapter,
  ArbeitnowAdapter,
  GreenhouseAdapter,
  LeverAdapter,
  AdzunaAdapter,
];
