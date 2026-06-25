import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { InventoryLocationRepository } from "../../infrastructure/repositories/inventory-location.repository";

/**
 * Cross-context entry point for provisioning a regional admin's warehouse.
 * A warehouse is just an InventoryLocation; keeping creation + code generation
 * here means other contexts (platform-admin) never touch the InventoryLocation
 * model directly.
 */
@Injectable()
export class InventoryWarehouseFacade {
  constructor(private readonly locations: InventoryLocationRepository) {}

  async provisionWarehouse(
    input: {
      name: string;
      address?: string | null;
      city?: string | null;
      state?: string | null;
    },
    options?: { transaction?: Transaction },
  ): Promise<{ id: number }> {
    const slug =
      (input.state ?? "").replace(/[^a-zA-Z0-9]+/g, "").toUpperCase().slice(0, 8) ||
      "WH";
    const code = `WH-${slug}-${Date.now().toString().slice(-6)}-${Math.floor(
      Math.random() * 100,
    )
      .toString()
      .padStart(2, "0")}`;
    const location = await this.locations.createWarehouse(
      {
        code,
        name: input.name,
        address: input.address ?? null,
        city: input.city ?? null,
      },
      options,
    );
    return { id: location.id };
  }
}
