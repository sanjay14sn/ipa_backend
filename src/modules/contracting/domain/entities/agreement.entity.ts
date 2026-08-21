import { addMonths } from "date-fns";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
  UnpaidItemsPolicy,
} from "@shared/enums/domain.enums";
import {
  AgreementAlreadySignedError,
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
  AgreementNotRenewableError,
  AgreementSignatoryOrderError,
  FranchiseKitDispatchNotAllowedError,
  InvalidAgreementTermsError,
} from "../../contracting.errors";
import {
  AgreementTerms,
  CiTerms,
  FranchiseTerms,
  isCiTerms,
  isFranchiseTerms,
} from "../value-objects/agreement-terms";
import {
  AgreementSignatoryEntity,
  SignatureCaptureMeta,
} from "./agreement-signatory.entity";

export interface AgreementProps {
  id: number;
  /** FRANCHISE | PROGRAM | CI — one table, one state machine. */
  kind: AgreementKind;
  /** NEW | RENEWAL. Renewals chain to their predecessor via supersedesId. */
  origin: AgreementOrigin;
  status: AgreementStatus;
  franchiseId: string;
  franchiseeId: number;
  /** Required for PROGRAM/CI kinds (DB CHECK); FRANCHISE rows may carry one. */
  programId: number | null;
  /** Present exactly when kind=CI (DB CHECK). */
  courseInstructorId: number | null;
  /** Predecessor agreement this row replaces (renewal / dedupe chain). */
  supersedesId: number | null;
  title: string;
  notes: string | null;
  metadata: Record<string, unknown> | null;
  /** Locked at creation: the template VERSION row this agreement's document renders from. */
  contentTemplateId?: number | null;
  /** Commercial terms snapshot (jsonb), typed per kind. */
  terms: AgreementTerms;
  tenure: number | null;
  /** Set when the agreement entered force. */
  activatedAt: Date | null;
  /** Derived at the fully-signed moment: signedAt + tenure months. */
  expiresAt: Date | null;
  /** All parties, facsimiles included. Child entities of this aggregate. */
  signatories: AgreementSignatoryEntity[];
  /** Order id of the one-time free franchise kit dispatch; null = not yet dispatched. */
  franchiseKitOrderId: number | null;
  materialsDispatched: boolean;
  materialsDispatchedAt: Date | null;
  /**
   * Repo-relative path (under `uploads/`) of the PDF rendered at signing
   * time. Written asynchronously by the AGREEMENT_SIGNED listener via a
   * dedicated repository method, never through entity saves.
   */
  signedPdfPath?: string | null;
  referenceCode?: string | null;
  createdAt?: Date | null;
  createdBy: number | null;
  updatedBy: number | null;
  /** Row `updatedAt` when loaded from DB — used for fee resolution after approval. */
  pendingSince?: Date | null;
}

export type SignResult = {
  entity: AgreementEntity;
  /** True when this signature completed the required set. */
  fullySigned: boolean;
};

/**
 * The Agreement aggregate root — franchise, program AND CI agreements.
 *
 * State machine (one for every kind):
 *
 *     DRAFT ──(approve)──> APPROVED ──(sign×N)──> APPROVED/fullySigned
 *                                                       │
 *                     FRANCHISE/PROGRAM: payment lands  │  CI: nothing more
 *                                                       ▼
 *                                                    ACTIVE ⇅ SUSPENDED
 *                                                       │
 *                                    (expire)──> EXPIRED │ (supersede)──> SUPERSEDED
 *
 *     any non-terminal ──(voidAgreement)──> VOID   (EXPIRED is voidable too —
 *     it resolves a frozen receivable plan; SUPERSEDED/VOID are terminal)
 *
 * Signing is signatory-row based: `sign(role)` enforces ascending sign_order
 * (CI first, then franchisee), and the required set completing derives
 * `expiresAt`. The one-live-agreement invariant is DB-enforced (partial
 * unique indexes); the repository translates 23505 into
 * AgreementScopeConflictError.
 */
