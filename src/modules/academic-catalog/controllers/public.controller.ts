import { Controller, Get, Param, ParseIntPipe } from "@nestjs/common";
import { ProgramService } from "../application/services/program.service";

@Controller("catalog")
export class AcademicCatalogPublicController {
  constructor(private readonly programService: ProgramService) {}

  @Get("program")
  programs() {
    return this.programService.listPrograms();
  }

  @Get("program/:id")
  program(@Param("id", ParseIntPipe) id: number) {
    return this.programService.getProgram(id);
  }
}
