import { Test } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { RequestIdInterceptor } from '../src/common/interceptors/request-id.interceptor';

describe('Auth + households (e2e)', () => {
  let app: INestApplication;
  const csrf = { 'X-Requested-With': 'gharmanager' };

  beforeAll(async () => {
    process.env.DATABASE_URL ??=
      'postgresql://gharmanager:gharmanager@localhost:5433/gharmanager?schema=public';
    process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-change-me';
    process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-change-me';
    process.env.STORAGE_ROOT ??= '/tmp/gharmanager-uploads-test';
    process.env.WEB_ORIGIN ??= 'http://localhost:3000';
    process.env.FEATURE_EMAIL ??= 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new RequestIdInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function agent() {
    return request.agent(app.getHttpServer());
  }

  it('registers, creates household, invites, and accepts', async () => {
    const email = `owner_${Date.now()}@example.com`;
    const memberEmail = `member_${Date.now()}@example.com`;
    const owner = agent();

    const reg = await owner
      .post('/api/v1/auth/register')
      .set(csrf)
      .send({
        fullName: 'Owner User',
        email,
        password: 'secure-pass-12',
        acceptTerms: true,
      })
      .expect(201);

    expect(reg.body.user.email).toBe(email);

    const hh = await owner
      .post('/api/v1/households')
      .set(csrf)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ name: 'Test Home' })
      .expect(201);

    expect(hh.body.role).toBe('OWNER');

    const invite = await owner
      .post(`/api/v1/households/${hh.body.id}/invitations`)
      .set(csrf)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ role: 'MEMBER' })
      .expect(201);

    expect(invite.body.link).toContain('/invite/');
    const token = String(invite.body.link).split('/').pop();

    const preview = await agent()
      .get('/api/v1/invitations/preview')
      .query({ token })
      .expect(200);
    expect(preview.body.householdName).toBe('Test Home');

    const member = agent();
    await member
      .post('/api/v1/auth/register')
      .set(csrf)
      .send({
        fullName: 'Member User',
        email: memberEmail,
        password: 'secure-pass-34',
        acceptTerms: true,
      })
      .expect(201);

    const accept = await member
      .post('/api/v1/invitations/accept')
      .set(csrf)
      .send({ token })
      .expect(200);

    expect(accept.body.role).toBe('MEMBER');
    expect(accept.body.household.id).toBe(hh.body.id);

    await member.get(`/api/v1/households/${hh.body.id}`).expect(200);

    // Tenant isolation: other household should 404
    const other = agent();
    await other
      .post('/api/v1/auth/register')
      .set(csrf)
      .send({
        fullName: 'Stranger',
        email: `stranger_${Date.now()}@example.com`,
        password: 'secure-pass-56',
        acceptTerms: true,
      })
      .expect(201);

    await other.get(`/api/v1/households/${hh.body.id}`).expect(404);
  });

  it('rejects weak passwords and wrong login', async () => {
    await agent()
      .post('/api/v1/auth/register')
      .set(csrf)
      .send({
        fullName: 'Weak',
        email: `weak_${Date.now()}@example.com`,
        password: 'password123',
        acceptTerms: true,
      })
      .expect(422);

    await agent()
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: 'nobody@example.com', password: 'wrong-password' })
      .expect(401);
  });
});
