import { DatabaseError, ForeignKeyConstraintError } from '@sequelize/core';

/**
 * PostgreSQL < 18 reports a blocked ON DELETE RESTRICT / NO ACTION as SQLSTATE
 * 23503, which Sequelize maps to ForeignKeyConstraintError. PostgreSQL 18+
 * raises 23001 (restrict_violation) instead, which falls through Sequelize
 * v7's mapping as a generic DatabaseError with the driver error on `cause` —
 * so both shapes must be detected. (Same detection as certification's
 * template delete; extracted here for the aggregate hard-delete flows.)
 */
export function isRestrictViolation(err: unknown): boolean {
  if (err instanceof ForeignKeyConstraintError) return true;
  return (
    err instanceof DatabaseError &&
    (err.cause as { code?: string } | undefined)?.code === '23001'
  );
}
