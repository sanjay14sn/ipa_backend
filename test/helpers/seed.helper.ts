import * as bcrypt from 'bcrypt';
import { Admin } from '@platform-admin/infrastructure/persistence/admin.model';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { Agreement } from '@contracting/infrastructure/persistence/agreement.model';
import { Stream } from '@academic-catalog/infrastructure/persistence/stream.model';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';
import { InventoryItem } from '@inventory-management/infrastructure/persistence/inventory-item.model';
import {
  AgreementStatus,
  AgreementType,
  FranchiseStatus,
  FranchiseType,
} from '@shared/enums/domain.enums';
import {
  generateFranchiseId,
  normalizeFranchiseGeo,
} from '@franchise-network/domain/services/franchise-geo-ids';
import { CITrainingLevel } from '@academic-catalog/infrastructure/persistence/ci-training-level.model';

const hash = (p: string) => bcrypt.hashSync(p, 4);

export async function seedAdmin(overrides: Partial<{ name: string }> = {}) {
  return Admin.create({
    name: overrides.name ?? 'e2e-admin',
    emailId: `${overrides.name ?? 'e2e-admin'}@test.local`,
    phone: '9999999999',
    password: hash('Admin123!'),
    role: 'staff',
  } as any);
}

export async function seedFranchisee(
  suffix = '1',
  passwordPlain = 'Franchisee123!',
) {
  return Franchisee.create({
    name: `Franchisee ${suffix}`,
    dob: '1990-01-01',
    phone: `+1555000${suffix}`.slice(0, 15),
    email: `fr${suffix}@test.local`,
    password: hash(passwordPlain),
  } as any);
}

export async function seedProgram(name = 'E2E Program') {
  return Program.create({
    name,
    code: 'E2E',
    isActive: true,
  } as any);
}

export async function seedStream(name = 'E2E Stream') {
  return Stream.create({
    name,
    isActive: true,
  } as any);
}

export async function seedLevel(input: {
  streamId: number;
  programId: number;
  name: string;
  code: string;
  displayOrder: number;
}) {
  return Level.create({
    streamId: input.streamId,
    programId: input.programId,
    name: input.name,
    code: input.code,
    totalMarks: 100,
    passMark: 40,
    displayOrder: input.displayOrder,
    isActive: true,
  } as any);
}

export async function seedFranchise(input: {
  id?: string;
  franchiseeId: number;
  status?: FranchiseStatus;
  /** When `id` omitted, generates `FR-…` id from geo fields. */
  state?: string;
  pincode?: string | null;
}) {
  const state = input.state ?? 'Tamil Nadu';
  const pincode = input.pincode ?? '600001';
  const geo = normalizeFranchiseGeo({
    type: FranchiseType.Regular,
    state,
    pincode,
  });
  const id = input.id ?? generateFranchiseId(geo);
  return Franchise.create({
    id,
    name: `Franchise ${id}`,
    type: FranchiseType.Regular,
    status: input.status ?? FranchiseStatus.Pending,
    city: 'Chennai',
    state,
    pincode,
    franchiseeId: input.franchiseeId,
  } as any);
}

/** Signed agreement with programId on row â€” replaces franchise_payroll for tests. */
export async function seedPayroll(input: {
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  kitCost?: number;
}) {
  return Agreement.create({
    type: AgreementType.NEW_FRANCHISE,
    status: AgreementStatus.Signed,
    franchiseId: input.franchiseId,
    franchiseeId: input.franchiseeId,
    programId: input.programId,
    title: `E2E agreement ${input.franchiseId}`,
    notes: null,
    tenure: 12,
    expiresAt: new Date(Date.now() + 86400000 * 365),
    franchiseFee: 1000,
    monthlyFee: 100,
    materialCost: 50,
    kitCost: input.kitCost ?? 500,
    royalty: 0,
    ciShare: 0,
    franchiseShare: 0,
    gstFranchiseFee: false,
    gstRoyalty: false,
    gstMaterialCost: false,
    installment: false,
    metadata: null,
    paymentId: null,
    franchiseeSignature: 'e2e',
    franchiseeSignedAt: new Date(),
    dateOfSigning: new Date(),
    createdBy: null,
    updatedBy: null,
  } as any);
}

export async function seedInventory(input: {
  name: string;
  sku: string;
  category: string;
  unitPrice: number;
  stockQuantity: number;
}) {
  return InventoryItem.create({
    name: input.name,
    sku: input.sku,
    category: input.category,
    unitPrice: input.unitPrice,
    description: null,
    itemCode: null,
    isoCode: null,
    unitOfMeasurement: null,
    reorderPoint: input.stockQuantity,
    safetyStock: 0,
    reorderCycleDays: 30,
    isActive: true,
  } as any);
}

export async function seedTrainingLevels(programId: number, count: number) {
  const rows: CITrainingLevel[] = [];
  for (let i = 1; i <= count; i++) {
    rows.push(
      await CITrainingLevel.create({
        name: `TL-${i}`,
        code: `TL${i}`,
        programId,
        fee: 100 * i,
        durationInDays: 14,
        displayOrder: i,
        isActive: true,
      } as any),
    );
  }
  // Mirror CITrainingLevelService.recomputeProgramChain: link each level to the
  // next by displayOrder; the last level stays null (terminal). The seeder
  // creates rows directly (bypassing the service), so set the chain here.
  for (let i = 0; i < rows.length - 1; i++) {
    await rows[i].update({ nextLevelId: rows[i + 1].id } as any);
  }
  return rows;
}
