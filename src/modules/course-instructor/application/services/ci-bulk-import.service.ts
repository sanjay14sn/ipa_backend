import { Inject, Injectable, forwardRef } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { CsvParserService } from "@modules/bulk-import/application/services/csv-parser.service";
import { LookupResolverService } from "@modules/bulk-import/application/services/lookup-resolver.service";
import {
  BulkCommitResponse,
  BulkPreviewResponse,
  PreviewRow,
} from "@modules/bulk-import/application/dto/bulk-preview-response.dto";
import { CiStatus } from "@shared/enums/domain.enums";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CourseInstructorCredentialsIssuedEvent } from "@shared/events/domain-events.classes";
import {
  generateCiInstructorCode,
  normalizeFranchiseGeo,
} from "@shared/ids/franchise-geo-ids";
import { CourseInstructorRepository } from "../../infrastructure/repositories/course-instructor.repository";
import { CourseInstructorIdentityRepository } from "@partner-identity/infrastructure/repositories/course-instructor-identity.repository";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { AdminCISetupService } from "@modules/admin-ci-setup/application/services/admin-ci-setup.service";

const REQUIRED_FIELDS = [
  "name",
  "dob",
  "phone",
  "email",
  "address",
  "city",
  "bloodGroup",
  "education",
  "occupation",
  "reference",
] as const;

const EXISTING_REQUIRED_FIELDS = [
  "validFrom",
  "validUntil",
  "agreementSignedAt",
  "packageName",
  "packageCode",
  "packageOrder",
  "packageFee",
  "trainingLevelCodes",
] as const;

function parseTruthy(value: string | undefined): boolean {
  if (!value) return false;
  const norm = value.trim().toLowerCase();
  return norm === "true" || norm === "yes" || norm === "y" || norm === "1";
}

function defaultValidity(): { validFrom: string; expiryDate: string } {
  const today = new Date();
  const validFrom = today.toISOString().slice(0, 10);
  const expiry = new Date(today);
  expiry.setFullYear(expiry.getFullYear() + 1);
  return { validFrom, expiryDate: expiry.toISOString().slice(0, 10) };
}

export interface FranchiseRef {
  id: string;
  name: string;
}
export interface ProgramRef {
  id: number;
  name: string;
}
export interface CITrainingLevelRef {
  id: number;
  code: string;
  name: string;
}

/**
 * Commit-ready shape per row. Lookup fields hold resolved `{id, name, …}`
 * objects (null when the CSV value couldn't be matched). `trainingLevels`
 * is the resolved array of `{id, code, name}` objects from the pipe-
 * separated `trainingLevelCodes` CSV cell.
 */
export interface CIRowData {
  franchise: FranchiseRef | null;
  program: ProgramRef | null;
  name: string;
  dob: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  bloodGroup: string;
  education: string;
  occupation: string;
  reference: string;
  existing: boolean;
  state: string;
  validFrom: string;
  validUntil: string;
  agreementSignedAt: string;
  completedThrough: number | null;
  packageName: string;
  packageCode: string;
  packageDescription: string;
  packageOrder: number | null;
  packageFee: number | null;
  packagePaid: boolean;
  trainingLevels: CITrainingLevelRef[];
}

@Injectable()
export class CIBulkImportService {
  constructor(
    private readonly csv: CsvParserService,
    private readonly resolver: LookupResolverService,
    private readonly ciRepo: CourseInstructorRepository,
    private readonly ciIdentities: CourseInstructorIdentityRepository,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly events: EventPublisher,
    @Inject(forwardRef(() => AdminCISetupService))
    private readonly setupExisting: AdminCISetupService,
  ) {}

