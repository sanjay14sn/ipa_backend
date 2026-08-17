import { addMonths } from 'date-fns';
import {
  AgreementEntity,
  AgreementProps,
} from '@contracting/domain/entities/agreement.entity';
import { AgreementSignatoryEntity } from '@contracting/domain/entities/agreement-signatory.entity';
import {
  CiTerms,
  FranchiseTerms,
} from '@contracting/domain/value-objects/agreement-terms';
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
} from '@shared/enums/domain.enums';
import {
  AgreementAlreadySignedError,
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
  AgreementNotRenewableError,
  AgreementSignatoryAlreadySignedError,
  AgreementSignatoryOrderError,
  InvalidAgreementTermsError,
} from '@contracting/contracting.errors';

const T0 = new Date('2026-02-01T00:00:00.000Z');

function franchiseTerms(over: Partial<FranchiseTerms> = {}): FranchiseTerms {
  return {
    version: 1,
    franchiseFee: 100000,
    monthlyFee: 0,
    materialCost: 0,
    kitCost: 0,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    installment: false,
    gst: { franchiseFee: false, royalty: false, materialCost: false },
    ...over,
  };
}

function ciTerms(): CiTerms {
  return { version: 1, ciShare: 30 };
}

function franchiseApproved(): AgreementEntity {
  return AgreementEntity.createApproved({
    kind: AgreementKind.FRANCHISE,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: null,
    title: 'Franchise agreement',
    terms: franchiseTerms(),
    tenure: 12,
  });
}

function ciApproved(): AgreementEntity {
  return AgreementEntity.createApproved({
    kind: AgreementKind.CI,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: 3,
    courseInstructorId: 9,
    title: 'CI agreement',
    terms: ciTerms(),
    tenure: 24,
  });
}

/** Fully-signed ACTIVE-ready FRANCHISE entity with a persisted id. */
function reconstitutedFranchise(
  over: Partial<AgreementProps> = {},
): AgreementEntity {
  return AgreementEntity.reconstitute({
    id: 50,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: null,
    courseInstructorId: null,
    supersedesId: null,
    title: 'Franchise agreement',
    notes: null,
    metadata: null,
    terms: franchiseTerms(),
    tenure: 12,
    activatedAt: T0,
    expiresAt: addMonths(T0, 12),
    signatories: [
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISOR,
        signerId: null,
        signOrder: 0,
        signedAt: T0,
      }),
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        signOrder: 1,
      }).applySignature({ signedAt: T0 }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    ...over,
  });
}

function reconstitutedCi(over: Partial<AgreementProps> = {}): AgreementEntity {
  return AgreementEntity.reconstitute({
    id: 60,
    kind: AgreementKind.CI,
    origin: AgreementOrigin.NEW,
    status: AgreementStatus.Active,
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: 3,
    courseInstructorId: 9,
    supersedesId: null,
    title: 'CI agreement',
    notes: null,
    metadata: null,
    terms: ciTerms(),
    tenure: 24,
    activatedAt: T0,
    expiresAt: addMonths(T0, 24),
    signatories: [
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
        signerId: 9,
        signOrder: 1,
      }).applySignature({ signedAt: T0 }),
      AgreementSignatoryEntity.create({
        role: AgreementSignatoryRole.FRANCHISEE,
        signerId: 7,
        signOrder: 2,
      }).applySignature({ signedAt: T0 }),
    ],
    franchiseKitOrderId: null,
    materialsDispatched: false,
    materialsDispatchedAt: null,
    createdBy: null,
    updatedBy: null,
    ...over,
  });
}

