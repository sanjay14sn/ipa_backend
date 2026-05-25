import { IsInt, Min } from "class-validator";

export class CreateStreamTransitionDto {
  @IsInt()
  @Min(1)
  programId: number;

  @IsInt()
  @Min(1)
  fromStreamId: number;

  @IsInt()
  @Min(1)
  toStreamId: number;

  @IsInt()
  @Min(1)
  toLevelDisplayOrder: number;
}
