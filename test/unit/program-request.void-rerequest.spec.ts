import { ProgramRequestService } from '@franchise-network/application/services/program-request.service';
import { ProgramRequestStatus } from '@shared/enums/domain.enums';

function makeDeps() {
  const programRequestRepo = {
    findByFranchiseAndProgram: jest.fn().mockResolvedValue(null),
    findByFranchisee: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue({ id: 500 }),
  };
  const franchiseRepo = {
    findById: jest
      .fn()
      .mockResolvedValue({ id: 'FR-1', franchiseeId: 42, assignedAdminId: null }),
  };
  const agreementsService = {
    hasActiveAgreementForProgram: jest.fn().mockResolvedValue(false),
    getAgreementStatusesByIds: jest.fn().mockResolvedValue(new Map()),
  };
  const receivableTemplates = {} as any;
  const emitter = {} as any;
  return {
    programRequestRepo,
    franchiseRepo,
    agreementsService,
    receivableTemplates,
    emitter,
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new ProgramRequestService(
    d.programRequestRepo as any,
    d.franchiseRepo as any,
    d.agreementsService as any,
    d.receivableTemplates as any,
    d.emitter as any,
  );
}

const dto = { franchiseId: 'FR-1', programId: 3 } as any;

describe('ProgramRequestService.requestProgram — void/expired agreements are re-requestable (F7)', () => {
  it('ALLOWS a new request when the existing Approved request points at a Void/Expired agreement', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchiseAndProgram.mockResolvedValue({
      status: ProgramRequestStatus.Approved,
      agreementId: 900, // agreement since Voided — hasActive returns false
    });
    deps.agreementsService.hasActiveAgreementForProgram.mockResolvedValue(false);
    const service = makeService(deps);

    const result = await service.requestProgram(dto, 42);

    expect(result).toEqual({ id: 500 });
    expect(deps.programRequestRepo.save).toHaveBeenCalledTimes(1);
  });

  it('still BLOCKS when the linked agreement is live (Draft/Approved/Valid all count as active)', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchiseAndProgram.mockResolvedValue({
      status: ProgramRequestStatus.Approved,
      agreementId: 900,
    });
    deps.agreementsService.hasActiveAgreementForProgram.mockResolvedValue(true);
    const service = makeService(deps);

    await expect(service.requestProgram(dto, 42)).rejects.toMatchObject({
      code: 'PROGRAM_AGREEMENT_EXISTS',
    });
    expect(deps.programRequestRepo.save).not.toHaveBeenCalled();
  });

  it('still BLOCKS on a Pending request (request itself is the gate)', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchiseAndProgram.mockResolvedValue({
      status: ProgramRequestStatus.Pending,
      agreementId: null,
    });
    const service = makeService(deps);

    await expect(service.requestProgram(dto, 42)).rejects.toMatchObject({
      code: 'PROGRAM_REQUEST_EXISTS',
    });
    // never reaches the agreement check
    expect(
      deps.agreementsService.hasActiveAgreementForProgram,
    ).not.toHaveBeenCalled();
  });

  it('still BLOCKS on an Approved request with NO linked agreement (nothing to defer to)', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchiseAndProgram.mockResolvedValue({
      status: ProgramRequestStatus.Approved,
      agreementId: null,
    });
    const service = makeService(deps);

    await expect(service.requestProgram(dto, 42)).rejects.toMatchObject({
      code: 'PROGRAM_REQUEST_EXISTS',
    });
  });

  it('a Rejected request never blocked and still does not', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchiseAndProgram.mockResolvedValue({
      status: ProgramRequestStatus.Rejected,
      agreementId: null,
    });
    const service = makeService(deps);

    await expect(service.requestProgram(dto, 42)).resolves.toEqual({
      id: 500,
    });
  });
});

describe('ProgramRequestService.listForFranchisee — agreementStatus enrichment (F7 UI half)', () => {
  it('batches ONE agreement-status lookup and stamps each row', async () => {
    const deps = makeDeps();
    deps.programRequestRepo.findByFranchisee.mockResolvedValue([
      { id: 1, franchiseId: 'FR-1', programId: 3, franchiseeId: 42, status: 'Approved', agreementId: 900 },
      { id: 2, franchiseId: 'FR-1', programId: 4, franchiseeId: 42, status: 'Approved', agreementId: 901 },
      { id: 3, franchiseId: 'FR-1', programId: 5, franchiseeId: 42, status: 'Pending', agreementId: null },
    ]);
    deps.agreementsService.getAgreementStatusesByIds.mockResolvedValue(
      new Map([
        [900, 'Void'],
        [901, 'Valid'],
      ]),
    );
    const service = makeService(deps);

    const rows = await service.listForFranchisee(42);

    expect(
      deps.agreementsService.getAgreementStatusesByIds,
    ).toHaveBeenCalledTimes(1);
    expect(
      deps.agreementsService.getAgreementStatusesByIds,
    ).toHaveBeenCalledWith([900, 901]);
    expect(rows.map((r) => r.agreementStatus)).toEqual(['Void', 'Valid', null]);
  });
});
