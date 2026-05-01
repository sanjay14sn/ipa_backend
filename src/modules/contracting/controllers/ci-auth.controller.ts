import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as fs from 'fs';
import * as path from 'path';
import { CourseInstructorJwtGuard } from '@infra/auth/course-instructor-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { CourseInstructorJwtPayload } from '@infra/auth/auth.types';
import { resolveProjectRoot } from '@infra/paths/project-root';
import { SignAgreementDto } from '../application/dto/sign-agreement.dto';
import { AgreementsService } from '../application/services/agreements.service';

type UploadedSignatureFile = {
  buffer?: Buffer;
  originalname?: string;
};

@Controller('ci/agreement')
@UseGuards(CourseInstructorJwtGuard)
export class ContractingCiAuthController {
  constructor(private readonly agreements: AgreementsService) {}

  @Get()
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.agreements.getLatestCiAgreementForInstructor(user.instructorId);
  }

  @Post(':id/sign')
  @UseInterceptors(FileInterceptor('signature'))
  sign(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: SignAgreementDto,
    @UploadedFile() file?: UploadedSignatureFile,
  ) {
    let signaturePath = dto?.signaturePath?.trim();
    if (file?.buffer?.length) {
      const dir = path.join(
        resolveProjectRoot(),
        'uploads',
        'agreement-signatures',
      );
      fs.mkdirSync(dir, { recursive: true });
      const ext = path.extname(file.originalname || '') || '.png';
      const name = `ci-ag-${id}-${Date.now()}${ext}`;
      const full = path.join(dir, name);
      fs.writeFileSync(full, file.buffer);
      signaturePath = `agreement-signatures/${name}`;
    }
    if (!signaturePath) {
      throw new BadRequestException(
        'signature file or signaturePath is required',
      );
    }
    return this.agreements.signCiAgreementAsInstructor({
      agreementId: id,
      instructorId: user.instructorId,
      signaturePath,
    });
  }
}

