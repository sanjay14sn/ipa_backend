import { Response } from "express";

/**
 * Writes an access+refresh cookie pair with standard security settings.
 * Shared by auth services that use the same cookie shape.
 */
export function writeAuthCookiePair(
  res: Response,
  accessName: string,
  refreshName: string,
  accessToken: string,
  refreshToken: string,
  accessMs: number,
  refreshMs: number,
): void {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie(accessName, accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProd,
    maxAge: accessMs,
  });
  res.cookie(refreshName, refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProd,
    maxAge: refreshMs,
  });
}
