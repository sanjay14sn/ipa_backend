import { StudentIdCardService } from '@students/application/services/student-id-card.service';
import { CertificateIssuanceService } from '@certification/application/services/certificate-issuance.service';

describe('bulk loops carry failure reasons (F19)', () => {
  describe('StudentIdCardService.bulkDispatchIdCards', () => {
    function makeService(issueImpl: (id: number) => Promise<unknown>) {
      const service = new StudentIdCardService(
        {} as any,
        {} as any,
        {} as any,
      );
      jest
        .spyOn(service, 'issueIdCard')
        .mockImplementation((id: number) => issueImpl(id) as any);
      return service;
    }

    it('returns {studentId, error} per failure and plain ids for successes', async () => {
      const service = makeService(async (id) => {
        if (id === 2) throw new Error('Student ID card is not in Requested state');
        if (id === 3) throw new Error('Student not found');
        return { id };
      });

      const result = await service.bulkDispatchIdCards([1, 2, 3], 55);

      expect(result.succeeded).toEqual([1]);
      expect(result.failed).toEqual([
        { studentId: 2, error: 'Student ID card is not in Requested state' },
        { studentId: 3, error: 'Student not found' },
      ]);
    });

    it('stringifies non-Error throwables', async () => {
      const service = makeService(async () => {
        throw 'boom';
      });

      const result = await service.bulkDispatchIdCards([9]);

      expect(result.failed).toEqual([{ studentId: 9, error: 'boom' }]);
    });
  });

  describe('CertificateIssuanceService.bulkApproveCertificates', () => {
    function makeService(approveImpl: (id: number) => Promise<unknown>) {
      const progression = {
        approveCertificate: jest.fn((id: number) => approveImpl(id)),
        // Approvals run lowest-level-first; identity here keeps the assertions
        // about ordering of results unchanged.
        sortProgressionIdsByLevelOrder: jest.fn(
          async (ids: number[]) => ids,
        ),
      };
      return new CertificateIssuanceService(
        progression as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        { publish: jest.fn().mockResolvedValue(undefined) } as any,
        { findById: jest.fn().mockResolvedValue(null) } as any,
      );
    }

    it('returns {certificateId, error} per failure and plain ids for successes', async () => {
      const service = makeService(async (id) => {
        if (id === 20) throw new Error('Certificate is not PENDING');
        return { id };
      });

      const result = await service.bulkApproveCertificates([10, 20], 7);

      expect(result.succeeded).toEqual([10]);
      expect(result.failed).toEqual([
        { certificateId: 20, error: 'Certificate is not PENDING' },
      ]);
    });
  });
});
