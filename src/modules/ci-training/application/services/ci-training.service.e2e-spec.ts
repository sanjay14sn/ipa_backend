// jest.mock('@academic-catalog/application/services/academic-catalog-read.facade', () => ({
//   AcademicCatalogReadFacade: class {},
// }), { virtual: true });
// jest.mock('@billing/application/facades/billing-command.facade', () => ({
//   BillingCommandFacade: class {},
// }), { virtual: true });
// jest.mock('@contracting/application/services/contracting-read.facade', () => ({
//   ContractingReadFacade: class {},
// }), { virtual: true });
// jest.mock('@course-instructor/application/services/course-instructor-read.facade', () => ({
//   CourseInstructorReadFacade: class {},
// }), { virtual: true });
// jest.mock('@franchise-network/application/services/franchise-network-read.facade', () => ({
//   FranchiseNetworkReadFacade: class {},
// }), { virtual: true });
// jest.mock('../../infrastructure/repositories/ci-training-assignment.repository', () => ({
//   CITrainingAssignmentRepository: class {},
// }));
// jest.mock('../../infrastructure/repositories/ci-training-package-assignment.repository', () => ({
//   CITrainingPackageAssignmentRepository: class {},
// }));
// jest.mock('../../infrastructure/repositories/ci-training-purchase-package.repository', () => ({
//   CITrainingPurchasePackageRepository: class {},
// }));
// jest.mock('../../infrastructure/repositories/ci-training-purchase.repository', () => ({
//   CITrainingPurchaseRepository: class {},
// }));
// jest.mock('../../infrastructure/repositories/ci-training.repository', () => ({
//   CITrainingRepository: class {},
// }));
// jest.mock('../../infrastructure/repositories/ci-training-session.repository', () => ({
//   CITrainingSessionRepository: class {},
// }));
// jest.mock('../../infrastructure/persistence/ci-training.model', () => ({
//   CITraining: class {},
// }));

// import { CITrainingService } from './ci-training.service';

// describe('CITrainingService', () => {
//   describe('createSession', () => {
//     it('stores a staff-admin region using the canonical admin state casing', async () => {
//       const sessions = {
//         create: jest.fn().mockResolvedValue({ id: 33 }),
//         findById: jest.fn().mockResolvedValue({
//           id: 33,
//           trainingLevelId: 1,
//           region: 'tamil nadu',
//           sessionDate: '2026-05-10',
//           isActive: true,
//         }),
//       };
//       const service = new CITrainingService(
//         {} as any,
//         {
//           findWaitingByRegionAndLevel: jest.fn().mockResolvedValue([]),
//         } as any,
//         sessions as any,
//         {} as any,
//         {} as any,
//         {} as any,
//         {} as any,
//         {
//           findTrainingLevelById: jest.fn().mockResolvedValue({ id: 1 }),
//         } as any,
//         {} as any,
//         {} as any,
//         {} as any,
//       );

//       await service.createSession({
//         trainingLevelId: 1,
//         sessionDate: '2026-05-10',
//         region: 'tamil nadu',
//         admin: {
//           sub: 7,
//           adminRole: 'staff',
//           state: 'Tamil Nadu',
//         } as any,
//       });

//       expect(sessions.create).toHaveBeenCalledWith(
//         expect.objectContaining({
//           region: 'Tamil Nadu',
//         }),
//       );
//     });
//   });

//   describe('listAssignmentsBySession', () => {
//     it('returns assignments with instructor and franchise display names', async () => {
//       const assignments = {
//         listBySession: jest.fn().mockResolvedValue([
//           {
//             id: 21,
//             instructorId: 7,
//             trainingLevelId: 1,
//             sessionId: 33,
//             status: 'ASSIGNED',
//             get: () => ({
//               id: 21,
//               instructorId: 7,
//               trainingLevelId: 1,
//               sessionId: 33,
//               status: 'ASSIGNED',
//             }),
//           },
//         ]),
//       };
//       const service = new CITrainingService(
//         {} as any,
//         assignments as any,
//         {
//           findById: jest.fn().mockResolvedValue({
//             id: 33,
//             region: 'Tamil Nadu',
//           }),
//         } as any,
//         {} as any,
//         {} as any,
//         {} as any,
//         {
//           findById: jest.fn().mockResolvedValue({
//             id: 7,
//             name: 'Anitha Kumar',
//             instructorCode: 'CI-007',
//             franchiseId: 'FR-1',
//           }),
//         } as any,
//         {} as any,
//         {} as any,
//         {
//           findById: jest.fn().mockResolvedValue({
//             id: 'FR-1',
//             name: 'Chennai Franchise',
//           }),
//         } as any,
//         {} as any,
//       );

//       const rows = await service.listAssignmentsBySession(33, {
//         adminRole: 'super',
//       } as any);

//       expect(rows).toEqual([
//         expect.objectContaining({
//           id: 21,
//           instructorName: 'Anitha Kumar',
//           instructorCode: 'CI-007',
//           franchiseName: 'Chennai Franchise',
//         }),
//       ]);
//     });
//   });

//   describe('initiatePackagePurchase', () => {
//     it('creates a purchase package row with the selected single packageId', async () => {
//       const selectedPackage = {
//         id: 11,
//         packageOrder: 1,
//         code: 'PKG-1',
//         name: 'Package 1',
//         fee: 1500,
//         trainingLevelIds: [1, 2, 3],
//       };
//       const purchasePackages = {
//         findByPurchaseIds: jest.fn().mockResolvedValue([]),
//         bulkCreateRows: jest.fn().mockResolvedValue([]),
//       };
//       const billing = {
//         initiateCourseInstructorTrainingPayment: jest.fn().mockResolvedValue({
//           paymentId: 123,
//         }),
//       };
//       const service = new CITrainingService(
//         {} as any,
//         {} as any,
//         {} as any,
//         {
//           create: jest.fn().mockResolvedValue({ id: 99 }),
//           findPendingOrPaidByInstructor: jest.fn().mockResolvedValue([]),
//           update: jest.fn().mockResolvedValue([1]),
//         } as any,
//         purchasePackages as any,
//         {
//           findByInstructorAndIds: jest.fn().mockResolvedValue([selectedPackage]),
//         } as any,
//         {
//           findById: jest.fn().mockResolvedValue({
//             id: 7,
//             franchiseId: 'FR-1',
//             programId: 3,
//             status: 'APPROVED',
//           }),
//         } as any,
//         {} as any,
//         {
//           isCourseInstructorCurrentlyValid: jest.fn().mockResolvedValue(true),
//         } as any,
//         {
//           findById: jest.fn().mockResolvedValue({ franchiseeId: 55 }),
//         } as any,
//         billing as any,
//       );
//       jest
//         .spyOn(service as any, 'bootstrapTrainingsForApprovedInstructor')
//         .mockResolvedValue(undefined);

//       await (service as any).initiatePackagePurchase({
//         instructorId: 7,
//         packageId: 11,
//       });

//       expect(purchasePackages.bulkCreateRows).toHaveBeenCalledWith([
//         expect.objectContaining({
//           purchaseId: 99,
//           packageId: 11,
//         }),
//       ]);
//       expect(billing.initiateCourseInstructorTrainingPayment).toHaveBeenCalledWith(
//         expect.objectContaining({
//           franchiseeId: 55,
//         }),
//       );
//     });
//   });
// });
