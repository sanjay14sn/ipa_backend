import { CiStatus } from '../../../../shared-kernel/enums/domain.enums';
import { CiInvalidTransitionError } from '../../course-instructor.errors';

export interface CourseInstructorProps {
  id: number;
  status: CiStatus;
  updatedBy: number | null;
}

export class CourseInstructorEntity {
  private constructor(private readonly props: CourseInstructorProps) {}

  static reconstitute(props: CourseInstructorProps): CourseInstructorEntity {
    return new CourseInstructorEntity(props);
  }

  /** When curriculum is empty, go straight to Active; otherwise Approved. */
  finalizePendingApproval(adminId: number, skipToActive: boolean): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Pending) {
      throw new CiInvalidTransitionError('finalizePendingApproval', this.props.status);
    }
    const status = skipToActive ? CiStatus.Active : CiStatus.Approved;
    return new CourseInstructorEntity({
      ...this.props,
      status,
      updatedBy: adminId,
    });
  }

  reject(adminId: number): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Pending) {
      throw new CiInvalidTransitionError('reject', this.props.status);
    }
    return new CourseInstructorEntity({
      ...this.props,
      status: CiStatus.Rejected,
      updatedBy: adminId,
    });
  }

  /** After training rows created: move to payment collection phase. */
  scheduleTrainingPayment(adminId: number): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Approved) {
      throw new CiInvalidTransitionError('scheduleTrainingPayment', this.props.status);
    }
    return new CourseInstructorEntity({
      ...this.props,
      status: CiStatus.Payment,
      updatedBy: adminId,
    });
  }

  /** First training payment settled — enter training execution. */
  enterTraining(): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Payment) {
      throw new CiInvalidTransitionError('enterTraining', this.props.status);
    }
    return new CourseInstructorEntity({ ...this.props, status: CiStatus.Training });
  }

  /** All training levels completed. */
  activate(): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Training) {
      throw new CiInvalidTransitionError('activate', this.props.status);
    }
    return new CourseInstructorEntity({ ...this.props, status: CiStatus.Active });
  }

  toStatusPatch(): { status: CiStatus; updatedBy: number | null } {
    return { status: this.props.status, updatedBy: this.props.updatedBy };
  }
}
