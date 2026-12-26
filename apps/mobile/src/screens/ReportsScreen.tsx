import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoneyTr, todayInTimeZone } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { MonthlyCashflowChart } from '../components/MonthlyCashflowChart';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  exportInsightsReport,
  fetchRentYieldReport,
  fetchYearlySummary,
  type RentYieldRow,
  type YearlyRentSummary,
} from '../services/api-client';
import { getLocalCacheGeneration } from '../services/local-data-store';
import { useColors } from '../theme/useColors';
import { downloadTextFile } from '../utils/download-text';
import { yearlyReportHtml } from '../utils/print-yearly-report';
import { printHtmlDocument, sharePlainText } from '../utils/share-copy';
import { layout, radius, shadow, space, typography } from '../theme/tokens';

interface ReportsViewSnapshot {
  generation: number;
  yieldRows: RentYieldRow[];
  yearly: YearlyRentSummary | null;
}

let reportsViewSnapshot: ReportsViewSnapshot | null = null;

function readReportsViewSnapshot(): ReportsViewSnapshot | null {
  if (!reportsViewSnapshot) return null;
  if (reportsViewSnapshot.generation !== getLocalCacheGeneration()) return null;
  return reportsViewSnapshot;
}

const MONTH_NAMES = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
] as const;

export function ReportsScreen(props: {
  refreshKey?: number;
  onOpenProperty?: (propertyId: string) => void;
}): React.JSX.Element {
  const colors = useColors();
  const cachedView = readReportsViewSnapshot();
  const [yieldRows, setYieldRows] = useState<RentYieldRow[]>(cachedView?.yieldRows ?? []);
  const [yearly, setYearly] = useState<YearlyRentSummary | null>(cachedView?.yearly ?? null);
  const [hasLoaded, setHasLoaded] = useState(Boolean(cachedView));
  const [errorText, setErrorText] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const [rows, summary] = await Promise.all([fetchRentYieldReport(), fetchYearlySummary('TRY')]);
      setYieldRows(rows);
      setYearly(summary);
      setHasLoaded(true);
      reportsViewSnapshot = {
        generation: getLocalCacheGeneration(),
        yieldRows: rows,
        yearly: summary,
      };
    } catch (err) {
      setHasLoaded(true);
      setErrorText(err instanceof ApiClientError ? err.message : tr.reports.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, [props.refreshKey]);

  async function handleExport(format: 'csv' | 'json'): Promise<void> {
    if (busy) return;
    setBusy(true);
    setExportInfo(null);
    try {
      const body = await exportInsightsReport('rent_yield', format);
      const downloaded = downloadTextFile(
        format === 'csv' ? 'kiracim-rapor.csv' : 'kiracim-rapor.json',
        body,
        format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
      );
      if (downloaded) {
        setExportInfo(format === 'csv' ? tr.reports.exportCsvReady : tr.reports.exportJsonReady);
        return;
      }
      const shared = await sharePlainText(
        format === 'csv' ? tr.reports.exportCsv : tr.reports.exportJson,
        body,
      );
      setExportInfo(
        shared
          ? format === 'csv'
            ? tr.reports.exportCsvReady
            : tr.reports.exportJsonReady
          : tr.reports.exportUnsupported,
      );
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.reports.loadError);
    } finally {
      setBusy(false);
    }
  }

  async function handlePrint(): Promise<void> {
    if (busy) return;
    if (!yearly) {
      setExportInfo(tr.reports.loadError);
      return;
    }
    setBusy(true);
    setExportInfo(null);
    try {
      const html = yearlyReportHtml(yearly, yieldRows);
      const printed = printHtmlDocument(html);
      if (printed) {
        setExportInfo(tr.reports.printReady);
        return;
      }
      const shared = await sharePlainText(tr.reports.printReport, html.replace(/<[^>]+>/g, ' '));
      setExportInfo(shared ? tr.reports.printReady : tr.reports.printFailed);
    } finally {
      setBusy(false);
    }
  }

  const remainingMinor = yearly
    ? Math.max(0, yearly.totalExpectedMinor - yearly.totalRecordedMinor)
    : 0;
  const yearlyProgress =
    yearly && yearly.totalExpectedMinor > 0
      ? Math.min(100, Math.round((yearly.totalRecordedMinor / yearly.totalExpectedMinor) * 100))
      : 0;
  const currentMonth = Number(todayInTimeZone('Europe/Istanbul').slice(5, 7));

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}

      {yearly ? (
        <View
          style={[
            styles.card,
            styles.cardChrome,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {tr.reports.yearlyTotals} ({yearly.year})
          </Text>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.reports.grossRentIncome}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {formatMoneyTr(yearly.totalRecordedMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.reports.totalExpenses}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {formatMoneyTr(yearly.totalExpensesMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.netProfit}</Text>
            <Text
              style={[
                typography.label,
                {
                  color:
                    yearly.netProfitMinor < 0 ? colors.statusDangerFg : colors.statusSuccessFg,
                },
              ]}
            >
              {formatMoneyTr(yearly.netProfitMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.reports.yearlyExpected}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {formatMoneyTr(yearly.totalExpectedMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.reports.yearlyRecorded}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {formatMoneyTr(yearly.totalRecordedMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.reports.yearlyRemaining}
            </Text>
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {formatMoneyTr(remainingMinor, yearly.currency as CurrencyCode)}
            </Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.dashboard.collection}
            </Text>
            <Text style={[typography.caption, { color: colors.accentPrimary }]}>%{yearlyProgress}</Text>
          </View>
          <View style={[styles.trackThin, { backgroundColor: colors.accentSoft }]}>
            <View
              style={[
                styles.fillThin,
                { width: `${yearlyProgress}%`, backgroundColor: colors.accentPrimary },
              ]}
            />
          </View>
        </View>
      ) : null}

      {yearly ? (
        <View
          style={[
            styles.card,
            styles.cardChrome,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {tr.reports.cashflowChart} ({yearly.year})
          </Text>
          <MonthlyCashflowChart
            months={yearly.months}
            currency={yearly.currency}
            currentMonth={currentMonth}
          />
        </View>
      ) : null}

      <Text style={[typography.label, { color: colors.textSecondary }]}>{tr.reports.rentYield}</Text>
      {hasLoaded && yieldRows.length === 0 ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{tr.reports.empty}</Text>
      ) : (
        yieldRows.map((row) => {
          const expectedYtd = (row.currentMonthlyRentMinor ?? 0) * currentMonth;
          const rowProgress =
            expectedYtd > 0
              ? Math.min(100, Math.round((row.collectedYtdMinor / expectedYtd) * 100))
              : 0;
          return (
            <Pressable
              key={row.propertyId}
              accessibilityRole="button"
              accessibilityLabel={row.propertyName}
              onPress={() => {
                if (!props.onOpenProperty) {
                  setErrorText(tr.reports.loadError);
                  return;
                }
                props.onOpenProperty(row.propertyId);
              }}
              style={[
                styles.card,
                styles.cardChrome,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {row.propertyName} · {row.unitLabel}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {row.tenantName ?? tr.reports.noTenant}
              </Text>
              <Text style={[typography.body, { color: colors.textPrimary }]}>
                {row.currentMonthlyRentMinor !== null && row.currency
                  ? formatMoneyTr(row.currentMonthlyRentMinor, row.currency as CurrencyCode)
                  : '—'}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {tr.reports.collectedYtd}:{' '}
                {formatMoneyTr(row.collectedYtdMinor, (row.currency ?? 'TRY') as CurrencyCode)}
              </Text>
              <View style={[styles.trackThin, { backgroundColor: colors.accentSoft }]}>
                <View
                  style={[
                    styles.fillThin,
                    { width: `${rowProgress}%`, backgroundColor: colors.accentPrimary },
                  ]}
                />
              </View>
            </Pressable>
          );
        })
      )}

      {yearly ? (
        <View
          style={[
            styles.card,
            styles.cardChrome,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {tr.reports.yearlySummary} ({yearly.year})
          </Text>
          {yearly.months.map((month) => {
            const ratio =
              month.expectedMinor > 0
                ? Math.min(100, Math.round((month.recordedMinor / month.expectedMinor) * 100))
                : 0;
            const label = MONTH_NAMES[month.month - 1] ?? String(month.month);
            return (
              <View key={month.month} style={styles.monthRow}>
                <View style={styles.monthHead}>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {formatMoneyTr(month.recordedMinor, yearly.currency as CurrencyCode)} /{' '}
                    {formatMoneyTr(month.expectedMinor, yearly.currency as CurrencyCode)}
                  </Text>
                </View>
                <View style={[styles.track, { backgroundColor: colors.bgSubtle }]}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${ratio}%`, backgroundColor: colors.accentPrimary },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.exportRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.reports.exportCsv}
          disabled={busy}
          onPress={() => void handleExport('csv')}
          style={[
            styles.exportBtn,
            {
              borderColor: colors.borderDefault,
              backgroundColor: colors.bgSurface,
              opacity: busy ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.exportCsv}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.reports.exportJson}
          disabled={busy}
          onPress={() => void handleExport('json')}
          style={[
            styles.exportBtn,
            {
              borderColor: colors.borderDefault,
              backgroundColor: colors.bgSurface,
              opacity: busy ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.exportJson}</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.reports.printReport}
        disabled={busy || !yearly}
        onPress={() => void handlePrint()}
        style={[
          styles.exportBtn,
          {
            borderColor: colors.borderDefault,
            backgroundColor: colors.bgSurface,
            opacity: busy || !yearly ? 0.7 : 1,
          },
        ]}
      >
        <Text style={[typography.label, { color: colors.accentPrimary }]}>{tr.reports.printReport}</Text>
      </Pressable>
      {exportInfo ? (
        <Text
          style={[
            typography.caption,
            {
              color:
                exportInfo === tr.reports.exportUnsupported || exportInfo === tr.reports.printFailed
                  ? colors.statusWarningFg
                  : colors.statusSuccessFg,
            },
          ]}
        >
          {exportInfo}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: layout.scrollBottomPad,
  },
  card: {
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
  },
  cardChrome: {
    borderWidth: 1,
    ...shadow.card,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[2],
  },
  monthRow: {
    gap: space[1],
    marginTop: space[2],
  },
  monthHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space[2],
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: radius.pill,
  },
  trackThin: {
    height: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fillThin: {
    height: 4,
    borderRadius: radius.pill,
  },
  exportRow: {
    flexDirection: 'row',
    gap: space[2],
  },
  exportBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[2],
  },
});