  async preview(buffer: Buffer): Promise<BulkPreviewResponse<CIRowData>> {
    const parsed = await this.csv.parse(buffer);

    const franchiseNames = parsed.rows.map((r) => r.data.franchiseName);
    const programCodes = parsed.rows.map((r) => r.data.programCode);
    const [franchiseMap, programMap] = await Promise.all([
      this.resolver.resolveFranchises(franchiseNames),
      this.resolver.resolvePrograms(programCodes),
    ]);

    // Collect (programId, trainingLevelCode) pairs from pipe-separated cells
    // for existing=true rows; batch-resolve once.
    const trainingLevelLookupItems: Array<{
      programId: number;
      code: string;
    }> = [];
    for (const r of parsed.rows) {
      if (!parseTruthy(r.data.existing)) continue;
      const programId = programMap.get(r.data.programCode);
      if (programId == null) continue;
      const codes = (r.data.trainingLevelCodes ?? "")
        .split("|")
        .map((c) => c.trim())
        .filter((c) => c);
      for (const code of codes) {
        trainingLevelLookupItems.push({ programId, code });
      }
    }
    const trainingLevelMap = await this.resolver.resolveCITrainingLevels(
      trainingLevelLookupItems,
    );

    const rows: Array<PreviewRow<CIRowData>> = parsed.rows.map((r) => {
      const errors: Array<{ field: string; message: string }> = [];

      for (const field of REQUIRED_FIELDS) {
        if (!r.data[field]) {
          errors.push({ field, message: `${field} is required` });
        }
      }

      // Franchise object
      let franchise: FranchiseRef | null = null;
      const franchiseId = r.data.franchiseName
        ? franchiseMap.get(r.data.franchiseName)
        : undefined;
      if (!r.data.franchiseName) {
        errors.push({ field: "franchise", message: "Franchise is required" });
      } else if (!franchiseId) {
        errors.push({
          field: "franchise",
          message: `Franchise '${r.data.franchiseName}' not found`,
        });
      } else {
        franchise = { id: franchiseId, name: r.data.franchiseName };
      }

      // Program object
      let program: ProgramRef | null = null;
      const programId = r.data.programCode
        ? programMap.get(r.data.programCode)
        : undefined;
      if (!r.data.programCode) {
        errors.push({ field: "program", message: "Program is required" });
      } else if (programId == null) {
        errors.push({
          field: "program",
          message: `Program '${r.data.programCode}' not found`,
        });
      } else {
        program = { id: programId, name: r.data.programCode };
      }

      const isExisting = parseTruthy(r.data.existing);
      let packageOrder: number | null = null;
      let packageFee: number | null = null;
      let completedThrough: number | null = null;
      const trainingLevels: CITrainingLevelRef[] = [];

      if (isExisting) {
        for (const field of EXISTING_REQUIRED_FIELDS) {
          if (!r.data[field]) {
            errors.push({
              field,
              message: `${field} is required when existing=true`,
            });
          }
        }
        if (r.data.packageOrder) {
          const v = Number(r.data.packageOrder);
          if (!Number.isFinite(v)) {
            errors.push({
              field: "packageOrder",
              message: "packageOrder must be an integer",
            });
          } else {
            packageOrder = v;
          }
        }
        if (r.data.packageFee) {
          const v = Number(r.data.packageFee);
          if (!Number.isFinite(v)) {
            errors.push({
              field: "packageFee",
              message: "packageFee must be a number",
            });
          } else {
            packageFee = v;
          }
        }
        if (r.data.completedThrough) {
          const v = Number(r.data.completedThrough);
          if (!Number.isFinite(v)) {
            errors.push({
              field: "completedThrough",
              message: "completedThrough must be an integer",
            });
          } else {
            completedThrough = v;
          }
        }

        if (program && r.data.trainingLevelCodes) {
          const codes = r.data.trainingLevelCodes
            .split("|")
            .map((c) => c.trim())
            .filter((c) => c);
          for (const code of codes) {
            const found = trainingLevelMap.get(`${program.id}|${code}`);
            if (!found) {
              errors.push({
                field: "trainingLevels",
                message: `Training level '${code}' not found in program '${program.name}'`,
              });
            } else {
              trainingLevels.push(found);
            }
          }
        }
      }

      const data: CIRowData = {
        franchise,
        program,
        name: r.data.name ?? "",
        dob: r.data.dob ?? "",
        phone: r.data.phone ?? "",
        email: r.data.email ?? "",
        address: r.data.address ?? "",
        city: r.data.city ?? "",
        bloodGroup: r.data.bloodGroup ?? "",
        education: r.data.education ?? "",
        occupation: r.data.occupation ?? "",
        reference: r.data.reference ?? "",
        existing: isExisting,
        state: r.data.state ?? "",
        validFrom: r.data.validFrom ?? "",
        validUntil: r.data.validUntil ?? "",
        agreementSignedAt: r.data.agreementSignedAt ?? "",
        completedThrough,
        packageName: r.data.packageName ?? "",
        packageCode: r.data.packageCode ?? "",
        packageDescription: r.data.packageDescription ?? "",
        packageOrder,
        packageFee,
        packagePaid: parseTruthy(r.data.packagePaid),
        trainingLevels,
      };

      return {
        rowIndex: r.rowIndex,
        data,
        errors,
        warnings: [],
      };
    });

    const valid = rows.filter((r) => r.errors.length === 0).length;
    return {
      rows,
      summary: { total: rows.length, valid, invalid: rows.length - valid },
    };
  }

