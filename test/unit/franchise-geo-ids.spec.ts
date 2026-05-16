jest.mock('uuidv7', () => ({
  uuidv7: jest.fn(),
}));

import { uuidv7 } from 'uuidv7';
import { FranchiseType } from '@shared/enums/domain.enums';
import {
  generateCiInstructorCode,
  generateFranchiseId,
  generateStudentRollNo,
  normalizeFranchiseGeo,
  pin3FromPincode,
  state2FromNormalized,
} from '@shared/ids/franchise-geo-ids';

const fixedUuid = '11111111-2222-7222-8222-333333333333';

describe('franchise-geo-ids', () => {
  beforeEach(() => {
    (uuidv7 as jest.Mock).mockReturnValue(fixedUuid);
  });

  it('pin3 uses last three digits and pads', () => {
    expect(pin3FromPincode('400001')).toBe('001');
    expect(pin3FromPincode('12')).toBe('012');
    expect(pin3FromPincode(null)).toBe('000');
    expect(pin3FromPincode('abc560020')).toBe('020');
  });

  it('state2 avoids FR token', () => {
    expect(state2FromNormalized('FRANCE')).toBe('FX');
    expect(state2FromNormalized('MAHARASHTRA')).toBe('MA');
    expect(state2FromNormalized('')).toBe('XX');
  });

  it('generateFranchiseId matches agreed shape', () => {
    const g = normalizeFranchiseGeo({
      type: FranchiseType.School,
      state: 'Maharashtra',
      pincode: '400001',
    });
    expect(generateFranchiseId(g)).toBe(
      `FR-SCH-MA-001-${fixedUuid}`,
    );
  });

  it('student roll uses ST- and never FR-', () => {
    const g = normalizeFranchiseGeo({
      type: FranchiseType.Regular,
      state: 'Kerala',
      pincode: '680001',
    });
    const r = generateStudentRollNo(g);
    expect(r).toBe(`ST-REG-KE-001-${fixedUuid}`);
    expect(r).not.toContain('FR-');
  });

  it('CI instructor code uses CI- prefix', () => {
    const g = normalizeFranchiseGeo({
      type: FranchiseType.Area,
      state: 'TN',
      pincode: '1',
    });
    expect(generateCiInstructorCode(g)).toBe(`CI-ARE-TN-001-${fixedUuid}`);
    expect(generateCiInstructorCode(g)).not.toContain('FR-');
  });
});
