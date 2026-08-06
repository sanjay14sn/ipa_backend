/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  /** Avoid picking duplicate `*.e2e-spec.ts` copies under nested tool worktrees. */
  roots: ['<rootDir>/test'],
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/src/shared-kernel/$1',
    '^@infra/(.*)$': '<rootDir>/src/infrastructure/$1',
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@model-pool$': '<rootDir>/src/infrastructure/database/model-pool.ts',
    '^@academic-catalog$': '<rootDir>/src/modules/academic-catalog/index.ts',
    '^@academic-catalog/(.*)$':
      '<rootDir>/src/modules/academic-catalog/$1',
    '^@billing$': '<rootDir>/src/modules/billing/index.ts',
    '^@billing/(.*)$': '<rootDir>/src/modules/billing/$1',
    '^@bulk-import$': '<rootDir>/src/modules/bulk-import/index.ts',
    '^@bulk-import/(.*)$': '<rootDir>/src/modules/bulk-import/$1',
    '^@communications$': '<rootDir>/src/modules/communications/index.ts',
    '^@communications/(.*)$': '<rootDir>/src/modules/communications/$1',
    '^@contracting$': '<rootDir>/src/modules/contracting/index.ts',
    '^@contracting/(.*)$': '<rootDir>/src/modules/contracting/$1',
    '^@course-instructor$': '<rootDir>/src/modules/course-instructor/index.ts',
    '^@course-instructor/(.*)$':
      '<rootDir>/src/modules/course-instructor/$1',
    '^@ci-training$': '<rootDir>/src/modules/ci-training/index.ts',
    '^@ci-training/(.*)$': '<rootDir>/src/modules/ci-training/$1',
    '^@fulfillment$': '<rootDir>/src/modules/fulfillment/index.ts',
    '^@fulfillment/(.*)$': '<rootDir>/src/modules/fulfillment/$1',
    '^@franchise-network$': '<rootDir>/src/modules/franchise-network/index.ts',
    '^@franchise-network/(.*)$':
      '<rootDir>/src/modules/franchise-network/$1',
    '^@inventory-management$': '<rootDir>/src/modules/inventory-management/index.ts',
    '^@inventory-management/(.*)$':
      '<rootDir>/src/modules/inventory-management/$1',
    '^@order-management$': '<rootDir>/src/modules/order-management/index.ts',
    '^@order-management/(.*)$':
      '<rootDir>/src/modules/order-management/$1',
    '^@receivables$': '<rootDir>/src/modules/receivables/index.ts',
    '^@receivables/(.*)$': '<rootDir>/src/modules/receivables/$1',
    '^@partner-identity$': '<rootDir>/src/modules/partner-identity/index.ts',
    '^@partner-identity/(.*)$':
      '<rootDir>/src/modules/partner-identity/$1',
    '^@platform-admin$': '<rootDir>/src/modules/platform-admin/index.ts',
    '^@platform-admin/(.*)$': '<rootDir>/src/modules/platform-admin/$1',
    '^@procurement$': '<rootDir>/src/modules/procurement/index.ts',
    '^@procurement/(.*)$': '<rootDir>/src/modules/procurement/$1',
    '^@students$': '<rootDir>/src/modules/students/index.ts',
    '^@students/(.*)$': '<rootDir>/src/modules/students/$1',
    '^@certification$': '<rootDir>/src/modules/certification/index.ts',
    '^@certification/(.*)$': '<rootDir>/src/modules/certification/$1',
    '^uuid$': '<rootDir>/test/mocks/uuid.ts',
  },
  testRegex: String.raw`.*\.e2e-spec\.ts$`,
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
      },
    ],
  },
  testTimeout: 60000,
};
