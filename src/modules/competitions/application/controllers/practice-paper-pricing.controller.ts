import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "../../../../infrastructure/auth/admin-jwt.guard";
import { FranchiseeJwtGuard } from "../../../../infrastructure/auth/franchisee-jwt.guard";
import { StudentJwtGuard } from "../../../../infrastructure/auth/student-jwt.guard";
import { CurrentUser } from "../../../../infrastructure/auth/current-user.decorator";
import type {
  AdminJwtPayload,
  FranchiseeJwtPayload,
  StudentJwtPayload,
} from "../../../../infrastructure/auth/auth.types";
import { PracticePaperAccessService } from "../services/practice-paper-access.service";
import { PracticePaperAttemptService } from "../services/practice-paper-attempt.service";
import {
  CreatePracticePaperPricingPlanDto,
  PurchasePracticePaperPlanDto,
  StartPracticePaperAttemptDto,
  SubmitPracticePaperSectionDto,
  UpdatePracticePaperPricingPlanDto,
  VerifyPracticePaperPaymentDto,
} from "../dtos/practice-paper-pricing.dto";
import { PracticePaperPricingPlanService } from "../services/practice-paper-pricing-plan.service";
import { PracticePaperPurchaseService } from "../services/practice-paper-purchase.service";

@Controller("competitions/practice-pricing")
export class PracticePaperPricingController {
  constructor(
    private readonly planService: PracticePaperPricingPlanService,
    private readonly purchaseService: PracticePaperPurchaseService,
    private readonly accessService: PracticePaperAccessService,
    private readonly attemptService: PracticePaperAttemptService,
  ) {}

  @Get("plans")
  @UseGuards(AdminJwtGuard)
  listPlans() {
    return this.planService.listAllPlans();
  }

  @Get("plans/active")
  @UseGuards(FranchiseeJwtGuard)
  listActivePlansForFranchisee() {
    return this.planService.listActivePlans();
  }

  @Get("student/plans/active")
  @UseGuards(StudentJwtGuard)
  listActivePlansForStudent() {
    return this.planService.listActivePlans();
  }

  @Post("plans")
  @UseGuards(AdminJwtGuard)
  createPlan(@Body() dto: CreatePracticePaperPricingPlanDto) {
    return this.planService.createPlan(dto);
  }

  @Put("plans/:id")
  @UseGuards(AdminJwtGuard)
  updatePlan(
    @Param("id") id: string,
    @Body() dto: UpdatePracticePaperPricingPlanDto,
  ) {
    return this.planService.updatePlan(parseInt(id, 10), dto);
  }

  @Delete("plans/:id")
  @UseGuards(AdminJwtGuard)
  deletePlan(@Param("id") id: string) {
    return this.planService.deletePlan(parseInt(id, 10));
  }

  @Post("purchase")
  @UseGuards(FranchiseeJwtGuard)
  purchaseForFranchisee(
    @Body() dto: PurchasePracticePaperPlanDto,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.purchaseService.startPurchase(
      dto.studentId,
      dto.planId,
      user.franchiseId,
    );
  }

  @Post("student/purchase")
  @UseGuards(StudentJwtGuard)
  purchaseForStudent(
    @Body() dto: PurchasePracticePaperPlanDto,
    @CurrentUser() user: StudentJwtPayload,
  ) {
    if (dto.studentId !== user.sub) {
      dto.studentId = user.sub;
    }
    return this.purchaseService.startPurchase(
      user.sub,
      dto.planId,
      user.franchiseId,
    );
  }

  @Post("verify-payment")
  @UseGuards(FranchiseeJwtGuard)
  verifyPaymentFranchisee(
    @Body() dto: VerifyPracticePaperPaymentDto,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.purchaseService.verifyPayment(dto, user.franchiseId);
  }

  @Post("student/verify-payment")
  @UseGuards(StudentJwtGuard)
  verifyPaymentStudent(
    @Body() dto: VerifyPracticePaperPaymentDto,
    @CurrentUser() user: StudentJwtPayload,
  ) {
    return this.purchaseService.verifyPayment(dto, user.franchiseId);
  }

  @Get("students/:studentId/balance")
  @UseGuards(FranchiseeJwtGuard)
  getBalanceFranchisee(
    @Param("studentId") studentId: string,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.accessService.getStudentAccess(parseInt(studentId, 10), user.franchiseId);
  }

  @Get("student/balance")
  @UseGuards(StudentJwtGuard)
  getBalanceStudent(@CurrentUser() user: StudentJwtPayload) {
    return this.accessService.getStudentAccess(user.sub, user.franchiseId);
  }

  @Post("students/:studentId/unlock")
  @UseGuards(FranchiseeJwtGuard)
  unlockFranchisee(
    @Param("studentId") studentId: string,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.accessService.unlockNextQuestionPaper(
      parseInt(studentId, 10),
      user.franchiseId,
    );
  }

  @Post("student/unlock")
  @UseGuards(StudentJwtGuard)
  unlockStudent(@CurrentUser() user: StudentJwtPayload) {
    return this.accessService.unlockNextQuestionPaper(user.sub, user.franchiseId);
  }

  @Post("student/attempts")
  @UseGuards(StudentJwtGuard)
  startAttemptStudent(
    @Body() dto: StartPracticePaperAttemptDto,
    @CurrentUser() user: StudentJwtPayload,
  ) {
    return this.attemptService.startAttempt(
      user.sub,
      user.franchiseId,
      dto.mappingId,
      dto.questionPaperId,
    );
  }

  @Post("student/attempts/:attemptId/sections/:sectionId/submit")
  @UseGuards(StudentJwtGuard)
  submitSectionStudent(
    @Param("attemptId") attemptId: string,
    @Param("sectionId") sectionId: string,
    @Body() dto: SubmitPracticePaperSectionDto,
    @CurrentUser() user: StudentJwtPayload,
  ) {
    return this.attemptService.submitSection(
      user.sub,
      user.franchiseId,
      parseInt(attemptId, 10),
      decodeURIComponent(sectionId),
      dto.answers ?? [],
    );
  }

  @Post("student/attempts/:attemptId/complete")
  @UseGuards(StudentJwtGuard)
  completeAttemptStudent(
    @Param("attemptId") attemptId: string,
    @CurrentUser() user: StudentJwtPayload,
  ) {
    return this.attemptService.completeAttempt(
      user.sub,
      user.franchiseId,
      parseInt(attemptId, 10),
    );
  }

  @Get("student/attempts")
  @UseGuards(StudentJwtGuard)
  listAttemptsStudent(
    @CurrentUser() user: StudentJwtPayload,
    @Query("questionPaperId") questionPaperId?: string,
    @Query("mappingId") mappingId?: string,
  ) {
    return this.attemptService.listAttempts(user.sub, user.franchiseId, {
      questionPaperId,
      mappingId: mappingId ? parseInt(mappingId, 10) : undefined,
    });
  }
}
