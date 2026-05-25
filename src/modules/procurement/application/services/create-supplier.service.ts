import { Injectable } from "@nestjs/common";
import { CreateSupplierDto } from "../dto/create-supplier.dto";
import { SupplierAggregate } from "../../domain/entities/supplier.aggregate";
import {
  ISupplierRepository,
  SUPPLIER_REPOSITORY,
} from "../../domain/interfaces/i-supplier.repository";
import { Inject } from "@nestjs/common";

@Injectable()
export class CreateSupplierService {
  constructor(
    @Inject(SUPPLIER_REPOSITORY)
    private readonly suppliers: ISupplierRepository,
  ) {}

  async execute(dto: CreateSupplierDto) {
    return this.suppliers.create(
      SupplierAggregate.create({
        ...dto,
        code:
          dto.code?.trim() ||
          `SUP-${Date.now().toString().slice(-5)}-${Math.floor(
            Math.random() * 100,
          )
            .toString()
            .padStart(2, "0")}`,
        isActive: dto.isActive ?? true,
        sourcingTerms: [],
      }),
    );
  }
}
