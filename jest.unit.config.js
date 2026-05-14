/** @type {import('jest').Config} */
const base = require('./jest.config.js');

/** Unit tests: `*.spec.ts` under `test/` (excludes `*.e2e-spec.ts` by pattern). */
module.exports = {
  ...base,
  testRegex: String.raw`.*\.spec\.ts$`,
};
