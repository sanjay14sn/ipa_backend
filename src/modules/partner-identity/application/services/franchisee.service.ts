import { Injectable } from '@nestjs/common';
import { FranchiseeRepository } from '../../infrastructure/repositories/franchisee.repository';
import { ErrorException } from '@shared/errors/error-exception';

@Injectable()
export class FranchiseeService {
  constructor(private readonly repo: FranchiseeRepository) {}

  findById(id: number) {
    return this.repo.findById(id);
  }

  findByEmail(email: string) {
    return this.repo.findOne({ email } as any);
  }

  /** Profile without franchise-network aggregate; compose in controller. */
  async meProfile(franchiseeId: number) {
    const f = await this.repo.findById(franchiseeId);
    if (!f) throw new ErrorException('FRANCHISEE_NOT_FOUND');
    const { password, refreshToken, ...rest } = f.get({ plain: true }) as any;
    const mail = rest.mail ?? rest.email ?? '';
    return {
      ...rest,
      mail,
      email: rest.email ?? mail,
    };
  }
}
