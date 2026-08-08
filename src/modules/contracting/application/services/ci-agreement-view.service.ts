import { Inject, Injectable } from "@nestjs/common";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from "@shared/enums/domain.enums";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import { CiTerms } from "../../domain/value-objects/agreement-terms";
import {
  FRANCHISE_READER,
  type FranchiseReader,
} from "@franchise-network/index-contracts";
import { FranchiseeRepository } from "../../../partner-identity/infrastructure/repositories/franchisee.repository";
import { COURSE_INSTRUCTOR_READER, type CourseInstructorReader } from "@course-instructor/index-contracts";
import { ReceivablesReadFacade } from "@receivables/application/services/receivables-read.facade";
import { AgreementsService } from "./agreements.service";

/** Derived CI signing phase — computed from signatories + status, served to the FE. */
export type CIAgreementPhase =
  | "PENDING_CI_SIGNATURE"
  | "PENDING_FRANCHISEE_SIGNATURE"
  | "SIGNED"
  | "EXPIRED";

type CIAgreementReceivableView = {
  id: number;
  receivableOrder: number;
  label: string;
  levelFrom: number;
  levelTo: number;
  trainingLevelIds: {
    id: number;
    name: string;
    code: string;
    displayOrder: number;
  }[];
  fee: number;
  status: "pending" | "paid" | "waived";
};

/** One agreement in the CI's own chain, oldest first — feeds the portal's summary cards. */
export interface CIAgreementHistoryEntry {
  id: number;
  kind: AgreementKind.CI;
  origin: AgreementOrigin;
  status: AgreementStatus;
  dateOfSigning: Date | null;
  activatedAt: Date | null;
  createdAt: Date | null;
  expiresAt: Date | null;
  tenure: number | null;
}

export interface CIAgreementDetailView {
  id: number;
  title: string;
  phase: CIAgreementPhase;
  tenure: number | null;
  expiresAt: Date | null;
  dateOfSigning: Date | null;
  ciSignedAt: Date | null;
  franchiseeSignedAt: Date | null;
  ciShare: number | null;
  franchisee: {
    name: string;
    centreName: string;
    centreAddress: string;
  } | null;
  instructor: {
    name: string;
    address: string | null;
    phone: string | null;
  } | null;
  levelDurations: { l1: number; l2: number };
  receivables: CIAgreementReceivableView[];
  ciSignatureUrl: string | null;
  franchiseeSignatureUrl: string | null;
  status: string;
  ciSigned: boolean;
  franchiseeSigned: boolean;
  metadata: Record<string, unknown> | null;
  /** Instructor's own read only: full agreement chain, oldest first. */
  history?: CIAgreementHistoryEntry[];
}

/** Legacy per-level durations rendered on the CI agreement document (FE contract). */
const LEVEL_DURATIONS = { l1: 4, l2: 3 };

