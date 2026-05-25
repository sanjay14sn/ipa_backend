import { CourseInstructorEntity } from "../entities/course-instructor.entity";
import {
  ListQueryDto,
  PaginatedResult,
} from "../../../../shared-kernel/pagination/pagination.dto";
import { CIFranchiseSummaryRow } from "../../infrastructure/repositories/course-instructor.repository";

export interface ICourseInstructorRepository {
  findById(id: number): Promise<CourseInstructorEntity | null>;
  listCISummariesForAdmin(
    query: ListQueryDto,
  ): Promise<PaginatedResult<CIFranchiseSummaryRow>>;
}
