import { Injectable } from "@nestjs/common";
import { CITrainingService } from "./ci-training.service";

@Injectable()
export class CITrainingReadFacade {
  constructor(private readonly training: CITrainingService) {}

  listEligibleForCertificate(
    franchiseId: string,
    levelIds: number[],
    programId?: number,
  ) {
    return this.training.listEligibleForCertificate(
      franchiseId,
      levelIds,
      programId,
    );
  }

  getInstructorOnboardingTrainingState(instructorId: number) {
    return this.training.getInstructorOnboardingTrainingState(instructorId);
  }

  /** Highest completed training level per instructor (admin list/export). */
  getCompletedThroughLevelMap(instructorIds: number[]) {
    return this.training.getCompletedThroughLevelMap(instructorIds);
  }
}