export function computeCiPhase(entity: AgreementEntity): CIAgreementPhase {
  const props = entity.toProps();
  if (props.status === AgreementStatus.Expired) return "EXPIRED";
  const ci = props.signatories.find(
    (s) => s.role === AgreementSignatoryRole.COURSE_INSTRUCTOR,
  );
  const franchisee = props.signatories.find(
    (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
  );
  if (ci && !ci.isSigned) return "PENDING_CI_SIGNATURE";
  if (franchisee && !franchisee.isSigned) return "PENDING_FRANCHISEE_SIGNATURE";
  return "SIGNED";
}

/**
 * Read side for CI agreements on the unified table — assembles the FE's
 * CIAgreementDetailView (phase + party booleans synthesized from signatories).
 * Receivable statuses come from the receivables plan (same wire shape the
 * ci-training rows carried).
 */
@Injectable()
export class CiAgreementViewService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly agreements: AgreementsService,
    @Inject(FRANCHISE_READER)
    private readonly franchiseRepo: FranchiseReader,
    private readonly franchiseeRepo: FranchiseeRepository,
    @Inject(COURSE_INSTRUCTOR_READER)
    private readonly instructorRepo: CourseInstructorReader,
    private readonly receivables: ReceivablesReadFacade,
  ) {}

  private async toDetailView(
    entity: AgreementEntity,
  ): Promise<CIAgreementDetailView> {
    const props = entity.toProps();
    const terms = props.terms as CiTerms;
    const instructorId = props.courseInstructorId as number;

    const [franchise, franchisee, instructor, receivables] = await Promise.all([
      this.franchiseRepo.findById(props.franchiseId),
      this.franchiseeRepo.findById(props.franchiseeId),
      this.instructorRepo.findById(instructorId),
      this.receivables
        .getTrainingPlanForInstructor(instructorId)
        .catch(() => [] as CIAgreementReceivableView[]),
    ]);

    const ciSignatory = props.signatories.find(
      (s) => s.role === AgreementSignatoryRole.COURSE_INSTRUCTOR,
    );
    const franchiseeSignatory = props.signatories.find(
      (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
    );

    return {
      id: props.id,
      title: props.title,
      phase: computeCiPhase(entity),
      tenure: props.tenure,
      expiresAt: props.expiresAt,
      dateOfSigning: entity.dateOfSigning,
      ciSignedAt: ciSignatory?.signedAt ?? null,
      franchiseeSignedAt: franchiseeSignatory?.signedAt ?? null,
      ciShare: terms.ciShare ?? null,
      franchisee: {
        name: (franchisee as { name?: string } | null)?.name ?? "",
        centreName: (franchise as { name?: string } | null)?.name ?? "",
        centreAddress:
          [
            (franchise as { address?: string | null } | null)?.address,
            (franchise as { city?: string } | null)?.city,
            (franchise as { state?: string } | null)?.state,
          ]
            .filter(Boolean)
            .join(", ") || "",
      },
      instructor: instructor
        ? {
            name: (instructor as { name?: string }).name ?? "",
            address: (instructor as { address?: string | null }).address ?? null,
            phone: (instructor as { phone?: string | null }).phone ?? null,
          }
        : null,
      levelDurations: LEVEL_DURATIONS,
      receivables: (receivables ?? []) as CIAgreementReceivableView[],
      ciSignatureUrl:
        ciSignatory?.toProps().signaturePath ??
        (instructor as { ciSignature?: string | null } | null)?.ciSignature ??
        null,
      franchiseeSignatureUrl:
        franchiseeSignatory?.toProps().signaturePath ??
        (franchisee as { franchiseeSignature?: string | null } | null)
          ?.franchiseeSignature ??
        null,
      status: props.status,
      ciSigned: ciSignatory?.isSigned ?? false,
      franchiseeSigned: franchiseeSignatory?.isSigned ?? false,
      metadata: props.metadata,
    };
  }

  async getForInstructor(
    instructorId: number,
  ): Promise<CIAgreementDetailView | null> {
    const chain = await this.agreementRepo.findAllByInstructor(instructorId);
    if (chain.length === 0) return null;
    const latest = chain[chain.length - 1];
    const view = await this.toDetailView(AgreementEntity.reconstitute(latest));
    view.history = chain.map((p) => ({
      id: p.id,
      kind: AgreementKind.CI,
      origin: p.origin,
      status: p.status,
      dateOfSigning: AgreementEntity.reconstitute(p).dateOfSigning,
      activatedAt: p.activatedAt,
      createdAt: p.createdAt ?? null,
      expiresAt: p.expiresAt,
      tenure: p.tenure,
    }));
    return view;
  }

  async getForFranchisee(
    agreementId: number,
    franchiseeId: number,
  ): Promise<CIAgreementDetailView | null> {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity || entity.kind !== AgreementKind.CI) return null;
    return this.toDetailView(entity);
  }

  async getForAdmin(agreementId: number): Promise<CIAgreementDetailView | null> {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity || entity.kind !== AgreementKind.CI) return null;
    return this.toDetailView(entity);
  }

  /** List rows for the franchisee countersign surface (phase included). */
  async listForFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    const page = await this.agreementRepo.findPaginatedCiForFranchisee(
      franchiseeId,
      query,
    );
    return {
      rows: page.rows.map((p) => this.toListRow(p)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async listForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    const visible = await this.agreements.getVisibleFranchiseIdsForAdmin(admin);
    const page = await this.agreementRepo.findPaginatedCiForAdmin(
      query,
      visible ?? undefined,
    );
    return {
      rows: page.rows.map((p) => this.toListRow(p)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  private toListRow(
    p: AgreementProps & {
      franchise?: { id: string; name: string } | null;
      courseInstructor?: {
        id: number;
        name: string;
        instructorCode: string;
      } | null;
    },
  ) {
    const entity = AgreementEntity.reconstitute(p);
    const terms = p.terms as CiTerms;
    const ci = p.signatories.find(
      (s) => s.role === AgreementSignatoryRole.COURSE_INSTRUCTOR,
    );
    const franchisee = p.signatories.find(
      (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
    );
    return {
      id: p.id,
      title: p.title,
      status: p.status,
      phase: computeCiPhase(entity),
      tenure: p.tenure,
      expiresAt: p.expiresAt,
      ciShare: terms.ciShare ?? null,
      courseInstructorId: p.courseInstructorId,
      instructorName: p.courseInstructor?.name ?? null,
      instructorCode: p.courseInstructor?.instructorCode ?? null,
      franchiseId: p.franchiseId,
      franchiseName: p.franchise?.name ?? null,
      franchiseeId: p.franchiseeId,
      ciSigned: ci?.isSigned ?? false,
      franchiseeSigned: franchisee?.isSigned ?? false,
      ciSignedAt: ci?.signedAt ?? null,
      franchiseeSignedAt: franchisee?.signedAt ?? null,
      metadata: p.metadata,
      createdAt: p.createdAt ?? null,
    };
  }
}
