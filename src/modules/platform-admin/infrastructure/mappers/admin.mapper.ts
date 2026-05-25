import { Admin } from "../persistence/admin.model";
import { AdminEntity, AdminProps } from "../../domain/entities/admin.entity";

export class AdminMapper {
  static toDomain(model: Admin): AdminEntity {
    const props: AdminProps = {
      id: model.id,
      emailId: model.emailId,
      refreshToken: model.refreshToken ?? null,
    };
    return AdminEntity.reconstitute(props);
  }
}
