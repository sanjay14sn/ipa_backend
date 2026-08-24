import { Controller, Post, Get, Body, Param, UseGuards, Put, Delete, Query, Patch, BadRequestException } from "@nestjs/common";
import { CompetitionsService } from "../services/competitions.service";
import { ApproveFranchiseCompetitionDto } from "../dtos/approve-franchise-competition.dto";
import { CreateCompetitionDto } from "../dtos/create-competition.dto";
import { RegisterStudentDto } from "../dtos/register-student.dto";
import type { PaperRulesConfig } from "../dtos/paper-rules.dto";
import { AdminJwtGuard } from "../../../../infrastructure/auth/admin-jwt.guard";
import { FranchiseeJwtGuard } from "../../../../infrastructure/auth/franchisee-jwt.guard";
import { StudentJwtGuard } from "../../../../infrastructure/auth/student-jwt.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload, FranchiseeJwtPayload, StudentJwtPayload } from "../../../../infrastructure/auth/auth.types";

@Controller("competitions")
export class CompetitionsController {
  constructor(private readonly competitionsService: CompetitionsService) {}

  @Get("student")
  @UseGuards(StudentJwtGuard)
  async getStudentCompetitions(
    @CurrentUser() user: StudentJwtPayload,
    @Query("page") page: string,
    @Query("limit") limit: string
  ) {
    // A student always belongs to a franchise, so we can reuse the franchise logic
    return this.competitionsService.getFranchiseCompetitions(
      user.franchiseId, 
      parseInt(page) || 1, 
      parseInt(limit) || 10,
      true,
      user.sub
    );
  }

  @Post("admin")
  @UseGuards(AdminJwtGuard)
  async createCompetition(@Body() dto: CreateCompetitionDto, @CurrentUser() user: AdminJwtPayload) {
    return this.competitionsService.createCompetition(dto, user.sub);
  }

  @Get("admin")
  @UseGuards(AdminJwtGuard)
  async getAllForAdmin() {
    return this.competitionsService.getAllCompetitions();
  }

  @Get("admin/:id")
  @UseGuards(AdminJwtGuard)
  async getAdminCompetitionById(@Param("id") id: string) {
    return this.competitionsService.getCompetitionById(parseInt(id, 10));
  }

  @Get("admin/:id/registrations")
  @UseGuards(AdminJwtGuard)
  async getAdminCompetitionRegistrations(@Param("id") id: string) {
    return this.competitionsService.getAdminCompetitionRegistrations(parseInt(id, 10));
  }

  @Put("admin/:id")
  @UseGuards(AdminJwtGuard)
  async updateCompetition(
    @Param("id") id: string, 
    @Body() dto: CreateCompetitionDto, 
    @CurrentUser() user: AdminJwtPayload
  ) {
    return this.competitionsService.updateCompetition(parseInt(id, 10), dto, user.sub);
  }

  @Delete("admin/:id")
  @UseGuards(AdminJwtGuard)
  async deleteCompetition(@Param("id") id: string) {
    return this.competitionsService.deleteCompetition(parseInt(id, 10));
  }

  @Get("franchise")
  @UseGuards(FranchiseeJwtGuard)
  async getFranchiseCompetitions(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("page") page: string,
    @Query("limit") limit: string
  ) {
    const franchiseId = (user as any).franchiseId || user.sub; 
    return this.competitionsService.getFranchiseCompetitions(franchiseId, parseInt(page) || 1, parseInt(limit) || 10);
  }

  @Get("franchise/:id")
  @UseGuards(FranchiseeJwtGuard)
  async getFranchiseCompetition(@Param("id") id: string) {
    return this.competitionsService.getCompetitionById(parseInt(id, 10));
  }

  @Post("franchise/:id/approve")
  @UseGuards(FranchiseeJwtGuard)
  async approveFranchiseCompetition(
    @Param("id") id: string,
    @Body() dto: ApproveFranchiseCompetitionDto,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.approveCompetitionForFranchise(
      franchiseId,
      parseInt(id, 10),
      dto.markupFee,
      dto.markupBreakdown || [],
      dto.franchiseClosingDate,
      user.sub,
    );
  }

  @Get("franchise/:id/students")
  @UseGuards(FranchiseeJwtGuard)
  async getFranchiseCompetitionStudents(
    @Param("id") id: string,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.getFranchiseCompetitionStudents(franchiseId, parseInt(id, 10));
  }

  @Get("franchise/students/:studentId/certificate-data")
  @UseGuards(FranchiseeJwtGuard)
  async getStudentCertificateData(
    @Param("studentId") studentId: string,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.getStudentCertificateData(parseInt(studentId, 10), franchiseId);
  }

  @Post("franchise/students/register")
  @UseGuards(FranchiseeJwtGuard)
  async registerStudent(
    @Body() dto: RegisterStudentDto,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.registerStudent(dto, franchiseId, user.sub);
  }

  @Delete("franchise/students/register/:id")
  @UseGuards(FranchiseeJwtGuard)
  async deletePendingRegistration(
    @Param("id") id: string,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.deletePendingRegistration(parseInt(id, 10), franchiseId);
  }

  @Post("franchise/students/register/bulk-pay")
  @UseGuards(FranchiseeJwtGuard)
  async bulkPayRegistrations(
    @Body("registrationIds") registrationIds: number[],
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.createBulkPaymentOrder(registrationIds, franchiseId);
  }

