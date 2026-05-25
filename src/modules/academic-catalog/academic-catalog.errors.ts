import { ErrorException } from "@shared/errors/error-exception";

export class ProgramNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Program not found");
  }
}

export class LevelNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Level not found");
  }
}

export class CiTrainingLevelNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "CI training level not found");
  }
}

export class StreamNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Stream not found");
  }
}

export class StreamTransitionNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Stream transition not found");
  }
}

export class StreamHasLevelsError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "Cannot delete stream with existing levels");
  }
}

export class ProgramNameRequiredError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "Program name required");
  }
}
