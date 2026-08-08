import { IsOptional, IsString } from "class-validator";
import { ListQueryDto } from "@shared/pagination/pagination.dto";

export class StudentListQueryDto extends ListQueryDto {
  /** Agreement scope filter; parsed by the handler's individual @Query binding. */
  @IsOptional()
  @IsString()
  agreementId?: string;
}
