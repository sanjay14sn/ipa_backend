import { IsDateString } from "class-validator";

export class ApproveCiApplicationDto {
  @IsDateString()
  validFrom: string;

  @IsDateString()
  validUntil: string;
}
