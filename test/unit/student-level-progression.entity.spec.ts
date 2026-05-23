import {
  StudentLevelProgressionEntity,
  StudentLevelProgressionDispatchProps,
} from '../../src/modules/students/domain/entities/student-level-progression.entity';

function makeProps(
  overrides: Partial<StudentLevelProgressionDispatchProps> = {},
): StudentLevelProgressionDispatchProps {
  return {
    id: 1,
    studentId: 100,
    levelId: 5,
    certificateStatus: 'ISSUED',
    certificateDispatchStatus: 'NOT_DISPATCHED',
    certificateDispatchedAt: null,
    dispatchOrderId: null,
    ...overrides,
  };
}

describe('StudentLevelProgressionEntity (dispatch state machine)', () => {
  describe('canBeDispatched', () => {
    it('returns true only for (ISSUED, NOT_DISPATCHED)', () => {
      const e = StudentLevelProgressionEntity.reconstitute(makeProps());
      expect(e.canBeDispatched()).toBe(true);
    });

    it.each(['NONE', 'PENDING', 'REJECTED'] as const)(
      'returns false when certificateStatus = %s',
      (status) => {
        const e = StudentLevelProgressionEntity.reconstitute(
          makeProps({ certificateStatus: status }),
        );
        expect(e.canBeDispatched()).toBe(false);
      },
    );

    it('returns false when already DISPATCHED', () => {
      const e = StudentLevelProgressionEntity.reconstitute(
        makeProps({
          certificateDispatchStatus: 'DISPATCHED',
          certificateDispatchedAt: new Date(),
          dispatchOrderId: 42,
        }),
      );
      expect(e.canBeDispatched()).toBe(false);
    });
  });

  describe('markDispatched', () => {
    it('returns a new entity with dispatch fields set when eligible', () => {
      const e = StudentLevelProgressionEntity.reconstitute(makeProps());
      const at = new Date('2026-05-23T10:00:00Z');
      const next = e.markDispatched(99, at).toProps();

      expect(next.certificateDispatchStatus).toBe('DISPATCHED');
      expect(next.certificateDispatchedAt).toEqual(at);
      expect(next.dispatchOrderId).toBe(99);
      // Other fields preserved
      expect(next.id).toBe(1);
      expect(next.studentId).toBe(100);
      expect(next.levelId).toBe(5);
      expect(next.certificateStatus).toBe('ISSUED');
    });

    it('throws INVALID_STATE when certificateStatus !== ISSUED', () => {
      const e = StudentLevelProgressionEntity.reconstitute(
        makeProps({ certificateStatus: 'PENDING' }),
      );
      expect(() => e.markDispatched(99, new Date())).toThrow(/cannot be dispatched/);
    });

    it('throws INVALID_STATE on double-dispatch', () => {
      const original = StudentLevelProgressionEntity.reconstitute(makeProps());
      const dispatched = original.markDispatched(99, new Date());
      expect(() => dispatched.markDispatched(101, new Date())).toThrow(
        /cannot be dispatched/,
      );
    });

    it('does not mutate the original entity (immutability)', () => {
      const original = StudentLevelProgressionEntity.reconstitute(makeProps());
      original.markDispatched(99, new Date());
      const stillOriginal = original.toProps();
      expect(stillOriginal.certificateDispatchStatus).toBe('NOT_DISPATCHED');
      expect(stillOriginal.certificateDispatchedAt).toBeNull();
      expect(stillOriginal.dispatchOrderId).toBeNull();
    });
  });
});