describe('AgreementEntity factories — signatory seeding', () => {
  it('CI createApproved seeds COURSE_INSTRUCTOR(1) + FRANCHISEE(2), both unsigned', () => {
    const p = ciApproved().toProps();
    expect(p.status).toBe(AgreementStatus.Approved);
    expect(
      p.signatories.map((s) => [s.role, s.signOrder, s.isSigned]),
    ).toEqual([
      [AgreementSignatoryRole.COURSE_INSTRUCTOR, 1, false],
      [AgreementSignatoryRole.FRANCHISEE, 2, false],
    ]);
  });

  it('FRANCHISE createApproved seeds FRANCHISOR(0) pre-signed facsimile + FRANCHISEE(1) unsigned', () => {
    const entity = franchiseApproved();
    const p = entity.toProps();
    expect(
      p.signatories.map((s) => [s.role, s.signOrder, s.isSigned]),
    ).toEqual([
      [AgreementSignatoryRole.FRANCHISOR, 0, true],
      [AgreementSignatoryRole.FRANCHISEE, 1, false],
    ]);
    // the facsimile does not count toward the required set
    expect(entity.fullySigned).toBe(false);
  });
});

describe('AgreementEntity.sign — order, identity and idempotence', () => {
  it('enforces CI-first sign order: FRANCHISEE cannot sign a CI agreement before the instructor', () => {
    expect(() => ciApproved().sign(AgreementSignatoryRole.FRANCHISEE, 7)).toThrow(
      AgreementSignatoryOrderError,
    );
  });

  it('rejects double-signing the same role', () => {
    const { entity: afterCi } = ciApproved().sign(
      AgreementSignatoryRole.COURSE_INSTRUCTOR,
      9,
    );
    expect(() =>
      afterCi.sign(AgreementSignatoryRole.COURSE_INSTRUCTOR, 9),
    ).toThrow(AgreementSignatoryAlreadySignedError);
  });

  it('rejects a signer that does not match the signatory row', () => {
    expect(() =>
      franchiseApproved().sign(AgreementSignatoryRole.FRANCHISEE, 999),
    ).toThrow(AgreementForbiddenError);
  });

  it('rejects a role with no signatory row on this agreement', () => {
    expect(() =>
      franchiseApproved().sign(AgreementSignatoryRole.COURSE_INSTRUCTOR, 9),
    ).toThrow(AgreementForbiddenError);
  });

  it('rejects signing outside APPROVED', () => {
    expect(() =>
      reconstitutedFranchise({ status: AgreementStatus.Draft }).sign(
        AgreementSignatoryRole.FRANCHISEE,
        7,
      ),
    ).toThrow(AgreementInvalidTransitionError);
  });

  it('completing the required set derives expiresAt = signedAt + tenure months', () => {
    const { entity, fullySigned } = franchiseApproved().sign(
      AgreementSignatoryRole.FRANCHISEE,
      7,
      { signedAt: T0 },
    );
    expect(fullySigned).toBe(true);
    expect(entity.fullySigned).toBe(true);
    expect(entity.toProps().expiresAt).toEqual(addMonths(T0, 12));
    expect(entity.dateOfSigning).toEqual(T0);
  });

  it('CI flow: instructor signature alone leaves expiresAt unset; the countersign derives it', () => {
    const first = ciApproved().sign(
      AgreementSignatoryRole.COURSE_INSTRUCTOR,
      9,
      { signedAt: T0 },
    );
    expect(first.fullySigned).toBe(false);
    expect(first.entity.toProps().expiresAt).toBeNull();

    const counterAt = new Date('2026-02-03T00:00:00.000Z');
    const second = first.entity.sign(AgreementSignatoryRole.FRANCHISEE, 7, {
      signedAt: counterAt,
    });
    expect(second.fullySigned).toBe(true);
    expect(second.entity.toProps().expiresAt).toEqual(addMonths(counterAt, 24));
  });
});

describe('AgreementEntity.activate', () => {
  it('requires APPROVED + fully signed', () => {
    const unsigned = franchiseApproved();
    expect(() => unsigned.activate()).toThrow(AgreementInvalidTransitionError);

    const { entity: signed } = unsigned.sign(
      AgreementSignatoryRole.FRANCHISEE,
      7,
      { signedAt: T0 },
    );
    const active = signed.activate(T0);
    expect(active.status).toBe(AgreementStatus.Active);
    expect(active.toProps().activatedAt).toEqual(T0);
  });

  it('rejects activation outside APPROVED', () => {
    expect(() => reconstitutedFranchise().activate()).toThrow(
      AgreementInvalidTransitionError,
    );
  });
});

