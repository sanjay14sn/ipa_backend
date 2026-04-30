import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AdminRepository } from '../../infrastructure/repositories/admin.repository';
import { ErrorException } from '@shared/errors/error-exception';
import { CreateAdminDto } from '../dto/create-admin.dto';
import { PaginationService } from '@shared/pagination/pagination.service';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { Admin } from '../../infrastructure/persistence/admin.model';

@Injectable()
export class AdminService {
  constructor(
    private readonly adminRepo: AdminRepository,
    private readonly pagination: PaginationService,
  ) {}

  async findById(id: number) {
    return this.adminRepo.findById(id);
  }

  async list(query: ListQueryDto = {}) {
    const q: ListQueryDto = {
      ...query,
      sortOrder: query.sortOrder ?? 'ASC',
    };
    return this.pagination.paginateWithQuery<Admin>(Admin, q, {
      searchFields: ['name', 'emailId'],
      defaultSortField: 'id',
    });
  }

  async create(dto: CreateAdminDto) {
    const exists = await this.adminRepo.findOne({ emailId: dto.emailId } as any);
    if (exists) throw new ErrorException('BAD_REQUEST', 'Email exists');
    const hash = await bcrypt.hash(dto.password, 10);
    return this.adminRepo.create({
      name: dto.name,
      emailId: dto.emailId,
      phone: dto.phone,
      password: hash,
      role: dto.role ?? 'staff',
    } as any);
  }
}
