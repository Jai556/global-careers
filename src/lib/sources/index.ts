import { JobSourceAdapter } from './types';
import { RemotiveAdapter } from './remotive';
import { ArbeitnowAdapter } from './arbeitnow';

export const adapters: JobSourceAdapter[] = [
  RemotiveAdapter,
  ArbeitnowAdapter
];
