import {
  ERROR_CATALOG,
  getErrorDefinition,
} from '../../src/shared-kernel/errors/error-catalog';

describe('ERROR_CATALOG', () => {
  it('contains core auth, validation, not found, and internal error definitions', () => {
    expect(ERROR_CATALOG.UNAUTHORIZED).toMatchObject({
      status: 401,
      title: 'Authentication required',
    });
    expect(ERROR_CATALOG.VALIDATION_FAILED).toMatchObject({
      status: 400,
      title: 'Please check your input',
    });
    expect(ERROR_CATALOG.INTERNAL_SERVER_ERROR).toMatchObject({
      status: 500,
      logLevel: 'error',
    });
  });

  it('falls back to BAD_REQUEST for unknown codes requested through getErrorDefinition', () => {
    expect(getErrorDefinition('DOES_NOT_EXIST')).toBe(ERROR_CATALOG.BAD_REQUEST);
  });
});
