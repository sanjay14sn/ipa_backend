import { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

jest.mock('../../src/infrastructure/auth/franchise-operational-access.guard', () => ({
  FranchiseOperationalAccessGuard: class FranchiseOperationalAccessGuard {},
}));
jest.mock('../../src/infrastructure/auth/franchisee-jwt.guard', () => ({
  FranchiseeJwtGuard: class FranchiseeJwtGuard {},
}));
jest.mock('../../src/modules/course-instructor/application/services/ci.service', () => ({
  CIService: class CIService {},
}));
jest.mock(
  '../../src/modules/ci-training/application/services/ci-training-read.facade',
  () => ({
    CITrainingReadFacade: class CITrainingReadFacade {},
  }),
);

import { FranchiseOperationalAccessGuard } from '../../src/infrastructure/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '../../src/infrastructure/auth/franchisee-jwt.guard';
import { CITrainingReadFacade } from '../../src/modules/ci-training/application/services/ci-training-read.facade';
import { CIService } from '../../src/modules/course-instructor/application/services/ci.service';
import { CourseInstructorFranchiseeAuthController } from '../../src/modules/course-instructor/controllers/franchisee-auth.controller';

describe('Course instructor route ordering', () => {
  let app: INestApplication;
  const ciService = {
    listForFranchise: jest.fn(),
    createApplication: jest.fn(),
    getForFranchise: jest.fn(),
    getOnboardingStatusForFranchise: jest.fn(),
  };
  const trainingRead = {
    listEligibleForCertificate: jest.fn(),
  };

  const franchiseeGuard: CanActivate = {
    canActivate(ctx: ExecutionContext) {
      ctx.switchToHttp().getRequest().user = {
        sub: 7,
        franchiseId: 'franchise-1',
      };
      return true;
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    trainingRead.listEligibleForCertificate.mockResolvedValue([
      { id: 99, name: 'Eligible instructor' },
    ]);

    const moduleRef = await Test.createTestingModule({
      controllers: [CourseInstructorFranchiseeAuthController],
      providers: [
        { provide: CIService, useValue: ciService },
        { provide: CITrainingReadFacade, useValue: trainingRead },
      ],
    })
      .overrideGuard(FranchiseeJwtGuard)
      .useValue(franchiseeGuard)
      .overrideGuard(FranchiseOperationalAccessGuard)
      .useValue(franchiseeGuard)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('serves eligible-for-certificate before the generic :id route', async () => {
    const response = await request(app.getHttpServer())
      .get('/course-instructor/eligible-for-certificate')
      .query({ levelId: 2, programId: 1 })
      .expect(200);

    expect(response.body).toEqual([{ id: 99, name: 'Eligible instructor' }]);
    expect(trainingRead.listEligibleForCertificate).toHaveBeenCalledWith(
      'franchise-1',
      [2],
      1,
    );
    expect(ciService.getForFranchise).not.toHaveBeenCalled();
  });

  it('accepts the legacy levelIds[] query shape for eligible certificates', async () => {
    const response = await request(app.getHttpServer())
      .get('/course-instructor/eligible-for-certificate?levelIds%5B%5D=2&programId=1')
      .expect(200);

    expect(response.body).toEqual([{ id: 99, name: 'Eligible instructor' }]);
    expect(trainingRead.listEligibleForCertificate).toHaveBeenCalledWith(
      'franchise-1',
      [2],
      1,
    );
    expect(ciService.getForFranchise).not.toHaveBeenCalled();
  });
});
