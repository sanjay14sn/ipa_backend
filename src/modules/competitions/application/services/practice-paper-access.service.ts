import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Op } from "@sequelize/core";
import { TransactionService } from "../../../../infrastructure/database/transaction.service";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { StudentLevelCertificate } from "../../../students/infrastructure/persistence/student-level-certificate.model";
import { PracticePaperMapping } from "../../infrastructure/persistence/practice-paper-mapping.model";
import { StudentPracticePaperBalanceRepository } from "../../infrastructure/repositories/student-practice-paper-balance.repository";
import { StudentPracticePaperUnlockRepository } from "../../infrastructure/repositories/student-practice-paper-unlock.repository";
import { StudentPracticePaperAttemptRepository } from "../../infrastructure/repositories/student-practice-paper-attempt.repository";
import { StudentPracticePaperPurchaseRepository } from "../../infrastructure/repositories/student-practice-paper-purchase.repository";
import { resolveQuestionPapersForMapping } from "./paper-generation/paper-question-papers";

function computeStudentLevelMonth(
  dateOfJoining: string | null | undefined,
  durationInMonths: number | null | undefined,
): number | null {
  if (!dateOfJoining || !durationInMonths || durationInMonths <= 0) return null;
  const joined = new Date(dateOfJoining);
  if (Number.isNaN(joined.getTime())) return null;
  const now = new Date();
  const months =
    (now.getFullYear() - joined.getFullYear()) * 12 +
    (now.getMonth() - joined.getMonth());
  const monthInLevel = (Math.max(months, 0) % durationInMonths) + 1;
  return Math.min(monthInLevel, durationInMonths);
}

@Injectable()
export class PracticePaperAccessService {
  constructor(
    private readonly balanceRepo: StudentPracticePaperBalanceRepository,
    private readonly unlockRepo: StudentPracticePaperUnlockRepository,
    private readonly attemptRepo: StudentPracticePaperAttemptRepository,
    private readonly purchaseRepo: StudentPracticePaperPurchaseRepository,
    private readonly transactionService: TransactionService,
  ) {}

  private async loadStudentWithLevel(studentId: number) {
    const student = await Student.findByPk(studentId, {
      include: [
        {
          association: "level",
          include: [{ association: "stream", attributes: ["id", "name"] }],
        },
      ],
    });
    if (!student) throw new NotFoundException("Student not found");
    return student;
  }

  private async assertStudentAccess(studentId: number, franchiseId: string) {
    const student = await this.loadStudentWithLevel(studentId);
    if (student.franchiseId !== franchiseId) {
      throw new ForbiddenException("Student does not belong to this franchise");
    }
    return student;
  }

  private async resolveCompletedLevelName(studentId: number): Promise<string | null> {
    const certificate = await StudentLevelCertificate.findOne({
      where: { studentId },
      include: [{ model: Level, as: "level", attributes: ["name"] }],
      order: [["createdAt", "DESC"]],
    });
    return certificate?.level?.name ?? null;
  }

  async resolveMappingForStudent(studentId: number, franchiseId: string) {
    const student = await this.assertStudentAccess(studentId, franchiseId);
    const streamName = student.level?.stream?.name;
    const currentLevelName = student.level?.name;
    if (!streamName || !currentLevelName) {
      throw new BadRequestException("Student stream or level is not configured");
    }

    const completedLevelName = await this.resolveCompletedLevelName(studentId);
    const month = computeStudentLevelMonth(
      student.dateOfJoining,
      student.level?.durationInMonths,
    );

    const candidates = await PracticePaperMapping.findAll({
      where: {
        stream: streamName,
        [Op.or]: [
          { level: currentLevelName, levelMatchMode: "at_level" },
          { level: currentLevelName, levelMatchMode: "completed_level" },
          ...(completedLevelName && completedLevelName !== currentLevelName
            ? [{ level: completedLevelName, levelMatchMode: "completed_level" }]
            : []),
        ],
      },
      order: [["id", "ASC"]],
    });

    const atLevel = candidates.find(
      (row) =>
        row.levelMatchMode === "at_level" &&
        row.level === currentLevelName &&
        (row.month == null || row.month === month),
    );
    const completedLevel = candidates.find(
      (row) =>
        row.levelMatchMode === "completed_level" &&
        row.level === (completedLevelName ?? currentLevelName),
    );

    const mapping = atLevel ?? completedLevel ?? candidates[0] ?? null;
    if (!mapping) {
      throw new NotFoundException("No practice paper mapping found for this student");
    }

    const questionPapers = resolveQuestionPapersForMapping(mapping);
    return {
      mapping,
      questionPapers,
      studentContext: {
        stream: streamName,
        currentLevel: currentLevelName,
        completedLevel: completedLevelName,
        month,
      },
    };
  }

