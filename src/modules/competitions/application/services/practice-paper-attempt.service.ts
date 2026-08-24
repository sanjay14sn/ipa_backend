import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PaperSectionRule, PaperRulesConfig } from "../dtos/paper-rules.dto";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { PracticePaperMapping } from "../../infrastructure/persistence/practice-paper-mapping.model";
import type { GeneratedPaperQuestion } from "./paper-generation/paper-generation.types";
import {
  findQuestionPaperInMapping,
  questionBelongsToQuestionPaper,
  questionPaperIdMatches,
  resolvePaperConfigForUnlock,
  resolveQuestionPapersForMapping,
} from "./paper-generation/paper-question-papers";
import { StudentPracticePaperUnlockRepository } from "../../infrastructure/repositories/student-practice-paper-unlock.repository";
import { StudentPracticePaperAttemptRepository } from "../../infrastructure/repositories/student-practice-paper-attempt.repository";
import { StudentPracticePaperAttemptSectionRepository } from "../../infrastructure/repositories/student-practice-paper-attempt-section.repository";
import { resolveSectionTimeLimitSeconds } from "./practice-paper-attempt-timing";

function effectiveSectionTime(
  section: PaperSectionRule,
  rules?: Pick<PaperRulesConfig, "sameTime" | "paperTime"> | null,
  sectionCount = 1,
): number {
  return resolveSectionTimeLimitSeconds(section, rules, sectionCount);
}

function answersMatch(expected: number, submitted: number | null): boolean {
  if (submitted == null || !Number.isFinite(submitted)) return false;
  if (Number.isInteger(expected)) {
    return Math.round(submitted) === expected;
  }
  return Math.abs(submitted - expected) < 0.01;
}

@Injectable()
export class PracticePaperAttemptService {
  constructor(
    private readonly unlockRepo: StudentPracticePaperUnlockRepository,
    private readonly attemptRepo: StudentPracticePaperAttemptRepository,
    private readonly sectionRepo: StudentPracticePaperAttemptSectionRepository,
  ) {}

  private async assertStudent(studentId: number, franchiseId: string) {
    const student = await Student.findByPk(studentId);
    if (!student) throw new NotFoundException("Student not found");
    if (student.franchiseId !== franchiseId) {
      throw new ForbiddenException("Student does not belong to this franchise");
    }
    return student;
  }

  private stripQuestionForStudent(question: GeneratedPaperQuestion) {
    return {
      qNo: question.qNo,
      type: question.type,
      rows: question.rows,
      sectionId: question.sectionId,
      sectionName: question.sectionName,
    };
  }

  private filterQuestionsForPaper(
    questions: GeneratedPaperQuestion[],
    paperId: string,
    paperName: string,
    alternateNames: string[] = [],
  ): GeneratedPaperQuestion[] {
    const names = [paperName, ...alternateNames].filter(Boolean);
    return questions.filter(
      (question) =>
        questionPaperIdMatches(question.questionPaperId, paperId) ||
        names.some((name) =>
          questionBelongsToQuestionPaper(
            question as unknown as {
              questionPaperName?: string;
              set?: string;
              [key: string]: unknown;
            },
            name,
          ),
        ),
    );
  }

  private resolveQuestionsForAttempt(
    mapping: PracticePaperMapping,
    paperConfig: { id: string | number; name: string },
    unlock: { questionPaperId: string; questionPaperName: string },
  ): GeneratedPaperQuestion[] {
    const allQuestions = (Array.isArray(mapping.questions)
      ? mapping.questions
      : []) as GeneratedPaperQuestion[];

    const candidateNames = Array.from(
      new Set(
        resolveQuestionPapersForMapping(mapping)
          .map((paper) => paper.name)
          .concat([paperConfig.name, unlock.questionPaperName, "Question Paper 1"]),
      ),
    );

    let paperQuestions = this.filterQuestionsForPaper(
      allQuestions,
      String(paperConfig.id),
      paperConfig.name,
      candidateNames,
    );

    if (paperQuestions.length === 0) {
      paperQuestions = this.filterQuestionsForPaper(
        allQuestions,
        unlock.questionPaperId,
        unlock.questionPaperName,
        candidateNames,
      );
    }

    if (paperQuestions.length === 0 && resolveQuestionPapersForMapping(mapping).length === 1) {
      return allQuestions;
    }

    return paperQuestions;
  }

