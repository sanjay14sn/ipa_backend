import { OmitType, PartialType } from "@nestjs/mapped-types";
import { CreateCiTrainingLevelDto } from "./create-ci-training-level.dto";

export class UpdateCiTrainingLevelDto extends PartialType(
  OmitType(CreateCiTrainingLevelDto, ["programId"] as const),
) {}
