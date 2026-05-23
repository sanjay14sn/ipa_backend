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
  // Use a merge that preserves Symbol keys. `{...a, ...b}` already does this,
  // but the subsequent emptiness check must too — Object.keys() ignores
  // Symbol keys, so an extraWhere like `{ [Op.or]: [...] }` would
  // silently report "empty" and the WHERE clause would be dropped entirely.
  // Reflect.ownKeys() enumerates both string and symbol keys.
  const baseWhere: Record<string | symbol, unknown> = {
    ...(config.staticWhere ?? {}),
    ...(config.extraWhere ?? {}),
  };
  // Copy any symbol-keyed entries that spread doesn't carry (older TS targets
  // pre-ES2018 don't spread symbol keys; the project targets ES2021 so this
  // is belt-and-suspenders, but explicit so the intent is documented).
  for (const src of [config.staticWhere, config.extraWhere]) {
    if (!src) continue;
    for (const k of Object.getOwnPropertySymbols(src)) {
      (baseWhere as any)[k] = (src as any)[k];
    }
  }
  const baseHasKeys = Reflect.ownKeys(baseWhere).length > 0;

  const search = query.search?.trim();
  const searchFields = config.searchFields?.filter(Boolean) ?? [];

  let where: Record<string, unknown> | undefined;
  if (search && searchFields.length > 0) {
    const orClause = searchFields.map((field) => ({
      [field]: { [Op.iLike]: `%${search}%` },
    }));
    const parts: unknown[] = [];
    if (baseHasKeys) {
      parts.push(baseWhere);
    }
    parts.push({ [Op.or]: orClause });
    where =
      parts.length === 1
        ? (parts[0] as Record<string, unknown>)
        : ({ [Op.and]: parts } as Record<string, unknown>);
  } else if (baseHasKeys) {
    where = baseWhere as Record<string, unknown>;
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
