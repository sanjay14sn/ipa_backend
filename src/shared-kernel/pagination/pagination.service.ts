import { Injectable } from '@nestjs/common';
import { Model, FindOptions } from '@sequelize/core';
import { ListQueryDto, PaginatedResult } from './pagination.dto';
import { BuildListOptionsConfig, buildListOptions } from './filter.builder';

@Injectable()
export class PaginationService {
  async paginate<M extends Model>(
    model: typeof Model & { new (): M },
    options: FindOptions<M>,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<M>> {
    const offset = (page - 1) * limit;
    const { count, rows } = await (model as any).findAndCountAll({
      ...options,
      limit,
      offset,
    });
    return { rows, total: count, page, limit };
  }

  async paginateWithQuery<M extends Model>(
    model: any,
    query: ListQueryDto,
    config: BuildListOptionsConfig & { include?: unknown[] } = {},
  ): Promise<PaginatedResult<M>> {
    const { include, ...listConfig } = config;
    const options = buildListOptions<M>(query, listConfig);
    if (include?.length) {
      (options as FindOptions<M>).include = include as FindOptions<M>['include'];
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return this.paginate(model, options, page, limit);
  }
}
