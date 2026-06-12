import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

export function ciCookie(
  app: INestApplication,
  franchiseeId: number,
  instructorId: number,
  franchiseId: string,
  programId: number,
): string {
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const secret = config.get<string>('jwt.courseInstructorAccessSecret');
  const token = jwt.sign(
    { sub: franchiseeId, instructorId, franchiseId, programId, role: 'course-instructor' } as any,
    { secret, expiresIn: 3600 },
  );
  return `courseInstructorAccessToken=${token}`;
}

export function adminCookie(app: INestApplication, adminId: number): string {
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const secret = config.get<string>('jwt.adminAccessSecret');
  const token = jwt.sign(
    { sub: adminId, role: 'admin' } as any,
    { secret, expiresIn: 3600 },
  );
  return `adminAccessToken=${token}`;
}

export function franchiseeCookie(
  app: INestApplication,
  franchiseeId: number,
  franchiseId: string,
): string {
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const secret = config.get<string>('jwt.franchiseeAccessSecret');
  const token = jwt.sign(
    { sub: franchiseeId, franchiseId, role: 'franchisee' } as any,
    { secret, expiresIn: 3600 },
  );
  return `franchiseeAccessToken=${token}`;
}
