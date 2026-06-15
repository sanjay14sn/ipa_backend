import { IsNotEmpty, IsOptional, IsString } from "class-validator";

export class CreateProgramDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  code?: string;
}