describe('AgreementEntity.expire', () => {
  it('expires from ACTIVE and SUSPENDED', () => {
    const active = reconstitutedFranchise();
    expect(active.expire().status).toBe(AgreementStatus.Expired);

    const suspended = active.suspend(1);
    expect(suspended.status).toBe(AgreementStatus.Suspended);
    expect(suspended.expire().status).toBe(AgreementStatus.Expired);
  });

  it('expires a fully-signed APPROVED row (signed-but-unpaid window)', () => {
    const { entity: signed } = franchiseApproved().sign(
      AgreementSignatoryRole.FRANCHISEE,
      7,
      { signedAt: T0 },
    );
    expect(signed.status).toBe(AgreementStatus.Approved);
    expect(signed.expire().status).toBe(AgreementStatus.Expired);
  });

  it('refuses to expire an unsigned APPROVED row (no window to lapse)', () => {
    expect(() => franchiseApproved().expire()).toThrow(
      AgreementInvalidTransitionError,
    );
  });
});

describe('AgreementEntity.supersede', () => {
  it('supersedes from ACTIVE and SUSPENDED, recording the successor', () => {
    const active = reconstitutedFranchise();
    const superseded = active.supersede(99);
    expect(superseded.status).toBe(AgreementStatus.Superseded);
    expect(superseded.toProps().metadata).toMatchObject({ supersededBy: 99 });

    expect(active.suspend(1).supersede().status).toBe(
      AgreementStatus.Superseded,
    );
  });

  it('rejects superseding APPROVED or EXPIRED rows', () => {
    expect(() => franchiseApproved().supersede()).toThrow(
      AgreementInvalidTransitionError,
    );
    expect(() =>
      reconstitutedFranchise({ status: AgreementStatus.Expired }).supersede(),
    ).toThrow(AgreementInvalidTransitionError);
  });
});

describe('AgreementEntity.voidAgreement', () => {
  it('voids an EXPIRED row (resolves a frozen receivable plan)', () => {
    const voided = reconstitutedFranchise({
      status: AgreementStatus.Expired,
    }).voidAgreement(1, 'closed down', 'cancel');
    expect(voided.status).toBe(AgreementStatus.Void);
    expect(voided.toProps().metadata).toMatchObject({
      voidReason: 'closed down',
      voidUnpaidItemsPolicy: 'cancel',
    });
  });

  it('rejects voiding terminal rows (VOID / SUPERSEDED)', () => {
    expect(() =>
      reconstitutedFranchise({ status: AgreementStatus.Void }).voidAgreement(1),
    ).toThrow(AgreementInvalidTransitionError);
    expect(() =>
      reconstitutedFranchise({
        status: AgreementStatus.Superseded,
      }).voidAgreement(1),
    ).toThrow(AgreementInvalidTransitionError);
  });
});

