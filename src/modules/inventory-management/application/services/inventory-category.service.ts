import { Injectable } from '@nestjs/common';
import { InventoryCategoryRecord } from '../../infrastructure/persistence/inventory-category.model';
import { CreateInventoryCategoryDto } from '../dto/create-inventory-category.dto';

@Injectable()
export class InventoryCategoryService {
  async listActive() {
    const rows = await InventoryCategoryRecord.findAll({
      where: { isActive: true } as any,
      order: [['name', 'ASC']],
    } as any);

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? '',
      isActive: row.isActive,
    }));
  }

  async create(dto: CreateInventoryCategoryDto) {
    const existing = await InventoryCategoryRecord.findOne({
      where: { name: dto.name.trim() } as any,
    } as any);
    if (existing) return existing;

    return InventoryCategoryRecord.create({
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      isActive: dto.isActive ?? true,
    } as any);
  }
}
