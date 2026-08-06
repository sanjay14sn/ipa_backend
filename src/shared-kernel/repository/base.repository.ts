import {
  Model,
  FindOptions,
  CreateOptions,
  UpdateOptions,
  DestroyOptions,
  WhereOptions,
  Transaction,
} from '@sequelize/core';
import { Sequelize } from '@sequelize/core';
import {
  ListQueryDto,
  MAX_PAGE_LIMIT,
  PaginatedResult,
} from '../pagination/pagination.dto';

/** Sequelize v7 model ctor typing is strict; use loose `typeof Model` at repository boundary */
export abstract class BaseRepository<
  M extends Model,
  PK extends string | number,
> {
  /** `any`: Sequelize v7 model ctor is not assignable to `typeof Model` under strict generics */
  constructor(
    protected readonly model: any,
    protected readonly sequelize: Sequelize,
  ) {}

  async findById(id: PK, options?: FindOptions<M>): Promise<M | null> {
    return (this.model as any).findByPk(id, options);
  }

  async findOne(
    where: WhereOptions<M>,
    options?: Omit<FindOptions<M>, 'where'>,
  ): Promise<M | null> {
    return (this.model as any).findOne({ where, ...options });
  }

  async findAll(options?: FindOptions<M>): Promise<M[]> {
    return (this.model as any).findAll(options);
  }

  async findPaginated(
    query: ListQueryDto,
    options?: Omit<FindOptions<M>, 'limit' | 'offset'>,
  ): Promise<PaginatedResult<M>> {
    const page = query.page ?? 1;
    // Clamped here as well as in the DTO: internal callers build ListQueryDto
    // objects directly, bypassing the ValidationPipe entirely.
    const limit = Math.min(Math.max(query.limit ?? 20, 1), MAX_PAGE_LIMIT);
    const offset = (page - 1) * limit;
    const { count, rows } = await (this.model as any).findAndCountAll({
      ...options,
      limit,
      offset,
    });
    return { rows, total: count, page, limit };
  }

  async create(values: Partial<M>, options?: CreateOptions<M>): Promise<M> {
    return (this.model as any).create(values as any, options);
  }

  async update(
    where: WhereOptions<M>,
    values: Partial<M>,
    options?: Omit<UpdateOptions<M>, 'where'>,
  ): Promise<[number]> {
    return (this.model as any).update(values as any, { where, ...options });
  }

  async destroy(
    where: WhereOptions<M>,
    options?: DestroyOptions<M>,
  ): Promise<number> {
    return (this.model as any).destroy({ where, ...options });
  }

  getTransactionOptions(transaction?: Transaction) {
    return transaction ? { transaction } : {};
  }
}
