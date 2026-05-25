/** Parse Nest/jsonwebtoken-style expires (e.g. 15m, 7d, 604800) to seconds. */
export function parseExpiresToSeconds(
  exp: string | undefined,
  fallbackSec: number,
): number {
  if (!exp || typeof exp !== "string") return fallbackSec;
  const s = exp.trim();
  const plain = /^(\d+)$/.exec(s);
  if (plain) return parseInt(plain[1], 10);
  const m = /^(\d+)\s*([smhd])$/i.exec(s);
  if (!m) return fallbackSec;
  const n = parseInt(m[1], 10);
  const u = m[2].toLowerCase();
  if (u === "s") return n;
  if (u === "m") return n * 60;
  if (u === "h") return n * 3600;
  return n * 86400;
}
