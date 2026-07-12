import { Injectable } from "@nestjs/common";
import { CiStatus } from "@shared/enums/domain.enums";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";

@Injectable()
export class CourseInstructorReadFacade {
  constructor(private readonly repo: CourseInstructorRepository) {}

  findById(id: number) {
    return this.repo.findById(id);
  }

  /** Franchisee-dashboard counters owned by the course-instructor context. */
  async getCounts(
    franchiseId: string,
  ): Promise<{ ciTotal: number; ciPending: number }> {
    const [ciTotal, ciPending] = await Promise.all([
      this.repo.countForFranchise(franchiseId),
      this.repo.countForFranchise(franchiseId, CiStatus.Pending),
    ]);
    return { ciTotal, ciPending };
  }
}
