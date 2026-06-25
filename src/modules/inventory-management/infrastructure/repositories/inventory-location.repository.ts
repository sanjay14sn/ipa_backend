import { Inject, Injectable } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryLocation } from "../persistence/inventory-location.model";

@Injectable()
export class InventoryLocationRepository extends BaseRepository<
  InventoryLocation,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(InventoryLocation, sequelize);
  }

  async createWarehouse(
    props: {
      code: string;
      name: string;
      address?: string | null;
      city?: string | null;
    },
    options?: { transaction?: Transaction },
  ): Promise<InventoryLocation> {
    return this.create(
      {
        code: props.code,
        name: props.name,
        address: props.address ?? null,
        city: props.city ?? null,
      } as any,
      options as any,
    );
  }
}
