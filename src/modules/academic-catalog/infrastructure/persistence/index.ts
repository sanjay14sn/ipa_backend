import { Level } from "./level.model";
import { CITrainingLevel } from "./ci-training-level.model";
import { Program } from "./program.model";
import { StreamTransition } from "./stream-transition.model";
import { Stream } from "./stream.model";

export { Level, CITrainingLevel, Program, StreamTransition, Stream };

export const academicCatalogModels = [
  Program,
  Stream,
  StreamTransition,
  Level,
  CITrainingLevel,
];
