import { Injectable, OnModuleInit } from "@nestjs/common";
import { ProcurementBootstrapRepository } from "../../infrastructure/repositories/procurement-bootstrap.repository";

@Injectable()
export class ProcurementBootstrapService implements OnModuleInit {
  constructor(private readonly bootstrapRepo: ProcurementBootstrapRepository) {}

  async onModuleInit() {
    await this.backfillSupplierCodes();
    await this.bootstrapRepo.ensureHqSupplier();
  }

  private async backfillSupplierCodes() {
    await this.bootstrapRepo.backfillSupplierCodes();
  }
}
