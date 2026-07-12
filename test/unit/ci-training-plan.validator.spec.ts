import {
  validateCiTrainingPlan,
  ProgramTrainingLevel,
} from '@contracting/domain/validators/ci-training-plan.validator';
import { InvalidAgreementTermsError } from '@contracting/contracting.errors';

const programLevels: ProgramTrainingLevel[] = [
  { id: 11, name: 'L1', code: 'l1', displayOrder: 1 },
  { id: 12, name: 'L2', code: 'l2', displayOrder: 2 },
  { id: 13, name: 'L3', code: 'l3', displayOrder: 3 },
  { id: 14, name: 'L4', code: 'l4', displayOrder: 4 },
  { id: 15, name: 'L5', code: 'l5', displayOrder: 5 },
];

describe('validateCiTrainingPlan', () => {
  it('rejects an empty plan', () => {
    expect(() => validateCiTrainingPlan([], programLevels)).toThrow(
      InvalidAgreementTermsError,
    );
    expect(() => validateCiTrainingPlan([], programLevels)).toThrow(
      /at least one training-fee row/i,
    );
  });

  it('rejects a program with no CI training levels', () => {
    expect(() =>
      validateCiTrainingPlan([{ levelFrom: 1, levelTo: 5, fee: 100 }], []),
    ).toThrow(/no CI training levels/i);
  });

  it('rejects non-contiguous ranges', () => {
    expect(() =>
      validateCiTrainingPlan(
        [
          { levelFrom: 1, levelTo: 2, fee: 100 },
          { levelFrom: 4, levelTo: 5, fee: 100 },
        ],
        programLevels,
      ),
    ).toThrow(/Expected range to start at 3/);
  });

  it('rejects a negative fee', () => {
    expect(() =>
      validateCiTrainingPlan(
        [{ levelFrom: 1, levelTo: 5, fee: -1 }],
        programLevels,
      ),
    ).toThrow(/must be >= 0/);
  });

  it('rejects a plan that stops short of the last level', () => {
    expect(() =>
      validateCiTrainingPlan(
        [{ levelFrom: 1, levelTo: 4, fee: 100 }],
        programLevels,
      ),
    ).toThrow(/must cover all program levels/);
  });

  it('normalizes the happy path: sorted, order 1..n, trimmed labels, level snapshots', () => {
    const rows = validateCiTrainingPlan(
      [
        // deliberately out of order + untrimmed label + missing label
        { levelFrom: 3, levelTo: 5, fee: 2000, label: '  Advanced batch  ' },
        { levelFrom: 1, levelTo: 2, fee: 1000 },
      ],
      programLevels,
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      order: 1,
      label: 'Receivable 1',
      levelFrom: 1,
      levelTo: 2,
      fee: 1000,
      trainingLevelIds: [
        { id: 11, name: 'L1', code: 'l1', displayOrder: 1 },
        { id: 12, name: 'L2', code: 'l2', displayOrder: 2 },
      ],
    });
    expect(rows[1]).toEqual({
      order: 2,
      label: 'Advanced batch',
      levelFrom: 3,
      levelTo: 5,
      fee: 2000,
      trainingLevelIds: [
        { id: 13, name: 'L3', code: 'l3', displayOrder: 3 },
        { id: 14, name: 'L4', code: 'l4', displayOrder: 4 },
        { id: 15, name: 'L5', code: 'l5', displayOrder: 5 },
      ],
    });
  });
});
