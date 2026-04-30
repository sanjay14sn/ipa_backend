/** Small value object for currency amounts (INR-first). */

export class Money {
  private constructor(
    readonly amount: number,
    readonly currency: string,
  ) {}

  static inr(amount: number): Money {
    return new Money(amount, 'INR');
  }

  static zero(currency = 'INR'): Money {
    return new Money(0, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount + other.amount, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount - other.amount, this.currency);
  }

  multiply(factor: number): Money {
    return new Money(this.amount * factor, this.currency);
  }

  isPositive(): boolean {
    return this.amount > 0;
  }

  equals(other: Money): boolean {
    return (
      this.currency === other.currency &&
      Math.abs(this.amount - other.amount) < Number.EPSILON
    );
  }

  /** Minor units (e.g. paise for INR). */
  toMinorUnits(): number {
    return Math.round(this.amount * 100);
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new Error(`Currency mismatch: ${this.currency} vs ${other.currency}`);
    }
  }
}