/**
 * Copy of `terms` with `trainingPlan` removed. Used when renewing a CI
 * agreement so the successor does not regenerate a fee plan for levels the
 * instructor already paid.
 */
function stripTrainingPlan(terms: unknown): any {
  if (!terms || typeof terms !== "object") return terms;
  const { trainingPlan: _dropped, ...rest } = terms as Record<string, unknown>;
  return rest;
}

export class AgreementEntity {
  private constructor(private readonly props: AgreementProps) {
    if (
      (props.kind === AgreementKind.PROGRAM || props.kind === AgreementKind.CI) &&
      props.programId == null
    ) {
      throw new InvalidAgreementTermsError(
        `${props.kind} agreement requires a programId`,
      );
    }
    if ((props.kind === AgreementKind.CI) !== (props.courseInstructorId != null)) {
      throw new InvalidAgreementTermsError(
        "courseInstructorId is required exactly when kind is CI",
      );
    }
  }

  static reconstitute(props: AgreementProps): AgreementEntity {
    return new AgreementEntity(props);
  }

  /**
   * Draft FRANCHISE agreement (public application / admin work-in-progress).
   * Signatory rows exist from birth: FRANCHISOR facsimile pre-signed +
   * FRANCHISEE unsigned. Terms start as a zero-valued placeholder and are
   * filled by `updateTerms` before approval.
   */
  static createDraft(input: {
    franchiseId: string;
    franchiseeId: number;
    programId: number | null;
    title: string;
    notes?: string | null;
    metadata?: Record<string, unknown> | null;
    contentTemplateId?: number | null;
    createdBy?: number | null;
  }): AgreementEntity {
    const now = new Date();
    return new AgreementEntity({
      id: 0,
      kind: AgreementKind.FRANCHISE,
      origin: AgreementOrigin.NEW,
      status: AgreementStatus.Draft,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      courseInstructorId: null,
      supersedesId: null,
      title: input.title,
      notes: input.notes ?? null,
      metadata: input.metadata ?? null,
      contentTemplateId: input.contentTemplateId ?? null,
      terms: {
        version: 1,
        franchiseFee: 0,
        monthlyFee: 0,
        materialCost: 0,
        kitCost: 0,
        royalty: 0,
        ciShare: 0,
        franchiseShare: 0,
        installment: false,
        gst: { franchiseFee: false, royalty: false, materialCost: false },
      },
      tenure: null,
      activatedAt: null,
      expiresAt: null,
      signatories: [
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.FRANCHISOR,
          signerId: null,
          signOrder: 0,
          signedAt: now,
        }),
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.FRANCHISEE,
          signerId: input.franchiseeId,
          signOrder: 1,
        }),
      ],
      franchiseKitOrderId: null,
      materialsDispatched: false,
      materialsDispatchedAt: null,
      createdBy: input.createdBy ?? null,
      updatedBy: null,
    });
  }

  /**
   * Approved agreement (terms locked, issued for signature). The standard
   * program-request approval and CI issuance paths create rows directly here.
   */
  static createApproved(input: {
    kind: AgreementKind;
    origin?: AgreementOrigin;
    franchiseId: string;
    franchiseeId: number;
    programId: number | null;
    courseInstructorId?: number | null;
    supersedesId?: number | null;
    title: string;
    notes?: string | null;
    metadata?: Record<string, unknown> | null;
    contentTemplateId?: number | null;
    terms: AgreementTerms;
    tenure: number;
    createdBy?: number | null;
  }): AgreementEntity {
    AgreementEntity.assertTermsMatchKind(input.kind, input.terms);
    const now = new Date();
    const signatories =
      input.kind === AgreementKind.CI
        ? [
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
              signerId: input.courseInstructorId ?? null,
              signOrder: 1,
            }),
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISEE,
              signerId: input.franchiseeId,
              signOrder: 2,
            }),
          ]
        : [
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISOR,
              signerId: null,
              signOrder: 0,
              signedAt: now,
            }),
            AgreementSignatoryEntity.create({
              role: AgreementSignatoryRole.FRANCHISEE,
              signerId: input.franchiseeId,
              signOrder: 1,
            }),
          ];

    return new AgreementEntity({
      id: 0,
      kind: input.kind,
      origin: input.origin ?? AgreementOrigin.NEW,
      status: AgreementStatus.Approved,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      courseInstructorId: input.courseInstructorId ?? null,
      supersedesId: input.supersedesId ?? null,
      title: input.title,
      notes: input.notes ?? null,
      metadata: input.metadata ?? null,
      contentTemplateId: input.contentTemplateId ?? null,
      terms: input.terms,
      tenure: input.tenure,
      activatedAt: null,
      expiresAt: null,
      signatories,
      franchiseKitOrderId: null,
      materialsDispatched: false,
      materialsDispatchedAt: null,
      createdBy: input.createdBy ?? null,
      updatedBy: null,
    });
  }

  /**
   * Renewal factory — always a NEW row chained via supersedesId.
   *
   * FRANCHISE/PROGRAM: predecessor must be EXPIRED (early renewal of a live
   * agreement = void it first); returns APPROVED awaiting fresh signature +
   * payment. The unpaid-items policy rides metadata and the ISSUED event
   * (receivables resolves the predecessor's frozen plan from it).
   *
   * CI (product decision — no re-sign): predecessor may be EXPIRED, ACTIVE or
   * SUSPENDED; signed signatory rows are carried forward marked
   * inheritedFromAgreementId and the row returns ACTIVE immediately. The
   * caller must supersede a live predecessor in the same transaction BEFORE
   * persisting this row (partial unique index ordering).
   */
  static renewFrom(
    predecessor: AgreementEntity,
    input: {
      terms?: AgreementTerms;
      tenure: number;
      effectiveDate?: Date;
      unpaidItemsPolicy: UnpaidItemsPolicy;
      cancelReason?: string | null;
      title?: string;
      contentTemplateId?: number | null;
      createdBy?: number | null;
    },
  ): AgreementEntity {
    const p = predecessor.props;
    const renewalMeta = {
      renewal: {
        ofAgreementId: p.id,
        unpaidItemsPolicy: input.unpaidItemsPolicy,
        ...(input.cancelReason ? { cancelReason: input.cancelReason } : {}),
      },
    };

    if (p.kind === AgreementKind.CI) {
      if (
        ![
          AgreementStatus.Expired,
          AgreementStatus.Active,
          AgreementStatus.Suspended,
        ].includes(p.status)
      ) {
        throw new AgreementNotRenewableError(
          `Cannot renew a CI agreement in status ${p.status}`,
        );
      }
      const effective = input.effectiveDate ?? new Date();
      return new AgreementEntity({
        ...p,
        id: 0,
        origin: AgreementOrigin.RENEWAL,
        status: AgreementStatus.Active,
        supersedesId: p.id,
        metadata: { ...(p.metadata ?? {}), ...renewalMeta },
        // A CI renewal must NOT inherit trainingPlan. Issuing an agreement
        // builds a sequential training-fee plan from terms.trainingPlan, and
        // that guard only checks for an existing plan on the SAME agreementId —
        // so a renewal regenerated the full plan and re-billed every level the
        // instructor had already paid for. Unsettled levels carry forward via
        // the plan's own `carry` policy, which is the intended mechanism.
        terms: input.terms ?? stripTrainingPlan(p.terms),
        tenure: input.tenure,
        activatedAt: effective,
        expiresAt: addMonths(effective, input.tenure),
        signatories: p.signatories.map((s) =>
          AgreementSignatoryEntity.inheritFrom(s, p.id),
        ),
        franchiseKitOrderId: null,
        materialsDispatched: false,
        materialsDispatchedAt: null,
        signedPdfPath: null,
        referenceCode: null,
        createdAt: null,
        createdBy: input.createdBy ?? null,
        updatedBy: null,
        pendingSince: null,
      });
    }

    const scheduled =
      p.status === AgreementStatus.Active || p.status === AgreementStatus.Suspended;
    if (p.status !== AgreementStatus.Expired && !scheduled) {
      throw new AgreementNotRenewableError(
        `Cannot renew a ${p.kind} agreement in status ${p.status}`,
      );
    }
    if (!input.terms) {
      throw new InvalidAgreementTermsError("Renewal requires full terms");
    }
    AgreementEntity.assertTermsMatchKind(p.kind, input.terms);

    const approved = AgreementEntity.createApproved({
      kind: p.kind,
      origin: AgreementOrigin.RENEWAL,
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      programId: p.programId,
      supersedesId: p.id,
      title: input.title ?? p.title,
      metadata: renewalMeta,
      contentTemplateId: input.contentTemplateId ?? p.contentTemplateId ?? null,
      terms: input.terms,
      tenure: input.tenure,
      createdBy: input.createdBy ?? null,
    });

    if (!scheduled) return approved;

    // EARLY (scheduled) renewal: the predecessor is still live, so the renewal
    // must not occupy the scope yet — `uq_agreements_current` allows only ONE
    // row per (franchiseId, programId, kind) in APPROVED/ACTIVE/SUSPENDED.
    // DRAFT sits outside that index, so a scheduled renewal can be prepared
    // today and parked. `AgreementExpiryService` promotes it with `approve()`
    // the moment the predecessor lapses, which is when the franchisee may sign
    // and pay. This is what lets an admin set up a renewal BEFORE expiry
    // instead of waiting for the window to close.
    return new AgreementEntity({
      ...approved.toProps(),
      status: AgreementStatus.Draft,
    });
  }

  /**
   * True when this row is a renewal parked in DRAFT waiting for its predecessor
   * to lapse. Distinguishes it from an onboarding draft, which has no
   * predecessor.
   */
  get isScheduledRenewal(): boolean {
    return (
      this.props.status === AgreementStatus.Draft &&
      this.props.origin === AgreementOrigin.RENEWAL &&
      this.props.supersedesId != null
    );
  }

  private static assertTermsMatchKind(
    kind: AgreementKind,
    terms: AgreementTerms,
  ): void {
    if (kind === AgreementKind.CI) {
      if (!isCiTerms(kind, terms)) {
        throw new InvalidAgreementTermsError("CI agreement requires CI terms");
      }
      return;
    }
    if (!isFranchiseTerms(kind, terms)) {
      throw new InvalidAgreementTermsError(`${kind} agreement requires franchise terms`);
    }
    const t = terms as FranchiseTerms;
    if (t.installment && (!t.installmentMonths || t.installmentMonths < 1)) {
      throw new InvalidAgreementTermsError(
        "installmentMonths (>= 1) is required when installment is enabled",
      );
    }
    // A7. Money terms feed `splitAmountIntoParts(franchiseFee - downPayment,
    // months)`, which happily splits a negative remainder into negative
    // installments — negative payableAmount, nonsense outstanding/overdue
    // aggregates, and a negative Razorpay charge. Guard here so create, renew
    // and the edit-terms path are all covered by the one invariant.
    const fee = Number(t.franchiseFee ?? 0);
    const down = t.downPayment != null ? Number(t.downPayment) : 0;
    if (!Number.isFinite(fee) || fee < 0) {
      throw new InvalidAgreementTermsError(
        "franchiseFee must be a non-negative amount",
      );
    }
    if (!Number.isFinite(down) || down < 0) {
      throw new InvalidAgreementTermsError(
        "downPayment must be a non-negative amount",
      );
    }
    if (t.installment && down > 0 && down >= fee) {
      throw new InvalidAgreementTermsError(
        "downPayment must be less than franchiseFee",
      );
    }
  }

  // ── derived getters ────────────────────────────────────────────────────────

  get id(): number {
    return this.props.id;
  }

  get kind(): AgreementKind {
    return this.props.kind;
  }

  get status(): AgreementStatus {
    return this.props.status;
  }

  private get requiredSignatories(): AgreementSignatoryEntity[] {
    return this.props.signatories.filter((s) => s.isRequired);
  }

  /** All required (sign_order > 0) signatories have signed. */
  get fullySigned(): boolean {
    const required = this.requiredSignatories;
    return required.length > 0 && required.every((s) => s.isSigned);
  }

  /** Any required signatory has signed — partial CI signing counts. */
  get anySignatureCaptured(): boolean {
    return this.requiredSignatories.some((s) => s.isSigned);
  }

  /**
   * FRANCHISE/PROGRAM: the agreed franchise fee leaves nothing to collect, so
   * the agreement may activate directly instead of via payment capture.
   */
  get isZeroFee(): boolean {
    const terms = this.props.terms;
    if (!isFranchiseTerms(this.props.kind, terms)) return false;
    return !(Number(terms.franchiseFee) > 0);
  }

  get franchiseeSignedAt(): Date | null {
    return (
      this.props.signatories.find(
        (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
      )?.signedAt ?? null
    );
  }

  /** The fully-signed moment: latest required signature. */
  get dateOfSigning(): Date | null {
    if (!this.fullySigned) return null;
    return this.requiredSignatories.reduce<Date | null>(
      (max, s) => (s.signedAt && (!max || s.signedAt > max) ? s.signedAt : max),
      null,
    );
  }

  get franchiseTerms(): FranchiseTerms {
    if (this.props.kind === AgreementKind.CI) {
      throw new InvalidAgreementTermsError(
        "CI agreements do not carry franchise terms",
      );
    }
    return this.props.terms as FranchiseTerms;
  }

  get ciTerms(): CiTerms {
    if (this.props.kind !== AgreementKind.CI) {
      throw new InvalidAgreementTermsError(
        `${this.props.kind} agreements do not carry CI terms`,
      );
    }
    return this.props.terms as CiTerms;
  }

  // ── transitions ────────────────────────────────────────────────────────────

  /** Replace the terms of a DRAFT agreement. */
  updateTerms(
    input: { terms: AgreementTerms; tenure: number; programId?: number | null },
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError("set terms on", this.props.status);
    }
    AgreementEntity.assertTermsMatchKind(this.props.kind, input.terms);
    return new AgreementEntity({
      ...this.props,
      terms: input.terms,
      tenure: input.tenure,
      programId: input.programId ?? this.props.programId,
      updatedBy,
    });
  }

  /**
   * Admin correction of an agreement that has not yet been signed. Legal in
   * DRAFT and in APPROVED **before any required signature lands** — once a
   * party has signed (or the agreement entered force) the document is an
   * artifact of record and details are immutable (renew/supersede is the only
   * path). Sparse input: absent fields keep their current value.
   *
   * `superAdminOverride` lifts the signature/activation gate: a superadmin may
   * correct terms at any point in the lifecycle except the terminal
   * SUPERSEDED/VOID states (a replaced or cancelled document has nothing left
   * to bill or render). A tenure change on a fully-signed agreement re-derives
   * expiresAt from the signing moment so the expiry sweep honours the edit.
   *
   * Lifecycle dates (override only): `signedAt` rewrites the FRANCHISEE
   * signatory's captured signing date (legal only once that row is signed — a
   * date edit must never fabricate a signature); `activatedAt` is adjustable
   * once the agreement has entered force. `expiresAt` may be set explicitly;
   * absent that, a signedAt/tenure change re-derives it as signedAt + tenure.
   */
  editUnsignedDetails(
    input: {
      title?: string;
      notes?: string | null;
      tenure?: number;
      terms?: AgreementTerms;
      signedAt?: Date;
      activatedAt?: Date;
      expiresAt?: Date;
    },
    updatedBy: number,
    opts: { superAdminOverride?: boolean } = {},
  ): AgreementEntity {
    if (
      (input.signedAt !== undefined ||
        input.activatedAt !== undefined ||
        input.expiresAt !== undefined) &&
      !opts.superAdminOverride
    ) {
      throw new AgreementForbiddenError();
    }
    if (opts.superAdminOverride) {
      if (
        this.props.status === AgreementStatus.Superseded ||
        this.props.status === AgreementStatus.Void
      ) {
        throw new AgreementInvalidTransitionError("edit", this.props.status);
      }
    } else {
      if (
        this.props.status !== AgreementStatus.Draft &&
        this.props.status !== AgreementStatus.Approved
      ) {
        throw new AgreementInvalidTransitionError("edit", this.props.status);
      }
      if (this.anySignatureCaptured || this.props.activatedAt != null) {
        throw new AgreementAlreadySignedError();
      }
    }
    const terms = input.terms ?? this.props.terms;
    if (input.terms !== undefined) {
      AgreementEntity.assertTermsMatchKind(this.props.kind, input.terms);
    }
    const tenure = input.tenure ?? this.props.tenure;
    if (input.tenure !== undefined && input.tenure < 1) {
      throw new InvalidAgreementTermsError(
        "Agreement tenure must be at least 1 month",
      );
    }
    // An APPROVED agreement must keep satisfying its approval preconditions —
    // the payable fee is read live from terms at payment initiation.
    if (
      this.props.status === AgreementStatus.Approved &&
      this.props.kind !== AgreementKind.CI
    ) {
      const t = terms as FranchiseTerms;
      if (!t.franchiseFee || t.franchiseFee <= 0) {
        throw new InvalidAgreementTermsError(
          "franchiseFee must stay > 0 while the agreement is issued for signature",
        );
      }
    }
    let signatories = this.props.signatories;
    if (input.signedAt !== undefined) {
      const franchisee = signatories.find(
        (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
      );
      if (!franchisee?.isSigned) {
        throw new InvalidAgreementTermsError(
          "The signing date can only be adjusted after the franchisee has signed",
        );
      }
      signatories = signatories.map((s) =>
        s.role === AgreementSignatoryRole.FRANCHISEE
          ? s.withSignedAt(input.signedAt!)
          : s,
      );
    }
    if (input.activatedAt !== undefined && this.props.activatedAt == null) {
      throw new InvalidAgreementTermsError(
        "The activation date can only be adjusted after the agreement has entered force",
      );
    }

    // expiresAt is derived at the fully-signed moment (signedAt + tenure), so
    // an override edit that changes tenure or the signing date must re-anchor
    // it — otherwise the expiry sweep keeps enforcing the old window. An
    // explicit expiresAt wins over the derivation.
    const tenureChanged =
      input.tenure !== undefined && input.tenure !== this.props.tenure;
    const signingAnchor = input.signedAt ?? this.dateOfSigning;
    let expiresAt = this.props.expiresAt;
    if (input.expiresAt !== undefined) {
      expiresAt = input.expiresAt;
    } else if (
      (tenureChanged || input.signedAt !== undefined) &&
      signingAnchor != null &&
      tenure != null
    ) {
      expiresAt = addMonths(signingAnchor, tenure);
    }
    return new AgreementEntity({
      ...this.props,
      title: input.title ?? this.props.title,
      notes: input.notes !== undefined ? input.notes : this.props.notes,
      tenure,
      terms,
      signatories,
      activatedAt: input.activatedAt ?? this.props.activatedAt,
      expiresAt,
      updatedBy,
    });
  }

  /** DRAFT -> APPROVED (issue for signature). Terms must be complete. */
  approve(updatedBy: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError("approve", this.props.status);
    }
    if (this.props.kind !== AgreementKind.CI) {
      const t = this.props.terms as FranchiseTerms;
      if (!t.franchiseFee || t.franchiseFee <= 0) {
        throw new InvalidAgreementTermsError(
          "Agreement terms must be set (franchiseFee > 0) before approval",
        );
      }
    }
    if (!this.props.tenure || this.props.tenure < 1) {
      throw new InvalidAgreementTermsError("Agreement tenure must be set before approval");
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Approved,
      updatedBy,
    });
  }

  /**
   * A party signs. Enforces: status APPROVED, the row exists and is unsigned,
   * the signer matches, and every lower sign_order required row has signed
   * (CI-first ordering). Completing the required set derives expiresAt.
   */
  sign(
    role: AgreementSignatoryRole,
    signerId: number,
    meta: SignatureCaptureMeta = {},
  ): SignResult {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError("sign", this.props.status);
    }
    const target = this.props.signatories.find((s) => s.role === role);
    if (!target || !target.isRequired) {
      throw new AgreementForbiddenError();
    }
    if (target.signerId !== null && target.signerId !== signerId) {
      throw new AgreementForbiddenError();
    }
    const unsignedEarlier = this.requiredSignatories.some(
      (s) => s.signOrder < target.signOrder && !s.isSigned,
    );
    if (unsignedEarlier) {
      throw new AgreementSignatoryOrderError(role);
    }

    const signedAt = meta.signedAt ?? new Date();
    const signatories = this.props.signatories.map((s) =>
      s.role === role ? s.applySignature({ ...meta, signedAt }) : s,
    );
    const next = new AgreementEntity({ ...this.props, signatories });
    const completed = next.fullySigned;
    if (!completed) {
      return { entity: next, fullySigned: false };
    }
    const expiresAt =
      this.props.tenure != null ? addMonths(signedAt, this.props.tenure) : null;
    return {
      entity: new AgreementEntity({ ...next.props, expiresAt }),
      fullySigned: true,
    };
  }

  /**
   * APPROVED + fullySigned -> ACTIVE. The money precondition for
   * FRANCHISE/PROGRAM kinds is the triggering event (payment captured /
   * initial payable collected), not re-checked here; CI activates on the
   * final signature alone.
   */
  activate(at: Date = new Date()): AgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError("activate", this.props.status);
    }
    if (!this.fullySigned) {
      throw new AgreementInvalidTransitionError(
        "activate an unsigned",
        this.props.status,
      );
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Active,
      activatedAt: at,
    });
  }

  /** ACTIVE|SUSPENDED -> SUPERSEDED (a successor replaced this row). */
  supersede(successorAgreementId?: number | null): AgreementEntity {
    if (
      this.props.status !== AgreementStatus.Active &&
      this.props.status !== AgreementStatus.Suspended
    ) {
      throw new AgreementInvalidTransitionError("supersede", this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Superseded,
      metadata: {
        ...(this.props.metadata ?? {}),
        ...(successorAgreementId ? { supersededBy: successorAgreementId } : {}),
      },
    });
  }

  /** Admin temporarily suspends an ACTIVE agreement. */
  suspend(updatedBy: number, reason?: string | null): AgreementEntity {
    if (this.props.status !== AgreementStatus.Active) {
      throw new AgreementInvalidTransitionError("suspend", this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Suspended,
      metadata: {
        ...(this.props.metadata ?? {}),
        ...(reason ? { suspendReason: reason } : {}),
      },
      updatedBy,
    });
  }

  /** Admin resumes a SUSPENDED agreement. */
  reactivate(updatedBy: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Suspended) {
      throw new AgreementInvalidTransitionError("reactivate", this.props.status);
    }
    const metadata = { ...(this.props.metadata ?? {}) };
    delete metadata.suspendReason;
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Active,
      metadata,
      updatedBy,
    });
  }

  /**
   * Tenure window lapsed. ACTIVE and SUSPENDED expire; APPROVED expires only
   * when fully signed (the signed-but-unpaid window derives expiresAt at the
   * signing moment — an unsigned APPROVED row has no window to lapse).
   */
  expire(): AgreementEntity {
    const s = this.props.status;
    const expirable =
      s === AgreementStatus.Active ||
      s === AgreementStatus.Suspended ||
      (s === AgreementStatus.Approved && this.fullySigned);
    if (!expirable) {
      throw new AgreementInvalidTransitionError("expire", s);
    }
    return new AgreementEntity({ ...this.props, status: AgreementStatus.Expired });
  }

  /**
   * Permanent cancellation from any non-terminal state. EXPIRED is voidable
   * (it resolves a frozen receivable plan); SUPERSEDED/VOID are terminal.
   */
  voidAgreement(
    updatedBy: number,
    reason?: string | null,
    unpaidItemsPolicy?: UnpaidItemsPolicy | null,
  ): AgreementEntity {
    if (
      this.props.status === AgreementStatus.Void ||
      this.props.status === AgreementStatus.Superseded
    ) {
      throw new AgreementInvalidTransitionError("void", this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Void,
      metadata: {
        ...(this.props.metadata ?? {}),
        ...(reason ? { voidReason: reason } : {}),
        ...(unpaidItemsPolicy ? { voidUnpaidItemsPolicy: unpaidItemsPolicy } : {}),
      },
      updatedBy,
    });
  }

  // ── guards used by other flows ─────────────────────────────────────────────

  assertCanDispatchFranchiseKit(): void {
    if (this.props.kind !== AgreementKind.FRANCHISE) {
      throw new FranchiseKitDispatchNotAllowedError(
        "Franchise kit can only be dispatched for a FRANCHISE agreement",
      );
    }
    if (this.props.status !== AgreementStatus.Active) {
      throw new AgreementInvalidTransitionError(
        "dispatchFranchiseKit",
        this.props.status,
      );
    }
    if (this.props.franchiseKitOrderId != null) {
      throw new FranchiseKitDispatchNotAllowedError(
        "The franchise kit order has already been created for this agreement",
      );
    }
    if (this.props.materialsDispatched) {
      throw new FranchiseKitDispatchNotAllowedError(
        "Franchise kit is already marked as dispatched for this franchise",
      );
    }
  }

  /** Billing guard: lump-sum fee payment needs APPROVED + fully signed (never CI). */
  assertSignedForPayment(): void {
    if (this.props.kind === AgreementKind.CI) {
      throw new AgreementInvalidTransitionError(
        "initiate fee payment for a CI",
        this.props.status,
      );
    }
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError(
        "initiate payment for",
        this.props.status,
      );
    }
    if (!this.fullySigned) {
      throw new AgreementInvalidTransitionError(
        "initiate payment before signing",
        this.props.status,
      );
    }
  }

  /**
   * Billing guard for receivable-item (down payment / installment) payments.
   * The first installment is collected while still APPROVED; later ones after
   * activation — so both APPROVED and ACTIVE pass. CI training-fee items are
   * guarded by receivables (`getPayableTrainingFeeItem`), not here.
   */
  assertSignedForReceivableItemPayment(): void {
    if (this.props.kind === AgreementKind.CI) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment for a CI",
        this.props.status,
      );
    }
    const t = this.props.terms as FranchiseTerms;
    if (t.installment !== true) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment on non-installment",
        this.props.status,
      );
    }
    if (
      this.props.status !== AgreementStatus.Approved &&
      this.props.status !== AgreementStatus.Active
    ) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment for",
        this.props.status,
      );
    }
    if (!this.fullySigned) {
      throw new AgreementInvalidTransitionError(
        "initiate installment payment before signing",
        this.props.status,
      );
    }
  }

  toProps(): AgreementProps {
    return { ...this.props, signatories: [...this.props.signatories] };
  }
}
