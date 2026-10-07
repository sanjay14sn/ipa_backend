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

const FIELD_SPECIFIC_MESSAGES: Record<string, string> = {
  email: 'This email address is already registered.',
  mail: 'This email address is already registered.',
  phone: 'This phone number is already registered.',
  fatherContactNo: 'A student with this father\'s contact number already exists.',
  motherContactNo: 'A student with this mother\'s contact number already exists.',
  name: 'A record with this name already exists.',
  rollNo: 'This roll number is already in use.',
  code: 'This code is already in use.',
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

  // Parse constraint if not explicitly mapped
  let topLevelMessage = 'This value is already in use.';
  const fields: Record<string, string> = {};
  
  if (constraint) {
    const c = constraint.toLowerCase();
    if (c.includes('email') || c.includes('mail')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.email;
      fields.email = FIELD_SPECIFIC_MESSAGES.email;
    } else if (c.includes('father') && c.includes('contact')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.fatherContactNo;
      fields.fatherContactNo = FIELD_SPECIFIC_MESSAGES.fatherContactNo;
    } else if (c.includes('mother') && c.includes('contact')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.motherContactNo;
      fields.motherContactNo = FIELD_SPECIFIC_MESSAGES.motherContactNo;
    } else if (c.includes('phone') || c.includes('contact')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.phone;
      fields.phone = FIELD_SPECIFIC_MESSAGES.phone;
    } else if (c.includes('name')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.name;
      fields.name = FIELD_SPECIFIC_MESSAGES.name;
    } else if (c.includes('roll')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.rollNo;
      fields.rollNo = FIELD_SPECIFIC_MESSAGES.rollNo;
    } else if (c.includes('code')) {
      topLevelMessage = FIELD_SPECIFIC_MESSAGES.code;
      fields.code = FIELD_SPECIFIC_MESSAGES.code;
    }
  }

  const columns = Object.keys(e.fields ?? {});
  if (columns.length > 0) {
    const firstCol = columns[0];
    const canonicalField = COLUMN_ALIAS[firstCol] ?? firstCol;
    topLevelMessage = FIELD_SPECIFIC_MESSAGES[firstCol] ?? FIELD_SPECIFIC_MESSAGES[canonicalField] ?? topLevelMessage;

    for (const column of columns) {
      const field = COLUMN_ALIAS[column] ?? column;
      fields[field] = FIELD_SPECIFIC_MESSAGES[column] ?? FIELD_SPECIFIC_MESSAGES[field] ?? 'This value already exists.';
    }
  }

  if (Object.keys(fields).length === 0) {
    fields.form = 'This value already exists.';
  }

  return new ErrorException('DUPLICATE_VALUE', { 
    message: topLevelMessage,
    details: { fields } 
  });
}
