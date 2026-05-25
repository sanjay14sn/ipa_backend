import { ErrorException } from "@shared/errors/error-exception";

export interface StreamTransitionProps {
  id: number;
  programId: number;
  fromStreamId: number;
  toStreamId: number;
  toLevelDisplayOrder: number;
  createdBy: number;
  updatedBy: number;
}

export type StreamTransitionUpdatePatch = Partial<
  Pick<
    StreamTransitionProps,
    "programId" | "fromStreamId" | "toStreamId" | "toLevelDisplayOrder"
  >
>;

export class StreamTransitionEntity {
  private constructor(private readonly props: StreamTransitionProps) {}

  static create(input: {
    programId: number;
    fromStreamId: number;
    toStreamId: number;
    toLevelDisplayOrder: number;
    createdBy: number;
    updatedBy: number;
  }): StreamTransitionEntity {
    StreamTransitionEntity.assertDistinctStreams(
      input.fromStreamId,
      input.toStreamId,
    );
    return new StreamTransitionEntity({
      id: 0,
      programId: input.programId,
      fromStreamId: input.fromStreamId,
      toStreamId: input.toStreamId,
      toLevelDisplayOrder: input.toLevelDisplayOrder,
      createdBy: input.createdBy,
      updatedBy: input.updatedBy,
    });
  }

  static reconstitute(props: StreamTransitionProps): StreamTransitionEntity {
    return new StreamTransitionEntity(props);
  }

  private static assertDistinctStreams(
    fromStreamId: number,
    toStreamId: number,
  ): void {
    if (fromStreamId === toStreamId) {
      throw new ErrorException(
        "BAD_REQUEST",
        "fromStream and toStream must differ",
      );
    }
  }

  update(
    patch: StreamTransitionUpdatePatch,
    updatedBy: number,
  ): StreamTransitionEntity {
    const next: StreamTransitionProps = {
      ...this.props,
      ...patch,
      updatedBy,
    };
    StreamTransitionEntity.assertDistinctStreams(
      next.fromStreamId,
      next.toStreamId,
    );
    return new StreamTransitionEntity(next);
  }

  toProps(): StreamTransitionProps {
    return { ...this.props };
  }
}
