import { IsNotEmpty, IsString } from "class-validator";

export class RejectCertificateDto {
  @IsString()
  @IsNotEmpty()
  reason: string;
}
