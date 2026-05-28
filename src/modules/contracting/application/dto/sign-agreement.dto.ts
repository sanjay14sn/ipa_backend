import { IsBoolean, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Transform } from "class-transformer";

export class SignAgreementDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  signaturePath?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === true || value === "true")
  useExisting?: boolean;
}
