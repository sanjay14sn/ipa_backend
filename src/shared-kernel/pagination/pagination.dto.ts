import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

/** Hard ceiling on any client-supplied page size. See MAX_PAGE_LIMIT usage. */
export const MAX_PAGE_LIMIT = 100;

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  /**
   * Capped: unbounded, `?limit=100000000` pulled an entire table into Node
   * memory. The repository clamps too, so a caller constructing the query
   * object directly cannot bypass the DTO.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit?: number = 20;
}

/** Unified list query for table-style endpoints (pagination + search + sort + common filters). */
export class ListQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  sortBy?: string;

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC' = 'DESC';

  /** Used by certification templates, agreements context, etc. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;

  /** Franchise scope (UUID) for admin list filters */
  @IsOptional()
  @IsString()
  franchiseId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  orderType?: string;

  @IsOptional()
  @IsString()
  paymentStatus?: string;

  /** Certificate dispatch scope — raw enum: NOT_DISPATCHED | DISPATCHED. */
  @IsOptional()
  @IsString()
  dispatchStatus?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    return value === 'true' || value === true || value === '1';
  })
  @IsBoolean()
  unreadOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  levelId?: number;

  /** Stream scope — certificate templates and stream certifications. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  streamId?: number;

  /** Student scope — stream certification lists. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  studentId?: number;

  @IsOptional()
  @IsString()
  idStatus?: string;

  @IsOptional()
  @IsString()
  method?: string;
}

export interface PaginatedResult<T> {
  rows: T[];
  total: number;
  page: number;
  limit: number;
}
