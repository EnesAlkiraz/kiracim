import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { tr } from '../locales/tr';
import type { RentYieldRow, YearlyRentSummary } from '../services/domain-types';
import { lightColors } from '../theme/tokens';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function yearlyReportHtml(yearly: YearlyRentSummary, rows: RentYieldRow[]): string {
  const currency = yearly.currency as CurrencyCode;
  const monthRows = yearly.months
    .map((month) => {
      const name = tr.dashboard.monthNames[month.month - 1] ?? String(month.month);
      const net = month.recordedMinor - (month.expensesMinor ?? 0);
      return `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(formatMoneyTr(month.recordedMinor, currency))}</td><td>${escapeHtml(formatMoneyTr(month.expensesMinor ?? 0, currency))}</td><td>${escapeHtml(formatMoneyTr(net, currency))}</td></tr>`;
    })
    .join('');
  const propertyRows = rows
    .map((row) => {
      const net = row.collectedYtdMinor - row.expensesYtdMinor;
      return `<tr><td>${escapeHtml(row.propertyName)}</td><td>${escapeHtml(row.tenantName ?? tr.reports.noTenant)}</td><td>${escapeHtml(formatMoneyTr(row.collectedYtdMinor, currency))}</td><td>${escapeHtml(formatMoneyTr(row.expensesYtdMinor, currency))}</td><td>${escapeHtml(formatMoneyTr(net, currency))}</td></tr>`;
    })
    .join('');

  const c = lightColors;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(tr.reports.title)} ${yearly.year}</title><style>
    body{font-family:Arial,sans-serif;background:${c.bgCanvas};margin:0;padding:32px;color:${c.textPrimary}}
    .card{max-width:800px;margin:0 auto;background:${c.bgSurface};border:1px solid ${c.borderDefault};border-radius:16px;padding:28px}
    h1{margin:4px 0 16px;font-size:22px}
    .brand{color:${c.accentPrimary};font-size:13px;letter-spacing:.08em;margin:0}
    table{width:100%;border-collapse:collapse;margin:12px 0 24px}
    th,td{text-align:left;padding:8px 6px;border-bottom:1px solid ${c.borderDefault};font-size:13px}
    th{color:${c.textSecondary};font-weight:600}
    .muted{color:${c.textMuted};font-size:12px}
  </style></head><body><div class="card">
    <p class="brand">KİRACIM</p>
    <h1>${escapeHtml(tr.reports.yearlyTotals)} (${yearly.year})</h1>
    <p>${escapeHtml(tr.reports.grossRentIncome)}: <strong>${escapeHtml(formatMoneyTr(yearly.totalRecordedMinor, currency))}</strong></p>
    <p>${escapeHtml(tr.reports.totalExpenses)}: <strong>${escapeHtml(formatMoneyTr(yearly.totalExpensesMinor, currency))}</strong></p>
    <p>${escapeHtml(tr.reports.netProfit)}: <strong>${escapeHtml(formatMoneyTr(yearly.netProfitMinor, currency))}</strong></p>
    <h2>${escapeHtml(tr.reports.cashflowChart)}</h2>
    <table><thead><tr><th>Ay</th><th>${escapeHtml(tr.reports.cashflowIncome)}</th><th>${escapeHtml(tr.reports.cashflowExpense)}</th><th>${escapeHtml(tr.reports.cashflowNet)}</th></tr></thead><tbody>${monthRows}</tbody></table>
    <h2>${escapeHtml(tr.reports.rentYield)}</h2>
    <table><thead><tr><th>Mülk</th><th>Kiracı</th><th>${escapeHtml(tr.reports.collectedYtd)}</th><th>${escapeHtml(tr.reports.totalExpenses)}</th><th>Net</th></tr></thead><tbody>${propertyRows}</tbody></table>
    <p class="muted">Bu özet yerel kayıtlardan üretilmiştir. ${escapeHtml(yearly.disclaimer)}</p>
  </div></body></html>`;
}
