import { Type } from "class-transformer";
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from "class-validator";

export class SetCertificateTemplateDto {
  @Type(() => Number)
  @IsInt()
  programId: number;

  @IsString()
  @IsNotEmpty()
  templatePdfPath: string;

  @IsString()
  @IsNotEmpty()
  certificateTitle: string;

  @IsString()
  @IsNotEmpty()
  issuerName: string;

  @IsObject()
  fieldCoordinates: Record<string, unknown>;

  @IsOptional()
  @IsString()
  additionalText?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  streamId?: number;
}
