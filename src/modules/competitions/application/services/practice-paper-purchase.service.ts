import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Op } from "@sequelize/core";
import { RazorpayGateway } from "../../../billing/infrastructure/gateways/razorpay.gateway";
import { TransactionService } from "../../../../infrastructure/database/transaction.service";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { PracticePaperPricingPlanRepository } from "../../infrastructure/repositories/practice-paper-pricing-plan.repository";
import { StudentPracticePaperPurchaseRepository } from "../../infrastructure/repositories/student-practice-paper-purchase.repository";
import { StudentPracticePaperBalanceRepository } from "../../infrastructure/repositories/student-practice-paper-balance.repository";
import { PracticePaperAccessService } from "./practice-paper-access.service";
import { VerifyPracticePaperPaymentDto } from "../dtos/practice-paper-pricing.dto";

@Injectable()
export class PracticePaperPurchaseService {
  constructor(
    private readonly planRepo: PracticePaperPricingPlanRepository,
    private readonly purchaseRepo: StudentPracticePaperPurchaseRepository,
    private readonly balanceRepo: StudentPracticePaperBalanceRepository,
    private readonly accessService: PracticePaperAccessService,
    private readonly razorpayGateway: RazorpayGateway,
    private readonly transactionService: TransactionService,
  ) {}

  private async assertStudentAccess(studentId: number, franchiseId: string) {
    const student = await Student.findByPk(studentId);
    if (!student) throw new NotFoundException("Student not found");
    if (student.franchiseId !== franchiseId) {
      throw new ForbiddenException("Student does not belong to this franchise");
    }
    return student;
  }

  async startPurchase(studentId: number, planId: number, franchiseId: string) {
    await this.assertStudentAccess(studentId, franchiseId);
    const plans = await this.planRepo.listActive();
    const plan = plans.find((item) => item.id === planId);
    if (!plan) throw new NotFoundException("Active pricing plan not found");

    const creditsGranted =
      Number(plan.paidQuestionPapers) + Number(plan.bonusQuestionPapers);
    const amountInr = parseFloat(plan.priceInr.toString());

    // Payment gateway temporarily disabled — auto-unlock papers on purchase.
    let purchase: Awaited<ReturnType<StudentPracticePaperPurchaseRepository["createPurchase"]>>;
    let unlockedCount = 0;
    let unlockWarning: string | null = null;
    await this.transactionService.run(async (transaction) => {
      purchase = await this.purchaseRepo.createPurchase(
        {
          studentId,
          franchiseId,
          planId: plan.id,
          paidQuestionPapers: plan.paidQuestionPapers,
          bonusQuestionPapers: plan.bonusQuestionPapers,
          creditsGranted,
          amountInr,
          paymentStatus: "COMPLETED",
          razorpayOrderId: null,
        },
        transaction,
      );
      const unlockResult = await this.accessService.autoUnlockNextPapers(
        studentId,
        franchiseId,
        creditsGranted,
        purchase!.id,
        transaction,
      );
      unlockedCount = unlockResult.unlockedCount;
      unlockWarning = unlockResult.warning ?? null;
    });

    return {
      purchase: purchase!,
      razorpayOrderId: null,
      amount: 0,
      keyId: null,
      creditsGranted,
      unlockedCount,
      unlockWarning,
    };
  }

  async verifyPayment(dto: VerifyPracticePaperPaymentDto, franchiseId: string) {
    const isValid = this.razorpayGateway.verifySignature(
      dto.razorpayOrderId,
      dto.razorpayPaymentId,
      dto.signature,
    );
    if (!isValid) throw new BadRequestException("Invalid payment signature");

    const purchase = await this.purchaseRepo.findByRazorpayOrderId(dto.razorpayOrderId);
    if (!purchase) throw new NotFoundException("Purchase not found");
    if (purchase.franchiseId !== franchiseId) {
      throw new ForbiddenException("Purchase does not belong to this franchise");
    }
    if (purchase.paymentStatus === "COMPLETED") {
      return { success: true, purchase, alreadyCompleted: true };
    }

    await this.transactionService.run(async (transaction) => {
      purchase.paymentStatus = "COMPLETED";
      purchase.razorpayPaymentId = dto.razorpayPaymentId;
      await purchase.save({ transaction });
      await this.accessService.autoUnlockNextPapers(
        purchase.studentId,
        franchiseId,
        purchase.creditsGranted,
        purchase.id,
        transaction,
      );
    });

    return { success: true, purchase, alreadyCompleted: false };
  }

  async getStudentBalanceSummary(studentId: number, franchiseId: string) {
    await this.assertStudentAccess(studentId, franchiseId);
    const balance = await this.balanceRepo.getOrCreateForStudent(studentId);
    const purchases = await this.purchaseRepo.listByStudentId(studentId);
    return {
      remainingCredits: balance.remainingCredits,
      purchases,
    };
  }
}
