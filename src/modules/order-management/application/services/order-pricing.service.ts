import { Injectable } from '@nestjs/common';
import { ErrorException } from '@shared/errors/error-exception';
import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { LevelService } from '@academic-catalog/application/services/level.service';
import { Student } from '../../../../contexts/students/infrastructure/persistence/student.model';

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
}
