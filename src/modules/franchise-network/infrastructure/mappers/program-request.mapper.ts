import { ProgramRequest } from "../persistence/program-request.model";
import { ProgramRequestProps } from "../../domain/entities/program-request.entity";

export function programRequestToDomain(
  row: ProgramRequest,
): ProgramRequestProps {
  return {
    id: row.id,
    franchiseId: row.franchiseId,
    programId: row.programId,
    franchiseeId: row.franchiseeId,
    status: row.status,
    agreementId: row.agreementId ?? null,
    requestedAt: row.requestedAt,
    approvedAt: row.approvedAt ?? null,
    rejectedAt: row.rejectedAt ?? null,
    rejectionReason: row.rejectionReason ?? null,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
  };
}
