import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  FRANCHISE_READER,
  type FranchiseReader,
} from "@franchise-network/index-contracts";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";

export interface AgreementScopeNames {
  franchiseName: string | null;
  programName: string | null;
}

/**
 * Resolves the display names an agreement notification needs.
 *
 * `franchiseId` is a UUID and `programId` an integer — correct as metadata,
 * unreadable in a message ("agreement #21 for 019fdb19-9333-…" was what
 * actually reached a franchisee). Notification payloads must be self-contained
 * because the catalog is a pure function of them and cannot do lookups, so the
 * names are resolved here, at emit time.
 *
 * Every method is best-effort: a lookup failure degrades the copy to ids rather
 * than losing the notification.
 */
@Injectable()
export class AgreementScopeNamesService {
  private readonly logger = new Logger(AgreementScopeNamesService.name);

  constructor(
    @Inject(FRANCHISE_READER)
    private readonly franchises: FranchiseReader,
    private readonly catalog: AcademicCatalogReadFacade,
  ) {}

  /** Names for a single agreement scope. */
  async resolve(
    franchiseId: string,
    programId: number | null,
  ): Promise<AgreementScopeNames> {
    const [byFranchise, byProgram] = await Promise.all([
      this.franchiseNames([franchiseId]),
      this.programNames(programId != null ? [programId] : []),
    ]);
    return {
      franchiseName: byFranchise.get(franchiseId) ?? null,
      programName: programId != null ? (byProgram.get(programId) ?? null) : null,
    };
  }

  /** Batched — never call `resolve` in a loop over a candidate set. */
  async franchiseNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return new Map();
    try {
      const rows = await this.franchises.findByIds(unique);
      return new Map(rows.map((r) => [r.id, r.name]));
    } catch (error) {
      this.logger.warn(
        `Franchise name lookup failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return new Map();
    }
  }

  /** Batched program names. */
  async programNames(ids: number[]): Promise<Map<number, string>> {
    const unique = [...new Set(ids.filter((id) => id != null))];
    if (!unique.length) return new Map();
    try {
      const rows = (await this.catalog.findProgramsByIds(unique)) as Array<{
        id: number;
        name?: string | null;
      }>;
      return new Map(
        (rows ?? [])
          .filter((r) => r?.id != null && r.name)
          .map((r) => [r.id, String(r.name)]),
      );
    } catch (error) {
      this.logger.warn(
        `Program name lookup failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return new Map();
    }
  }
}
