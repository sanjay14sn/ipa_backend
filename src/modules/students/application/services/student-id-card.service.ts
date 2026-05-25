import { Injectable } from "@nestjs/common";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentMapper } from "../../infrastructure/mappers/student.mapper";
import { StudentNotFoundError } from "../../students.errors";
import { ErrorException } from "../../../../shared-kernel/errors/error-exception";
import { ListQueryDto } from "../../../../shared-kernel/pagination/pagination.dto";
import { EventPublisher } from "../../../../shared-kernel/events/event-publisher";
import { DomainEvent } from "../../../../shared-kernel/events/domain-events.enum";
import { IdCardIssuedEvent } from "../../../../shared-kernel/events/domain-events.classes";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";

@Injectable()
export class StudentIdCardService {
  constructor(
    private readonly repo: StudentRepository,
    private readonly events: EventPublisher,
    private readonly franchises: FranchiseRepository,
  ) {}

  async requestIdCard(studentId: number, franchiseId: string) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    if (row.franchiseId !== franchiseId) throw new ErrorException("FORBIDDEN");
    const entity = StudentMapper.toDomain(row);
    const updated = entity.requestIdCard();
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(
      studentId,
      patch.idIssued,
      patch.idIssueDate,
      patch.idRequestedAt,
    );
    return this.repo.findById(studentId);
  }

  async issueIdCard(studentId: number, targetOrderId?: number) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    const entity = StudentMapper.toDomain(row);
    const today = new Date().toISOString().slice(0, 10);
    const updated = entity.issueIdCard(today);
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(
      studentId,
      patch.idIssued,
      patch.idIssueDate,
    );

    const after = await this.repo.findById(studentId);
    if (!after) throw new StudentNotFoundError();
    const franchise = await this.franchises.findById(
      (after as any).franchiseId,
    );
    const franchiseeId = franchise
      ? (((franchise as any).franchiseeId as number) ?? 0)
      : 0;

    await this.events.publish(
      DomainEvent.ID_CARD_ISSUED,
      new IdCardIssuedEvent(
        studentId,
        (after as any).name,
        (after as any).rollNo,
        (after as any).dateOfBirth,
        (after as any).franchiseId,
        franchiseeId,
        (after as any).programId,
        targetOrderId,
      ),
    );

    return after;
  }

  async bulkDispatchIdCards(
    studentIds: number[],
    orderId?: number,
  ): Promise<{ succeeded: number[]; failed: number[] }> {
    const succeeded: number[] = [];
    const failed: number[] = [];
    for (const id of studentIds) {
      try {
        await this.issueIdCard(id, orderId);
        succeeded.push(id);
      } catch {
        failed.push(id);
      }
    }
    return { succeeded, failed };
  }

  listByIdStatus(status: "Requested" | "Issued", query: ListQueryDto = {}) {
    return this.repo.listByIdStatus(status, query);
  }

  listByIdStatusesForAdmin(
    statuses: Array<"Requested" | "Issued">,
    query: ListQueryDto = {},
  ) {
    return this.repo.listByIdStatusesForAdmin(statuses, query);
  }

  listIdCardSummaries(query: ListQueryDto = {}) {
    return this.repo.listIdCardSummariesForAdmin(query);
  }
}
