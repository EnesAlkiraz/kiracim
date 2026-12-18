import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { addCalendarDays, todayInTimeZone } from '@kiracim/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { MemoryMailer } from '../lib/mailer.js';
import { InMemoryAuthRepository } from './in-memory-auth.repository.js';
import { InMemoryPortfolioRepository } from '../modules/portfolio/in-memory-portfolio.repository.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    DATABASE_URL: 'postgresql://kiracim_app:test@localhost:5432/kiracim_test',
    JWT_ACCESS_SECRET: 'test-only-access-secret-at-least-32-chars-long',
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_DAYS: '30',
    APP_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    MAILER_DRIVER: 'memory',
  });
}

async function registerAndLogin(
  app: FastifyInstance,
  mailer: MemoryMailer,
  email: string,
  fullName: string,
) {
  const regRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, fullName, password: 'GucluParola2026!Kiracim', deviceName: 'Test Cihazı' },
  });
  expect(regRes.statusCode).toBe(201);
  const mail = [...mailer.sent]
    .reverse()
    .find((item) => item.to === email && item.purpose === 'email_verify');
  const verifyRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify-email',
    payload: { token: mail!.token },
  });
  expect(verifyRes.statusCode).toBe(200);
  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: 'GucluParola2026!Kiracim', deviceName: 'Test Cihazı' },
  });
  const tokens = loginRes.json<{ accessToken: string }>();
  return { token: tokens.accessToken };
}

async function seedContract(
  app: FastifyInstance,
  token: string,
  opts?: { startDate?: string; endDate?: string; paymentDay?: number },
) {
  const auth = { authorization: `Bearer ${token}` };
  const property = await app.inject({
    method: 'POST',
    url: '/api/v1/properties',
    headers: auth,
    payload: {
      name: 'Moda Bina',
      addressLine: 'Moda Cd. 4',
      city: 'İstanbul',
      district: 'Kadıköy',
      propertyType: 'residential',
    },
  });
  expect(property.statusCode).toBe(201);
  const propertyId = property.json<{ id: string }>().id;
  const unit = await app.inject({
    method: 'POST',
    url: `/api/v1/properties/${propertyId}/units`,
    headers: auth,
    payload: { unitNumber: '4', floor: '2' },
  });
  expect(unit.statusCode).toBe(201);
  const unitId = unit.json<{ id: string }>().id;
  const tenant = await app.inject({
    method: 'POST',
    url: '/api/v1/tenants',
    headers: auth,
    payload: { fullName: 'Kiracı A' },
  });
  expect(tenant.statusCode).toBe(201);
  const tenantId = tenant.json<{ id: string }>().id;
  const tenancy = await app.inject({
    method: 'POST',
    url: '/api/v1/tenancies',
    headers: auth,
    payload: {
      unitId,
      primaryTenantId: tenantId,
      startDate: opts?.startDate ?? '2025-01-01',
      endDate: opts?.endDate ?? '2028-12-31',
    },
  });
  expect(tenancy.statusCode).toBe(201);
  const tenancyId = tenancy.json<{ id: string }>().id;

  const today = todayInTimeZone();
  const firstIncrease = addCalendarMonthsSafe(today, 2);

  const contract = await app.inject({
    method: 'POST',
    url: '/api/v1/lease-contracts',
    headers: auth,
    payload: {
      unitId,
      tenancyId,
      startDate: opts?.startDate ?? '2025-07-01',
      endDate: opts?.endDate ?? '2027-06-30',
      monthlyRentMinor: 2_000_000,
      currency: 'TRY',
      paymentDay: opts?.paymentDay ?? 5,
      depositMinor: 4_000_000,
      noticePeriodDays: 90,
    },
  });
  expect(contract.statusCode).toBe(201);
  return { auth, contract: contract.json<{ id: string }>(), firstIncrease };
}

