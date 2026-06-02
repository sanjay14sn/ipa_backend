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
    // Ensure row exists — Sequelize handles UniqueConstraint race internally
    await Counter.findOrCreate({
      where: { scope, key } as any,
      defaults: { value: 0 } as any,
      transaction,
    });

    // Atomic UPDATE ... SET value = value + 1 RETURNING * — single round trip, returns new value.
    // increment(returning:true) resolves to [affectedRows, affectedCount]; the rows are in slot 0.
    const [rows] = await Counter.increment('value', {
      by: 1,
      where: { scope, key } as any,
      transaction,
      returning: true,
    });
    const row = (rows as unknown as Counter[])[0];
    if (!row) throw new Error(`Counter(${scope}/${key}) disappeared after increment`);
    return row.value;
  }
}
