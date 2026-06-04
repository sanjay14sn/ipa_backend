import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { adminCookie, franchiseeCookie } from '../helpers/auth.helper';
import {
  seedAdmin,
  seedFranchise,
  seedFranchisee,
  seedLevel,
  seedProgram,
  seedStream,
} from '../helpers/seed.helper';
import { FranchiseStatus } from '@shared/enums/domain.enums';

describe('Student certification & promotion (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('enrolls student, requests certificate, approves, promotes via stream', async () => {
    if (!app) throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');
    const admin = await seedAdmin({ name: 'cert-admin' });
    const fe = await seedFranchisee('cert1');
    const franchiseId = 'FR-E2E-CERT-001';
    await seedFranchise({
      id: franchiseId,
      franchiseeId: fe.id,
      status: FranchiseStatus.Approved,
    });
    const program = await seedProgram('Cert Program');
    const stream = await seedStream('Cert Stream');
    const level1 = await seedLevel({
      streamId: stream.id,
      programId: program.id,
      name: 'Cert L1',
      code: 'C1',
      displayOrder: 1,
    });
    const level2 = await seedLevel({
      streamId: stream.id,
      programId: program.id,
      name: 'Cert L2',
      code: 'C2',
      displayOrder: 2,
    });

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);
    const aCookie = adminCookie(app, admin.id);

    const enrollRes = await request(app.getHttpServer())
      .post('/student')
      .set('Cookie', fCookie)
      .send({
        programId: program.id,
        levelId: level1.id,
        name: 'Cert Student',
        rollNo: `CR-${Date.now()}`,
        sex: 'Female',
        dateOfBirth: '2012-06-01',
      })
      .expect(200);
    const student = unwrap(enrollRes.body);

    const reqCert = await request(app.getHttpServer())
      .post('/certification/request')
      .set('Cookie', fCookie)
      .send({
        studentId: student.id,
        programId: program.id,
        levelId: level1.id,
        marksObtained: 80,
        totalMarks: 100,
      })
      .expect(200);
    const cert = unwrap(reqCert.body);
    expect(cert.status).toBe('Pending');

    const appr = await request(app.getHttpServer())
      .patch(`/admin/certification/certificate/${cert.id}/approve`)
      .set('Cookie', aCookie)
      .expect(200);
    const approved = unwrap(appr.body);
    expect(approved.status).toBe('Approved');
    expect(approved.issueDate).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/admin/certification/student/${student.id}/promote`)
      .set('Cookie', aCookie)
      .expect(200);

    const stRes = await request(app.getHttpServer())
      .get(`/student/${student.id}`)
      .set('Cookie', fCookie)
      .expect(200);
    const updated = unwrap(stRes.body);
    expect(updated.levelId).toBe(level2.id);
  });
});
