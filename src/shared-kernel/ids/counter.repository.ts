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
    const [counter] = await Counter.findOrCreate({
      where: { scope, key } as any,
      defaults: { value: 0 } as any,
      transaction,
    });

    // Atomic row-level UPDATE ... SET value = value + 1 RETURNING *. The instance form
    // writes the RETURNING values back onto `counter` on Postgres, so counter.value is the
    // new value with no reload. (The static Model.increment return is a nested tuple — avoid it.)
    await counter.increment('value', { by: 1, transaction });
    if (counter.value == null) {
      throw new Error(`Counter(${scope}/${key}) disappeared after increment`);
    }
    return counter.value;
  }
}
