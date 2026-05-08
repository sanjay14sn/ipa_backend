import { Injectable } from '@nestjs/common';
import { ErrorException } from '@shared/errors/error-exception';
import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { LevelService } from '@academic-catalog/application/services/level.service';
import { Student } from '../../../students/infrastructure/persistence/student.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITraining } from '@ci-training/infrastructure/persistence/ci-training.model';
import { InventoryCITrainingLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-ci-training-level-template.model';

@Injectable()
export class OrderPricingService {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly levels: LevelService,
  ) {}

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

    const first = students[0];
    const agreementRow =
      await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
        franchiseId,
        first.programId,
      );
    if (!agreementRow) {
      throw new ErrorException(
        'BAD_REQUEST',
        'No signed agreement terms for franchise/program',
      );
    }

    const levelRow = await this.levels.levelFindById(first.levelId);
    if (!levelRow) {
      throw new ErrorException('NOT_FOUND', 'Level not found');
    }

    const isFirstLevel = levelRow.displayOrder === 1;
    const lines = [];
    const months = Math.max(1, Number(levelRow.durationInMonths ?? 1));
    const royaltyTotal = Number(agreementRow.royalty) * months;
    const perStudentFee =
      Number(agreementRow.franchiseFee) +
      Number(agreementRow.monthlyFee) +
      Number(agreementRow.materialCost) +
      royaltyTotal;

    for (const student of students) {
      lines.push({
        code: 'PROGRAM_FEES',
        description: `Program fees (${student.name})`,
        quantity: 1,
        unitPrice: perStudentFee,
        totalPrice: perStudentFee,
      });
    }

    if (isFirstLevel && Number(agreementRow.kitCost) > 0) {
      lines.push({
        code: 'KIT',
        description: 'Starting kit (first level only)',
        quantity: 1,
        unitPrice: Number(agreementRow.kitCost),
        totalPrice: Number(agreementRow.kitCost),
      });
    }

    return {
      franchiseId,
      programId: first.programId,
      levelId: first.levelId,
      isFirstLevel,
      lines,
      totalAmount: lines.reduce((sum, line) => sum + Number(line.totalPrice), 0),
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
}
