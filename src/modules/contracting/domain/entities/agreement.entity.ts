import { addMonths } from "date-fns";
import { AgreementStatus, AgreementType } from "@shared/enums/domain.enums";
import {
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
  AgreementPaymentAlreadyLinkedError,
  FranchiseKitDispatchNotAllowedError,
} from "../../contracting.errors";

export interface AgreementProps {
  id: number;
  type: AgreementType;
  status: AgreementStatus;
  /**
   * True once the franchisee has applied a signature. Independent of
   * `status` — see the model column documentation. Defaults to false on a
   * freshly created agreement.
   */
  signed: boolean;
  franchiseId: string;
  franchiseeId: number;
  courseInstructorId: number | null;
  programId: number | null;
  title: string;
  notes: string | null;
  metadata: Record<string, unknown> | null;
  /** Locked at creation: the program template VERSION row this agreement's document renders from. */
  contentTemplateId?: number | null;
  tenure: number | null;
  expiresAt: Date | null;
  franchiseFee: number | null;
  monthlyFee: number | null;
  materialCost: number | null;
  kitCost: number | null;
  royalty: number | null;
  ciShare: number | null;
  franchiseShare: number | null;
  gstFranchiseFee: boolean | null;
  gstRoyalty: boolean | null;
  gstMaterialCost: boolean | null;
  installment: boolean | null;
  /** Order id of the one-time free franchise kit dispatch; null = not yet dispatched. */
  franchiseKitOrderId: number | null;
  /** Readable "franchise kit dispatched" tag (mirrors students'/CIs' `materialsOrdered`); false until the admin's first dispatch. */
  materialsDispatched: boolean;
  /** When the kit was dispatched through the system; null otherwise. */
  materialsDispatchedAt: Date | null;
  franchiseeSignedAt: Date | null;
  dateOfSigning: Date | null;
  /**
   * Repo-relative path (under `uploads/`) of the PDF rendered at signing
   * time — the canonical signed artifact. Written asynchronously by the
   * AGREEMENT_SIGNED listener via a dedicated repository method, never
   * through entity saves.
   */
  signedPdfPath?: string | null;
  createdAt?: Date | null;
  paymentId: number | null;
  createdBy: number | null;
  updatedBy: number | null;
  /** Row `updatedAt` when loaded from DB — used for fee resolution after approval. */
  pendingSince?: Date | null;
}

export type AgreementTermsUpdateInput = {
  programId: number;
  franchiseFee: number;
  monthlyFee: number;
  materialCost: number;
  kitCost: number;
  royalty: number;
  ciShare: number;
  franchiseShare: number;
  gstFranchiseFee: boolean;
  gstRoyalty: boolean;
  gstMaterialCost: boolean;
  installment: boolean;
  tenure: number;
  expiresAt: Date | null;
};

/**
 * Domain entity for a franchise / program / renewal / CI agreement.
 *
 * State machine (post-refactor):
 *
 *     Draft ──(approve)──> Approved ──(sign)──> Approved/signed=true
 *                                                    │
 *                                                    └─(linkPayment)──> Valid
 *                                                                       ⇅ (suspend/reactivate)
 *                                                                     Suspended
 *
 *   Draft | Approved | Valid | Suspended  ──(voidAgreement)──>  Void
 *
 * Notes:
 * - The standard program-request flow creates the agreement directly as
 *   `Approved` (skipping `Draft`); see `createApproved`.
 * - `Draft` remains valid for admin work-in-progress or manual creation paths.
 * - `signed` is an independent boolean — a Draft cannot be signed; an
 *   Approved agreement can be signed before payment lands.
 */
export class AgreementEntity {
  private constructor(private readonly props: AgreementProps) {
    if (props.type === AgreementType.NEW_PROGRAM && props.programId == null) {
      throw new AgreementInvalidTransitionError(
        "NEW_PROGRAM agreement missing programId",
        props.status,
      );
    }
  }

  static reconstitute(props: AgreementProps): AgreementEntity {
    return new AgreementEntity(props);
  }

