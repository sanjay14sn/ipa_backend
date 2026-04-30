import { FindOptions, Op } from '@sequelize/core';
import { ListQueryDto } from './pagination.dto';

export interface BuildListOptionsConfig {
  searchFields?: string[];
  staticWhere?: Record<string, unknown>;
  /** Merged with staticWhere (e.g. optional filters from ListQueryDto). */
  extraWhere?: Record<string, unknown>;
  defaultSortField?: string;
}

const SORT_FIELD_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function sanitizeSortField(
  field: string | undefined,
  defaultField: string,
): string {
  const f = field?.trim();
  if (!f || !SORT_FIELD_RE.test(f)) return defaultField;
  return f;
}

/**
 * Builds Sequelize FindOptions (where + order) for list queries.
 * Does not set limit/offset — PaginationService adds those.
 */
export function buildListOptions<M>(
  query: ListQueryDto,
  config: BuildListOptionsConfig = {},
): FindOptions<M> {
  const baseWhere: Record<string, unknown> = {
    ...(config.staticWhere ?? {}),
    ...(config.extraWhere ?? {}),
  };

  const search = query.search?.trim();
  const searchFields = config.searchFields?.filter(Boolean) ?? [];

  let where: Record<string, unknown> | undefined;
  if (search && searchFields.length > 0) {
    const orClause = searchFields.map((field) => ({
      [field]: { [Op.iLike]: `%${search}%` },
    }));
    const parts: unknown[] = [];
    if (Object.keys(baseWhere).length > 0) {
      parts.push(baseWhere);
    }
    parts.push({ [Op.or]: orClause });
    where =
      parts.length === 1
        ? (parts[0] as Record<string, unknown>)
        : ({ [Op.and]: parts } as Record<string, unknown>);
  } else if (Object.keys(baseWhere).length > 0) {
    where = baseWhere;
  }

  const defaultSort = config.defaultSortField ?? 'id';
  const sortField = sanitizeSortField(query.sortBy, defaultSort);
  const sortOrder = query.sortOrder === 'ASC' ? 'ASC' : 'DESC';

  const options: FindOptions<M> = {
    order: [[sortField, sortOrder]] as FindOptions<M>['order'],
  };
  if (where) {
    (options as FindOptions<M>).where = where as FindOptions<M>['where'];
  }

  return options;
}
