export type ErrorSeverity = 'info' | 'warning' | 'error' | 'critical';
export type ErrorLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface ErrorDefinition {
  status: number;
  title: string;
  message: string;
  severity: ErrorSeverity;
  logLevel: ErrorLogLevel;
}

export const ERROR_CATALOG = {
  BAD_REQUEST: {
    status: 400,
    title: 'Request could not be completed',
    message: 'Please check the request and try again.',
    severity: 'warning',
    logLevel: 'warn',
  },
  VALIDATION_FAILED: {
    status: 400,
    title: 'Please check your input',
    message: 'Some fields need attention before you can continue.',
    severity: 'warning',
    logLevel: 'warn',
  },
  UNAUTHORIZED: {
    status: 401,
    title: 'Authentication required',
    message: 'Please sign in again to continue.',
    severity: 'warning',
    logLevel: 'warn',
  },
  FORBIDDEN: {
    status: 403,
    title: 'Permission denied',
    message: 'You do not have permission to perform this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  NOT_FOUND: {
    status: 404,
    title: 'Record not found',
    message: 'We could not find the requested record.',
    severity: 'info',
    logLevel: 'warn',
  },
  INTERNAL_SERVER_ERROR: {
    status: 500,
    title: 'Something went wrong',
    message: 'Something went wrong on our side. Please try again or contact support.',
    severity: 'error',
    logLevel: 'error',
  },
  INVALID_PASSWORD: {
    status: 401,
    title: 'Invalid credentials',
    message: 'The username or password is incorrect.',
    severity: 'warning',
    logLevel: 'warn',
  },
  INVALID_CREDENTIALS: {
    status: 401,
    title: 'Invalid credentials',
    message: 'The username or password is incorrect.',
    severity: 'warning',
    logLevel: 'warn',
  },
  ADMIN_NOT_FOUND: {
    status: 404,
    title: 'Admin not found',
    message: 'We could not find that admin account.',
    severity: 'info',
    logLevel: 'warn',
  },
  FRANCHISEE_NOT_FOUND: {
    status: 404,
    title: 'Franchisee not found',
    message: 'We could not find that franchisee.',
    severity: 'info',
    logLevel: 'warn',
  },
  FRANCHISE_NOT_FOUND: {
    status: 404,
    title: 'Franchise not found',
    message: 'We could not find that franchise.',
    severity: 'info',
    logLevel: 'warn',
  },
  STUDENT_NOT_FOUND: {
    status: 404,
    title: 'Student not found',
    message: 'We could not find that student.',
    severity: 'info',
    logLevel: 'warn',
  },
  ORDER_NOT_FOUND: {
    status: 404,
    title: 'Order not found',
    message: 'We could not find that order.',
    severity: 'info',
    logLevel: 'warn',
  },
  INSUFFICIENT_STOCK: {
    status: 400,
    title: 'Insufficient stock',
    message: 'There is not enough stock to complete this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  INVALID_STATE: {
    status: 400,
    title: 'Action is not available',
    message: 'This action is not available in the current state.',
    severity: 'warning',
    logLevel: 'warn',
  },
  PAYMENT_REQUIRED: {
    status: 400,
    title: 'Payment required',
    message: 'Payment must be completed before this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  CONFLICT: {
    status: 409,
    title: 'Already exists',
    message: 'This action conflicts with existing data.',
    severity: 'warning',
    logLevel: 'warn',
  },
  DUPLICATE_VALUE: {
    status: 409,
    title: 'Already exists',
    message: 'This value is already in use.',
    severity: 'warning',
    logLevel: 'warn',
  },
  PROGRAM_REQUEST_EXISTS: {
    status: 409,
    title: 'Request already submitted',
    message: 'You already have a pending or active request for this program. Please wait for it to be reviewed.',
    severity: 'warning',
    logLevel: 'warn',
  },
  PROGRAM_AGREEMENT_EXISTS: {
    status: 409,
    title: 'Program already active',
    message: 'This program is already active for your franchise — no new request is needed.',
    severity: 'warning',
    logLevel: 'warn',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export function getErrorDefinition(code: string): ErrorDefinition {
  return ERROR_CATALOG[code as ErrorCode] ?? ERROR_CATALOG.BAD_REQUEST;
}