  @Patch("franchise/students/register/:id/paid-status")
  @UseGuards(FranchiseeJwtGuard)
  async togglePaidStatus(
    @Param("id") id: string,
    @Body("isPaidToFranchise") isPaidToFranchise: boolean,
    @CurrentUser() user: FranchiseeJwtPayload
  ) {
    const franchiseId = (user as any).franchiseId || user.sub;
    return this.competitionsService.updatePaidToFranchiseStatus(parseInt(id, 10), isPaidToFranchise, franchiseId);
  }

  @Post("franchise/students/register/verify")
  @UseGuards(FranchiseeJwtGuard)
  async verifyPayment(
    @Body() body: { razorpayOrderId: string, razorpayPaymentId: string, signature: string }
  ) {
    return this.competitionsService.verifyPayment(body.razorpayOrderId, body.razorpayPaymentId, body.signature);
  }

  // Parent registers their own child from the mobile app
  @Post("student/register")
  @UseGuards(StudentJwtGuard)
  async parentRegisterStudent(
    @Body() body: any,
    @CurrentUser() user: StudentJwtPayload
  ) {
    let parsedBody = body;
    if (typeof body === "string") {
      try {
        parsedBody = JSON.parse(body);
      } catch {
        parsedBody = {};
      }
    }
    parsedBody = parsedBody || {};

    const competitionId = parsedBody.competitionId ?? parsedBody.id;
    const typeSelected = parsedBody.typeSelected || "BOTH";

    if (!competitionId) {
      throw new BadRequestException("Missing competitionId in request body");
    }

    return this.competitionsService.parentRegisterStudent(
      competitionId,
      user.sub,
      typeSelected
    );
  }

  @Get("paper-mappings")
  async getPaperMappings(
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    if (page !== undefined || limit !== undefined) {
       const pageNum = parseInt(page || "1", 10) || 1;
       const limitNum = parseInt(limit || "10", 10) || 10;
       return this.competitionsService.getPracticePaperMappings(pageNum, limitNum);
    }
    return this.competitionsService.getPracticePaperMappings();
  }

  @Get("paper-mappings/by-paper/:paper")
  async getPaperMappingByPaper(@Param("paper") paper: string) {
    return this.competitionsService.getPaperMappingByPaperCode(paper);
  }

  @Put("paper-mappings/:id/rules")
  @UseGuards(AdminJwtGuard)
  async savePaperRulesByMappingId(
    @Param("id") id: string,
    @Body() rules: PaperRulesConfig,
  ) {
    return this.competitionsService.savePaperRulesByMappingId(parseInt(id, 10), rules);
  }

  @Get("paper-mappings/:id")
  async getPaperMappingById(@Param("id") id: string) {
    return this.competitionsService.getPaperMappingById(parseInt(id, 10));
  }

  @Post("paper-mappings")
  async createPaperMapping(@Body() dto: {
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
    return this.competitionsService.createPracticePaperMapping(dto);
  }

  @Delete("paper-mappings/:id")
  async deletePaperMapping(@Param("id") id: string) {
    return this.competitionsService.deletePracticePaperMapping(id);
  }

  @Put("paper-mappings/:id")
  async updatePaperMapping(
    @Param("id") id: string,
    @Body() dto: {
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
    return this.competitionsService.updatePracticePaperMapping(id, dto);
  }

  @Post("questions/generate")
  @UseGuards(AdminJwtGuard)
  async generateQuestions(
    @Body("level") level: string,
    @Body("questionsCount") questionsCount?: number
  ) {
    if (!level) {
      throw new BadRequestException("Level is required");
    }
    return this.competitionsService.generateQuestions(level, questionsCount);
  }

  @Post("questions/calculate")
  @UseGuards(AdminJwtGuard)
  async calculateQuestionAnswer(@Body("rows") rows: string[]) {
    if (!Array.isArray(rows)) {
      throw new BadRequestException("Rows must be an array of strings");
    }
    return this.competitionsService.calculateQuestionAnswer(rows);
  }

  @Post("paper-mappings/:id/generate-questions")
  @UseGuards(AdminJwtGuard)
  async generateQuestionsFromMappingRules(
    @Param("id") id: string,
    @Body("questionPaperId") questionPaperId?: string,
    @Body("questionPaperName") questionPaperName?: string,
    @Body("sectionName") sectionName?: string,
  ) {
    if (!questionPaperId && !questionPaperName) {
      throw new BadRequestException("questionPaperId or questionPaperName is required.");
    }
    return this.competitionsService.generateQuestionsFromMappingRules(parseInt(id, 10), true, {
      questionPaperId,
      questionPaperName,
      sectionName,
    });
  }

  @Post("paper-mappings/:id/questions")
  @UseGuards(AdminJwtGuard)
  async savePaperQuestions(
    @Param("id") id: string,
    @Body("questions") questions: any[]
  ) {
    if (!Array.isArray(questions)) {
      throw new BadRequestException("Questions must be an array");
    }
    return this.competitionsService.savePaperQuestions(parseInt(id, 10), questions);
  }

  @Delete("paper-mappings/:id/question-papers")
  @UseGuards(AdminJwtGuard)
  async deleteQuestionPaperFromMapping(
    @Param("id") id: string,
    @Body("questionPaperName") questionPaperName?: string,
  ) {
    if (!questionPaperName?.trim()) {
      throw new BadRequestException("questionPaperName is required.");
    }
    return this.competitionsService.deleteQuestionPaperFromMapping(
      parseInt(id, 10),
      questionPaperName.trim(),
    );
  }
}
