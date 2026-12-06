import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

interface AuthPayload {
  user: {
    id: string;
    email: string;
    name: string;
    passwordHash?: string;
  };
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
}

interface PeriodPayload {
  id: string;
  baseIncome: number;
  buckets: Array<{ id: string; name: string; allocatedAmount: number }>;
}

describe('App, Auth & Budgets Flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const suffix = Date.now();
  const testEmail = `e2e-${suffix}@example.com`;
  const secondEmail = `e2e-other-${suffix}@example.com`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: {
        email: { in: [testEmail.toLowerCase(), secondEmail.toLowerCase()] },
      },
    });
    await app.close();
  });

  it('/ (GET) is public', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/health (GET) is public and verifies DB', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', database: 'connected' });
  });

  it('/users/me (GET) rejects unauthenticated requests', () => {
    return request(app.getHttpServer()).get('/users/me').expect(401);
  });

  it('rejects invalid registration payload with 400', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'not-an-email',
        name: 'A',
        password: '123',
        role: 'admin',
      })
      .expect(400);
  });

  it('registers, manages auth tokens, distributes COP budget, records expenses, and isolates users', async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: testEmail,
        name: 'Kerlin Prueba',
        password: 'SuperPassword123!',
      })
      .expect(201);

    const registered = registerRes.body as AuthPayload;
    expect(registered.user.email).toBe(testEmail.toLowerCase());
    expect(registered.user.passwordHash).toBeUndefined();

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${registered.tokens.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: testEmail, password: 'WrongPassword!' })
      .expect(401);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: testEmail, password: 'SuperPassword123!' })
      .expect(200);
    const loggedIn = loginRes.body as AuthPayload;

    const refreshRes = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: loggedIn.tokens.refreshToken })
      .expect(200);
    const rotated = refreshRes.body as AuthPayload['tokens'];

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: loggedIn.tokens.refreshToken })
      .expect(401);

    // Create a monthly period in COP
    const periodRes = await request(app.getHttpServer())
      .post('/budgets/periods')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        name: 'Diciembre 2026',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        baseIncome: 3000000,
      })
      .expect(201);
    const period = periodRes.body as PeriodPayload;

    // Distribute salary into buckets (fixed COP + percentage)
    const distributeRes = await request(app.getHttpServer())
      .post(`/budgets/periods/${period.id}/distribute`)
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        allocations: [
          {
            name: 'Arriendo',
            kind: 'OBLIGATION',
            allocatedAmount: 1200000,
            dueDay: 5,
          },
          {
            name: 'Recibos',
            kind: 'OBLIGATION',
            allocatedAmount: 300000,
            dueDay: 15,
          },
          { name: 'Almuerzos', kind: 'ESSENTIAL', allocatedAmount: 400000 },
          { name: 'Ahorros', kind: 'SAVINGS', percentage: 20 },
          { name: 'Libre', kind: 'DISCRETIONARY', allocatedAmount: 300000 },
        ],
      })
      .expect(201);

    const distributed = distributeRes.body as PeriodPayload;
    const byName = new Map(distributed.buckets.map((b) => [b.name, b]));
    expect(byName.get('Ahorros')?.allocatedAmount).toBe(600000);

    // Pay rent, lunch, and discretionary expense
    await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        periodId: period.id,
        bucketId: byName.get('Arriendo')?.id,
        type: 'EXPENSE',
        amount: 1200000,
        description: 'Pago arriendo diciembre',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        periodId: period.id,
        bucketId: byName.get('Almuerzos')?.id,
        type: 'EXPENSE',
        amount: 100000,
        description: 'Almuerzos primera semana',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        periodId: period.id,
        bucketId: byName.get('Libre')?.id,
        type: 'EXPENSE',
        amount: 50000,
        description: 'Cine',
      })
      .expect(201);

    // Verify dashboard breakdown
    const dashRes = await request(app.getHttpServer())
      .get('/dashboard')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .expect(200);

    const dashboard = dashRes.body as {
      totals: { cashRemaining: number; unallocatedIncome: number };
      guidance: {
        mustPayPending: number;
        essentialsRemaining: number;
        savingsProtected: number;
        doNotTouchTotal: number;
        canSpendNow: number;
      };
    };

    expect(dashboard.totals.cashRemaining).toBe(1650000);
    expect(dashboard.totals.unallocatedIncome).toBe(200000);
    expect(dashboard.guidance).toMatchObject({
      mustPayPending: 300000,
      essentialsRemaining: 300000,
      savingsProtected: 600000,
      doNotTouchTotal: 1200000,
      canSpendNow: 450000,
    });

    // Verify touching savings triggers a guardrail warning
    const savingsRes = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        periodId: period.id,
        bucketId: byName.get('Ahorros')?.id,
        type: 'EXPENSE',
        amount: 50000,
        description: 'Retiro emergencia',
      })
      .expect(201);

    const savingsTx = savingsRes.body as {
      alerts: { touchesSavings: boolean; warning: string | null };
    };
    expect(savingsTx.alerts.touchesSavings).toBe(true);
    expect(savingsTx.alerts.warning).toBeTruthy();

    // Verify overspending Libre by 100,000 triggers overflow deduction from Ahorros
    const overflowRes = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        periodId: period.id,
        bucketId: byName.get('Libre')?.id,
        type: 'EXPENSE',
        amount: 350000,
        description: 'Compra grande fuera de tope',
      })
      .expect(201);

    const overflowTx = overflowRes.body as {
      alerts: { exceedsBucketAllocation: boolean; warning: string | null };
    };
    expect(overflowTx.alerts.exceedsBucketAllocation).toBe(true);
    expect(overflowTx.alerts.warning).toContain('Ahorros');

    const afterOverflowDash = await request(app.getHttpServer())
      .get('/dashboard')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .expect(200);
    const afterOverflow = afterOverflowDash.body as {
      guidance: {
        savingsProtected: number;
        savingsDeductedByOverspend: number;
      };
    };
    // Ahorros was 600k - 50k direct withdrawal = 550k, minus 100k Libre overspend = 450k
    expect(afterOverflow.guidance.savingsDeductedByOverspend).toBe(100000);
    expect(afterOverflow.guidance.savingsProtected).toBe(450000);

    // Verify next paycheck carries over buckets in fresh Pendiente state
    const nextPeriodRes = await request(app.getHttpServer())
      .post('/budgets/periods')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({
        name: 'Enero 2027',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
        baseIncome: 3500000,
      })
      .expect(201);
    const nextPeriod = nextPeriodRes.body as PeriodPayload;
    expect(nextPeriod.buckets.length).toBe(5);

    const nextDashRes = await request(app.getHttpServer())
      .get('/dashboard')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .expect(200);
    const nextDash = nextDashRes.body as {
      guidance: { mustPayPending: number; cumulativeSavings: number };
    };
    // Arriendo 1.2M + Recibos 300k carried over as pending
    expect(nextDash.guidance.mustPayPending).toBe(1500000);
    // Cumulative savings = 450k (Dec) + 600k (Jan carried over)
    expect(nextDash.guidance.cumulativeSavings).toBe(1050000);

    // Verify user isolation: another user cannot access the first user's period
    const otherRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: secondEmail,
        name: 'Otro Usuario',
        password: 'SuperPassword123!',
      })
      .expect(201);
    const other = otherRes.body as AuthPayload;

    await request(app.getHttpServer())
      .get(`/dashboard?periodId=${period.id}`)
      .set('Authorization', `Bearer ${other.tokens.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${rotated.accessToken}`)
      .send({ refreshToken: rotated.refreshToken })
      .expect(200);
  });
});
