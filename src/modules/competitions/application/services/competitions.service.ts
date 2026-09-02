import { Injectable, Inject, NotFoundException, BadRequestException } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Op } from "@sequelize/core";
import { CreateCompetitionDto, assertClosingBeforeCompetitionDate } from "../dtos/create-competition.dto";
import { RegisterStudentDto } from "../dtos/register-student.dto";
import { Competition } from "../../infrastructure/persistence/competition.model";
import { FranchiseCompetition } from "../../infrastructure/persistence/franchise-competition.model";
import { StudentCompetitionRegistration } from "../../infrastructure/persistence/student-competition-registration.model";
import { CertificateRequest } from "../../infrastructure/persistence/certificate-request.model";
import { PracticePaperMapping } from "../../infrastructure/persistence/practice-paper-mapping.model";
import type { PaperRulesConfig } from "../dtos/paper-rules.dto";
import {
  generateQuestionsFromPaperRules,
  nextRuleVersion,
  stampRulesWithVersion,
} from "./paper-question-generator.service";
import { repairPaperRulesForGeneration } from "./paper-generation/paper-generation-capacity";
import { resolveQuestionPapers, normalizePaperRulesFromSharedSections, questionPaperIdMatches, questionPaperNameMatches, questionBelongsToQuestionPaper, findQuestionPaperInRules } from "./paper-generation/paper-question-papers";
import { StudentLevelCertificate } from "../../../students/infrastructure/persistence/student-level-certificate.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";
import { Program } from "../../../academic-catalog/infrastructure/persistence/program.model";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { RazorpayGateway } from "../../../billing/infrastructure/gateways/razorpay.gateway";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { CompetitionCreatedEvent } from "../events/competition-created.event";
import { ProgramRepository } from "../../../academic-catalog/infrastructure/repositories/program.repository";
import { StreamRepository } from "../../../academic-catalog/infrastructure/repositories/stream.repository";
import { LevelRepository } from "../../../academic-catalog/infrastructure/repositories/level.repository";
import {
  buildPracticePaperMappingSortIndex,
  sortPracticePaperMappings,
} from "./practice-paper-mapping-order";

@Injectable()
export class CompetitionsService {
  constructor(
    @Inject("SEQUELIZE") private readonly sequelize: any,
    private readonly razorpayGateway: RazorpayGateway,
    private readonly eventEmitter: EventEmitter2,
    private readonly programRepo: ProgramRepository,
    private readonly streamRepo: StreamRepository,
    private readonly levelRepo: LevelRepository,
  ) { }

