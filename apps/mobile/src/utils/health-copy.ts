import type { LocalDataHealth } from '../services/domain-types';

export function formatHealthLine(template: string, health: LocalDataHealth): string {
  return template
    .replace('{{properties}}', String(health.propertyCount))
    .replace('{{tenants}}', String(health.tenantCount))
    .replace('{{periods}}', String(health.periodCount))
    .replace('{{expenses}}', String(health.expenseCount));
}
