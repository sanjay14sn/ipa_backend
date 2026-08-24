export class CompetitionCreatedEvent {
  constructor(
    public readonly competitionId: number,
    public readonly title: string,
    public readonly baseFee: number,
    public readonly closingDate: Date,
  ) {}
}