function addCalendarMonthsSafe(date: string, months: number): string {
  const parts = date.split('-');
  const y = Number.parseInt(parts[0] ?? '', 10);
  const m = Number.parseInt(parts[1] ?? '', 10);
  const d = Number.parseInt(parts[2] ?? '', 10);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(d, dim);
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

describe('Faz 06 kira takvimi, artış ve hatırlatıcılar', () => {
  let app: FastifyInstance;
  let mailer: MemoryMailer;

  beforeEach(async () => {
    mailer = new MemoryMailer();
    app = await buildApp({
      config: createTestConfig(),
      authRepo: new InMemoryAuthRepository(),
      portfolioRepo: new InMemoryPortfolioRepository(),
      mailer,
      checkReadiness: async () => true,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('6 ayda bir +5000 ₺ senaryosunu tahmin → onay → geçmiş ile tamamlar', async () => {
    const owner = await registerAndLogin(app, mailer, 'takvim@ornek.invalid', 'Ayşe Yılmaz');
    const { auth, contract, firstIncrease } = await seedContract(app, owner.token);

    const sync1 = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/rent-periods/sync`,
      headers: auth,
    });
    expect(sync1.statusCode).toBe(200);
    const periods1 = sync1.json<{ items: { naturalKey: string }[] }>().items;
    expect(periods1.length).toBeGreaterThan(5);

    const sync2 = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/rent-periods/sync`,
      headers: auth,
    });
    expect(sync2.json<{ items: unknown[] }>().items.length).toBe(periods1.length);

    const ruleRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/lease-contracts/${contract.id}/increase-rule`,
      headers: auth,
      payload: {
        type: 'fixed_amount',
        intervalMonths: 6,
        firstEffectiveDate: firstIncrease,
        sourceType: 'contract_clause',
        clauseRef: 'Madde 4',
        fixedAmountMinor: 500_000,
      },
    });
    expect(ruleRes.statusCode).toBe(200);

    const forecastRes = await app.inject({
      method: 'GET',
      url: `/api/v1/lease-contracts/${contract.id}/increase-rule/forecast`,
      headers: auth,
    });
    const forecastBody = forecastRes.json<{
      forecasts: { effectiveDate: string; forecastAmountMinor: number; isEstimate: boolean }[];
    }>();
    expect(forecastBody.forecasts[0]?.isEstimate).toBe(true);
    expect(forecastBody.forecasts[0]?.forecastAmountMinor).toBe(2_500_000);

    const rule = ruleRes.json<{ version: number }>();
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/increase-rule/approve`,
      headers: auth,
      payload: {
        version: rule.version,
        effectiveDate: forecastBody.forecasts[0]!.effectiveDate,
        approvedAmountMinor: forecastBody.forecasts[0]!.forecastAmountMinor,
      },
    });
    expect(approveRes.statusCode).toBe(201);

    const historyRes = await app.inject({
      method: 'GET',
      url: `/api/v1/lease-contracts/${contract.id}/increase-history`,
      headers: auth,
    });
    expect(historyRes.json<{ items: unknown[] }>().items.length).toBe(1);
  });

  it('aynı hatırlatmayı iş yeniden çalışınca tekrar oluşturmaz', async () => {
    const owner = await registerAndLogin(app, mailer, 'hatirlat@ornek.invalid', 'Ayşe Yılmaz');
    const today = todayInTimeZone();
    const due = addCalendarDays(today, 7);
    const monthStart = `${due.slice(0, 7)}-01`;
    const paymentDay = Number.parseInt(due.slice(8, 10), 10);
    const { auth, contract } = await seedContract(app, owner.token, {
      startDate: monthStart,
      endDate: addCalendarDays(due, 400),
      paymentDay,
    });

    await app.inject({
      method: 'PUT',
      url: '/api/v1/reminder-preferences',
      headers: auth,
      payload: {
        leadDays: [7],
        quietHoursStart: 22,
        quietHoursEnd: 8,
        notifyHourLocal: 9,
        digestMode: 'none',
        timeZone: 'Europe/Istanbul',
      },
    });

    await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/rent-periods/sync`,
      headers: auth,
    });

    const run1 = await app.inject({
      method: 'POST',
      url: '/api/v1/reminders/process',
      headers: auth,
    });
    expect(run1.json<{ created: number }>().created).toBeGreaterThanOrEqual(1);

    const run2 = await app.inject({
      method: 'POST',
      url: '/api/v1/reminders/process',
      headers: auth,
    });
    expect(run2.json<{ created: number }>().created).toBe(0);

    const inbox = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: auth,
    });
    expect(inbox.json<{ items: unknown[] }>().items.length).toBeGreaterThanOrEqual(1);
  });
});