export const ERROR_CODES: Record<string, { status: number; message: string }> = {
  UNAUTHORIZED: { status: 401, message: 'Unauthorized' },
  FORBIDDEN: { status: 403, message: 'Forbidden' },
  NOT_FOUND: { status: 404, message: 'Not found' },
  BAD_REQUEST: { status: 400, message: 'Bad request' },
  FRANCHISEE_NOT_FOUND: { status: 404, message: 'Franchisee not found' },
  INVALID_PASSWORD: { status: 401, message: 'Invalid credentials' },
  ADMIN_NOT_FOUND: { status: 404, message: 'Admin not found' },
  FRANCHISE_NOT_FOUND: { status: 404, message: 'Franchise not found' },
  STUDENT_NOT_FOUND: { status: 404, message: 'Student not found' },
  ORDER_NOT_FOUND: { status: 404, message: 'Order not found' },
  INSUFFICIENT_STOCK: { status: 400, message: 'Insufficient stock' },
  INVALID_STATE: { status: 400, message: 'Invalid state transition' },
  PAYMENT_REQUIRED: {
    status: 400,
    message: 'Payment must be completed before this action',
  },
};
