import { Injectable, Inject } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { Counter } from "./counter.model";

@Injectable()
export class CounterRepository {
  constructor(@Inject("SEQUELIZE") private readonly sequelize: Sequelize) {}

  /**
   * Atomically increments the counter for (scope, key) and returns the NEW value.
   * Must run inside the caller's ambient transaction. If no row exists, creates it with value=1.
   */
  async allocate(scope: string, key: string, transaction: Transaction): Promise<number> {
    // 1. FindOrCreate with value=1 (the first allocation)
    const [, created] = await Counter.findOrCreate({
      where: { scope, key },
      defaults: { scope, key, value: 1 },
      transaction,
    });
    if (created) return 1;

    // 2. Row already exists — re-fetch with SELECT FOR UPDATE, increment and save
    const locked = await Counter.findOne({
      where: { scope, key },
      transaction,
      lock: true, // SELECT FOR UPDATE
    });
    if (!locked) throw new Error(`Counter(${scope}/${key}) disappeared`);
    locked.value += 1;
    await locked.save({ transaction });
    return locked.value;
  }
}
