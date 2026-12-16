import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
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
  const regBody = regRes.json<{ accountId: string; userId: string }>();
  const mail = [...mailer.sent]
    .reverse()
    .find((item) => item.to === email && item.purpose === 'email_verify');
  expect(mail).toBeDefined();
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
  expect(loginRes.statusCode).toBe(200);
  const tokens = loginRes.json<{ accessToken: string }>();
  return { ...regBody, token: tokens.accessToken };
}

const propertyPayload = {
  name: 'Kadıköy Apartmanı',
  addressLine: 'Moda Caddesi No 10',
  city: 'İstanbul',
  district: 'Kadıköy',
  propertyType: 'residential',
  builtYear: 1998,
  grossAreaSqm: 1200,
  netAreaSqm: 980,
};

describe('Faz 04 mülk, bölüm ve kiracı', () => {
  let app: FastifyInstance;
  let mailer: MemoryMailer;
  let portfolio: InMemoryPortfolioRepository;

  beforeEach(async () => {
    portfolio = new InMemoryPortfolioRepository();
    mailer = new MemoryMailer();
    app = await buildApp({
      config: createTestConfig(),
      authRepo: new InMemoryAuthRepository(),
      portfolioRepo: portfolio,
      mailer,
      checkReadiness: async () => true,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('CRUD, arşiv, çakışma, arama ve hesap izolasyonunu uygular', async () => {
    const owner = await registerAndLogin(app, mailer, 'sahip@ornek.invalid', 'Ayşe Yılmaz');
    const other = await registerAndLogin(app, mailer, 'baska@ornek.invalid', 'Mehmet Demir');
    const auth = { authorization: `Bearer ${owner.token}` };
    const otherAuth = { authorization: `Bearer ${other.token}` };

    const extra = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: auth,
      payload: { ...propertyPayload, accountId: other.accountId },
    });
    expect(extra.statusCode).toBe(400);
    expect(extra.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: auth,
      payload: propertyPayload,
    });
    expect(created.statusCode).toBe(201);
    const property = created.json<{ id: string; ageYears: number; version: number }>();
    expect(property.ageYears).toBeGreaterThan(0);

    const hidden = await app.inject({
      method: 'GET',
      url: `/api/v1/properties/${property.id}`,
      headers: otherAuth,
    });
    expect(hidden.statusCode).toBe(404);
    const hiddenList = await app.inject({
      method: 'GET',
      url: '/api/v1/properties?q=Kadıköy',
      headers: otherAuth,
    });
    expect(hiddenList.statusCode).toBe(200);
    expect(hiddenList.json<{ items: unknown[] }>().items).toHaveLength(0);
    const hiddenWrite = await app.inject({
      method: 'PATCH',
      url: `/api/v1/properties/${property.id}`,
      headers: otherAuth,
      payload: { version: 1, name: 'Ele geçirme' },
    });
    expect(hiddenWrite.statusCode).toBe(404);

    const search = await app.inject({
      method: 'GET',
      url: '/api/v1/properties?q=istanbul',
      headers: auth,
    });
    expect(
      search.json<{ items: { id: string }[] }>().items.some((item) => item.id === property.id),
    ).toBe(true);

    const unitRes = await app.inject({
      method: 'POST',
      url: `/api/v1/properties/${property.id}/units`,
      headers: auth,
      payload: { unitNumber: '1', floor: '1', roomLayout: '2+1', areaSqm: 85 },
    });
    expect(unitRes.statusCode).toBe(201);
    const unit = unitRes.json<{ id: string; occupancyStatus: string; version: number }>();
    expect(unit.occupancyStatus).toBe('vacant');

    const tenantRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: auth,
      payload: {
        fullName: 'Şişli Kiracısı',
        phone: '+905551112233',
        email: 'kiraci@ornek.invalid',
      },
    });
    expect(tenantRes.statusCode).toBe(201);
    const tenant = tenantRes.json<{ id: string; version: number }>();
    const foundTenant = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants?q=şişli',
      headers: auth,
    });
    expect(
      foundTenant.json<{ items: { id: string }[] }>().items.some((item) => item.id === tenant.id),
    ).toBe(true);

    const badMoney = await app.inject({
      method: 'POST',
      url: '/api/v1/tenancies',
      headers: auth,
      payload: {
        unitId: unit.id,
        primaryTenantId: tenant.id,
        startDate: '2026-01-01',
        monthlyRentMinor: 10.5,
      },
    });
    expect(badMoney.statusCode).toBe(400);
    const badDate = await app.inject({
      method: 'POST',
      url: '/api/v1/tenancies',
      headers: auth,
      payload: {
        unitId: unit.id,
        primaryTenantId: tenant.id,
        startDate: '2026-02-31',
        monthlyRentMinor: 1500000,
      },
    });
    expect(badDate.statusCode).toBe(400);

    const tenancyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenancies',
      headers: auth,
      payload: {
        unitId: unit.id,
        primaryTenantId: tenant.id,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRentMinor: 1_500_000,
        depositMinor: 3_000_000,
        currency: 'TRY',
        participants: [{ role: 'guarantor', fullName: 'Kefil Yılmaz', phone: '+905559998877' }],
      },
    });
    expect(tenancyRes.statusCode).toBe(201);
    const tenancy = tenancyRes.json<{
      id: string;
      version: number;
      participants: { role: string }[];
    }>();
    expect(tenancy.participants).toHaveLength(1);

    const overlap = await app.inject({
      method: 'POST',
      url: '/api/v1/tenancies',
      headers: auth,
      payload: {
        unitId: unit.id,
        primaryTenantId: tenant.id,
        startDate: '2026-06-01',
        monthlyRentMinor: 100,
      },
    });
    expect(overlap.statusCode).toBe(409);

    const blockedArchive = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant.id}/archive`,
      headers: auth,
      payload: { version: tenant.version },
    });
    expect(blockedArchive.statusCode).toBe(409);

    const ended = await app.inject({
      method: 'POST',
      url: `/api/v1/tenancies/${tenancy.id}/end`,
      headers: auth,
      payload: { version: tenancy.version, endDate: '2026-12-31', status: 'ended' },
    });
    expect(ended.statusCode).toBe(200);
    const history = await app.inject({
      method: 'GET',
      url: `/api/v1/tenancies?unitId=${unit.id}&status=ended`,
      headers: auth,
    });
    expect(
      history.json<{ items: { id: string }[] }>().items.some((item) => item.id === tenancy.id),
    ).toBe(true);

    const archivedTenant = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant.id}/archive`,
      headers: auth,
      payload: { version: tenant.version },
    });
    expect(archivedTenant.statusCode).toBe(200);
    expect(
      portfolio
        .auditEventsFor(owner.accountId)
        .some((event) => event.eventType === 'tenant_archived'),
    ).toBe(true);
    const otherAudits = portfolio.auditEventsFor(other.accountId);
    expect(otherAudits.some((event) => event.eventType === 'tenant_archived')).toBe(false);

    const doc = await app.inject({
      method: 'POST',
      url: `/api/v1/properties/${property.id}/documents`,
      headers: auth,
      payload: {
        docType: 'dask',
        title: 'DASK poliçesi',
        fileName: 'dask.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1200,
      },
    });
    expect(doc.statusCode).toBe(201);
    expect(doc.json<{ storageStatus: string }>().storageStatus).toBe('pending_storage');

    const stale = await app.inject({
      method: 'PATCH',
      url: `/api/v1/properties/${property.id}`,
      headers: auth,
      payload: { version: 99, name: 'Eski sürüm' },
    });
    expect(stale.statusCode).toBe(409);
  });

  it('CSV önizleme, içe aktarma ve geri almayı satır hatalarıyla uygular', async () => {
    const owner = await registerAndLogin(app, mailer, 'aktar@ornek.invalid', 'İçe Aktaran');
    const headers = { authorization: `Bearer ${owner.token}` };
    const template = await app.inject({ method: 'GET', url: '/api/v1/imports/template', headers });
    expect(template.statusCode).toBe(200);
    const headerLine = template.body.replace(/^\uFEFF/, '').split('\n')[0];
    const bad = `${headerLine}\n=Kötü Bina,Kısa,İstanbul,Şişli,residential,1990,100,90,1,1,1+1,40,Ayşe Yılmaz,+905551110000,ayse@ornek.invalid,2026-05-01,,15000,0,TRY`;
    const preview = await app.inject({
      method: 'POST',
      url: '/api/v1/imports/preview',
      headers,
      payload: { sourceName: 'onizleme.csv', csvContent: bad },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json<{ errorCount: number }>().errorCount).toBeGreaterThan(0);

    const good = `${headerLine}\nÖrnek Apartmanı,Atatürk Caddesi No 1,İstanbul,Kadıköy,residential,1998,1200,980,1,1,2+1,85,Ayşe Yılmaz,+905551112233,ayse@ornek.invalid,2026-01-01,2026-12-31,"15.000,50",30000,TRY`;
    const committed = await app.inject({
      method: 'POST',
      url: '/api/v1/imports',
      headers,
      payload: { sourceName: 'portfoy.csv', csvContent: good },
    });
    expect(committed.statusCode).toBe(201);
    const batch = committed.json<{
      batchId: string;
      importedProperties: number;
      importedUnits: number;
    }>();
    expect(batch.importedProperties).toBe(1);
    expect(batch.importedUnits).toBe(1);
    const listed = await app.inject({ method: 'GET', url: '/api/v1/properties', headers });
    expect(listed.json<{ items: unknown[] }>().items).toHaveLength(1);

    const rolled = await app.inject({
      method: 'POST',
      url: `/api/v1/imports/${batch.batchId}/rollback`,
      headers,
    });
    expect(rolled.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/api/v1/properties', headers });
    expect(after.json<{ items: unknown[] }>().items).toHaveLength(0);
  });

  it('1.000 mülk ve 5.000 bölümde liste ile arama 300 ms hedefinin altında kalır', async () => {
    const owner = await registerAndLogin(app, mailer, 'olcek@ornek.invalid', 'Ölçek Sahibi');
    const actor = {
      accountId: owner.accountId,
      userId: owner.userId,
      correlationId: 'perf-test-0001',
    };
    for (let i = 0; i < 1000; i += 1) {
      const property = await portfolio.createProperty(actor, {
        name: i === 0 ? 'İstanbul Kıyı' : `Bina ${i}`,
        addressLine: `Sokak ${i} No 1`,
        city: i % 2 === 0 ? 'İstanbul' : 'Iğdır',
        district: i % 3 === 0 ? 'Şişli' : 'Merkez',
        propertyType: 'residential',
        builtYear: 2000,
      });
      for (let u = 0; u < 5; u += 1) {
        await portfolio.createUnit(actor, property.id, {
          unitNumber: `${u + 1}`,
          floor: String(u),
          occupancyStatus: 'vacant',
        });
      }
    }
    const listQuery = {
      includeArchived: false,
      sortBy: 'createdAt' as const,
      sortDir: 'desc' as const,
      limit: 20,
    };
    const listStarted = performance.now();
    const page = await portfolio.listProperties(actor, listQuery);
    const listMs = performance.now() - listStarted;
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toBeTruthy();

    const searchStarted = performance.now();
    const found = await portfolio.listProperties(actor, { ...listQuery, q: 'Şişli' });
    const searchMs = performance.now() - searchStarted;
    expect(found.items.length).toBeGreaterThan(0);

    const unitStarted = performance.now();
    const units = await portfolio.listUnits(actor, {
      includeArchived: false,
      sortBy: 'createdAt',
      sortDir: 'desc',
      limit: 20,
      q: '1',
    });
    const unitMs = performance.now() - unitStarted;
    expect(units.items.length).toBeGreaterThan(0);
    expect(listMs).toBeLessThan(300);
    expect(searchMs).toBeLessThan(300);
    expect(unitMs).toBeLessThan(300);
  }, 30_000);
});
