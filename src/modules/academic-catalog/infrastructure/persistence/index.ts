export { Level } from './level.model';
export { CITrainingLevel } from './ci-training-level.model';
export { Program } from './program.model';
export { StreamTransition } from './stream-transition.model';
export { Stream } from './stream.model';

import { Level } from './level.model';
import { CITrainingLevel } from './ci-training-level.model';
import { Program } from './program.model';
import { StreamTransition } from './stream-transition.model';
import { Stream } from './stream.model';

export const academicCatalogModels = [
  Program,
  Stream,
  StreamTransition,
  Level,
  CITrainingLevel,
];
