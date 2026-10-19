import { Inject, Injectable } from "@nestjs/common";
import { BaseRepository } from "@shared/repository/base.repository";
import { DevicePushToken } from "../persistence/device-push-token.model";

@Injectable()
export class DevicePushTokenRepository extends BaseRepository<
  DevicePushToken,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: unknown) {
    super(DevicePushToken, sequelize as never);
  }

  findByToken(token: string) {
    return this.findOne({ token } as never);
  }

  findByRecipient(recipientType: string, recipientId: number) {
    return this.findAll({
      where: { recipientType, recipientId } as never,
      attributes: ["token"],
    });
  }
}
