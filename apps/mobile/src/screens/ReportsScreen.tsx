import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  exportInsightsReport,
  fetchRentYieldReport,
  fetchYearlySummary,
  type RentYieldRow,
  type YearlyRentSummary,
} from '../services/api-client';
import { borderWidth, darkColors, lightColors, radius, space, typography } from '../theme/tokens';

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

export function ReportsScreen(): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const [yieldRows, setYieldRows] = useState<RentYieldRow[]>([]);
  const [yearly, setYearly] = useState<YearlyRentSummary | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const [rows, summary] = await Promise.all([fetchRentYieldReport(), fetchYearlySummary('TRY')]);
      setYieldRows(rows);
      setYearly(summary);
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.reports.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleExport(format: 'csv' | 'json'): Promise<void> {
    setExportInfo(null);
    try {
      const body = await exportInsightsReport('rent_yield', format);
      setExportInfo(format === 'csv' ? tr.reports.exportCsvReady : tr.reports.exportJsonReady);
      void body;
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.reports.loadError);
    }
  }

  const card = { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault };

  return (
    <ScrollView contentContainerStyle={[styles.card, card]}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.title}</Text>
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      <Text style={[typography.label, { color: colors.textSecondary }]}>{tr.reports.rentYield}</Text>
      {yieldRows.length === 0 ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{tr.reports.empty}</Text>
      ) : (
        yieldRows.map((row) => (
          <View key={`${row.propertyName}:${row.unitLabel}`} style={styles.row}>
            <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
              {row.propertyName} · {row.unitLabel}
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {row.tenantName ?? tr.reports.noTenant} ·{' '}
              {row.currentMonthlyRentMinor !== null && row.currency
                ? formatMoneyTr(row.currentMonthlyRentMinor, row.currency as CurrencyCode)
                : '—'}
            </Text>
          </View>
        ))
      )}
      {yearly ? (
        <>
          <Text style={[typography.label, { color: colors.textSecondary }]}>
            {tr.reports.yearlySummary} ({yearly.year})
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>{yearly.disclaimer}</Text>
          {yearly.months.map((month) => {
            const bar = month.recordedMinor > 0 ? '■' : '□';
            return (
              <Text key={month.month} style={[typography.caption, { color: colors.textSecondary }]}>
                {bar} {MONTH_NAMES[month.month - 1]}:{' '}
                {formatMoneyTr(month.recordedMinor, yearly.currency as CurrencyCode)} /{' '}
                {formatMoneyTr(month.expectedMinor, yearly.currency as CurrencyCode)}
              </Text>
            );
          })}
        </>
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.reports.exportCsv}
          onPress={() => void handleExport('csv')}
          style={[styles.button, { borderColor: colors.borderDefault }]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.exportCsv}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.reports.exportJson}
          onPress={() => void handleExport('json')}
          style={[styles.button, { borderColor: colors.borderDefault }]}
        >
          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.reports.exportJson}</Text>
        </Pressable>
      </View>
      {exportInfo ? (
        <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
          {exportInfo}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.reports.refresh}
        onPress={() => void reload()}
        style={[styles.buttonPrimary, { backgroundColor: colors.accentPrimary }]}
      >
        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>{tr.reports.refresh}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: borderWidth.hairline,
    padding: space[4],
    gap: space[3],
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'center' },
  flex: { flex: 1 },
  button: {
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
  },
  buttonPrimary: {
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});