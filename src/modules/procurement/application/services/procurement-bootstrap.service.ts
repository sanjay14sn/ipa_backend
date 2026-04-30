import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ProcurementBootstrapRepository } from '../../infrastructure/repositories/procurement-bootstrap.repository';

@Injectable()
export class ProcurementBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(ProcurementBootstrapService.name);

  constructor(private readonly bootstrapRepo: ProcurementBootstrapRepository) {}

  async onModuleInit() {
    await this.backfillSupplierCodes();
    await this.backfillSupplierTerms();
  }

  private async backfillSupplierCodes() {
    await this.bootstrapRepo.backfillSupplierCodes();
  }

  private async backfillSupplierTerms() {
    if (await this.bootstrapRepo.hasSupplierTerms()) return;

    const seeded = await this.bootstrapRepo.seedSupplierTermsFromSource();
    if (seeded <= 0) return;
    this.logger.log(
      `Seeded ${seeded} supplier item terms from source tables`,
    );
  }
}