  private validateCompetitionDates(
    closingDate: string,
    competitionDate?: string | null,
  ): void {
    try {
      assertClosingBeforeCompetitionDate(closingDate, competitionDate);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Invalid competition dates",
      );
    }
  }

  private parseDateOnly(value: Date | string): number {
    const iso = value instanceof Date ? value.toISOString() : value;
    const day = iso.split("T")[0];
    return new Date(`${day}T00:00:00.000Z`).getTime();
  }

  private assertFranchiseClosingDate(
    franchiseClosingDate: string,
    adminClosingDate: Date,
  ): void {
    const franchiseMs = this.parseDateOnly(franchiseClosingDate);
    const adminMs = this.parseDateOnly(adminClosingDate);
    const todayMs = this.parseDateOnly(new Date().toISOString());

    if (franchiseMs > adminMs) {
      throw new BadRequestException(
        "Your centre closing date cannot be after the head office closing date.",
      );
    }
    if (franchiseMs < todayMs) {
      throw new BadRequestException(
        "Your centre closing date cannot be in the past.",
      );
    }
  }

  private getEffectiveClosingDate(
    competition: Competition,
    franchiseSetting?: FranchiseCompetition | null,
  ): Date {
    if (franchiseSetting?.franchiseClosingDate) {
      return new Date(`${franchiseSetting.franchiseClosingDate}T23:59:59.999Z`);
    }
    return competition.closingDate;
  }

  private assertRegistrationOpen(
    competition: Competition,
    franchiseSetting?: FranchiseCompetition | null,
  ): void {
    const effectiveClosing = this.getEffectiveClosingDate(
      competition,
      franchiseSetting,
    );
    if (new Date() > effectiveClosing) {
      throw new BadRequestException(
        "Registration has closed for this competition at your centre.",
      );
    }
  }

  private mapFranchiseCompetitionItem(
    comp: Competition,
    settings?: FranchiseCompetition | null,
    extras: Record<string, unknown> = {},
  ) {
    const adminClosingDate = comp.closingDate;
    const franchiseClosingDate = settings?.franchiseClosingDate ?? null;
    const effectiveClosingDate =
      franchiseClosingDate != null
        ? new Date(`${franchiseClosingDate}T23:59:59.999Z`)
        : adminClosingDate;

    return {
      ...comp.toJSON(),
      adminClosingDate,
      franchiseClosingDate,
      effectiveClosingDate,
      franchiseMarkup: settings?.markupFee || 0,
      franchiseMarkupBreakdown: settings?.markupBreakdown || [],
      isApprovedByFranchise: settings?.isApproved || false,
      ...extras,
    };
  }

  async createCompetition(dto: CreateCompetitionDto, adminId: number) {
    this.validateCompetitionDates(dto.closingDate, dto.competitionDate);
    const comp = await Competition.create({
      title: dto.title,
      description: dto.description || null,
      baseFee: dto.baseFee,
      closingDate: new Date(dto.closingDate),
      competitionDate: dto.competitionDate ? new Date(dto.competitionDate) : null,
      type: dto.type,
      bothDiscountAmount: dto.bothDiscountAmount || 0,
      practicePaperCost: dto.practicePaperCost || 0,
      practicePaperCount: dto.practicePaperCount ?? 0,
      status: dto.status || "ACTIVE",
      venue: dto.venue || null,
      eligibility: dto.eligibility || [],
      franchiseBenefit: dto.franchiseBenefit ?? null,
      createdBy: adminId,
    });

    this.eventEmitter.emit(
      "competition.created",
      new CompetitionCreatedEvent(comp.id, comp.title, Number(comp.baseFee), comp.closingDate)
    );

    return comp;
  }

  async getAllCompetitions() {
    return Competition.findAll({
      order: [["createdAt", "DESC"]],
    });
  }

  async getCompetitionById(id: number) {
    const comp = await Competition.findByPk(id);
    if (!comp) {
      throw new NotFoundException("Competition not found");
    }
    return comp;
  }

  async updateCompetition(id: number, dto: CreateCompetitionDto, adminId: number) {
    const comp = await this.getCompetitionById(id);
    this.validateCompetitionDates(dto.closingDate, dto.competitionDate);

    await comp.update({
      title: dto.title,
      description: dto.description || null,
      baseFee: dto.baseFee,
      closingDate: new Date(dto.closingDate),
      competitionDate: dto.competitionDate ? new Date(dto.competitionDate) : null,
      type: dto.type,
      bothDiscountAmount: dto.bothDiscountAmount || 0,
      practicePaperCost: dto.practicePaperCost || 0,
      practicePaperCount: dto.practicePaperCount ?? 0,
      status: dto.status || comp.status,
      venue: dto.venue || null,
      eligibility: dto.eligibility || [],
      franchiseBenefit: dto.franchiseBenefit ?? null,
      // updatedBy could be added if the model supports it
    });

    return comp;
  }

  async deleteCompetition(id: number) {
    const comp = await this.getCompetitionById(id);
    await comp.destroy();
    return { success: true, message: "Competition deleted successfully" };
  }

  // Franchisee endpoints
  async getFranchiseCompetitions(
    franchiseId: string,
    page: number = 1,
    limit: number = 10,
    approvedOnly: boolean = false,
    studentId?: number
  ) {
    const offset = (page - 1) * limit;

    const franchiseSettings = await FranchiseCompetition.findAll({
      where: approvedOnly ? { franchiseId, isApproved: true } : { franchiseId },
    });

    const whereClause: any = { status: { [Op.in]: ["ACTIVE", "CLOSED"] } };

    if (approvedOnly) {
      const approvedIds = franchiseSettings.map((fc) => fc.competitionId);
      if (approvedIds.length === 0) {
        return { items: [], total: 0, page, totalPages: 0 };
      }
      whereClause.id = { [Op.in]: approvedIds };
    }

    const { count, rows: competitions } = await Competition.findAndCountAll({
      where: whereClause,
      order: [["createdAt", "DESC"]],
      limit,
      offset
    });

    // If studentId provided, fetch all registrations for this student to determine isRegistered
    let studentRegistrations: any[] = [];
    if (studentId) {
      studentRegistrations = await StudentCompetitionRegistration.findAll({
        where: { studentId }
      });
    }

    return {
      items: competitions.map((comp) => {
        const settings = franchiseSettings.find((s) => s.competitionId === comp.id);
        const isRegistered = studentRegistrations.some((r) => r.competitionId === comp.id);
        return this.mapFranchiseCompetitionItem(comp, settings, { isRegistered });
      }),
      total: count,
      page,
      totalPages: Math.ceil(count / limit)
    };
  }


  async getAdminCompetitionRegistrations(competitionId: number) {
    const competition = await Competition.findByPk(competitionId);
    if (!competition) throw new NotFoundException("Competition not found");

    const registrations = await StudentCompetitionRegistration.findAll({
      where: {
        competitionId,
        paymentStatus: "COMPLETED"
      },
      include: [
        {
          model: Student,
          as: "student",
          include: [
            {
              model: Level,
              as: "level",
              include: [{ model: Stream, as: "stream" }]
            }
          ]
        },
        {
          model: Franchise,
          as: "franchise",
          attributes: ["id", "name"]
        },
        {
          model: Level,
          as: "completedLevel",
          attributes: ["id", "name"]
        }
      ],
      order: [["createdAt", "DESC"]]
    });

    return registrations;
  }

  async getFranchiseCompetitionStudents(franchiseId: string, competitionId: number) {
    const competition = await Competition.findByPk(competitionId, {
      attributes: [
        "id",
        "title",
        "baseFee",
        "franchiseBenefit",
        "bothDiscountAmount",
        "practicePaperCost",
        "closingDate",
        "competitionDate",
      ],
    });
    if (!competition) throw new NotFoundException("Competition not found");

    const franchiseSetting = await FranchiseCompetition.findOne({
      where: { franchiseId, competitionId },
    });

    const registrations = await StudentCompetitionRegistration.findAll({
      where: { franchiseId, competitionId },
      include: [
        {
          model: Student,
          as: "student",
          include: [
            {
              model: Level,
              as: "level",
              include: [{ model: Stream, as: "stream" }]
            },
          ]
        },
        { model: Level, as: "completedLevel" }
      ],
      order: [["createdAt", "DESC"]]
    });

    // Match DB unique key (studentId, competitionId); REJECTED requests can be resubmitted.
    const studentIds = registrations.map((r) => r.studentId);
    const existingRequests =
      studentIds.length === 0
        ? []
        : await CertificateRequest.findAll({
            where: {
              competitionId,
              studentId: { [Op.in]: studentIds },
              status: { [Op.in]: ["PENDING", "APPROVED"] },
            },
            attributes: ["studentId"],
          });
    const requestedStudentIds = new Set(existingRequests.map((r) => r.studentId));

    const mappedRegistrations = registrations.map((r) => {
      const json = r.toJSON();
      return {
        ...json,
        hasCertificateRequest: requestedStudentIds.has(r.studentId),
      };
    });

    return {
      result: mappedRegistrations,
      keyId: this.razorpayGateway.getKeyId(),
      competition,
      franchiseClosingDate: franchiseSetting?.franchiseClosingDate ?? null,
      adminClosingDate: competition.closingDate,
    };
  }

  async approveCompetitionForFranchise(
    franchiseId: string,
    competitionId: number,
    markupFee: number,
    markupBreakdown: any[],
    franchiseClosingDate: string,
    userId: number,
  ) {
    const competition = await Competition.findByPk(competitionId);
    if (!competition) throw new NotFoundException("Competition not found");

    this.assertFranchiseClosingDate(franchiseClosingDate, competition.closingDate);

    const [record] = await FranchiseCompetition.findOrCreate({
      where: { franchiseId, competitionId },
      defaults: {
        franchiseId,
        competitionId,
        markupFee,
        markupBreakdown: markupBreakdown || [],
        franchiseClosingDate,
        isApproved: true,
        createdBy: userId,
      }
    });

    if (record) {
      record.markupFee = markupFee;
      record.markupBreakdown = markupBreakdown || [];
      record.franchiseClosingDate = franchiseClosingDate;
      record.isApproved = true;
      record.updatedBy = userId;
      await record.save();
    }

    return record;
  }

  async getStudentCertificateData(studentId: number, franchiseId: string) {
    // Fetch the latest certificate for this student at this franchise
    const certificates = await StudentLevelCertificate.findAll({
      where: { studentId },
      include: [{ model: Level, as: "level" }],
      order: [["createdAt", "DESC"]],
      limit: 1,
    });

    if (certificates.length === 0) {
      throw new NotFoundException("No certificate found for this student.");
    }

    const latestCert = certificates[0];
    return {
      studentId: latestCert.studentId,
      completedLevelId: latestCert.levelId,
      completedLevelName: latestCert.level?.name || "Unknown",
      marks: latestCert.marks,
      issueDate: latestCert.certificateIssuedAt,
    };
  }

  private computeFranchisePayableFee(
    competition: Competition,
    opts: { typeSelected?: string; includePracticePaper?: boolean } = {},
  ): number {
    let totalFee = parseFloat(competition.baseFee.toString());

    if (opts.typeSelected === "BOTH") {
      totalFee -= parseFloat(competition.bothDiscountAmount.toString());
    }

    if (opts.includePracticePaper) {
      totalFee += parseFloat(competition.practicePaperCost.toString());
    }

    const franchiseBenefit = parseFloat(
      competition.franchiseBenefit?.toString() || "0",
    );
    if (franchiseBenefit > 0) {
      totalFee = Math.max(0, totalFee - franchiseBenefit);
    }

    return totalFee;
  }

  async registerStudent(dto: RegisterStudentDto, franchiseId: string, userId: number) {
    const competition = await Competition.findByPk(dto.competitionId);
    if (!competition) throw new NotFoundException("Competition not found");

    // Check for duplicate registration
    const existing = await StudentCompetitionRegistration.findOne({
      where: { studentId: dto.studentId, competitionId: dto.competitionId }
    });
    if (existing) {
      throw new BadRequestException("This student is already registered for this competition.");
    }

    const franchiseComp = await FranchiseCompetition.findOne({
      where: { competitionId: dto.competitionId, franchiseId }
    });

    if (!franchiseComp || !franchiseComp.isApproved) {
      throw new Error("Franchise has not approved this competition");
    }

    this.assertRegistrationOpen(competition, franchiseComp);

    // Franchise pays head office: base (+/- mode/practice adjustments) minus franchise benefit.
    const totalFee = this.computeFranchisePayableFee(competition, {
      typeSelected: dto.typeSelected,
      includePracticePaper: dto.includePracticePaper,
    });

    // Get snapshot of completed level
    const certData = await this.getStudentCertificateData(dto.studentId, franchiseId).catch(() => null);

    // Create Razorpay Order if fee > 0
    let razorpayOrderId = null;
    if (totalFee > 0) {
      const receipt = `comp_reg_${dto.studentId}_${Date.now()}`;
      const amountPaise = Math.round(totalFee * 100);
      const rzOrder = await this.razorpayGateway.createOrder(amountPaise, "INR", receipt, {
        studentId: String(dto.studentId),
        competitionId: String(dto.competitionId),
      });
      razorpayOrderId = rzOrder.id;
    }

    const registration = await StudentCompetitionRegistration.create({
      studentId: dto.studentId,
      franchiseId,
      competitionId: dto.competitionId,
      registrationDate: new Date(),
      typeSelected: dto.typeSelected,
      includePracticePaper: dto.includePracticePaper || false,
      totalFeePaid: totalFee,
      paymentStatus: totalFee > 0 ? "PENDING" : "COMPLETED",
      completedLevelId: certData?.completedLevelId || null,
      razorpayOrderId,
      createdBy: userId,
    });

    return {
      registration,
      razorpayOrderId,
      amount: totalFee,
      keyId: this.razorpayGateway.getKeyId(),
    };
  }

  async verifyPayment(razorpayOrderId: string, razorpayPaymentId: string, signature: string) {
    const isValid = this.razorpayGateway.verifySignature(razorpayOrderId, razorpayPaymentId, signature);
    if (!isValid) throw new Error("Invalid signature");

    const registrations = await StudentCompetitionRegistration.findAll({ where: { razorpayOrderId } });
    if (registrations.length === 0) throw new NotFoundException("Registrations not found");

    for (const registration of registrations) {
      registration.paymentStatus = "COMPLETED";
      registration.razorpayPaymentId = razorpayPaymentId;
      await registration.save();
    }

    return { success: true };
  }

  async createBulkPaymentOrder(registrationIds: number[], franchiseId: string) {
    const registrations = await StudentCompetitionRegistration.findAll({
      where: {
        id: registrationIds,
        franchiseId,
        paymentStatus: "PENDING"
      }
    });

    if (registrations.length === 0) {
      throw new Error("No valid pending registrations selected.");
    }

    let totalAmount = 0;
    for (const reg of registrations) {
      totalAmount += parseFloat(reg.totalFeePaid.toString());
    }

    let razorpayOrderId = null;
    if (totalAmount > 0) {
      const receipt = `bulk_reg_${franchiseId}_${Date.now()}`;
      const amountPaise = Math.round(totalAmount * 100);
      const rzOrder = await this.razorpayGateway.createOrder(amountPaise, "INR", receipt, {
        franchiseId: String(franchiseId),
        bulk: "true",
      });
      razorpayOrderId = rzOrder.id;

      // Update all registrations to link to this master order
      for (const reg of registrations) {
        reg.razorpayOrderId = razorpayOrderId;
        await reg.save();
      }
    } else {
      // If total amount is somehow 0, mark them as completed immediately.
      for (const reg of registrations) {
        reg.paymentStatus = "COMPLETED";
        await reg.save();
      }
    }

    return {
      razorpayOrderId,
      amount: totalAmount,
      keyId: this.razorpayGateway.getKeyId(),
    };
  }

  async parentRegisterStudent(competitionId: number, studentId: number, typeSelected: string = "BOTH") {
    const compId = competitionId ? parseInt(String(competitionId), 10) : 0;
    if (!compId || isNaN(compId)) {
      throw new BadRequestException("Invalid competition ID");
    }

    const student = await Student.findByPk(studentId);
    if (!student) throw new NotFoundException("Student not found");

    const franchiseId = student.franchiseId;
    const competition = await Competition.findByPk(compId);
    if (!competition) throw new NotFoundException("Competition not found");

    const franchiseComp = await FranchiseCompetition.findOne({
      where: { competitionId: compId, franchiseId }
    });

    if (!franchiseComp || !franchiseComp.isApproved) {
      throw new BadRequestException("Franchise has not approved this competition");
    }

    this.assertRegistrationOpen(competition, franchiseComp);

    // Check for duplicate registration
    const existing = await StudentCompetitionRegistration.findOne({
      where: { studentId, competitionId: compId }
    });
    if (existing) {
      return { ...existing.toJSON(), alreadyRegistered: true };
    }

    // Calculate base fee only (since franchise pays base fee to head office)
    // The parent pays totalFee off-platform to the franchise.
    const baseFee = this.computeFranchisePayableFee(competition, {
      typeSelected: typeSelected || "BOTH",
      includePracticePaper: false,
    });

    // Get snapshot of completed level
    let completedLevelId: number | null = null;
    try {
      const certData = await this.getStudentCertificateData(studentId, franchiseId);
      completedLevelId = certData?.completedLevelId || null;
    } catch {
      completedLevelId = null;
    }

    const registration = await StudentCompetitionRegistration.create({
      studentId: studentId,
      franchiseId,
      competitionId: compId,
      registrationDate: new Date(),
      typeSelected: (typeSelected || "BOTH") as any,
      includePracticePaper: false, // Parent app can be extended to include this later
      totalFeePaid: baseFee, // This represents what the franchise owes admin for this student
      paymentStatus: "PENDING",
      isPaidToFranchise: false, // Parent hasn't paid franchise yet
      completedLevelId,
      createdBy: studentId,
    });

    return registration;
  }

  async updatePaidToFranchiseStatus(registrationId: number, isPaidToFranchise: boolean, franchiseId: string) {
    const registration = await StudentCompetitionRegistration.findOne({
      where: { id: registrationId, franchiseId }
    });

    if (!registration) throw new NotFoundException("Registration not found");

    registration.isPaidToFranchise = isPaidToFranchise;
    await registration.save();
    return registration;
  }

  async deletePendingRegistration(registrationId: number, franchiseId: string) {
    const registration = await StudentCompetitionRegistration.findOne({
      where: { id: registrationId, franchiseId, paymentStatus: "PENDING" }
    });

    if (!registration) {
      throw new NotFoundException("Pending registration not found or cannot be deleted.");
    }

    await registration.destroy();
    return { success: true };
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async autoCloseCompetitions() {
    await Competition.update(
      { status: "CLOSED" as any },
      {
        where: {
          status: "ACTIVE",
          closingDate: { [Op.lt]: new Date() },
        },
      }
    );
  }

  async getPracticePaperMappings(page?: number, limit?: number) {
    const rows = await PracticePaperMapping.findAll();
    const sortIndex = await buildPracticePaperMappingSortIndex(rows, {
      programRepo: this.programRepo,
      streamRepo: this.streamRepo,
      levelRepo: this.levelRepo,
    });
    const sorted = sortPracticePaperMappings(rows, sortIndex);

    if (page !== undefined && limit !== undefined) {
      const offset = (page - 1) * limit;
      return {
        items: sorted.slice(offset, offset + limit),
        total: sorted.length,
        page,
        totalPages: Math.ceil(sorted.length / limit),
      };
    }
    return sorted;
  }

  async getPaperMappingById(id: number) {
    const mapping = await PracticePaperMapping.findByPk(id);
    if (!mapping) {
      throw new NotFoundException(`Paper mapping with ID ${id} not found`);
    }
    return mapping;
  }

  async getPaperMappingByPaperCode(paper: string) {
    const normalizedPaper = paper.trim().toUpperCase();

    const mappings = await PracticePaperMapping.findAll({
      where: { paper: normalizedPaper },
      order: [["id", "ASC"]],
    });

    if (mappings.length === 0) {
      throw new NotFoundException(`Paper mapping for paper "${normalizedPaper}" not found`);
    }

    return mappings.find((mapping) => mapping.rules) ?? mappings[0];
  }

  async savePaperRulesByMappingId(id: number, rules: PaperRulesConfig) {
    const mapping = await PracticePaperMapping.findByPk(id);
    if (!mapping) {
      throw new NotFoundException(`Paper mapping with ID ${id} not found`);
    }

    const normalized = normalizePaperRulesFromSharedSections(rules);
    mapping.rules = stampRulesWithVersion(
      normalized,
      nextRuleVersion(mapping.rules as PaperRulesConfig),
    );
    await mapping.save();
    return mapping;
  }

  async createPracticePaperMapping(dto: {
    paper: string;
    program?: string;
    stream: string;
    level: string;
    month?: number | null;
    levelMatchMode?: "at_level" | "completed_level";
    ageGroup?: string;
    minAge?: number;
    maxAge?: number;
    subMappings?: Array<{ name: string; minAge?: number | null; maxAge?: number | null }>;
    rules?: any;
  }) {

    // Duplicate guard: same paper + stream + level must not already exist
    const existing = await PracticePaperMapping.findOne({
      where: {
        paper: dto.paper.trim().toUpperCase(),
        stream: dto.stream,
        level: dto.level,
      },
    });
    if (existing) {
      throw new BadRequestException(
        `A mapping for paper "${dto.paper.trim().toUpperCase()}" with stream "${dto.stream}" and level "${dto.level}" already exists.`
      );
    }

    // Each mapping owns its own rules; only use rules explicitly provided on create.
    const rulesToUse = dto.rules ?? null;
    const levelMatchMode =
      dto.levelMatchMode === "at_level" ? "at_level" : "completed_level";
    const month =
      levelMatchMode === "at_level" &&
      dto.month !== undefined &&
      dto.month !== null &&
      !isNaN(Number(dto.month))
        ? Number(dto.month)
        : null;
    if (levelMatchMode === "at_level" && month === null) {
      throw new BadRequestException("Month is required for At level mappings");
    }

    return PracticePaperMapping.create({
      paper: dto.paper.trim().toUpperCase(),
      program: dto.program || "Abacus",
      stream: dto.stream,
      level: dto.level,
      month,
      levelMatchMode,
      ageGroup: dto.ageGroup || null,
      minAge: dto.minAge !== undefined && dto.minAge !== null && !isNaN(Number(dto.minAge)) ? Number(dto.minAge) : null,
      maxAge: dto.maxAge !== undefined && dto.maxAge !== null && !isNaN(Number(dto.maxAge)) ? Number(dto.maxAge) : null,
      subMappings: dto.subMappings || [],
      rules: rulesToUse,
    });
  }

  async deletePracticePaperMapping(id: any) {
    const numId = Number(id);
    if (!isNaN(numId) && numId > 0) {
      await PracticePaperMapping.destroy({ where: { id: numId } });
    }
    return { success: true };
  }

  async updatePracticePaperMapping(
    id: any,
    dto: {
      paper: string;
      program?: string;
      stream: string;
      level: string;
      month?: number | null;
      levelMatchMode?: "at_level" | "completed_level";
      ageGroup?: string;
      minAge?: number;
      maxAge?: number;
      subMappings?: Array<{ name: string; minAge?: number | null; maxAge?: number | null }>;
      rules?: any;
    }
  ) {
    const numId = Number(id);
    const mapping = await PracticePaperMapping.findByPk(numId);
    if (!mapping) throw new NotFoundException("Paper mapping not found");

    mapping.paper = dto.paper.trim().toUpperCase();
    mapping.program = dto.program || "Abacus";
    mapping.stream = dto.stream;
    mapping.level = dto.level;
    if (dto.levelMatchMode !== undefined) {
      mapping.levelMatchMode =
        dto.levelMatchMode === "at_level" ? "at_level" : "completed_level";
    }
    if (mapping.levelMatchMode === "completed_level") {
      mapping.month = null;
    } else if (dto.month !== undefined) {
      mapping.month =
        dto.month !== null && !isNaN(Number(dto.month)) ? Number(dto.month) : null;
    }
    if (mapping.levelMatchMode === "at_level" && mapping.month === null) {
      throw new BadRequestException("Month is required for At level mappings");
    }
    if (dto.ageGroup !== undefined) {
      mapping.ageGroup = dto.ageGroup || null;
    }
    if (dto.minAge !== undefined) {
      mapping.minAge =
        dto.minAge !== null && !isNaN(Number(dto.minAge)) ? Number(dto.minAge) : null;
    }
    if (dto.maxAge !== undefined) {
      mapping.maxAge =
        dto.maxAge !== null && !isNaN(Number(dto.maxAge)) ? Number(dto.maxAge) : null;
    }
    if (dto.subMappings !== undefined) {
      mapping.subMappings = dto.subMappings;
    }
    if (dto.rules !== undefined) {
      const incoming = normalizePaperRulesFromSharedSections(dto.rules as PaperRulesConfig);
      const versionedRules = stampRulesWithVersion(incoming, nextRuleVersion(mapping.rules as PaperRulesConfig));
      mapping.rules = versionedRules;
    }

    await mapping.save();
    return mapping;
  }

  async generateQuestionsFromMappingRules(
    id: number,
    persist = true,
    options?: { questionPaperId?: string; questionPaperName?: string; sectionName?: string },
  ) {
    const mapping = await PracticePaperMapping.findByPk(id);
    if (!mapping) {
      throw new NotFoundException(`Paper mapping with ID ${id} not found`);
    }
    if (!mapping.rules?.sections?.length && !mapping.rules?.questionPapers?.length) {
      throw new BadRequestException(
        "No worksheet section rules configured for this mapping. Save rules before generating questions.",
      );
    }

    const normalized = normalizePaperRulesFromSharedSections(mapping.rules as PaperRulesConfig);
    let rules = repairPaperRulesForGeneration(normalized);

    if (
      (options?.questionPaperId || options?.questionPaperName) &&
      !findQuestionPaperInRules(rules, options)
    ) {
      const trimmedName = options.questionPaperName?.trim();
      const papers = resolveQuestionPapers(rules);
      const sectionsForRegister = rules.sections?.length
        ? rules.sections
        : (papers[0]?.sections ?? []);
      if (trimmedName && sectionsForRegister.length) {
        const stamp = String(Date.now());
        rules = normalizePaperRulesFromSharedSections({
          ...rules,
          questionPapers: [
            ...papers,
            {
              id: stamp,
              name: trimmedName,
              sections: sectionsForRegister,
            },
          ],
        });
        rules = repairPaperRulesForGeneration(rules);
        mapping.rules = stampRulesWithVersion(rules, nextRuleVersion(mapping.rules as PaperRulesConfig));
        await mapping.save();
      }
    }

    const ruleVersion = Number(rules.ruleVersion) || 1;
    const generation = generateQuestionsFromPaperRules(rules, ruleVersion, options);

    if (!generation.complete) {
      const paperLabel = options?.questionPaperName || options?.questionPaperId || "selected question paper";
      const scopeLabel = options?.sectionName
        ? `${paperLabel} · Section ${options.sectionName.replace(/^Section\s+/i, "")}`
        : paperLabel;
      const sectionSummary = generation.failures
        .map((f) => `${f.sectionName}: ${f.generated}/${f.expected} (${f.reason})`)
        .join("; ");
      const auditSummary = generation.auditErrors.slice(0, 3).join("; ");
      throw new BadRequestException({
        message: generation.failures.length
          ? `Question generation incomplete for ${scopeLabel}. ${sectionSummary}`
          : generation.auditErrors.length
            ? `Question generation failed final audit for ${scopeLabel}. ${auditSummary}`
            : `Question generation produced no valid questions for ${scopeLabel}. Check section rules and try again.`,
        failures: generation.failures,
        auditErrors: generation.auditErrors,
        stats: generation.stats,
        complete: false,
      });
    }

    const existingQuestions = Array.isArray(mapping.questions) ? mapping.questions : [];
    const isScopedGeneration = Boolean(
      options?.questionPaperId || options?.questionPaperName || options?.sectionName,
    );
    const normalizedSectionName = options?.sectionName?.replace(/^Section\s+/i, "");
    const keptQuestions = isScopedGeneration
      ? existingQuestions.filter((question: any) => {
          const inTargetPaper =
            questionPaperIdMatches(question.questionPaperId, options?.questionPaperId) ||
            questionPaperNameMatches(question.questionPaperName, options?.questionPaperName) ||
            (options?.questionPaperName &&
              typeof question.set === "string" &&
              question.set.startsWith(`${options.questionPaperName.trim()} ·`));

          if (normalizedSectionName) {
            const inTargetSection =
              question.sectionName === normalizedSectionName ||
              (typeof question.set === "string" &&
                question.set.includes(`Section ${normalizedSectionName}`));
            if (inTargetPaper && inTargetSection) {
              return false;
            }
            return true;
          }

          if (inTargetPaper) {
            return false;
          }
          return true;
        })
      : [];
    const mergedQuestions = isScopedGeneration
      ? [...keptQuestions, ...generation.questions]
      : generation.questions;

    if (persist) {
      const updatedRules: PaperRulesConfig = {
        ...rules,
        questionsGeneratedAt: new Date().toISOString(),
        questionsGeneratedFromRuleVersion: ruleVersion,
      };
      mapping.rules = updatedRules;
      mapping.questions = mergedQuestions;
      await mapping.save();
    }

    return {
      mappingId: mapping.id,
      paper: mapping.paper,
      stream: mapping.stream,
      level: mapping.level,
      ruleVersion,
      questionPaperId: options?.questionPaperId,
      questionPaperName:
        options?.questionPaperName ||
        generation.questions[0]?.questionPaperName ||
        undefined,
      total: generation.total,
      complete: generation.complete,
      sections: generation.sections,
      questionPapers: generation.questionPapers,
      questions: mergedQuestions,
      stats: generation.stats,
      failures: generation.failures,
      auditErrors: generation.auditErrors,
    };
  }

  async generateQuestions(level: string, questionsCount: number = 25) {
    const LEVEL_RULES: Record<string, {
      digits: number;
      rows: number;
      operations: string[];
      allowNegativeTotal: boolean;
      difficulty: string;
    }> = {
      "A-K": { digits: 1, rows: 5, operations: ["+"], allowNegativeTotal: false, difficulty: "easy" },
      "B-L": { digits: 1, rows: 8, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "easy" },
      "C-M": { digits: 1, rows: 10, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "easy" },
      "D-N": { digits: 2, rows: 5, operations: ["+"], allowNegativeTotal: false, difficulty: "easy" },
      "E-O": { digits: 2, rows: 8, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "easy" },
      "F": { digits: 2, rows: 10, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "G": { digits: 2, rows: 13, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "H": { digits: 3, rows: 5, operations: ["+"], allowNegativeTotal: false, difficulty: "intermediate" },
      "I": { digits: 3, rows: 8, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "J": { digits: 3, rows: 10, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "GL-1": { digits: 3, rows: 13, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "GL-2": { digits: 3, rows: 16, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "advanced" },
      "GL-3": { digits: 4, rows: 13, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "advanced" },
      "Z-RL": { digits: 2, rows: 15, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "advanced" },
      "Z-EL": { digits: 1, rows: 12, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "intermediate" },
      "Z-X": { digits: 3, rows: 18, operations: ["+", "-"], allowNegativeTotal: false, difficulty: "advanced" },
    };

    const rules = LEVEL_RULES[level] || LEVEL_RULES["GL-1"];
    const generated: Array<{ qNo: number; rows: string[]; answer: number }> = [];

    for (let q = 1; q <= questionsCount; q++) {
      const minVal = Math.pow(10, rules.digits - 1);
      const maxVal = Math.pow(10, rules.digits) - 1;

      let currentTotal = Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal;
      const rows: string[] = [String(currentTotal)];

      for (let r = 1; r < rules.rows; r++) {
        const op = rules.operations[Math.floor(Math.random() * rules.operations.length)];
        let val = Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal;

        if (op === "-") {
          if (currentTotal - val < 0) {
            if (currentTotal >= minVal) {
              val = Math.floor(Math.random() * currentTotal) + 1;
              currentTotal -= val;
              rows.push(`-${val}`);
            } else {
              currentTotal += val;
              rows.push(`+${val}`);
            }
          } else {
            currentTotal -= val;
            rows.push(`-${val}`);
          }
        } else {
          currentTotal += val;
          rows.push(`+${val}`);
        }
      }
      generated.push({ qNo: q, rows, answer: currentTotal });
    }

    return {
      level,
      rules,
      questions: generated
    };
  }

  async calculateQuestionAnswer(rows: string[]) {
    let sum = 0;
    for (const r of rows) {
      const trimmed = r.trim();
      if (!trimmed) continue;
      const isNegative = trimmed.startsWith("-");
      const isPositive = trimmed.startsWith("+");
      const numStr = (isNegative || isPositive) ? trimmed.substring(1) : trimmed;
      const val = Number(numStr);
      if (isNaN(val)) continue;
      if (isNegative) {
        sum -= val;
      } else {
        sum += val;
      }
    }
    return { answer: sum };
  }

  async savePaperQuestions(id: number, questions: any[]) {
    const mapping = await PracticePaperMapping.findByPk(id);
    if (!mapping) throw new NotFoundException("Paper mapping not found");

    mapping.questions = questions;
    await mapping.save();
    return { success: true, mapping };
  }

  async deleteQuestionPaperFromMapping(id: number, questionPaperName: string) {
    const mapping = await PracticePaperMapping.findByPk(id);
    if (!mapping) {
      throw new NotFoundException(`Paper mapping with ID ${id} not found`);
    }

    const normalizedName = questionPaperName.trim();
    if (!normalizedName) {
      throw new BadRequestException("questionPaperName is required.");
    }

    const rules = (mapping.rules ?? {}) as PaperRulesConfig;
    const papers = resolveQuestionPapers(rules);
    const existingQuestions = Array.isArray(mapping.questions) ? mapping.questions : [];

    const inRules = papers.some((paper) => questionPaperNameMatches(paper.name, normalizedName));
    const inQuestions = existingQuestions.some((question) =>
      questionBelongsToQuestionPaper(question, normalizedName),
    );
    if (!inRules && !inQuestions) {
      throw new NotFoundException(`Question paper "${normalizedName}" not found.`);
    }

    const remaining = papers.filter(
      (paper) => !questionPaperNameMatches(paper.name, normalizedName),
    );

    const updatedRules: PaperRulesConfig = {
      ...rules,
      questionPapers: remaining,
      sections: remaining[0]?.sections ?? rules.sections ?? [],
    };

    const filteredQuestions = existingQuestions.filter(
      (question) => !questionBelongsToQuestionPaper(question, normalizedName),
    );

    mapping.rules = updatedRules;
    mapping.questions = filteredQuestions;
    await mapping.save();

    return mapping;
  }

  // -----------------------------------------------------------------------
  // Certificate Request methods
  // -----------------------------------------------------------------------

  /** Franchisee submits a certificate request for a paid, completed registration. */
  async submitCertificateRequest(
    studentId: number,
    competitionId: number,
    franchiseId: string,
    userId: number,
  ) {
    // Guard: registration must exist and be COMPLETED (paid)
    const registration = await StudentCompetitionRegistration.findOne({
      where: { studentId, competitionId, franchiseId, paymentStatus: "COMPLETED" },
    });
    if (!registration) {
      throw new BadRequestException(
        "No completed registration found for this student and competition. Only paid registrations can request a certificate.",
      );
    }

    // Unique constraint is (studentId, competitionId) — check without franchiseId.
    const existing = await CertificateRequest.findOne({
      where: { studentId, competitionId },
    });
    if (existing) {
      if (existing.status === "REJECTED") {
        await existing.update({
          franchiseId,
          registrationId: registration.id,
          status: "PENDING",
          adminNote: null,
          actionedBy: null,
          actionedAt: null,
          createdBy: userId,
        });
        return existing;
      }
      throw new BadRequestException(
        `A certificate request already exists for this student (status: ${existing.status}).`,
      );
    }

    return CertificateRequest.create({
      studentId,
      franchiseId,
      competitionId,
      registrationId: registration.id,
      status: "PENDING",
      adminNote: null,
      actionedBy: null,
      actionedAt: null,
      createdBy: userId,
    });
  }

  /** Franchisee: list their own certificate requests with related data. */
  async listFranchiseeCertificateRequests(
    franchiseId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const offset = (page - 1) * limit;
    const franchiseStudentIds = await Student.findAll({
      where: { franchiseId },
      attributes: ["id"],
    }).then((rows) => rows.map((r) => r.id));

    const listWhere =
      franchiseStudentIds.length > 0
        ? {
            [Op.or]: [
              { franchiseId },
              { studentId: { [Op.in]: franchiseStudentIds } },
            ],
          }
        : { franchiseId };

    const { count, rows } = await CertificateRequest.findAndCountAll({
      where: listWhere,
      include: [
        { model: Student, as: "student", attributes: ["id", "name", "rollNo"] },
        {
          model: Competition,
          as: "competition",
          attributes: ["id", "title", "competitionDate"],
        },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [{ model: Level, as: "completedLevel", attributes: ["id", "name"] }],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });
    return { items: rows, total: count, page, totalPages: Math.ceil(count / limit) };
  }

  /** Admin: list all certificate requests with franchise + student info. */
  async listAdminCertificateRequests(
    page: number = 1,
    limit: number = 20,
    status?: string,
    search?: string,
  ) {
    const offset = (page - 1) * limit;
    const where: any = {};
    if (status && status !== "all") where.status = status.toUpperCase();

    const { count, rows } = await CertificateRequest.findAndCountAll({
      where,
      include: [
        { model: Student, as: "student", attributes: ["id", "name", "rollNo"] },
        { model: Franchise, as: "franchise", attributes: ["id", "name"] },
        {
          model: Competition,
          as: "competition",
          attributes: ["id", "title", "competitionDate"],
        },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [{ model: Level, as: "completedLevel", attributes: ["id", "name"] }],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    // Optional client-side search filter (franchise name or student name)
    let filtered = rows;
    if (search) {
      const q = search.toLowerCase();
      filtered = rows.filter(
        (r) =>
          (r.student as any)?.name?.toLowerCase().includes(q) ||
          (r.franchise as any)?.name?.toLowerCase().includes(q),
      );
    }

    return { items: filtered, total: count, page, totalPages: Math.ceil(count / limit) };
  }

  /** Admin: approve a certificate request. */
  async approveCertificateRequest(id: number, adminId: number, note?: string) {
    const req = await CertificateRequest.findByPk(id);
    if (!req) throw new NotFoundException("Certificate request not found");
    if (req.status !== "PENDING") {
      throw new BadRequestException(`Cannot approve a request with status "${req.status}".`);
    }
    req.status = "APPROVED";
    req.adminNote = note || null;
    req.actionedBy = adminId;
    req.actionedAt = new Date();
    await req.save();
    return req;
  }

  /** Admin: bulk approve certificate requests. */
  async bulkApproveCertificateRequests(ids: number[], adminId: number, note?: string) {
    if (!ids || !ids.length) return [];
    
    const reqs = await CertificateRequest.findAll({
      where: { id: { [Op.in]: ids } }
    });

    const toApprove = reqs.filter(r => r.status === "PENDING");
    if (toApprove.length === 0) return [];

    const updateIds = toApprove.map(r => r.id);
    await CertificateRequest.update(
      {
        status: "APPROVED",
        adminNote: note || null,
        actionedBy: adminId,
        actionedAt: new Date(),
      },
      { where: { id: { [Op.in]: updateIds } } }
    );

    return updateIds;
  }

  /** Admin: reject a certificate request (reason required). */
  async rejectCertificateRequest(id: number, adminId: number, reason: string) {
    if (!reason?.trim()) {
      throw new BadRequestException("A rejection reason is required.");
    }
    const req = await CertificateRequest.findByPk(id);
    if (!req) throw new NotFoundException("Certificate request not found");
    if (req.status !== "PENDING") {
      throw new BadRequestException(`Cannot reject a request with status "${req.status}".`);
    }
    req.status = "REJECTED";
    req.adminNote = reason.trim();
    req.actionedBy = adminId;
    req.actionedAt = new Date();
    await req.save();
    return req;
  }

  /** Franchisee: get certificate data for PDF generation */
  async getCertificateDataForPdf(id: number, franchiseId: string) {
    const req = await CertificateRequest.findOne({
      where: { id, franchiseId },
      include: [
        { model: Student, as: "student", attributes: ["name"] },
        { model: Franchise, as: "franchise", attributes: ["name"] },
        { model: Competition, as: "competition", attributes: ["competitionDate"] },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [
            {
              model: Level,
              as: "completedLevel",
              attributes: ["name"],
              include: [
                {
                  model: Stream,
                  as: "stream",
                  attributes: ["name"],
                  include: [
                    {
                      model: Program,
                      as: "program",
                      attributes: ["name"],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    if (!req) {
      throw new NotFoundException("Certificate request not found");
    }
    if (req.status !== "APPROVED") {
      throw new BadRequestException("Certificate request is not approved yet");
    }

    const year = req.competition?.competitionDate 
      ? new Date(req.competition.competitionDate).getFullYear().toString()
      : new Date().getFullYear().toString();

    const programName = (req.registration?.completedLevel as any)?.stream?.program?.name || "";
    const levelName = req.registration?.completedLevel?.name || "";
    const studentName = req.student?.name || "";
    const franchiseName = req.franchise?.name || "";

    return {
      studentName,
      levelName,
      programName,
      franchiseName,
      year,
    };
  }
  /** Admin: get certificate data for PDF generation */
  async getAdminCertificateDataForPdf(id: number) {
    const req = await CertificateRequest.findOne({
      where: { id },
      include: [
        { model: Student, as: "student", attributes: ["name"] },
        { model: Franchise, as: "franchise", attributes: ["name"] },
        { model: Competition, as: "competition", attributes: ["competitionDate"] },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [
            {
              model: Level,
              as: "completedLevel",
              attributes: ["name"],
              include: [
                {
                  model: Stream,
                  as: "stream",
                  attributes: ["name"],
                  include: [
                    {
                      model: Program,
                      as: "program",
                      attributes: ["name"],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    if (!req) {
      throw new NotFoundException("Certificate request not found");
    }
    if (req.status !== "APPROVED") {
      throw new BadRequestException("Certificate request is not approved yet");
    }

    const year = req.competition?.competitionDate 
      ? new Date(req.competition.competitionDate).getFullYear().toString()
      : new Date().getFullYear().toString();

    const programName = (req.registration?.completedLevel as any)?.stream?.program?.name || "";
    const levelName = req.registration?.completedLevel?.name || "";
    const studentName = req.student?.name || "";
    const franchiseName = req.franchise?.name || "";

    return {
      studentName,
      levelName,
      programName,
      franchiseName,
      year,
    };
  }

  /** Student: list their own approved certificate requests. */
  async listStudentCertificateRequests(studentId: number, page: number = 1, limit: number = 20) {
    const offset = (page - 1) * limit;
    
    const { count, rows } = await CertificateRequest.findAndCountAll({
      where: { 
        studentId,
        status: "APPROVED" 
      },
      include: [
        { model: Student, as: "student", attributes: ["id", "name", "rollNo"] },
        {
          model: Competition,
          as: "competition",
          attributes: ["id", "title", "competitionDate"],
        },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [{ model: Level, as: "completedLevel", attributes: ["id", "name"] }],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });
    
    return { items: rows, total: count, page, totalPages: Math.ceil(count / limit) };
  }

  /** Student: get certificate data for PDF generation */
  async getStudentCertificateDataForPdf(id: number, studentId: number) {
    const req = await CertificateRequest.findOne({
      where: { id, studentId },
      include: [
        { model: Student, as: "student", attributes: ["name"] },
        { model: Franchise, as: "franchise", attributes: ["name"] },
        { model: Competition, as: "competition", attributes: ["competitionDate"] },
        {
          model: StudentCompetitionRegistration,
          as: "registration",
          include: [
            {
              model: Level,
              as: "completedLevel",
              attributes: ["name"],
              include: [
                {
                  model: Stream,
                  as: "stream",
                  attributes: ["name"],
                  include: [
                    {
                      model: Program,
                      as: "program",
                      attributes: ["name"],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    if (!req) {
      throw new NotFoundException("Certificate not found");
    }
    if (req.status !== "APPROVED") {
      throw new BadRequestException("Certificate is not approved yet");
    }

    const year = req.competition?.competitionDate 
      ? new Date(req.competition.competitionDate).getFullYear().toString()
      : new Date().getFullYear().toString();

    const programName = (req.registration?.completedLevel as any)?.stream?.program?.name || "";
    const levelName = req.registration?.completedLevel?.name || "";

    return {
      studentName: req.student?.name || "",
      levelName,
      programName,
      franchiseName: req.franchise?.name || "",
      year,
    };
  }
}
