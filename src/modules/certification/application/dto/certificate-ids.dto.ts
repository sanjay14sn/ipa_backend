import { Type } from "class-transformer";
import { IsArray, IsInt, IsOptional, Min } from "class-validator";

/**
 * The bulk certificate routes all take a list of progression ids.
 *
 * Required vs optional is preserved from the handlers: the approve routes
 * demand `ids`, the dispatch preview/confirm routes tolerate its absence and
 * fall back to `[]`.
 */
export class CertificateIdsDto {
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Type(() => Number)
  ids: number[];
}

export class OptionalCertificateIdsDto {
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Type(() => Number)
  ids?: number[];
}

export class ConfirmBulkDispatchDto extends OptionalCertificateIdsDto {
  /** Attach to an existing dispatch order instead of creating one. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  orderId?: number;
}