  /**
   * Draft agreement (admin work-in-progress, not yet approved).
   * Most production paths use `createApproved` directly; this is reserved
   * for legacy flows and manual admin drafting.
   */
  static create(input: {
    type: AgreementType;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    title: string;
    notes?: string | null;
    metadata?: Record<string, unknown> | null;
    contentTemplateId?: number | null;
    tenure?: number | null;
    expiresAt?: Date | null;
    franchiseFee?: number | null;
    monthlyFee?: number | null;
    materialCost?: number | null;
    kitCost?: number | null;
    royalty?: number | null;
    ciShare?: number | null;
    franchiseShare?: number | null;
    gstFranchiseFee?: boolean | null;
    gstRoyalty?: boolean | null;
    gstMaterialCost?: boolean | null;
    installment?: boolean | null;
    createdBy: number | null;
  }): AgreementEntity {
    return new AgreementEntity({
      id: 0,
      type: input.type,
      status: AgreementStatus.Draft,
      signed: false,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: null,
      programId: input.programId,
      title: input.title,
      notes: input.notes ?? null,
      metadata: input.metadata ?? null,
      contentTemplateId: input.contentTemplateId ?? null,
      tenure: input.tenure ?? null,
      expiresAt: input.expiresAt ?? null,
      franchiseFee: input.franchiseFee ?? null,
      monthlyFee: input.monthlyFee ?? null,
      materialCost: input.materialCost ?? null,
      kitCost: input.kitCost ?? null,
      royalty: input.royalty ?? null,
      ciShare: input.ciShare ?? null,
      franchiseShare: input.franchiseShare ?? null,
      gstFranchiseFee: input.gstFranchiseFee ?? null,
      gstRoyalty: input.gstRoyalty ?? null,
      gstMaterialCost: input.gstMaterialCost ?? null,
      installment: input.installment ?? null,
      franchiseKitOrderId: null,
      materialsDispatched: false,
      materialsDispatchedAt: null,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      paymentId: null,
      createdBy: input.createdBy,
      updatedBy: null,
      pendingSince: null,
    });
  }

  /**
   * Direct creation as `Approved` — the standard program-request approval
   * flow. Admin fills all mandatory terms in one transaction and the
   * agreement is born ready for franchisee signing.
   */
  static createApproved(input: {
    type: AgreementType;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    title: string;
    notes?: string | null;
    metadata?: Record<string, unknown> | null;
    contentTemplateId?: number | null;
    tenure: number;
    expiresAt: Date | null;
    franchiseFee: number;
    monthlyFee: number;
    materialCost: number;
    kitCost: number;
    royalty: number;
    ciShare: number;
    franchiseShare: number;
    gstFranchiseFee: boolean;
    gstRoyalty: boolean;
    gstMaterialCost: boolean;
    installment: boolean;
    /** Mark the franchise kit as already dispatched (admin onboarding of an existing franchise). Defaults false. */
    materialsDispatched?: boolean;
    createdBy: number | null;
  }): AgreementEntity {
    return new AgreementEntity({
      id: 0,
      type: input.type,
      status: AgreementStatus.Approved,
      signed: false,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: null,
      programId: input.programId,
      title: input.title,
      notes: input.notes ?? null,
      metadata: input.metadata ?? null,
      contentTemplateId: input.contentTemplateId ?? null,
      tenure: input.tenure,
      expiresAt: input.expiresAt,
      franchiseFee: input.franchiseFee,
      monthlyFee: input.monthlyFee,
      materialCost: input.materialCost,
      kitCost: input.kitCost,
      royalty: input.royalty,
      ciShare: input.ciShare,
      franchiseShare: input.franchiseShare,
      gstFranchiseFee: input.gstFranchiseFee,
      gstRoyalty: input.gstRoyalty,
      gstMaterialCost: input.gstMaterialCost,
      installment: input.installment,
      franchiseKitOrderId: null,
      materialsDispatched: input.materialsDispatched ?? false,
      materialsDispatchedAt: null,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      paymentId: null,
      createdBy: input.createdBy,
      updatedBy: null,
      pendingSince: null,
    });
  }