  async commit(
    rows: Array<{ rowIndex: number; data: CIRowData }>,
    adminId: number,
  ): Promise<
    BulkCommitResponse<{
      id: number;
      instructorCode: string;
      email: string;
    }>
  > {
    const created: BulkCommitResponse<{
      id: number;
      instructorCode: string;
      email: string;
    }>["created"] = [];
    const failed: BulkCommitResponse<{
      id: number;
      instructorCode: string;
      email: string;
    }>["failed"] = [];

    for (const row of rows) {
      try {
        if (!row.data.franchise || !row.data.program) {
          throw new Error("franchise and program are required for commit");
        }
        const record = row.data.existing
          ? await this.commitExistingOne(row.data, adminId)
          : await this.commitOne(row.data, adminId);
        created.push({ rowIndex: row.rowIndex, record });
      } catch (e) {
        failed.push({
          rowIndex: row.rowIndex,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return { created, failed };
  }

  /** Existing-CI commit path: delegates to AdminCISetupService.setupExisting. */
  private async commitExistingOne(
    data: CIRowData,
    adminId: number,
  ): Promise<{ id: number; instructorCode: string; email: string }> {
    if (data.trainingLevels.length === 0) {
      throw new Error(
        "At least one training level is required for an existing CI",
      );
    }
    if (data.packageOrder == null || data.packageFee == null) {
      throw new Error(
        "packageOrder and packageFee are required for an existing CI",
      );
    }
    const result = await this.setupExisting.setupExisting(
      {
        franchiseId: data.franchise!.id,
        programId: data.program!.id,
        ci: {
          name: data.name.trim(),
          dob: data.dob,
          phone: data.phone.trim(),
          email: data.email.trim().toLowerCase(),
          address: data.address.trim(),
          city: data.city.trim(),
          ...(data.state ? { state: data.state } : {}),
          bloodGroup: data.bloodGroup,
          education: data.education.trim(),
          occupation: data.occupation.trim(),
          reference: data.reference.trim(),
        },
        validity: {
          validFrom: data.validFrom,
          validUntil: data.validUntil,
        },
        agreementSignedAt: data.agreementSignedAt,
        completedThrough: data.completedThrough,
        trainingPackages: [
          {
            name: data.packageName,
            code: data.packageCode,
            ...(data.packageDescription
              ? { description: data.packageDescription }
              : {}),
            packageOrder: data.packageOrder,
            fee: data.packageFee,
            trainingLevelIds: data.trainingLevels.map((l) => l.id),
            paid: data.packagePaid,
          },
        ],
      } as any,
      { sub: adminId } as any,
    );
    return {
      id: result.courseInstructorId,
      instructorCode: result.instructorCode,
      email: data.email.trim().toLowerCase(),
    };
  }

  /** Fresh-CI commit path: simple flow (Active + credentials + welcome email). */
  private async commitOne(
    data: CIRowData,
    adminId: number,
  ): Promise<{ id: number; instructorCode: string; email: string }> {
    const franchise = await this.franchiseReads.findById(data.franchise!.id);
    if (!franchise) {
      throw new Error(`Franchise ${data.franchise!.id} not found`);
    }

    const geo = normalizeFranchiseGeo({
      type: (franchise as any).type,
      state: (franchise as any).state,
      pincode: (franchise as any).pincode,
    });
    const instructorCode = generateCiInstructorCode(geo);
    const validity = defaultValidity();
    const email = data.email.trim().toLowerCase();

    const ci = await this.ciRepo.create({
      instructorCode,
      franchiseId: data.franchise!.id,
      programId: data.program!.id,
      name: data.name.trim(),
      dob: data.dob,
      phone: data.phone.trim(),
      email,
      address: data.address.trim(),
      city: data.city.trim(),
      bloodGroup: data.bloodGroup,
      education: data.education.trim(),
      occupation: data.occupation.trim(),
      reference: data.reference.trim(),
      validFrom: validity.validFrom,
      expiryDate: validity.expiryDate,
      status: CiStatus.Active,
      createdBy: adminId,
    } as any);

    const ciId = (ci as any).id as number;

    const plainPassword = randomBytes(8).toString("hex");
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    await this.ciIdentities.create({
      instructorId: ciId,
      franchiseId: data.franchise!.id,
      programId: data.program!.id,
      email,
      password: passwordHash,
      credentialsIssuedAt: new Date(),
      mustChangePassword: true,
      isActive: true,
      createdBy: adminId,
      updatedBy: adminId,
    } as any);

    await this.events.publish(
      DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
      new CourseInstructorCredentialsIssuedEvent(
        ciId,
        instructorCode,
        email,
        plainPassword,
        true,
      ),
    );

    return { id: ciId, instructorCode, email };
  }
}
