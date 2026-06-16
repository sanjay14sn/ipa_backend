import {
  AgreementContent,
  AgreementTemplateKind,
} from "@shared/types/agreement-content";
import { ErrorException } from "@shared/errors/error-exception";

export interface ProgramAgreementTemplateProps {
  id: number;
  /** null = global default template (fallback for programs with no own version). */
  programId: number | null;
  kind: AgreementTemplateKind;
  version: number;
  content: AgreementContent;
  isCurrent: boolean;
  createdBy: number;
  updatedBy: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

function assertValidContent(content: AgreementContent): void {
  if (
    !content ||
    typeof content !== "object" ||
    typeof content.title !== "string" ||
    !Array.isArray(content.sections)
  ) {
    throw new ErrorException(
      "BAD_REQUEST",
      "Agreement template content must be an object with a title and a sections array",
    );
  }
}

/**
 * A versioned, per-program legal-agreement template. Each save creates a NEW
 * row (version + 1) and marks it current; the service flips the prior current
 * row to `isCurrent = false`, so full edit history is retained for review.
 */
export class ProgramAgreementTemplateEntity {
  private constructor(private readonly props: ProgramAgreementTemplateProps) {}

  static create(input: {
    programId: number | null;
    kind: AgreementTemplateKind;
    content: AgreementContent;
    createdBy: number;
  }): ProgramAgreementTemplateEntity {
    assertValidContent(input.content);
    return new ProgramAgreementTemplateEntity({
      id: 0,
      programId: input.programId,
      kind: input.kind,
      version: 1,
      content: input.content,
      isCurrent: true,
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
    });
  }

  static reconstitute(
    props: ProgramAgreementTemplateProps,
  ): ProgramAgreementTemplateEntity {
    return new ProgramAgreementTemplateEntity(props);
  }

  /** Build the next (unsaved) version row carrying new content. */
  nextVersion(
    content: AgreementContent,
    updatedBy: number,
  ): ProgramAgreementTemplateEntity {
    assertValidContent(content);
    return new ProgramAgreementTemplateEntity({
      ...this.props,
      id: 0,
      version: this.props.version + 1,
      content,
      isCurrent: true,
      updatedBy,
      createdAt: null,
      updatedAt: null,
    });
  }

  get id(): number {
    return this.props.id;
  }

  get version(): number {
    return this.props.version;
  }

  toProps(): ProgramAgreementTemplateProps {
    return { ...this.props };
  }
}
