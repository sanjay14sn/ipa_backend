/**
 * Seeds the GLOBAL DEFAULT agreement templates (INITIAL + RENEWAL) from the
 * transcribed source documents. Programs without their own version fall back
 * to these defaults; agreements resolve their document on read from the
 * template version they were issued against.
 *
 * Boots a Nest application context so it reuses the real service (no raw SQL).
 *
 * Run AFTER a build (requires compiled `dist/`):
 *   npm run build
 *   node scripts/seed-agreement-templates.cjs
 *
 * Idempotent: global defaults are created only if missing.
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('reflect-metadata');
require('dotenv').config();

const SYSTEM_ADMIN_ID = 1;

async function main() {
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('../dist/app.module');
  const {
    ProgramAgreementTemplateService,
  } = require('../dist/modules/academic-catalog/application/services/program-agreement-template.service');
  const {
    initialAgreementContent,
  } = require('../dist/modules/academic-catalog/seed-content/initial-agreement.content');
  const {
    renewalAgreementContent,
  } = require('../dist/modules/academic-catalog/seed-content/renewal-agreement.content');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const templates = app.get(ProgramAgreementTemplateService);

    const initial = await templates.seedGlobalDefaultIfMissing(
      'INITIAL',
      initialAgreementContent,
      SYSTEM_ADMIN_ID,
    );
    console.log(
      `INITIAL global default: ${initial.created ? 'created' : 'already present'}`,
    );

    const renewal = await templates.seedGlobalDefaultIfMissing(
      'RENEWAL',
      renewalAgreementContent,
      SYSTEM_ADMIN_ID,
    );
    console.log(
      `RENEWAL global default: ${renewal.created ? 'created' : 'already present'}`,
    );
  } finally {
    await app.close();
  }
}

main()
  .then(() => {
    console.log('Done.');
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