  private buildSectionPayload(
    paperSections: PaperSectionRule[],
    paperQuestions: GeneratedPaperQuestion[],
    rules?: PaperRulesConfig | null,
  ) {
    const sectionCount = Math.max(paperSections.length, 1);
    const sectionMeta = new Map<string, { sectionId: string; sectionName: string; timeLimitSeconds: number }>();

    for (const section of paperSections) {
      const sectionId = section.id || section.name;
      const timeLimitSeconds = effectiveSectionTime(section, rules, sectionCount);
      sectionMeta.set(sectionId, {
        sectionId,
        sectionName: section.name,
        timeLimitSeconds,
      });
      sectionMeta.set(section.name, {
        sectionId,
        sectionName: section.name,
        timeLimitSeconds,
      });
    }

    const grouped = new Map<
      string,
      {
        sectionId: string;
        sectionName: string;
        timeLimitSeconds: number;
        questions: ReturnType<PracticePaperAttemptService["stripQuestionForStudent"]>[];
      }
    >();

    for (const question of paperQuestions) {
      const meta =
        sectionMeta.get(question.sectionId) ??
        sectionMeta.get(question.sectionName) ?? {
          sectionId: question.sectionId,
          sectionName: question.sectionName,
          timeLimitSeconds: 75,
        };

      const bucket = grouped.get(meta.sectionId) ?? {
        sectionId: meta.sectionId,
        sectionName: meta.sectionName,
        timeLimitSeconds: meta.timeLimitSeconds,
        questions: [],
      };
      bucket.questions.push(this.stripQuestionForStudent(question));
      grouped.set(meta.sectionId, bucket);
    }

    const orderedSectionIds = paperSections.map((section) => section.id || section.name);
    const sections = orderedSectionIds
      .map((sectionId) => grouped.get(sectionId))
      .filter((section): section is NonNullable<typeof section> => !!section && section.questions.length > 0);

    if (sections.length === 0) {
      return Array.from(grouped.values()).map((section) => ({
        ...section,
        questions: section.questions.sort((a, b) => a.qNo - b.qNo),
      }));
    }

    return sections.map((section) => ({
      ...section,
      questions: section.questions.sort((a, b) => a.qNo - b.qNo),
    }));
  }

  async startAttempt(
    studentId: number,
    franchiseId: string,
    mappingId: number,
    questionPaperId: string,
  ) {
    await this.assertStudent(studentId, franchiseId);

    const unlock = await this.unlockRepo.findUnlock(studentId, mappingId, questionPaperId);
    if (!unlock) {
      throw new ForbiddenException("Question paper is not unlocked for this student");
    }

    const inProgress = await this.attemptRepo.findInProgressForPaper(
      studentId,
      mappingId,
      questionPaperId,
    );
    if (inProgress) {
      throw new BadRequestException(
        "An attempt is already in progress for this question paper",
      );
    }

    const mapping = await PracticePaperMapping.findByPk(mappingId);
    if (!mapping) throw new NotFoundException("Practice paper mapping not found");

    const paperConfig = resolvePaperConfigForUnlock(mapping, unlock);

    const allQuestions = (Array.isArray(mapping.questions)
      ? mapping.questions
      : []) as GeneratedPaperQuestion[];

    if (allQuestions.length === 0) {
      throw new BadRequestException(
        "Questions have not been generated for this mapping yet. Please contact your franchise.",
      );
    }

    const paperQuestions = this.resolveQuestionsForAttempt(mapping, paperConfig, unlock);

    if (paperQuestions.length === 0) {
      throw new BadRequestException(
        "No questions found for this question paper. Regenerate questions in admin.",
      );
    }

    const sections = this.buildSectionPayload(
      paperConfig.sections ?? [],
      paperQuestions,
      (mapping.rules ?? null) as PaperRulesConfig | null,
    );
    const maxScore = paperQuestions.length;

    const attempt = await this.attemptRepo.createAttempt({
      studentId,
      mappingId,
      questionPaperId: String(questionPaperId),
      questionPaperName: paperConfig.name,
      status: "IN_PROGRESS",
      startedAt: new Date(),
      completedAt: null,
      totalScore: 0,
      maxScore,
    });

    return {
      attemptId: attempt.id,
      questionPaper: { id: String(paperConfig.id), name: paperConfig.name },
      sections: sections.map(({ sectionId, sectionName, timeLimitSeconds, questions }) => ({
        sectionId,
        sectionName,
        timeLimitSeconds,
        questions: questions.map(({ qNo, type, rows }) => ({ qNo, type, rows })),
      })),
    };
  }

  async submitSection(
    studentId: number,
    franchiseId: string,
    attemptId: number,
    sectionId: string,
    answers: Array<{ qNo: number; value: number | null }>,
  ) {
    await this.assertStudent(studentId, franchiseId);

    const attempt = await this.attemptRepo.findByIdForStudent(attemptId, studentId);
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status !== "IN_PROGRESS") {
      throw new BadRequestException("Attempt is already completed");
    }

