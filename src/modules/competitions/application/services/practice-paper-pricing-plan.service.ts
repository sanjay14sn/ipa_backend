import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PracticePaperPricingPlanRepository } from "../../infrastructure/repositories/practice-paper-pricing-plan.repository";
import {
  CreatePracticePaperPricingPlanDto,
  UpdatePracticePaperPricingPlanDto,
} from "../dtos/practice-paper-pricing.dto";

@Injectable()
export class PracticePaperPricingPlanService {
  constructor(private readonly planRepo: PracticePaperPricingPlanRepository) {}

  listAllPlans() {
    return this.planRepo.listAllOrdered();
  }

  listActivePlans() {
    return this.planRepo.listActive();
  }

  async getPlanById(id: number) {
    const plan = await this.planRepo.findById(id);
    if (!plan) throw new NotFoundException("Pricing plan not found");
    return plan;
  }

  async createPlan(dto: CreatePracticePaperPricingPlanDto) {
    if (dto.paidQuestionPapers < 1) {
      throw new BadRequestException("Paid question papers must be at least 1");
    }
    return this.planRepo.createPlan({
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      paidQuestionPapers: dto.paidQuestionPapers,
      bonusQuestionPapers: dto.bonusQuestionPapers ?? 0,
      priceInr: dto.priceInr,
      isActive: dto.isActive ?? true,
      displayOrder: dto.displayOrder ?? 0,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
    });
  }

  async updatePlan(id: number, dto: UpdatePracticePaperPricingPlanDto) {
    await this.getPlanById(id);
    await this.planRepo.updatePlanById(id, {
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      paidQuestionPapers: dto.paidQuestionPapers,
      bonusQuestionPapers: dto.bonusQuestionPapers ?? 0,
      priceInr: dto.priceInr,
      isActive: dto.isActive ?? true,
      displayOrder: dto.displayOrder ?? 0,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
    });
    return this.getPlanById(id);
  }

  async deletePlan(id: number) {
    await this.getPlanById(id);
    await this.planRepo.deletePlanById(id);
    return { success: true };
  }
}
