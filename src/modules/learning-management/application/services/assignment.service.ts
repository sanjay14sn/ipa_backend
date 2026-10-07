import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Student } from "@students/infrastructure/persistence/student.model";
import { LearningBookRepository } from "../../infrastructure/repositories/learning-book.repository";
import { LearningBatchRepository } from "../../infrastructure/repositories/learning-batch.repository";
import { LearningAssignmentRepository } from "../../infrastructure/repositories/learning-assignment.repository";
import { CreateLearningAssignmentDto } from "../dtos/create-learning-assignment.dto";
import { BookMasterService } from "./book-master.service";

function toDateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return null;
}

function todayDateOnly(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function isDueDatePassed(dueDate: string | Date | null | undefined): boolean {
  const due = toDateOnly(dueDate);
  return due != null && due < todayDateOnly();
}

function effectiveAssignmentStatus(status: string, dueDate: string | Date | null | undefined): string {
  if (status === "ACTIVE" && isDueDatePassed(dueDate)) return "CLOSED";
  return status;
}

@Injectable()
export class AssignmentService {
  constructor(
    private readonly books: LearningBookRepository,
    private readonly batches: LearningBatchRepository,
    private readonly assignments: LearningAssignmentRepository,
    private readonly bookMaster: BookMasterService,
  ) {}

  async listForFranchise(
    franchiseId: string,
    filters?: {
      status?: string;
      bookId?: number;
      studentId?: number;
      batchId?: number;
    },
  ) {
    const dbFilters =
      filters?.status === "CLOSED"
        ? { ...filters, status: "ACTIVE" }
        : filters;
    const rows = await this.assignments.findForFranchise(franchiseId, dbFilters);
    const mapped = await Promise.all(rows.map((row) => this.toAssignmentResponse(row)));
    if (filters?.status === "CLOSED" || filters?.status === "ACTIVE") {
      return mapped.filter((row) => row.status === filters.status);
    }
    return mapped;
  }

  async listProgressForFranchise(franchiseId: string, studentId?: number) {
    const rows = await this.assignments.findForFranchise(franchiseId, {
      studentId,
    });
    const enriched = await Promise.all(
      rows.map((row) => this.toAssignmentResponse(row)),
    );
    return enriched.flatMap((assignment) =>
      assignment.students.map((studentRow) => ({
        assignmentId: assignment.id,
        studentId: studentRow.studentId,
        studentName: studentRow.studentName,
        studentRollNo: studentRow.studentRollNo,
        bookTitle: assignment.bookTitle,
        pages: `${assignment.pageFrom}–${assignment.pageTo}`,
        assignedDate: assignment.assignedDate,
        dueDate: assignment.dueDate,
        status: studentRow.status,
        assignmentStatus: assignment.status,
        priority: assignment.priority,
      })),
    );
  }

  async listProgressForAdmin(filters?: {
    franchiseId?: string;
    status?: string;
  }) {
    const rows = await this.assignments.findAllForAdmin(filters);
    const enriched = await Promise.all(
      rows.map((row) => this.toAssignmentResponse(row)),
    );
    return enriched.flatMap((assignment) =>
      assignment.students.map((studentRow) => ({
        assignmentId: assignment.id,
        franchiseId: assignment.franchiseId,
        studentId: studentRow.studentId,
        studentName: studentRow.studentName,
        studentRollNo: studentRow.studentRollNo,
        bookTitle: assignment.bookTitle,
        pages: `${assignment.pageFrom}–${assignment.pageTo}`,
        assignedDate: assignment.assignedDate,
        dueDate: assignment.dueDate,
        status: studentRow.status,
        assignmentStatus: assignment.status,
        priority: assignment.priority,
      })),
    );
  }

  async getById(franchiseId: string, id: number) {
    const row = await this.assignments.findByIdForFranchise(id, franchiseId);
    if (!row) throw new NotFoundException("Assignment not found");
    return this.toAssignmentResponse(row);
  }

  async create(
    franchiseId: string,
    dto: CreateLearningAssignmentDto,
    actorId: number,
  ) {
    const book = await this.books.findById(dto.bookId);
    if (!book || !book.isActive) {
      throw new BadRequestException("Book not found or inactive");
    }
    if (dto.pageFrom > dto.pageTo) {
      throw new BadRequestException("pageFrom cannot exceed pageTo");
    }
    if (dto.pageTo > book.totalPages) {
      throw new BadRequestException("Page range exceeds book total pages");
    }
    if (new Date(dto.dueDate) < new Date(dto.assignedDate)) {
      throw new BadRequestException("Due date cannot be before assigned date");
    }

    const studentIds = [...new Set(dto.studentIds)];
    if (studentIds.length === 0) {
      throw new BadRequestException("At least one student is required");
    }
    await this.assertStudentsInFranchise(franchiseId, studentIds);

    if (dto.targetType === "BATCH") {
      if (!dto.batchId) {
        throw new BadRequestException("batchId is required for batch assignments");
      }
      const batch = await this.batches.findByIdForFranchise(
        dto.batchId,
        franchiseId,
      );
      if (!batch || !batch.isActive) {
        throw new BadRequestException("Batch not found or inactive");
      }
    }

    const created = await this.assignments.createWithStudents(
      {
        franchiseId,
        bookId: dto.bookId,
        chapterId: dto.chapterId ?? null,
        pageFrom: dto.pageFrom,
        pageTo: dto.pageTo,
        targetType: dto.targetType,
        batchId: dto.batchId ?? null,
        assignedDate: dto.assignedDate,
        dueDate: dto.dueDate,
        instructions: dto.instructions?.trim() ?? null,
        priority: dto.priority ?? "NORMAL",
        status: "ACTIVE",
        createdBy: actorId,
        updatedBy: actorId,
      } as any,
      studentIds,
    );

    return this.toAssignmentResponse(created!);
  }

  async cancel(franchiseId: string, id: number, actorId: number) {
    const row = await this.assignments.findByIdForFranchise(id, franchiseId);
    if (!row) throw new NotFoundException("Assignment not found");
    if (row.status === "CANCELLED") {
      return this.toAssignmentResponse(row);
    }
    await this.assignments.update(
      { id, franchiseId },
      { status: "CANCELLED", updatedBy: actorId } as any,
    );
    return this.getById(franchiseId, id);
  }

  async remove(franchiseId: string, id: number) {
    const row = await this.assignments.findByIdForFranchise(id, franchiseId);
    if (!row) throw new NotFoundException("Assignment not found");
    const completed = (row.studentRows ?? []).some(
      (studentRow) => studentRow.status === "COMPLETED",
    );
    if (completed) {
      throw new BadRequestException(
        "Assignment has completed work and cannot be deleted. Cancel it instead.",
      );
    }
    await this.assignments.destroy({ id, franchiseId });
    return { id, deleted: true };
  }

  async markStudentComplete(
    franchiseId: string,
    assignmentId: number,
    studentId: number,
    actorId: number,
  ) {
    const row = await this.assignments.findByIdForFranchise(
      assignmentId,
      franchiseId,
    );
    if (!row) throw new NotFoundException("Assignment not found");
    if (row.status === "CANCELLED") {
      throw new BadRequestException("Cancelled assignment cannot be updated");
    }
    if (isDueDatePassed(row.dueDate)) {
      throw new BadRequestException("Closed assignment cannot be updated");
    }
    const target = (row.studentRows ?? []).find(
      (studentRow) => studentRow.studentId === studentId,
    );
    if (!target) {
      throw new BadRequestException("Student is not part of this assignment");
    }
    await this.assignments.markStudentComplete(assignmentId, studentId);

    const refreshed = await this.assignments.findByIdForFranchise(
      assignmentId,
      franchiseId,
    );
    const allDone = (refreshed?.studentRows ?? []).every(
      (studentRow) => studentRow.status === "COMPLETED",
    );
    if (allDone) {
      await this.assignments.update(
        { id: assignmentId, franchiseId },
        { status: "COMPLETED", updatedBy: actorId } as any,
      );
    }
    return this.getById(franchiseId, assignmentId);
  }

  private async assertStudentsInFranchise(
    franchiseId: string,
    studentIds: number[],
  ) {
    const rows = await Student.findAll({
      where: { id: studentIds, franchiseId },
      attributes: ["id"],
    });
    if (rows.length !== studentIds.length) {
      throw new BadRequestException(
        "One or more students do not belong to this franchise",
      );
    }
  }

  private async toAssignmentResponse(row: any) {
    const book = await this.bookMaster.getById(row.bookId).catch(() => null);
    const studentIds = (row.studentRows ?? []).map((s: any) => s.studentId);
    const students = studentIds.length
      ? await Student.findAll({
          where: { id: studentIds },
          attributes: ["id", "name", "rollNo"],
        })
      : [];
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const completedCount = (row.studentRows ?? []).filter(
      (s: any) => s.status === "COMPLETED",
    ).length;
    const totalCount = (row.studentRows ?? []).length;
    const status = effectiveAssignmentStatus(row.status, row.dueDate);

    return {
      id: row.id,
      franchiseId: row.franchiseId,
      bookId: row.bookId,
      bookTitle: book?.title ?? null,
      bookSubject: book?.subject ?? null,
      bookTotalPages: book?.totalPages ?? null,
      chapterId: row.chapterId,
      pageFrom: row.pageFrom,
      pageTo: row.pageTo,
      targetType: row.targetType,
      batchId: row.batchId,
      assignedDate: row.assignedDate,
      dueDate: row.dueDate,
      instructions: row.instructions,
      priority: row.priority,
      status,
      completionSummary:
        totalCount > 0 ? `${completedCount}/${totalCount} Completed` : "0/0 Completed",
      students: (row.studentRows ?? []).map((studentRow: any) => {
        const student = studentMap.get(studentRow.studentId);
        return {
          id: studentRow.id,
          studentId: studentRow.studentId,
          studentName: student?.name ?? null,
          studentRollNo: student?.rollNo ?? null,
          status: studentRow.status,
          completedAt: studentRow.completedAt,
        };
      }),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
