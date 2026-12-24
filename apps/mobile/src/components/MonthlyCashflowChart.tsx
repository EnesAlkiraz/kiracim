import type React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';

const MONTH_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'] as const;

export function MonthlyCashflowChart(props: {
  months: { month: number; recordedMinor: number; expensesMinor: number }[];
  currency: string;
  currentMonth: number;
}): React.JSX.Element {
  const colors = useColors();
  const visible = props.months.filter((row) => row.month <= props.currentMonth);
  const maxMinor = Math.max(
    1,
    ...visible.flatMap((row) => [row.recordedMinor, row.expensesMinor]),
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.accentPrimary }]} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.reports.cashflowIncome}
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.statusWarningFg }]} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.reports.cashflowExpense}
          </Text>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chart}>
        {visible.map((row) => {
          const incomeH = Math.max(4, Math.round((row.recordedMinor / maxMinor) * 112));
          const expenseH = Math.max(4, Math.round((row.expensesMinor / maxMinor) * 112));
          const net = row.recordedMinor - row.expensesMinor;
          return (
            <View
              key={row.month}
              style={styles.group}
              accessibilityLabel={`${MONTH_SHORT[row.month - 1] ?? row.month} ${tr.reports.cashflowIncome} ${formatMoneyTr(row.recordedMinor, props.currency as CurrencyCode)} ${tr.reports.cashflowExpense} ${formatMoneyTr(row.expensesMinor, props.currency as CurrencyCode)}`}
            >
              <View style={styles.bars}>
                <View
                  style={[
                    styles.bar,
                    { height: incomeH, backgroundColor: colors.accentPrimary },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    { height: expenseH, backgroundColor: colors.statusWarningFg },
                  ]}
                />
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {MONTH_SHORT[row.month - 1] ?? String(row.month)}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.net,
                  { color: net < 0 ? colors.statusDangerFg : colors.statusSuccessFg },
                ]}
              >
                {formatMoneyTr(net, props.currency as CurrencyCode)}
              </Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[3] },
  legend: { flexDirection: 'row', gap: space[4] },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  swatch: { width: 10, height: 10, borderRadius: radius.sm },
  chart: { alignItems: 'flex-end', gap: space[3], paddingBottom: space[1] },
  group: { width: 52, alignItems: 'center', gap: space[1] },
  bars: {
    height: 120,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  bar: {
    width: 14,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
  },
  net: { fontSize: 10, lineHeight: 14, fontWeight: '600' },
});
