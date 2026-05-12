// import jest from 'jest';

// jest.mock('./agreements.service', () => ({ AgreementsService: class { } }));
// jest.mock('../../infrastructure/repositories/ci-agreement.repository', () => ({
//   CIAgreementRepository: class {},
// }));

// import { CIAgreementStatus } from '@shared/enums/domain.enums';
// import { ContractingReadFacade } from './contracting-read.facade';

// describe('ContractingReadFacade', () => {
//   describe('isCourseInstructorCurrentlyValid', () => {
//     it('accepts a signed valid CI agreement from the CI agreement repository', async () => {
//       const legacyAgreements = {
//         isCourseInstructorCurrentlyValid: jest.fn().mockResolvedValue(false),
//       };
//       const ciAgreementRepository = {
//         findLatestByInstructor: jest.fn().mockResolvedValue({
//           status: CIAgreementStatus.Signed,
//           validFrom: '2026-01-01',
//           validUntil: '2026-12-31',
//         }),
//       };
//       const facade = new (ContractingReadFacade as any)(
//         legacyAgreements,
//         ciAgreementRepository,
//       ) as ContractingReadFacade;

//       await expect(
//         facade.isCourseInstructorCurrentlyValid(
//           42,
//           new Date('2026-05-04T00:00:00.000Z'),
//         ),
//       ).resolves.toBe(true);
//       expect(ciAgreementRepository.findLatestByInstructor).toHaveBeenCalledWith(42);
//       expect(legacyAgreements.isCourseInstructorCurrentlyValid).not.toHaveBeenCalled();
//     });
//   });
// });
