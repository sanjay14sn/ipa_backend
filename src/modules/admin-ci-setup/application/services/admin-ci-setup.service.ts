import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import {
  SetupExistingCIDto,
  SetupExistingCIResult,
} from '../dto/setup-existing-ci.dto';

@Injectable()
export class AdminCISetupService {
  async setupExisting(
    _dto: SetupExistingCIDto,
    _admin: AdminJwtPayload,
  ): Promise<SetupExistingCIResult> {
    throw new Error('AdminCISetupService.setupExisting not implemented yet');
  }
}
