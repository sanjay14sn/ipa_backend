import { IsInt, IsString, Matches, MaxLength, Min } from "class-validator";

export class CompleteTourDto {
  /** Stable tour identifier, e.g. "dashboard-intro". */
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z0-9-]+$/)
  tourKey!: string;

  /** Version of the tour the user completed. */
  @IsInt()
  @Min(1)
  version!: number;
}
