import * as path from 'path';

/**
 * Project root (ipa-new/) whether running from compiled `dist/` or `src/` (watch).
 * This file lives at `src/infrastructure/paths/` → three levels up is the repo root.
 */
export function resolveProjectRoot(): string {
  return path.resolve(__dirname, '..', '..', '..');
}