    const existing = await this.sectionRepo.findByAttemptAndSection(attemptId, sectionId);
    if (existing) {
      throw new BadRequestException("Section already submitted");
    }

    const mapping = await PracticePaperMapping.findByPk(attempt.mappingId);
    if (!mapping) throw new NotFoundException("Practice paper mapping not found");

    const unlock = await this.unlockRepo.findUnlock(
      studentId,
      attempt.mappingId,
      attempt.questionPaperId,
    );
    const paperConfig = unlock
      ? resolvePaperConfigForUnlock(mapping, unlock)
      : findQuestionPaperInMapping(mapping, { questionPaperId: attempt.questionPaperId });
    if (!paperConfig) {
      throw new NotFoundException("Question paper config not found");
    }

    const allQuestions = (Array.isArray(mapping.questions)
      ? mapping.questions
      : []) as GeneratedPaperQuestion[];

    const paperQuestions = unlock
      ? this.resolveQuestionsForAttempt(mapping, paperConfig, unlock)
      : this.filterQuestionsForPaper(
          allQuestions,
          attempt.questionPaperId,
          paperConfig.name,
        );

    const sectionQuestions = paperQuestions.filter(
      (question) => question.sectionId === sectionId || question.sectionName === sectionId,
    );

    const sectionRule = (paperConfig.sections ?? []).find(
      (section) => (section.id || section.name) === sectionId || section.name === sectionId,
    );

    const answerMap = new Map(answers.map((entry) => [entry.qNo, entry.value]));
    const scoredAnswers = sectionQuestions.map((question) => {
      const submitted = answerMap.get(question.qNo) ?? null;
      const correct = answersMatch(question.answer, submitted);
      return { qNo: question.qNo, value: submitted, correct };
    });

    const score = scoredAnswers.filter((entry) => entry.correct).length;
    const maxScore = sectionQuestions.length;

    const paperSections = paperConfig.sections ?? [];
    const rules = (mapping.rules ?? null) as PaperRulesConfig | null;
    const sectionCount = Math.max(paperSections.length, 1);

    const sectionRow = await this.sectionRepo.createSection({
      attemptId,
      sectionId,
      sectionName: sectionRule?.name ?? sectionQuestions[0]?.sectionName ?? sectionId,
      timeLimitSeconds: sectionRule
        ? effectiveSectionTime(sectionRule, rules, sectionCount)
        : 75,
      score,
      maxScore,
      answers: scoredAnswers,
      submittedAt: new Date(),
    });

    return {
      section: {
        sectionId: sectionRow.sectionId,
        sectionName: sectionRow.sectionName,
        score: sectionRow.score,
        maxScore: sectionRow.maxScore,
      },
    };
  }

  async completeAttempt(studentId: number, franchiseId: string, attemptId: number) {
    await this.assertStudent(studentId, franchiseId);

    const attempt = await this.attemptRepo.findByIdForStudent(attemptId, studentId);
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status === "COMPLETED") {
      return this.buildAttemptSummary(attempt.id);
    }

    const sections = await this.sectionRepo.listByAttemptId(attemptId);
    const totalScore = sections.reduce((sum, row) => sum + row.score, 0);
    const maxScore = sections.reduce((sum, row) => sum + row.maxScore, 0);

    attempt.status = "COMPLETED";
    attempt.completedAt = new Date();
    attempt.totalScore = totalScore;
    attempt.maxScore = maxScore > 0 ? maxScore : attempt.maxScore;
    await attempt.save();

    return this.buildAttemptSummary(attempt.id);
  }

  async listAttempts(
    studentId: number,
    franchiseId: string,
    filters?: { questionPaperId?: string; mappingId?: number },
  ) {
    await this.assertStudent(studentId, franchiseId);
    const attempts = await this.attemptRepo.listByStudent(studentId, {
      mappingId: filters?.mappingId,
      questionPaperId: filters?.questionPaperId,
      status: "COMPLETED",
    });

    return attempts.map((attempt) => ({
      id: attempt.id,
      mappingId: attempt.mappingId,
      questionPaperId: attempt.questionPaperId,
      questionPaperName: attempt.questionPaperName,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      completedAt: attempt.completedAt,
    }));
  }

  private async buildAttemptSummary(attemptId: number) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new NotFoundException("Attempt not found");
    const sections = await this.sectionRepo.listByAttemptId(attemptId);

    return {
      attemptId: attempt.id,
      questionPaper: {
        id: attempt.questionPaperId,
        name: attempt.questionPaperName,
      },
      status: attempt.status,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      completedAt: attempt.completedAt,
      sections: sections.map((row) => ({
        sectionId: row.sectionId,
        sectionName: row.sectionName,
        score: row.score,
        maxScore: row.maxScore,
      })),
    };
  }
}
