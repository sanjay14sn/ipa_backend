export { Level } from './level.model';
export { CITrainingLevel } from './ci-training-level.model';
export { CITrainingPackage } from './ci-training-package.model';
export { CITrainingPackageLevel } from './ci-training-package-level.model';
export { Program } from './program.model';
export { StreamTransition } from './stream-transition.model';
export { Stream } from './stream.model';

import { Level } from './level.model';
import { CITrainingLevel } from './ci-training-level.model';
import { CITrainingPackage } from './ci-training-package.model';
import { CITrainingPackageLevel } from './ci-training-package-level.model';
import { Program } from './program.model';
import { StreamTransition } from './stream-transition.model';
import { Stream } from './stream.model';

export const academicCatalogModels = [
  Program,
  Stream,
  StreamTransition,
  Level,
  CITrainingLevel,
  CITrainingPackage,
  CITrainingPackageLevel,
];