  /**
   * Admin updates payroll / terms on a Draft agreement (legacy path —
   * production flow uses `createApproved` directly).
   */
  updateTerms(
    terms: AgreementTermsUpdateInput,
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError(
        "updateTerms",
        this.props.status,
      );
    }
    return new AgreementEntity({
      ...this.props,
      programId: terms.programId,
      franchiseFee: terms.franchiseFee,
      monthlyFee: terms.monthlyFee,
      materialCost: terms.materialCost,
      kitCost: terms.kitCost,
      royalty: terms.royalty,
      ciShare: terms.ciShare,
      franchiseShare: terms.franchiseShare,
      gstFranchiseFee: terms.gstFranchiseFee,
      gstRoyalty: terms.gstRoyalty,
      gstMaterialCost: terms.gstMaterialCost,
      installment: terms.installment,
      tenure: terms.tenure,
      expiresAt: terms.expiresAt,
      updatedBy,
    });
  }

  /**
   * Admin promotes a Draft agreement to Approved by filling all terms.
   * Used by legacy paths that already created a Draft row.
   */
  approve(
    terms: AgreementTermsUpdateInput,
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError("approve", this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Approved,
      programId: terms.programId,
      franchiseFee: terms.franchiseFee,
      monthlyFee: terms.monthlyFee,
      materialCost: terms.materialCost,
      kitCost: terms.kitCost,
      royalty: terms.royalty,
      ciShare: terms.ciShare,
      franchiseShare: terms.franchiseShare,
      gstFranchiseFee: terms.gstFranchiseFee,
      gstRoyalty: terms.gstRoyalty,
      gstMaterialCost: terms.gstMaterialCost,
      installment: terms.installment,
      tenure: terms.tenure,
      expiresAt: terms.expiresAt,
      updatedBy,
    });
  }

  /**
   * Franchisee signs using the signature already on file at
   * `franchisee.franchiseeSignature`. Caller must verify the signature
   * exists before invoking. `signedAt` lets admin back-fill flows record
   * the historical signing date; defaults to now for live signing.
   */
  useExistingSignature(
    franchiseeId: number,
    updatedBy: number,
    signedAt?: Date,
  ): AgreementEntity {
    return this.markSignedInternal(franchiseeId, updatedBy, signedAt);
  }

  /**
   * Franchisee uploads a new signature and signs in the same step. Caller is
   * responsible for persisting the uploaded signature to
   * `franchisee.franchiseeSignature` before/around this call.
   */
  uploadAndSign(
    franchiseeId: number,
    updatedBy: number,
    signedAt?: Date,
  ): AgreementEntity {
    return this.markSignedInternal(franchiseeId, updatedBy, signedAt);
  }

  private markSignedInternal(
    franchiseeId: number,
    updatedBy: number,
    signedAtOverride?: Date,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError("sign", this.props.status);
    }
    if (this.props.signed) {
      throw new AgreementInvalidTransitionError(
        "sign (already signed)",
        this.props.status,
      );
    }
    if (this.props.franchiseeId !== franchiseeId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = signedAtOverride ?? new Date();
    const expiresAt = this.props.tenure != null ? addMonths(signedAt, this.props.tenure) : null;
    return new AgreementEntity({
      ...this.props,
      signed: true,
      franchiseeSignedAt: signedAt,
      dateOfSigning: signedAt,
      expiresAt,
      updatedBy,
    });
  }

  /**
   * Pay-after-sign path. Links the verified fee payment and transitions
   * `Approved → Valid`. Requires `signed=true`.
   */
  linkPayment(paymentId: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError(
        "linkPayment",
        this.props.status,
      );
    }
    if (!this.props.signed) {
      throw new AgreementInvalidTransitionError(
        "linkPayment before signing",
        this.props.status,
      );
    }
    if (this.props.paymentId != null) {
      throw new AgreementPaymentAlreadyLinkedError();
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Valid,
      paymentId,
    });
  }

  /**
   * Installment activation path. Lump-sum agreements are activated via
   * `linkPayment(paymentId)` — a single Razorpay charge maps 1:1 to the
   * agreement. Installment agreements don't have a single agreement-level
   * paymentId (each receivable item carries its own paymentId), so once the
   * initial payable is collected the agreement transitions
   * `Approved → Valid` without setting `paymentId`. Requires `signed=true`.
   */
  activateOnInstallmentInitialPayment(): AgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError(
        "activateOnInstallmentInitialPayment",
        this.props.status,
      );
    }
    if (!this.props.signed) {
      throw new AgreementInvalidTransitionError(
        "activateOnInstallmentInitialPayment before signing",
        this.props.status,
      );
    }
    if (this.props.installment !== true) {
      throw new AgreementInvalidTransitionError(
        "activateOnInstallmentInitialPayment on non-installment",
        this.props.status,
      );
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Valid,
    });
  }

  /**
   * Guards the one-time free franchise kit dispatch: only a Valid
   * NEW_FRANCHISE agreement that has not already had its kit dispatched
   * qualifies. "Already dispatched" means either an actual dispatch order was
   * claimed (`franchiseKitOrderId`) OR the kit is flagged `materialsDispatched`
   * — the latter covers admin-onboarded existing franchises that were marked
   * dispatched at setup without generating a kit order. The actual claim is a
   * conditional repository update (`WHERE franchiseKitOrderId IS NULL`) to stay
   * race-safe.
   */
  assertCanDispatchFranchiseKit(): void {
    if (this.props.type !== AgreementType.NEW_FRANCHISE) {
      throw new FranchiseKitDispatchNotAllowedError(
        "Franchise kit can only be dispatched for a NEW_FRANCHISE agreement",
      );
    }
    if (this.props.status !== AgreementStatus.Valid) {
      throw new AgreementInvalidTransitionError(
        "dispatchFranchiseKit",
        this.props.status,
      );
    }
    if (this.props.franchiseKitOrderId != null) {
      throw new FranchiseKitDispatchNotAllowedError(
        `Franchise kit already dispatched (order #${this.props.franchiseKitOrderId})`,
      );
    }
    if (this.props.materialsDispatched) {
      throw new FranchiseKitDispatchNotAllowedError(
        "Franchise kit is already marked as dispatched for this franchise",
      );
    }
  }

  /** Admin temporarily suspends a Valid agreement. */
  suspend(updatedBy: number, reason?: string | null): AgreementEntity {
    if (this.props.status !== AgreementStatus.Valid) {
      throw new AgreementInvalidTransitionError("suspend", this.props.status);
    }
    const metadata = reason
      ? { ...(this.props.metadata ?? {}), suspendReason: reason }
      : this.props.metadata;
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Suspended,
      metadata,
      updatedBy,
    });
  }

  /** Admin reactivates a Suspended agreement back to Valid. */
  reactivate(updatedBy: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Suspended) {
      throw new AgreementInvalidTransitionError(
        "reactivate",
        this.props.status,
      );
    }
    const metadata = { ...(this.props.metadata ?? {}) };
    delete (metadata as Record<string, unknown>).suspendReason;
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Valid,
      metadata: Object.keys(metadata).length === 0 ? null : metadata,
      updatedBy,
    });
  }

  /**
   * System-driven expiry when expiresAt has passed. Allowed from Valid or Suspended.
   * Called by the daily scheduler — not an admin action.
   */
  expire(): AgreementEntity {
    if (
      this.props.status !== AgreementStatus.Valid &&
      this.props.status !== AgreementStatus.Suspended
    ) {
      throw new AgreementInvalidTransitionError('expire', this.props.status);
    }
    return new AgreementEntity({ ...this.props, status: AgreementStatus.Expired });
  }

  /**
   * Admin voids an agreement (permanent). Allowed from any non-terminal
   * status. Captures the void reason in metadata for audit.
   */
  voidAgreement(updatedBy?: number, reason?: string | null): AgreementEntity {
    if (this.props.status === AgreementStatus.Void) {
      throw new AgreementInvalidTransitionError(
        "void (already void)",
        this.props.status,
      );
    }
    const metadata = reason
      ? { ...(this.props.metadata ?? {}), voidReason: reason }
      : this.props.metadata;
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Void,
      metadata,
      updatedBy: updatedBy ?? this.props.updatedBy,
    });
  }

  /**
   * Guard used by billing before initiating a fee payment — payment is only
   * allowed once the franchisee has signed and the agreement is still in
   * `Approved` (waiting for payment to transition to Valid).
   */
  assertSignedForPayment(): void {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError(
        "initiate payment for",
        this.props.status,
      );
    }
    if (!this.props.signed) {
      throw new AgreementInvalidTransitionError(
        "initiate payment before signing",
        this.props.status,
      );
    }
  }

  /**
   * Guard used by billing before initiating a receivable-item (down payment
   * or monthly installment) payment. The first installment is collected
   * while the agreement is still `Approved`; once paid, the agreement
   * transitions to `Valid` via {@link activateOnInstallmentInitialPayment}
   * and subsequent installments must be collectable in that state — so both
   * `Approved` and `Valid` are accepted here. Non-installment agreements
   * must go through {@link assertSignedForPayment} instead.
   */
  assertSignedForReceivableItemPayment(): void {
    if (this.props.installment !== true) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment on non-installment",
        this.props.status,
      );
    }
    if (
      this.props.status !== AgreementStatus.Approved &&
      this.props.status !== AgreementStatus.Valid
    ) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment for",
        this.props.status,
      );
    }
    if (!this.props.signed) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment before signing",
        this.props.status,
      );
    }
  }

  toProps(): AgreementProps {
    return { ...this.props };
  }
}
