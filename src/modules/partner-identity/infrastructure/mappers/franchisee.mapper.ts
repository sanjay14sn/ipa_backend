import { Franchisee } from "../persistence/franchisee.model";
import {
  FranchiseeEntity,
  FranchiseeProps,
} from "../../domain/entities/franchisee.entity";

export class FranchiseeMapper {
  static toDomain(model: Franchisee): FranchiseeEntity {
    const props: FranchiseeProps = {
      id: model.id,
      /** The `franchisee` table has no `isActive` column; treat current rows as active. */
      isActive: true,
      refreshToken: model.refreshToken ?? null,
      franchiseeSignature: model.franchiseeSignature ?? null,
    };
    return FranchiseeEntity.reconstitute(props);
  }
}
