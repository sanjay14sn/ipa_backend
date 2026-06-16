import { Type } from "class-transformer";
import {
  IsBoolean,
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

  /** Admin-facing label within the program's certificate pool. */
  @IsString()
  @IsNotEmpty()
  name: string;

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
  @IsBoolean()
  isActive?: boolean;
}
