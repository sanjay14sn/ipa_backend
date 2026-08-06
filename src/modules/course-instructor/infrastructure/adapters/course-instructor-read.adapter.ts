import { Injectable } from "@nestjs/common";
import { CiStatus } from "@shared/enums/domain.enums";
import { CourseInstructorRepository } from "../repositories/course-instructor.repository";
import type {
  CourseInstructorCounts,
  CourseInstructorReader,
  CourseInstructorView,
} from "../../index-contracts";

/**
 * COURSE_INSTRUCTOR_READER implementation. Repository-only, so the read module
 * stays a leaf. Returns models directly — they structurally satisfy the view,
 * while callers stay typed against the narrow shape.
 */
@Injectable()
export class CourseInstructorReadAdapter implements CourseInstructorReader {
  constructor(private readonly instructors: CourseInstructorRepository) {}

  findById(id: number): Promise<CourseInstructorView | null> {
    return this.instructors.findById(id);
  }

  findByIds(ids: number[]): Promise<CourseInstructorView[]> {
    return this.instructors.findByIds(ids);
  }

  findByEmail(email: string): Promise<CourseInstructorView | null> {
    return this.instructors.findByEmail(email);
  }

  async getCounts(franchiseId: string): Promise<CourseInstructorCounts> {
    const [ciTotal, ciPending] = await Promise.all([
      this.instructors.countForFranchise(franchiseId),
      this.instructors.countForFranchise(franchiseId, CiStatus.Pending),
    ]);
    return { ciTotal, ciPending };
  }
}