  private async reconcileUnlocksFromPurchases(studentId: number, franchiseId: string) {
    const purchases = await this.purchaseRepo.listByStudentId(studentId);
    const completedCredits = purchases
      .filter((purchase) => purchase.paymentStatus === "COMPLETED")
      .reduce((sum, purchase) => sum + Number(purchase.creditsGranted), 0);
    if (completedCredits <= 0) {
      return;
    }

    const unlocks = await this.unlockRepo.listByStudentId(studentId);
    const pendingUnlocks = completedCredits - unlocks.length;
    if (pendingUnlocks <= 0) {
      return;
    }

    const latestPurchase = purchases.find((purchase) => purchase.paymentStatus === "COMPLETED");
    await this.autoUnlockNextPapers(
      studentId,
      franchiseId,
      pendingUnlocks,
      latestPurchase?.id,
    );
  }

  async getStudentAccess(studentId: number, franchiseId: string) {
    await this.assertStudentAccess(studentId, franchiseId);
    await this.reconcileUnlocksFromPurchases(studentId, franchiseId);
    const balance = await this.balanceRepo.getOrCreateForStudent(studentId);
    const unlocks = await this.unlockRepo.listByStudentId(studentId);

    let mappingInfo: Awaited<ReturnType<PracticePaperAccessService["resolveMappingForStudent"]>> | null =
      null;
    let mappingError: string | null = null;
    try {
      mappingInfo = await this.resolveMappingForStudent(studentId, franchiseId);
    } catch (error) {
      mappingInfo = null;
      mappingError =
        error instanceof Error ? error.message : "No practice paper mapping found for this student";
    }

    const unlockedIds = new Set(
      unlocks.map((row) => `${row.mappingId}:${row.questionPaperId}`),
    );

    const completedAttempts = mappingInfo
      ? await this.attemptRepo.listByStudent(studentId, {
          mappingId: mappingInfo.mapping.id,
          status: "COMPLETED",
        })
      : [];

    const latestAttemptByPaper = new Map<string, (typeof completedAttempts)[number]>();
    for (const attempt of completedAttempts) {
      const key = String(attempt.questionPaperId);
      if (!latestAttemptByPaper.has(key)) {
        latestAttemptByPaper.set(key, attempt);
      }
    }

    let availableQuestionPapers =
      mappingInfo?.questionPapers.map((paper) => {
        const latest = latestAttemptByPaper.get(String(paper.id));
        return {
          id: String(paper.id),
          name: paper.name,
          unlocked: unlockedIds.has(`${mappingInfo!.mapping.id}:${String(paper.id)}`),
          lastScore: latest?.totalScore ?? null,
          lastMaxScore: latest?.maxScore ?? null,
        };
      }) ?? [];

    if (availableQuestionPapers.length === 0 && unlocks.length > 0) {
      availableQuestionPapers = unlocks.map((row) => {
        const latest = latestAttemptByPaper.get(String(row.questionPaperId));
        return {
          id: String(row.questionPaperId),
          name: row.questionPaperName,
          unlocked: true,
          lastScore: latest?.totalScore ?? null,
          lastMaxScore: latest?.maxScore ?? null,
        };
      });
    }

    const nextQuestionPaper =
      availableQuestionPapers.find((paper) => !paper.unlocked) ?? null;

    const purchases = await this.purchaseRepo.listByStudentId(studentId);
    const hasPurchased = purchases.some((purchase) => purchase.paymentStatus === "COMPLETED");
    const purchasedPlanIds = purchases
      .filter((purchase) => purchase.paymentStatus === "COMPLETED" && purchase.planId != null)
      .map((purchase) => purchase.planId as number);

    return {
      remainingCredits: balance.remainingCredits,
      unlocks,
      hasPurchased,
      purchasedPlanIds,
      mapping: mappingInfo
        ? {
            id: mappingInfo.mapping.id,
            paper: mappingInfo.mapping.paper,
            stream: mappingInfo.mapping.stream,
            level: mappingInfo.mapping.level,
            levelMatchMode: mappingInfo.mapping.levelMatchMode,
          }
        : null,
      studentContext: mappingInfo?.studentContext ?? null,
      questionPapers: availableQuestionPapers,
      nextQuestionPaper,
      canUnlock: balance.remainingCredits > 0 && !!nextQuestionPaper,
      mappingError,
    };
  }

