import { UniqueConstraintError } from '@sequelize/core';
import { ErrorException } from './error-exception';

/**
 * Safety net behind the per-service duplicate pre-checks: any unique
 * violation that reaches the global filter (race window, or a write path
 * with no pre-check) becomes an attributable 409 instead of an opaque 500.
 * Field names here are the frontend's canonical form-field keys
 * (`details.fields` is consumed by `getApiFieldErrors` in the web app).
 */
const CONSTRAINT_FIELD_MAP: Record<string, Record<string, string>> = {
  franchisee_mail_unique: { email: 'An account with this email already exists' },
  franchisee_phone_unique: { phone: 'An account with this phone already exists' },
  franchise_name_unique: { franchiseName: 'Franchise name already exists' },
  franchise_name_active_unique: { franchiseName: 'Franchise name already exists' },
  admin_email_id_unique: { emailId: 'An admin with this email already exists' },
  admin_name_unique: { name: 'An admin with this name already exists' },
  program_name_unique: { name: 'A program with this name already exists' },
  course_instructor_email_unique: { email: 'An account with this email already exists' },
  levels_stream_id_display_order_unique: {
    displayOrder: 'Display order already exists for this stream',
  },
  uq_ci_training_levels_program_code: { code: 'Code already exists for this program' },
  uq_ci_training_levels_program_order: {
    displayOrder: 'Display order already exists for this program',
  },
  uq_ci_training_packages_instructor_code: { code: 'Package code already exists' },
  uq_ci_training_packages_instructor_order: { packageOrder: 'Package order already exists' },
  stream_transitions_program_id_from_stream_id_unique: {
    fromStreamId: 'A transition for this stream already exists',
  },
  certificate_requests_studentId_competitionId_key: {
    studentId: 'A certificate request already exists for this student in this competition.',
  },
  certificate_requests_studentid_competitionid_key: {
    studentId: 'A certificate request already exists for this student in this competition.',
  },
  student_competition_registrations_studentId_competitionId_key: {
    studentId: 'This student is already registered for this competition.',
  },
  student_competition_registrations_studentid_competitionid_key: {
    studentId: 'This student is already registered for this competition.',
  },
};

/** DB column → canonical form-field key, where they differ. */
const COLUMN_ALIAS: Record<string, string> = {
  mail: 'email',
};

export function uniqueViolationToErrorException(
  e: UniqueConstraintError,
): ErrorException {
  const constraint = (e.cause as any)?.constraint as string | undefined;

  const mapped = constraint ? CONSTRAINT_FIELD_MAP[constraint] : undefined;
  if (mapped) {
    return new ErrorException('DUPLICATE_VALUE', {
      message: Object.values(mapped).join('; '),
      details: { fields: mapped },
    });
  }

  const columns = Object.keys(e.fields ?? {});
  if (columns.length > 0) {
    const fields: Record<string, string> = {};
    for (const column of columns) {
      fields[COLUMN_ALIAS[column] ?? column] = 'This value already exists.';
    }
    return new ErrorException('DUPLICATE_VALUE', { details: { fields } });
  }

  return new ErrorException('DUPLICATE_VALUE', {
    details: { fields: { form: ['This value already exists.'] } },
  });
}
