import { Injectable } from "@nestjs/common";
import { DevicePushTokenRepository } from "../../infrastructure/repositories/device-push-token.repository";

@Injectable()
export class PushTokenService {
  constructor(private readonly tokens: DevicePushTokenRepository) {}

  async register(input: {
    recipientType: string;
    recipientId: number;
    token: string;
    platform?: string;
  }) {
    const token = input.token.trim();
    const platform = (input.platform || "android").trim().slice(0, 16);
    const existing = await this.tokens.findByToken(token);
    if (existing) {
      await this.tokens.update({ id: existing.id } as never, {
        recipientType: input.recipientType,
        recipientId: input.recipientId,
        platform,
      } as never);
      return { saved: true };
    }
    await this.tokens.create({
      recipientType: input.recipientType,
      recipientId: input.recipientId,
      token,
      platform,
    } as never);
    return { saved: true };
  }

  async tokensFor(recipientType: string, recipientId: number) {
    const rows = await this.tokens.findByRecipient(recipientType, recipientId);
    return rows.map((row) => row.token);
  }
}
