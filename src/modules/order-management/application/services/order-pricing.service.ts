import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { ErrorException } from '@shared/errors/error-exception';
import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';
import { Student } from '../../../students/infrastructure/persistence/student.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { InventoryCITrainingLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-ci-training-level-template.model';
import { InventoryLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-level-template.model';
import { ProgramKit } from '../../../inventory-management/infrastructure/persistence/program-kit.model';
import { FranchiseProgramKit } from '../../../inventory-management/infrastructure/persistence/franchise-program-kit.model';
import { InventoryItem } from '../../../inventory-management/infrastructure/persistence/inventory-item.model';

@Injectable()
export class OrderPricingService {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
  ) {}

  private async getSelectedProgramKits(
    franchiseId: string,
    programIds: number[],
    agreementIdByProgramId: Map<number, number | null>,
  ) {
    const selectedByProgramId = new Map<
      number,
      Array<{
        inventoryItemId: number;
        quantity: number;
        name: string;
      }>
    >();

    if (programIds.length === 0) return selectedByProgramId;

    const programKits = (await ProgramKit.findAll({
      where: { programId: { [Op.in]: programIds }, isActive: true } as any,
      include: [{ association: 'inventoryItem' }],
      order: [['programId', 'ASC'], ['id', 'ASC']],
    } as any)) as ProgramKit[];
    if (programKits.length === 0) return selectedByProgramId;

    const programKitIds = programKits.map((kit) => kit.id);
    const selectionRows = (await FranchiseProgramKit.findAll({
      where: {
        franchiseId,
        programKitId: { [Op.in]: programKitIds },
      } as any,
      order: [['id', 'ASC']],
    } as any)) as FranchiseProgramKit[];

    const selectionsByProgramKitId = new Map<number, FranchiseProgramKit[]>();
    for (const row of selectionRows) {
      const bucket = selectionsByProgramKitId.get(row.programKitId) ?? [];
      bucket.push(row);
      selectionsByProgramKitId.set(row.programKitId, bucket);
    }

    for (const kit of programKits) {
      const candidates = selectionsByProgramKitId.get(kit.id) ?? [];
      const agreementId = agreementIdByProgramId.get(kit.programId) ?? null;
      const selected =
        candidates.find((row) => row.agreementId === agreementId) ??
        candidates.find((row) => row.agreementId == null);
      if (!selected) continue;

      const quantity = Math.max(
        1,
        Number(selected.quantity ?? kit.defaultQuantity ?? 1),
      );
      const bucket = selectedByProgramId.get(kit.programId) ?? [];
      bucket.push({
        inventoryItemId: kit.inventoryItemId,
        quantity,
        name: kit.inventoryItem?.name ?? `Item ${kit.inventoryItemId}`,
      });
      selectedByProgramId.set(kit.programId, bucket);
    }

    return selectedByProgramId;
  }

  async previewForStudents(studentIds: number[], franchiseId: string) {
    if (!studentIds?.length) {
      throw new ErrorException('BAD_REQUEST', 'studentIds required');
    }

    const uniqueIds = [...new Set(studentIds)];
    const rows = (await Student.findAll({
      where: { id: uniqueIds } as any,
      order: [['id', 'ASC']],
    } as any)) as Student[];
    if (rows.length !== uniqueIds.length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }

    const byId = new Map<number, Student>(rows.map((row) => [row.id, row]));
    const students: Student[] = studentIds.map((id) => {
      const student = byId.get(id);
      if (!student) throw new ErrorException('STUDENT_NOT_FOUND');
      if (student.franchiseId !== franchiseId) {
        throw new ErrorException('FORBIDDEN', 'Student not in franchise');
      }
      return student;
    });

    // Batch-fetch all levels needed across all students
    const uniqueLevelIds = [...new Set(students.map((s) => s.levelId))];
    const levelRows = (await Level.findAll({
      where: { id: uniqueLevelIds } as any,
    } as any)) as Level[];
    const levelById = new Map<number, Level>(levelRows.map((l) => [l.id, l]));

    // Cache agreement terms per programId to avoid repeated DB calls
    const termsCache = new Map<number, Awaited<ReturnType<typeof this.franchiseNetwork.getInvoiceTermsForFranchiseProgram>>>();
    const uniqueProgramIds = [...new Set(students.map((s) => s.programId))];
    await Promise.all(
      uniqueProgramIds.map(async (programId) => {
        const terms = await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(franchiseId, programId);
        if (!terms) throw new ErrorException('BAD_REQUEST', `No signed agreement terms for program ${programId}`);
        termsCache.set(programId, terms);
      })
    );

    // Batch-fetch level material templates for invoice display lines.
    const levelTemplates = (await InventoryLevelTemplate.findAll({
      where: { levelId: { [Op.in]: uniqueLevelIds } } as any,
      include: [{ association: 'inventoryItem' }],
      order: [['levelId', 'ASC'], ['inventoryItemId', 'ASC']],
    } as any)) as InventoryLevelTemplate[];
    const templatesByLevelId = new Map<number, InventoryLevelTemplate[]>();
    for (const template of levelTemplates) {
      const bucket = templatesByLevelId.get(template.levelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.levelId, bucket);
    }

    // Compute per-student pricing
    const studentBreakdown: Array<{
      studentId: number;
      studentName: string;
      programId: number;
      agreementId: number | null;
      levelId: number;
      levelName: string;
      isFirstLevel: boolean;
      durationInMonths: number;
      royalty: number;
      materialCost: number;
      kitCost: number;
      totalPrice: number;
    }> = [];

    for (const student of students) {
      const level = levelById.get(student.levelId);
      if (!level) {
        throw new ErrorException('NOT_FOUND', 'Level not found');
      }
      const terms = termsCache.get(student.programId)!;

      const isFirstLevel = level.displayOrder === 1;
      const durationInMonths = Math.max(1, Number(level.durationInMonths ?? 1));

      let royalty = Number(terms.royalty ?? 0) * durationInMonths;
      if (terms.gstRoyalty === false) {
        royalty *= 1.18;
      }

      let materialCost = Number(terms.materialCost ?? 0);
      let kitCost = isFirstLevel ? Number(terms.kitCost ?? 0) : 0;

      if (terms.gstMaterialCost === false) {
        if (isFirstLevel) {
          kitCost      *= 1.18;
          materialCost *= 1.18;
        } else {
          materialCost *= 1.18;
        }
      }

      const totalPrice = royalty + materialCost + kitCost;

      studentBreakdown.push({
        studentId: student.id,
        studentName: student.name,
        programId: student.programId,
        agreementId: terms.id ?? null,
        levelId: student.levelId,
        levelName: level.name,
        isFirstLevel,
        durationInMonths,
        royalty,
        materialCost,
        kitCost,
        totalPrice,
      });
    }

    const totalAmount = studentBreakdown.reduce((sum, s) => sum + s.totalPrice, 0);
    const priceByStudentId = new Map(
      studentBreakdown.map((row) => [row.studentId, row.totalPrice]),
    );
    const breakdownByStudentId = new Map(
      studentBreakdown.map((row) => [row.studentId, row]),
    );

    const firstLevelProgramIds = [
      ...new Set(
        studentBreakdown
          .filter((row) => row.isFirstLevel)
          .map((row) => row.programId),
      ),
    ];
    const agreementIdByProgramId = new Map<number, number | null>();
    for (const row of studentBreakdown) {
      if (!agreementIdByProgramId.has(row.programId)) {
        agreementIdByProgramId.set(row.programId, row.agreementId ?? null);
      }
    }

    const selectedKitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      firstLevelProgramIds,
      agreementIdByProgramId,
    );

    const lines: Array<{
      code: string;
      description: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
      studentId?: number;
      inventoryItemId?: number;
      itemType?: 'LEVEL' | 'KIT' | 'FEE';
    }> = [];

    for (const student of students) {
      const breakdown = breakdownByStudentId.get(student.id);
      if (!breakdown) continue;

      const levelItems = (templatesByLevelId.get(student.levelId) ?? []).map(
        (template) => ({
          inventoryItemId: template.inventoryItemId,
          quantity: Math.max(1, Number(template.defaultQuantity ?? 1)),
          name:
            template.inventoryItem?.name ?? `Item ${template.inventoryItemId}`,
          itemType: 'LEVEL' as const,
        }),
      );
      const kitItems = breakdown.isFirstLevel
        ? (selectedKitsByProgramId.get(student.programId) ?? []).map((kit) => ({
            inventoryItemId: kit.inventoryItemId,
            quantity: Math.max(1, Number(kit.quantity ?? 1)),
            name: kit.name,
            itemType: 'KIT' as const,
          }))
        : [];

      const orderableItems = [...levelItems, ...kitItems];
      if (orderableItems.length === 0) {
        lines.push({
          code: 'PROGRAM_FEES',
          description: `${student.name} - Program Fees`,
          quantity: 1,
          unitPrice: Number(priceByStudentId.get(student.id) ?? 0),
          totalPrice: Number(priceByStudentId.get(student.id) ?? 0),
          studentId: student.id,
          itemType: 'FEE',
        });
        continue;
      }

      let priced = false;
      for (const item of orderableItems) {
        const studentPrice = Number(priceByStudentId.get(student.id) ?? 0);
        const unitPrice = priced ? 0 : studentPrice;
        const totalPrice = priced ? 0 : studentPrice;
        priced = true;
        lines.push({
          code: item.itemType === 'KIT' ? 'KIT_ITEM' : 'LEVEL_ITEM',
          description: `${student.name} - ${item.name}`,
          quantity: item.quantity,
          unitPrice,
          totalPrice,
          studentId: student.id,
          inventoryItemId: item.inventoryItemId,
          itemType: item.itemType,
        });
      }
    }

    const first = studentBreakdown[0];

    return {
      franchiseId,
      programId: first?.programId ?? 0,
      levelId: first?.levelId ?? 0,
      isFirstLevel: first?.isFirstLevel ?? false,
      students: studentBreakdown,
      lines,
      totalAmount,
    };
  }

  async previewForInstructors(instructorIds: number[], franchiseId: string) {
    if (!instructorIds?.length) {
      throw new ErrorException('BAD_REQUEST', 'instructorIds required');
    }

    const uniqueIds = [...new Set(instructorIds)];
    const instructors = (await CourseInstructor.findAll({
      where: { id: uniqueIds } as any,
      order: [['id', 'ASC']],
    } as any)) as CourseInstructor[];

    if (instructors.length !== uniqueIds.length) {
      throw new ErrorException('NOT_FOUND', 'One or more instructors not found');
    }
    if (instructors.some((ci) => ci.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Instructor not in franchise');
    }

    // Find active training for each instructor
    const activeTrainings = (await CITraining.findAll({
      where: {
        instructorId: uniqueIds,
        isActive: true,
        isCompleted: false,
      } as any,
      order: [['instructorId', 'ASC']],
    } as any)) as CITraining[];

    const eligibleTrainings = activeTrainings.filter((t) => !t.materialsOrdered);

    const activeByInstructor = new Map<number, CITraining>();
    for (const training of eligibleTrainings) {
      activeByInstructor.set(training.instructorId, training);
    }

    const activeLevelIds = [...new Set(eligibleTrainings.map((t) => t.trainingLevelId))];

    const templates =
      activeLevelIds.length > 0
        ? ((await InventoryCITrainingLevelTemplate.findAll({
            where: { ciTrainingLevelId: activeLevelIds } as any,
            include: [{ association: 'inventoryItem' }],
            order: [['ciTrainingLevelId', 'ASC'], ['inventoryItemId', 'ASC']],
          } as any)) as InventoryCITrainingLevelTemplate[])
        : [];

    const templatesByLevelId = new Map<number, InventoryCITrainingLevelTemplate[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.ciTrainingLevelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.ciTrainingLevelId, bucket);
    }

    const lines: Array<{
      code: string;
      description: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }> = [];

    const instructorById = new Map(instructors.map((ci) => [ci.id, ci]));
    for (const id of uniqueIds) {
      const ci = instructorById.get(id)!;
      const activeTraining = activeByInstructor.get(id);
      if (!activeTraining) continue;

      const levelTemplates = templatesByLevelId.get(activeTraining.trainingLevelId) ?? [];
      for (const template of levelTemplates) {
        lines.push({
          code: 'CI_MATERIALS',
          description: template.inventoryItem?.name ?? `Item ${template.inventoryItemId}`,
          quantity: template.defaultQuantity,
          unitPrice: 0,
          totalPrice: 0,
        });
      }
    }

    return {
      franchiseId,
      instructorIds: uniqueIds,
      lines,
      totalAmount: 0,
    };
  }

  async previewCustomOrder(
    dto: { studentIds: number[]; customItems: Array<{ studentId: number; inventoryItemId: number; quantity: number }> },
    franchiseId: string,
  ) {
    if (!dto.studentIds?.length) {
      throw new ErrorException('BAD_REQUEST', 'studentIds required');
    }

    const uniqueStudentIds = [...new Set(dto.studentIds)];
    const students = (await Student.findAll({
      where: { id: uniqueStudentIds } as any,
      order: [['id', 'ASC']],
    } as any)) as Student[];

    if (students.length !== uniqueStudentIds.length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }
    if (students.some(s => s.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Student not in franchise');
    }

    // Validate all customItems reference students in this order
    const studentIdSet = new Set(uniqueStudentIds);
    if (dto.customItems.some(item => !studentIdSet.has(item.studentId))) {
      throw new ErrorException('BAD_REQUEST', 'customItems contain studentId not in studentIds');
    }

    // Fetch the allowed inventory item IDs (level templates + program kits for the students)
    const levelIds = [...new Set(students.map(s => s.levelId))];
    const programIds = [...new Set(students.map(s => s.programId))];

    const [levelTemplates, programKits] = await Promise.all([
      InventoryLevelTemplate.findAll({
        where: { levelId: { [Op.in]: levelIds } } as any,
      } as any) as Promise<InventoryLevelTemplate[]>,
      ProgramKit.findAll({
        where: { programId: { [Op.in]: programIds }, isActive: true } as any,
      } as any) as Promise<ProgramKit[]>,
    ]);

    const allowedInventoryItemIds = new Set([
      ...levelTemplates.map(t => t.inventoryItemId),
      ...programKits.map(k => k.inventoryItemId),
    ]);

    // Validate custom items are in allowed set
    const invalidItems = dto.customItems.filter(item => !allowedInventoryItemIds.has(item.inventoryItemId));
    if (invalidItems.length > 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Items not available for order: ${[...new Set(invalidItems.map(i => i.inventoryItemId))].join(', ')}`,
      );
    }

    // Fetch prices
    const inventoryItemIds = [...new Set(dto.customItems.map(item => item.inventoryItemId))];
    const inventoryItems = (await InventoryItem.findAll({
      where: { id: { [Op.in]: inventoryItemIds }, isActive: true } as any,
    } as any)) as InventoryItem[];

    const priceById = new Map(inventoryItems.map(item => [item.id, Number(item.unitPrice ?? 0)]));

    const lines = dto.customItems.map(item => ({
      studentId: item.studentId,
      inventoryItemId: item.inventoryItemId,
      quantity: item.quantity,
      unitPrice: priceById.get(item.inventoryItemId) ?? 0,
      totalPrice: (priceById.get(item.inventoryItemId) ?? 0) * item.quantity,
    }));

    return {
      franchiseId,
      lines,
      totalAmount: lines.reduce((sum, line) => sum + line.totalPrice, 0),
    };
  }
}
