import { Inject, Injectable } from '@nestjs/common';
import { Sequelize, Transaction } from '@sequelize/core';

@Injectable()
export class TransactionService {
  constructor(@Inject('SEQUELIZE') private readonly sequelize: Sequelize) {}

  async run<R>(fn: (t: Transaction) => Promise<R>): Promise<R> {
    return this.sequelize.transaction(async (t) => fn(t));
  }
}
