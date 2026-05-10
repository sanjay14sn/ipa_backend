// ipa-new/src/modules/students/application/services/student-enrollment.service.ts
import { Injectable } from "@nestjs/common";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentMapper } from "../../infrastructure/mappers/student.mapper";
import { StudentNotFoundError } from "../../students.errors";
import { ErrorException } from "@shared/errors/error-exception";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { EnrollStudentDto } from "../dto/enroll-student.dto";
import { StudentLevelProgressionService } from "./student-level-progression.service";
import { uuidv7 } from "uuidv7";

@Injectable()
export class StudentEnrollmentService {
  constructor(
    private readonly repo: StudentRepository,
    private readonly progression: StudentLevelProgressionService,
  ) {}

  listByFranchise(franchiseId: string, query: ListQueryDto = {}) {
    return this.repo.listByFranchise(franchiseId, query);
  }

  listForAdmin(query: ListQueryDto = {}) {
    return this.repo.listForAdmin(query);
  }

  findById(id: number) {
    return this.repo.findById(id);
  }

  async findByIdForFranchise(id: number, franchiseId: string) {
    const s = await this.repo.findById(id);
    if (!s) throw new StudentNotFoundError();
    if (s.franchiseId !== franchiseId) throw new ErrorException("FORBIDDEN");
    return s;
  }

  listEligible(franchiseId: string) {
    return this.repo.findEligibleByFranchise(franchiseId);
  }

  async updateLevel(studentId: number, levelId: number, updatedBy: number) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    StudentMapper.toDomain(row).promoteToLevel(levelId, updatedBy);
    await this.repo.updateLevel(studentId, levelId, updatedBy);
    // Create a fresh progression row for the new level (materialsOrdered = false)
    await this.progression.createForLevel(studentId, levelId, updatedBy);
  }

  async enroll(
    franchiseeId: number,
    franchiseId: string,
    dto: EnrollStudentDto,
  ) {
    const rollNo = uuidv7();
    const student = await this.repo.create({
      franchiseId,
      programId: dto.programId,
      levelId: dto.levelId,
      name: dto.name,
      rollNo,
      sex: dto.sex,
      dateOfBirth: dto.dateOfBirth,
      fatherName: dto.fatherName ?? null,
      fatherOccupation: dto.fatherOccupation ?? null,
      fatherQualification: dto.fatherQualification ?? null,
      motherName: dto.motherName ?? null,
      motherOccupation: dto.motherOccupation ?? null,
      motherQualification: dto.motherQualification ?? null,
      residentialAddress: dto.residentialAddress ?? null,
      fatherContactNo: dto.fatherContactNo ?? null,
      motherContactNo: dto.motherContactNo ?? null,
      email: dto.email ?? null,
      standard: dto.standard ?? null,
      dateOfJoining: dto.dateOfJoining ?? new Date().toISOString().slice(0, 10),
      createdBy: franchiseeId,
    } as any);
    // Create initial progression row for starting level
    await this.progression.createForLevel(student.id, dto.levelId, franchiseeId);
    return student;
  }
}