  async unlockNextQuestionPaper(studentId: number, franchiseId: string) {
    const access = await this.getStudentAccess(studentId, franchiseId);
    if (!access.mapping || !access.nextQuestionPaper) {
      throw new BadRequestException("No question papers available to unlock");
    }
    if (access.remainingCredits <= 0) {
      throw new BadRequestException("Insufficient practice paper credits");
    }

    const mappingId = access.mapping.id;
    const questionPaperId = access.nextQuestionPaper.id;
    const questionPaperName = access.nextQuestionPaper.name;

    const unlock = await this.transactionService.run(async (transaction) => {
      await this.balanceRepo.consumeCredit(studentId, transaction);
      return this.unlockRepo.createUnlock(
        {
          studentId,
          mappingId,
          questionPaperId,
          questionPaperName,
          unlockedAt: new Date(),
        },
        transaction,
      );
    });

    const updatedAccess = await this.getStudentAccess(studentId, franchiseId);
    return { unlock, access: updatedAccess };
  }

  async autoUnlockNextPapers(
    studentId: number,
    franchiseId: string,
    count: number,
    purchaseId?: number,
    transaction?: import("@sequelize/core").Transaction,
  ): Promise<{
    unlockedCount: number;
    unlocks: Awaited<ReturnType<StudentPracticePaperUnlockRepository["createUnlock"]>>[];
    warning?: string | null;
  }> {
    if (count <= 0) {
      return { unlockedCount: 0, unlocks: [], warning: null };
    }

    const runUnlock = async (tx: import("@sequelize/core").Transaction) => {
      let mappingInfo: Awaited<ReturnType<PracticePaperAccessService["resolveMappingForStudent"]>>;
      try {
        mappingInfo = await this.resolveMappingForStudent(studentId, franchiseId);
      } catch (error) {
        return {
          unlockedCount: 0,
          unlocks: [],
          warning:
            error instanceof Error
              ? error.message
              : "No practice paper mapping found for this student",
        };
      }

      const existingUnlocks = await this.unlockRepo.listByStudentAndMapping(
        studentId,
        mappingInfo.mapping.id,
        tx,
      );
      const unlockedIds = new Set(existingUnlocks.map((row) => String(row.questionPaperId)));

      const papersToUnlock = mappingInfo.questionPapers.filter(
        (paper) => !unlockedIds.has(String(paper.id)),
      );

      const unlocks: Awaited<ReturnType<StudentPracticePaperUnlockRepository["createUnlock"]>>[] = [];
      const limit = Math.min(count, papersToUnlock.length);

      for (let i = 0; i < limit; i += 1) {
        const paper = papersToUnlock[i];
        const unlock = await this.unlockRepo.createUnlock(
          {
            studentId,
            purchaseId: purchaseId ?? null,
            mappingId: mappingInfo.mapping.id,
            questionPaperId: String(paper.id),
            questionPaperName: paper.name,
            unlockedAt: new Date(),
          },
          tx,
        );
        unlocks.push(unlock);
      }

      return { unlockedCount: unlocks.length, unlocks, warning: null as string | null };
    };

    if (transaction) {
      return runUnlock(transaction);
    }

    return this.transactionService.run(runUnlock);
  }
}
