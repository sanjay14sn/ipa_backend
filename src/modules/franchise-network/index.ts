/**
 * The franchise-network context's PUBLIC surface.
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
export { FranchiseNetworkModule } from './franchise-network.module';
export { FranchiseNetworkReadFacade } from './application/services/franchise-network-read.facade';

// NOTE: index-contracts is deliberately NOT re-exported here.
//
// This barrel loads franchise-network.module.ts, which imports half the other
// contexts. A consumer that only wants the read CONTRACT would drag all of that
// in — and in a codebase that still has cyclic module pairs, that is a TDZ crash
// at import time, not a theoretical concern. It was one: routing partner-identity
// through this barrel broke five suites immediately.
//
// Cross-module consumers import the leaf directly:
//     import { FRANCHISE_READER, type FranchiseReader } from '@franchise-network/index-contracts';
//     imports: [FranchiseNetworkReadModule]   // '@franchise-network/franchise-network-read.module'
//
// Both are leaves, so neither can pull a graph behind it.
