import { Injectable } from "@nestjs/common";
import {
  AgreementKind,
  AgreementSignatoryRole,
  AgreementStatus,
  PaymentType,
} from "@shared/enums/domain.enums";
import { TransactionService } from "@infra/database/transaction.service";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import { AgreementNotFoundError } from "../../contracting.errors";
import { AgreementsEventEmitter } from "../../events/agreements.emitter";
import { AgreementSignatureAuditService } from "./agreement-signature-audit.service";
import { AgreementMapper } from "../../infrastructure/mappers/agreement.mapper";
import { AgreementLifecycleEvent, AgreementSignedEvent } from "@shared/events/domain-events.classes";
import { SubmitAgreementSignatureInput } from "../dto/agreements-service.inputs";
import { FranchiseeSignatureService } from "../../../partner-identity/application/services/franchisee-signature.service";
import { CISignatureService } from "../../../course-instructor/application/services/ci-signature.service";
import { FranchiseePaymentRepository } from "../../../billing/infrastructure/repositories/franchisee-payment.repository";
import { AgreementEntity } from "../../domain/entities/agreement.entity";

/**
 * THE signing pipeline — one path for every agreement kind and every party.
 * Transactional: lock -> entity.sign(role) -> save -> tamper-evident audit
 * row (both agreement kinds now) -> kind-specific completion (CI fully signed
 * auto-activates; franchise/program links an already-captured fee payment) ->
 * AGREEMENT_SIGNED (+ ACTIVATED when applicable) via the outbox in the same
 * transaction. Returns the full AgreementRecord.
 */
