import { IsNotEmpty, IsOptional, IsString } from "class-validator";

export class SignAgreementDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  signaturePath?: string;
}
