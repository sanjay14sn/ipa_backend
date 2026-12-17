import { Injectable } from "@nestjs/common";
import { StudentRepository } from "../../infrastructure/repositories/student.repository";
import { StudentMapper } from "../../infrastructure/mappers/student.mapper";
import { StudentNotFoundError } from "../../students.errors";
import { ErrorException } from "../../../../shared-kernel/errors/error-exception";
import { ListQueryDto } from "../../../../shared-kernel/pagination/pagination.dto";
import { OutboxPublisherService } from "../../../../shared-kernel/events/outbox-publisher.service";
import { DomainEvent } from "../../../../shared-kernel/events/domain-events.enum";
import {
  IdCardIssuedEvent,
  IdCardRequestedEvent,
} from "../../../../shared-kernel/events/domain-events.classes";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";

@Injectable()
export class StudentIdCardService {
  constructor(
    private readonly repo: StudentRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly franchises: FranchiseRepository,
  ) {}

  async requestIdCard(
    studentId: number,
    franchiseId: string,
    franchiseeId: number,
  ) {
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

    const franchise = await this.franchises.findById(franchiseId);
    await this.outbox.publish({
      eventName: DomainEvent.ID_CARD_REQUESTED,
      aggregateName: "student-id-card",
      aggregateId: studentId,
      payload: new IdCardRequestedEvent(
        studentId,
        (row as any).name,
        (row as any).rollNo,
        franchiseId,
        ((franchise as any)?.name as string) ?? "",
        franchiseeId,
        new Date().toISOString(),
      ) as unknown as Record<string, unknown>,
    });

    return this.repo.findById(studentId);
  }

  /**
   * Franchise portal: make the digital ID visible in the student app.
   * If the card was never requested, request + issue in one step so the
   * centre can publish without the admin two-step queue.
   */
  async issueForFranchise(
    studentId: number,
    franchiseId: string,
    franchiseeId: number,
  ) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    if (row.franchiseId !== franchiseId) throw new ErrorException("FORBIDDEN");
    if (row.idIssued === "Issued") {
      return row;
    }
    if (row.idIssued !== "Requested") {
      await this.requestIdCard(studentId, franchiseId, franchiseeId);
    }
    return this.issueIdCard(studentId);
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

    await this.outbox.publish({
      eventName: DomainEvent.ID_CARD_ISSUED,
      aggregateName: "student-id-card",
      aggregateId: studentId,
      payload: new IdCardIssuedEvent(
        studentId,
        (after as any).name,
        (after as any).rollNo,
        (after as any).dateOfBirth,
        (after as any).franchiseId,
        franchiseeId,
        (after as any).programId,
        targetOrderId,
      ) as unknown as Record<string, unknown>,
    });

    return after;
  }

  async bulkDispatchIdCards(
    studentIds: number[],
    orderId?: number,
  ): Promise<{
    succeeded: number[];
    failed: Array<{ studentId: number; error: string }>;
  }> {
    const succeeded: number[] = [];
    const failed: Array<{ studentId: number; error: string }> = [];
    for (const id of studentIds) {
      try {
        await this.issueIdCard(id, orderId);
        succeeded.push(id);
      } catch (e) {
        // Carry the reason (audit F19): "student not found" vs "already
        // issued / never requested" need different admin follow-up.
        failed.push({
          studentId: id,
          error: e instanceof Error ? e.message : String(e),
        });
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
