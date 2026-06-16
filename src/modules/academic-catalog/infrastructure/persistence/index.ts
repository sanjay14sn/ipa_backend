import { Level } from "./level.model";
import { CITrainingLevel } from "./ci-training-level.model";
import { Program } from "./program.model";
import { ProgramAgreementTemplate } from "./program-agreement-template.model";
import { StreamTransition } from "./stream-transition.model";
import { Stream } from "./stream.model";

export {
  Level,
  CITrainingLevel,
  Program,
  ProgramAgreementTemplate,
  StreamTransition,
  Stream,
};

export const academicCatalogModels = [
  Program,
  ProgramAgreementTemplate,
  Stream,
  StreamTransition,
  Level,
  CITrainingLevel,
];