describe('AgreementEntity.renewFrom — FRANCHISE/PROGRAM', () => {
  it.each([
    AgreementStatus.Draft,
    AgreementStatus.Void,
    AgreementStatus.Superseded,
    AgreementStatus.Approved,
  ])('refuses to renew a %s predecessor', (status) => {
    expect(() =>
      AgreementEntity.renewFrom(reconstitutedFranchise({ status }), {
        terms: franchiseTerms({ franchiseFee: 5000 }),
        tenure: 12,
        unpaidItemsPolicy: 'carry',
      }),
    ).toThrow(AgreementNotRenewableError);
  });

  /**
   * Early renewal: an admin can prepare the next agreement while the current one
   * is still running, so it is ready the day the term ends. It parks in DRAFT
   * because uq_agreements_current permits only one APPROVED/ACTIVE/SUSPENDED row
   * per scope — DRAFT is outside that index.
   */
  it.each([AgreementStatus.Active, AgreementStatus.Suspended])(
    'schedules a DRAFT renewal against a live (%s) predecessor',
    (status) => {
      const renewal = AgreementEntity.renewFrom(
        reconstitutedFranchise({ status }),
        {
          terms: franchiseTerms({ franchiseFee: 5000 }),
          tenure: 12,
          unpaidItemsPolicy: 'carry',
          createdBy: 1,
        },
      );

      const props = renewal.toProps();
      expect(props.status).toBe(AgreementStatus.Draft);
      expect(props.origin).toBe(AgreementOrigin.RENEWAL);
      expect(props.supersedesId).toBe(50);
      expect(renewal.isScheduledRenewal).toBe(true);
    },
  );

  it('promotes a scheduled renewal to APPROVED once the predecessor lapses', () => {
    const scheduled = AgreementEntity.renewFrom(
      reconstitutedFranchise({ status: AgreementStatus.Active }),
      {
        terms: franchiseTerms({ franchiseFee: 5000 }),
        tenure: 12,
        unpaidItemsPolicy: 'carry',
        createdBy: 1,
      },
    );

    const approved = scheduled.approve(1);

    expect(approved.toProps().status).toBe(AgreementStatus.Approved);
    expect(approved.toProps().supersedesId).toBe(50);
    expect(approved.isScheduledRenewal).toBe(false);
  });

  it('does not mark an onboarding draft as a scheduled renewal', () => {
    const draft = AgreementEntity.createDraft({
      franchiseId: 'FR-1',
      franchiseeId: 7,
      programId: null,
      title: 'Onboarding',
    });
    expect(draft.isScheduledRenewal).toBe(false);
  });

  it('returns a fresh APPROVED RENEWAL row chained to the predecessor with the policy on metadata', () => {
    const predecessor = reconstitutedFranchise({
      status: AgreementStatus.Expired,
    });
    const renewal = AgreementEntity.renewFrom(predecessor, {
      terms: franchiseTerms({ franchiseFee: 5000 }),
      tenure: 24,
      unpaidItemsPolicy: 'cancel',
      cancelReason: 'stale dues',
      createdBy: 1,
    });
    const p = renewal.toProps();
    expect(p.id).toBe(0);
    expect(p.status).toBe(AgreementStatus.Approved);
    expect(p.origin).toBe(AgreementOrigin.RENEWAL);
    expect(p.supersedesId).toBe(50);
    expect(p.metadata).toMatchObject({
      renewal: {
        ofAgreementId: 50,
        unpaidItemsPolicy: 'cancel',
        cancelReason: 'stale dues',
      },
    });
    // fresh signature cycle: franchisee row is unsigned again
    const franchisee = p.signatories.find(
      (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
    )!;
    expect(franchisee.isSigned).toBe(false);
    expect(renewal.fullySigned).toBe(false);
  });
});

describe('AgreementEntity.renewFrom — CI (no re-sign)', () => {
  it('renews an ACTIVE predecessor into an immediately-ACTIVE row with inherited signed signatories', () => {
    const predecessor = reconstitutedCi();
    const effective = new Date('2026-08-01T00:00:00.000Z');
    const renewal = AgreementEntity.renewFrom(predecessor, {
      tenure: 12,
      effectiveDate: effective,
      unpaidItemsPolicy: 'carry',
    });
    const p = renewal.toProps();
    expect(p.id).toBe(0);
    expect(p.status).toBe(AgreementStatus.Active);
    expect(p.origin).toBe(AgreementOrigin.RENEWAL);
    expect(p.supersedesId).toBe(60);
    expect(p.activatedAt).toEqual(effective);
    expect(p.expiresAt).toEqual(addMonths(effective, 12));
    expect(renewal.fullySigned).toBe(true);
    for (const s of p.signatories) {
      expect(s.isSigned).toBe(true);
      expect(s.toProps().inheritedFromAgreementId).toBe(60);
    }
    expect(p.metadata).toMatchObject({
      renewal: { ofAgreementId: 60, unpaidItemsPolicy: 'carry' },
    });
  });

  it('rejects a CI predecessor in a non-renewable status', () => {
    expect(() =>
      AgreementEntity.renewFrom(
        reconstitutedCi({ status: AgreementStatus.Void }),
        { tenure: 12, unpaidItemsPolicy: 'carry' },
      ),
    ).toThrow(AgreementNotRenewableError);
  });
});

describe('AgreementEntity.editUnsignedDetails — pre-signature admin edit', () => {
  /** APPROVED but unsigned (the franchisee row is still open). */
  function approvedUnsigned(over: Partial<AgreementProps> = {}) {
    return reconstitutedFranchise({
      status: AgreementStatus.Approved,
      activatedAt: null,
      expiresAt: null,
      signatories: [
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.FRANCHISOR,
          signerId: null,
          signOrder: 0,
          signedAt: T0,
        }),
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.FRANCHISEE,
          signerId: 7,
          signOrder: 1,
        }),
      ],
      ...over,
    });
  }

  it('edits title/notes/tenure/terms of an APPROVED-unsigned agreement (sparse)', () => {
    const edited = approvedUnsigned().editUnsignedDetails(
      {
        title: 'Corrected title',
        notes: 'fixed a typo in the fee',
        tenure: 24,
        terms: franchiseTerms({ franchiseFee: 250000, installment: true, installmentMonths: 6 }),
      },
      99,
    );
    const p = edited.toProps();
    expect(p.title).toBe('Corrected title');
    expect(p.notes).toBe('fixed a typo in the fee');
    expect(p.tenure).toBe(24);
    expect((p.terms as FranchiseTerms).franchiseFee).toBe(250000);
    expect(p.updatedBy).toBe(99);
    expect(p.status).toBe(AgreementStatus.Approved);

    // absent fields keep their current value
    const sparse = approvedUnsigned().editUnsignedDetails({ tenure: 36 }, 99);
    expect(sparse.toProps().title).toBe('Franchise agreement');
    expect((sparse.toProps().terms as FranchiseTerms).franchiseFee).toBe(100000);
  });

  it('edits a DRAFT agreement', () => {
    const draft = approvedUnsigned({ status: AgreementStatus.Draft });
    const edited = draft.editUnsignedDetails(
      { terms: franchiseTerms({ franchiseFee: 0 }) },
      99,
    );
    // a DRAFT may hold placeholder zero terms — approval re-checks them
    expect((edited.toProps().terms as FranchiseTerms).franchiseFee).toBe(0);
  });

  it('refuses once the required signature has landed', () => {
    const { entity: signed } = approvedUnsigned().sign(
      AgreementSignatoryRole.FRANCHISEE,
      7,
      { signedAt: T0 },
    );
    expect(() =>
      signed.editUnsignedDetails({ tenure: 24 }, 99),
    ).toThrow(AgreementAlreadySignedError);
  });

  it('refuses a partially signed CI agreement (instructor signed, franchisee pending)', () => {
    const ci = reconstitutedCi({
      status: AgreementStatus.Approved,
      activatedAt: null,
      expiresAt: null,
      signatories: [
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
          signerId: 9,
          signOrder: 1,
        }).applySignature({ signedAt: T0 }),
        AgreementSignatoryEntity.create({
          role: AgreementSignatoryRole.FRANCHISEE,
          signerId: 7,
          signOrder: 2,
        }),
      ],
    });
    expect(() => ci.editUnsignedDetails({ tenure: 12 }, 99)).toThrow(
      AgreementAlreadySignedError,
    );
  });

  it('refuses in-force and terminal statuses', () => {
    expect(() =>
      reconstitutedFranchise().editUnsignedDetails({ tenure: 24 }, 99),
    ).toThrow(AgreementInvalidTransitionError);
    expect(() =>
      approvedUnsigned({ status: AgreementStatus.Void }).editUnsignedDetails(
        { tenure: 24 },
        99,
      ),
    ).toThrow(AgreementInvalidTransitionError);
  });

  it('keeps an APPROVED agreement payable: zeroing the fee is rejected', () => {
    expect(() =>
      approvedUnsigned().editUnsignedDetails(
        { terms: franchiseTerms({ franchiseFee: 0 }) },
        99,
      ),
    ).toThrow(InvalidAgreementTermsError);
  });

  it('rejects a sub-1 tenure and installment terms without months', () => {
    expect(() =>
      approvedUnsigned().editUnsignedDetails({ tenure: 0 }, 99),
    ).toThrow(InvalidAgreementTermsError);
    expect(() =>
      approvedUnsigned().editUnsignedDetails(
        { terms: franchiseTerms({ installment: true, installmentMonths: null }) },
        99,
      ),
    ).toThrow(InvalidAgreementTermsError);
  });

  // A7. `splitAmountIntoParts(franchiseFee - downPayment, months)` splits a
  // negative remainder into negative installments — negative payableAmount and
  // a negative Razorpay charge. The invariant lives in assertTermsMatchKind so
  // create, renew and edit are all covered.
  it('rejects a downPayment at or above the franchiseFee on an installment plan', () => {
    const overTerms = franchiseTerms({
      franchiseFee: 100000,
      installment: true,
      installmentMonths: 6,
      downPayment: 200000,
    });
    expect(() =>
      approvedUnsigned().editUnsignedDetails({ terms: overTerms }, 99),
    ).toThrow(InvalidAgreementTermsError);

    const equalTerms = franchiseTerms({
      franchiseFee: 100000,
      installment: true,
      installmentMonths: 6,
      downPayment: 100000,
    });
    expect(() =>
      approvedUnsigned().editUnsignedDetails({ terms: equalTerms }, 99),
    ).toThrow(InvalidAgreementTermsError);
  });

  it('rejects negative money terms', () => {
    expect(() =>
      approvedUnsigned().editUnsignedDetails(
        { terms: franchiseTerms({ franchiseFee: -1 }) },
        99,
      ),
    ).toThrow(InvalidAgreementTermsError);
    expect(() =>
      approvedUnsigned().editUnsignedDetails(
        { terms: franchiseTerms({ downPayment: -5000 }) },
        99,
      ),
    ).toThrow(InvalidAgreementTermsError);
  });

  it('accepts a downPayment below the franchiseFee', () => {
    const terms = franchiseTerms({
      franchiseFee: 100000,
      installment: true,
      installmentMonths: 6,
      downPayment: 25000,
    });
    expect(() =>
      approvedUnsigned().editUnsignedDetails({ terms }, 99),
    ).not.toThrow();
  });

  describe('superAdminOverride — post-signature edits', () => {
    const override = { superAdminOverride: true };

    it('edits a signed APPROVED agreement', () => {
      const { entity: signed } = approvedUnsigned().sign(
        AgreementSignatoryRole.FRANCHISEE,
        7,
        { signedAt: T0 },
      );
      const edited = signed.editUnsignedDetails(
        { terms: franchiseTerms({ franchiseFee: 250000 }) },
        99,
        override,
      );
      expect((edited.toProps().terms as FranchiseTerms).franchiseFee).toBe(
        250000,
      );
      expect(edited.toProps().updatedBy).toBe(99);
    });

    it('edits an ACTIVE agreement', () => {
      const edited = reconstitutedFranchise().editUnsignedDetails(
        { terms: franchiseTerms({ royalty: 15 }), notes: 'corrected royalty' },
        99,
        override,
      );
      const p = edited.toProps();
      expect((p.terms as FranchiseTerms).royalty).toBe(15);
      expect(p.notes).toBe('corrected royalty');
      expect(p.status).toBe(AgreementStatus.Active);
    });

    it('re-derives expiresAt from the signing moment when tenure changes on a signed agreement', () => {
      const edited = reconstitutedFranchise().editUnsignedDetails(
        { tenure: 36 },
        99,
        override,
      );
      const p = edited.toProps();
      expect(p.tenure).toBe(36);
      expect(p.expiresAt).toEqual(addMonths(T0, 36));
    });

    it('keeps expiresAt when tenure is untouched', () => {
      const edited = reconstitutedFranchise().editUnsignedDetails(
        { terms: franchiseTerms({ monthlyFee: 5000 }) },
        99,
        override,
      );
      expect(edited.toProps().expiresAt).toEqual(addMonths(T0, 12));
    });

    it('still refuses the terminal SUPERSEDED/VOID statuses', () => {
      expect(() =>
        reconstitutedFranchise({
          status: AgreementStatus.Superseded,
        }).editUnsignedDetails({ tenure: 24 }, 99, override),
      ).toThrow(AgreementInvalidTransitionError);
      expect(() =>
        reconstitutedFranchise({
          status: AgreementStatus.Void,
        }).editUnsignedDetails({ tenure: 24 }, 99, override),
      ).toThrow(AgreementInvalidTransitionError);
    });

    it('still validates the terms shape', () => {
      expect(() =>
        reconstitutedFranchise().editUnsignedDetails(
          { terms: franchiseTerms({ franchiseFee: -1 }) },
          99,
          override,
        ),
      ).toThrow(InvalidAgreementTermsError);
    });

    it('rewrites the franchisee signing date and re-derives expiresAt', () => {
      const newSignedAt = new Date('2025-11-15T00:00:00.000Z');
      const edited = reconstitutedFranchise().editUnsignedDetails(
        { signedAt: newSignedAt },
        99,
        override,
      );
      const p = edited.toProps();
      const franchisee = p.signatories.find(
        (s) => s.role === AgreementSignatoryRole.FRANCHISEE,
      )!;
      expect(franchisee.signedAt).toEqual(newSignedAt);
      expect(edited.dateOfSigning).toEqual(newSignedAt);
      // the facsimile franchisor row keeps its own date
      const franchisor = p.signatories.find(
        (s) => s.role === AgreementSignatoryRole.FRANCHISOR,
      )!;
      expect(franchisor.signedAt).toEqual(T0);
      expect(p.expiresAt).toEqual(addMonths(newSignedAt, 12));
    });

    it('an explicit expiresAt wins over the signedAt/tenure derivation', () => {
      const explicit = new Date('2030-01-01T00:00:00.000Z');
      const edited = reconstitutedFranchise().editUnsignedDetails(
        {
          signedAt: new Date('2025-11-15T00:00:00.000Z'),
          tenure: 36,
          expiresAt: explicit,
        },
        99,
        override,
      );
      expect(edited.toProps().expiresAt).toEqual(explicit);
    });

    it('edits the activation date of an agreement in force', () => {
      const newActivatedAt = new Date('2026-01-10T00:00:00.000Z');
      const edited = reconstitutedFranchise().editUnsignedDetails(
        { activatedAt: newActivatedAt },
        99,
        override,
      );
      expect(edited.toProps().activatedAt).toEqual(newActivatedAt);
    });

    it('refuses a signing date while the franchisee has not signed', () => {
      expect(() =>
        approvedUnsigned().editUnsignedDetails(
          { signedAt: new Date('2025-11-15T00:00:00.000Z') },
          99,
          override,
        ),
      ).toThrow(InvalidAgreementTermsError);
    });

    it('refuses an activation date before the agreement entered force', () => {
      expect(() =>
        approvedUnsigned().editUnsignedDetails(
          { activatedAt: new Date('2026-01-10T00:00:00.000Z') },
          99,
          override,
        ),
      ).toThrow(InvalidAgreementTermsError);
    });

    it('rejects lifecycle-date edits without the override (staff path)', () => {
      const { entity: signed } = approvedUnsigned().sign(
        AgreementSignatoryRole.FRANCHISEE,
        7,
        { signedAt: T0 },
      );
      expect(() =>
        signed.editUnsignedDetails(
          { signedAt: new Date('2025-11-15T00:00:00.000Z') },
          99,
        ),
      ).toThrow(AgreementForbiddenError);
    });
  });
});
