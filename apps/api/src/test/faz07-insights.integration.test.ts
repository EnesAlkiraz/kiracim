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
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify-email',
    payload: { token: mail!.token },
  });
  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: 'GucluParola2026!Kiracim', deviceName: 'Test Cihazı' },
  });
  return { token: loginRes.json<{ accessToken: string }>().accessToken };
}

describe('Faz 07 panel, rapor, arama ve dışa aktarma', () => {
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

  it('Türkçe global arama ve panel özeti çalışır', async () => {
    const owner = await registerAndLogin(app, mailer, 'panel@ornek.invalid', 'Ayşe Yılmaz');
    const headers = { authorization: `Bearer ${owner.token}` };

    const property = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers,
      payload: {
        name: 'Şişli Plaza',
        addressLine: 'Halaskargazi Cd. 10',
        city: 'İstanbul',
        district: 'Şişli',
        propertyType: 'commercial',
      },
    });
    expect(property.statusCode).toBe(201);

    await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers,
      payload: {
        name: 'Merkez Daire',
        addressLine: 'Ana Cd. 1',
        city: 'Iğdır',
        district: 'Merkez',
        propertyType: 'residential',
      },
    });

    const searchIst = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/search?q=%C4%B0stanbul',
      headers,
    });
    expect(searchIst.statusCode).toBe(200);
    expect(searchIst.json<{ items: { title: string }[] }>().items.length).toBeGreaterThan(0);

    const searchIgdir = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/search?q=%C4%B1%C4%9Fd%C4%B1r',
      headers,
    });
    expect(searchIgdir.json<{ items: { city?: string; title: string }[] }>().items.length).toBeGreaterThan(
      0,
    );

    const searchSisli = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/search?q=%C5%9Ei%C5%9Fli',
      headers,
    });
    expect(searchSisli.json<{ items: unknown[] }>().items.length).toBeGreaterThan(0);

    const panel = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/panel',
      headers,
    });
    const body = panel.json<{ totalProperties: number; priorityCards: unknown[] }>();
    expect(body.totalProperties).toBe(2);
    expect(Array.isArray(body.priorityCards)).toBe(true);
  });

  it('dışa aktarma yalnızca oturum sahibinin verisini içerir ve denetim kaydı oluşur', async () => {
    const ownerA = await registerAndLogin(app, mailer, 'export-a@ornek.invalid', 'A Sahibi');
    const ownerB = await registerAndLogin(app, mailer, 'export-b@ornek.invalid', 'B Sahibi');
    const headersA = { authorization: `Bearer ${ownerA.token}` };
    const headersB = { authorization: `Bearer ${ownerB.token}` };

    const propA = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: headersA,
      payload: {
        name: 'Gizli Bina',
        addressLine: 'Gizli Sokak 1',
        city: 'İstanbul',
        district: 'Beşiktaş',
        propertyType: 'residential',
      },
    });
    const propertyAId = propA.json<{ id: string }>().id;
    await app.inject({
      method: 'POST',
      url: `/api/v1/properties/${propertyAId}/units`,
      headers: headersA,
      payload: { unitNumber: '1' },
    });

    const exportB = await app.inject({
      method: 'POST',
      url: '/api/v1/insights/export',
      headers: headersB,
      payload: { report: 'rent_yield', format: 'json' },
    });
    expect(exportB.statusCode).toBe(200);
    expect(exportB.body).not.toContain('Gizli Bina');
    expect(exportB.headers['content-type']).toContain('application/json');

    const exportA = await app.inject({
      method: 'POST',
      url: '/api/v1/insights/export',
      headers: headersA,
      payload: { report: 'rent_yield', format: 'csv' },
    });
    expect(exportA.statusCode).toBe(200);
    expect(exportA.body).toContain('Gizli Bina');
    expect(exportA.headers['content-type']).toContain('text/csv');
  });

  it('panel yazma sonrası önbellek geçersiz kılınır', async () => {
    const owner = await registerAndLogin(app, mailer, 'cache@ornek.invalid', 'Ayşe Yılmaz');
    const headers = { authorization: `Bearer ${owner.token}` };

    const before = await app.inject({ method: 'GET', url: '/api/v1/insights/panel', headers });
    expect(before.json<{ totalProperties: number }>().totalProperties).toBe(0);

    await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers,
      payload: {
        name: 'Yeni',
        addressLine: 'Adres 1',
        city: 'İzmir',
        district: 'Konak',
        propertyType: 'residential',
      },
    });

    const after = await app.inject({ method: 'GET', url: '/api/v1/insights/panel', headers });
    expect(after.json<{ totalProperties: number }>().totalProperties).toBe(1);
  });

  it('kiracı zaman çizelgesi ve kira getirisi raporu döner', async () => {
    const owner = await registerAndLogin(app, mailer, 'rapor@ornek.invalid', 'Ayşe Yılmaz');
    const headers = { authorization: `Bearer ${owner.token}` };

    const property = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers,
      payload: {
        name: 'Moda Bina',
        addressLine: 'Moda Cd. 4',
        city: 'İstanbul',
        district: 'Kadıköy',
        propertyType: 'residential',
      },
    });
    const propertyId = property.json<{ id: string }>().id;
    const unit = await app.inject({
      method: 'POST',
      url: `/api/v1/properties/${propertyId}/units`,
      headers,
      payload: { unitNumber: '4', floor: '2', occupancyStatus: 'occupied' },
    });
    const unitId = unit.json<{ id: string }>().id;
    const tenant = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers,
      payload: { fullName: 'Kiracı A' },
    });
    const tenantId = tenant.json<{ id: string }>().id;
    const tenancy = await app.inject({
      method: 'POST',
      url: '/api/v1/tenancies',
      headers,
      payload: {
        unitId,
        primaryTenantId: tenantId,
        startDate: '2023-01-01',
        endDate: '2028-12-31',
      },
    });
    expect(tenancy.statusCode).toBe(201);
    const tenancyId = tenancy.json<{ id: string }>().id;

    const contract = await app.inject({
      method: 'POST',
      url: '/api/v1/lease-contracts',
      headers,
      payload: {
        unitId,
        tenancyId,
        startDate: '2023-01-01',
        endDate: '2028-12-31',
        monthlyRentMinor: 2_000_000,
        currency: 'TRY',
        paymentDay: 5,
        depositMinor: 4_000_000,
        noticePeriodDays: 90,
      },
    });
    expect(contract.statusCode).toBe(201);
    const contractId = contract.json<{ id: string }>().id;

    await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contractId}/rent-periods/sync`,
      headers,
    });

    const today = todayInTimeZone();
    const due = addCalendarDays(today, -3);

    const periods = await app.inject({
      method: 'GET',
      url: `/api/v1/rent-periods?contractId=${contractId}&limit=50`,
      headers,
    });
    const period = periods.json<{ items: { id: string; dueDate: string }[] }>().items.find(
      (p) => p.dueDate <= today,
    );

    if (period) {
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/lease-contracts/${contractId}/rent-periods/${period.id}/payment`,
        headers,
        payload: {
          version: 1,
          paymentStatus: 'paid',
          paidAmountMinor: 2_000_000,
          paidOn: period.dueDate === due ? period.dueDate : period.dueDate,
        },
      });
    }

    const timeline = await app.inject({
      method: 'GET',
      url: `/api/v1/insights/tenants/${tenantId}/timeline`,
      headers,
    });
    expect(timeline.statusCode).toBe(200);
    expect(timeline.json<{ tenantName: string; events: unknown[] }>().events.length).toBeGreaterThan(0);

    const yieldReport = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/reports/rent-yield',
      headers,
    });
    expect(yieldReport.json<{ items: { tenantName: string | null }[] }>().items.length).toBe(1);

    const yearly = await app.inject({
      method: 'GET',
      url: '/api/v1/insights/reports/yearly-summary?currency=TRY',
      headers,
    });
    expect(yearly.statusCode).toBe(200);
    expect(yearly.json<{ months: unknown[] }>().months).toHaveLength(12);
  });
});