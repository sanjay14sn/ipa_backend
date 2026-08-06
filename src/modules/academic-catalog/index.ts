/**
 * The academic-catalog context's PUBLIC surface.
 *
 * Other modules import from here — never from this module's domain/,
 * application/, infrastructure/ or controllers/. Enforced by
 * .dependency-cruiser.cjs (`no-cross-module-internals`) via
 * test/architecture.spec.ts.
 *
 * Cross-module READ ports are declared in a sibling `index-contracts.ts` when
 * this context gains one — that file stays import-free so an implementation can
 * satisfy it without pulling in this module's composition root (which is what
 * removes the need for forwardRef).
 */
export { AcademicCatalogModule } from './academic-catalog.module';
export { AcademicCatalogReadFacade } from './application/services/academic-catalog-read.facade';
export { ProgramAgreementTemplateReadFacade } from './application/services/program-agreement-template-read.facade';
