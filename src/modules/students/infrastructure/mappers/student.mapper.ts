import { Student } from "../persistence/student.model";
import {
  StudentEntity,
  StudentProps,
  IdCardStatus,
  StudentStatus,
} from "../../domain/entities/student.entity";

export class StudentMapper {
  static toDomain(model: Student): StudentEntity {
    const props: StudentProps = {
      id: model.id,
      franchiseId: model.franchiseId,
      programId: model.programId,
      levelId: model.levelId,
      name: model.name,
      rollNo: model.rollNo,
      sex: model.sex,
      dateOfBirth: model.dateOfBirth,
      status: (model.status ?? "active") as StudentStatus,
      idIssued: (model.idIssued ?? "Not Requested") as IdCardStatus,
      idIssueDate: model.idIssueDate ?? null,
      idRequestedAt: model.idRequestedAt ?? null,
      updatedBy: model.updatedBy ?? null,
    };
    return StudentEntity.reconstitute(props);
  }

  static levelUpdate(entity: StudentEntity): {
    levelId: number;
    updatedBy: number;
  } {
    const p = entity.toProps();
    return { levelId: p.levelId, updatedBy: p.updatedBy! };
  }
}