@Injectable()
export class AgreementSigningService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly transactions: TransactionService,
    private readonly franchiseeSignature: FranchiseeSignatureService,
    private readonly ciSignature: CISignatureService,
    private readonly signatureAudit: AgreementSignatureAuditService,
    private readonly franchiseePaymentRepo: FranchiseePaymentRepository,
    private readonly emitter: AgreementsEventEmitter,
  ) {}

  private feePaymentTypes(): PaymentType[] {
    return [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ];
  }

  /**
   * Webhook-ordering catch: a lump-sum fee payment captured BEFORE signing.
   * Installment payments are tied to a receivable item and must never trigger
   * this (they activate through the initial-payable event instead).
   */
  private async hasCapturedFeePaymentFor(
    franchiseId: string,
    agreementId: number,
    pendingSince: Date,
  ): Promise<boolean> {
    const rows =
      await this.franchiseePaymentRepo.findCompletedFeesForAgreementResolution(
        franchiseId,
        this.feePaymentTypes(),
      );
    const isLumpSumFeeRow = (row: (typeof rows)[number]): boolean => {
      if (
        (row as { receivableItemId?: number | null }).receivableItemId != null
      ) {
        return false;
      }
      const d = row.acquirerData as { receivableItemId?: number } | null;
      return d?.receivableItemId == null;
    };
    for (const row of rows) {
      if (!isLumpSumFeeRow(row)) continue;
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return true;
    }
    const sinceMs = pendingSince.getTime();
    for (const row of rows) {
      if (!isLumpSumFeeRow(row)) continue;
      const d = row.acquirerData as {
        agreementId?: number;
        payrollId?: number;
      } | null;
      // A payment explicitly tagged for a DIFFERENT agreement must never
      // activate this one (two APPROVED agreements can legitimately coexist
      // on one franchise across different program scopes).
      if (d?.agreementId != null && d.agreementId !== agreementId) continue;
      if (
        row.type === PaymentType.PROGRAM_FEE &&
        d?.payrollId != null &&
        d?.agreementId == null
      ) {
        continue;
      }
      const t = row.paidAt?.getTime();
      if (t != null && t >= sinceMs) return true;
    }
    return false;
  }

  private async resolveSignaturePath(
    role: AgreementSignatoryRole,
    signerId: number,
    useExisting: boolean,
    uploadedPath?: string,
  ): Promise<string> {
    const uploaded = useExisting ? undefined : uploadedPath;
    if (role === AgreementSignatoryRole.COURSE_INSTRUCTOR) {
      return this.ciSignature.resolveOrCaptureSignature(signerId, uploaded);
    }
    return this.franchiseeSignature.resolveOrCaptureSignature(
      signerId,
      uploaded,
    );
  }

  async submitSignature(input: SubmitAgreementSignatureInput) {
    // Pre-checks outside the transaction (cheap 4xx before file/lock work).
    const preflight = await this.agreementRepo.findEntityById(input.agreementId);
    if (!preflight) throw new AgreementNotFoundError();
    const pre = preflight.toProps();
    if (pre.status !== AgreementStatus.Approved) {
      throw new ErrorException(
        "INVALID_STATE",
        "Agreement cannot be signed in its current status",
      );
    }

    const useExisting = input.useExisting === true;
    const signaturePath = await this.resolveSignaturePath(
      input.role,
      input.signerId,
      useExisting,
      input.uploadedPath,
    );

    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(
        input.agreementId,
        { transaction: t },
      );
      if (!entity) throw new AgreementNotFoundError();

      const { entity: signed, fullySigned } = entity.sign(
        input.role,
        input.signerId,
        {
          signaturePath,
          signatureMethod: useExisting ? null : (input.signatureMethod ?? null),
          consentVersion: input.consentVersion ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      );
      let saved = await this.agreementRepo.save(signed, { transaction: t });
      let props = saved.toProps();

      await this.signatureAudit.record(
        {
          agreementKind:
            props.kind === AgreementKind.CI
              ? "ci_agreement"
              : "franchisee_agreement",
          agreementId: props.id,
          signerKind:
            input.role === AgreementSignatoryRole.COURSE_INSTRUCTOR
              ? "course_instructor"
              : "franchisee",
          signerId: input.signerId,
          signaturePath,
          signatureMethod: useExisting ? null : (input.signatureMethod ?? null),
          consentVersion: input.consentVersion ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          documentSnapshotBefore: JSON.stringify({
            id: props.id,
            kind: props.kind,
            origin: props.origin,
            franchiseId: props.franchiseId,
            programId: props.programId,
            courseInstructorId: props.courseInstructorId,
            tenure: props.tenure,
            terms: props.terms,
          }),
        },
        { transaction: t },
      );

      let activated = false;
      if (fullySigned && props.kind === AgreementKind.CI) {
        // CI activation policy: fully signed is all it takes.
        saved = await this.agreementRepo.save(saved.activate(), {
          transaction: t,
        });
        props = saved.toProps();
        activated = true;
      } else if (fullySigned && props.kind !== AgreementKind.CI) {
        // Webhook-ordering catch: fee payment already captured -> activate now.
        const pendingSince = pre.pendingSince ?? new Date(0);
        if (
          await this.hasCapturedFeePaymentFor(
            props.franchiseId,
            props.id,
            pendingSince,
          )
        ) {
          saved = await this.agreementRepo.save(saved.activate(), {
            transaction: t,
          });
          props = saved.toProps();
          activated = true;
        }
      }

      await this.emitter.emitAgreementSigned(
        new AgreementSignedEvent(
          props.id,
          props.kind,
          props.franchiseId,
          props.franchiseeId,
          props.programId,
          props.courseInstructorId,
          input.role,
          fullySigned,
          props.expiresAt,
          props.tenure,
        ),
        t,
      );
      if (activated) {
        await this.emitter.emitAgreementActivated(
          new AgreementLifecycleEvent(
            props.id,
            props.kind,
            props.origin,
            props.franchiseId,
            props.franchiseeId,
            props.programId,
            props.courseInstructorId,
          ),
          t,
        );
      }
      return props;
    });

    return AgreementMapper.toPlain(AgreementEntity.reconstitute(savedProps));
  }

  /**
   * Replace the party's stored signature FILE without changing agreement
   * state (profile-signature maintenance surface).
   */
  async patchSignatureFile(
    agreementId: number,
    role: AgreementSignatoryRole,
    signerId: number,
    uploadedPath: string,
  ): Promise<void> {
    const entity =
      role === AgreementSignatoryRole.COURSE_INSTRUCTOR
        ? await this.agreementRepo.findEntityByIdForInstructor(
            agreementId,
            signerId,
          )
        : await this.agreementRepo.findEntityByIdForFranchisee(
            agreementId,
            signerId,
          );
    if (!entity) throw new AgreementNotFoundError();
    if (role === AgreementSignatoryRole.COURSE_INSTRUCTOR) {
      await this.ciSignature.replaceSignature(signerId, uploadedPath);
    } else {
      await this.franchiseeSignature.replaceSignature(signerId, uploadedPath);
    }
  }
}
