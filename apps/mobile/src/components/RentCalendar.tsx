import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr, parseMajorAmountToMinor } from '@kiracim/shared';
import { ConfirmSheet } from './ConfirmSheet';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { ReceiptButton } from './ReceiptButton';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  getContractRentCalendar,
  getPropertyRentCalendar,
  setContractRentMonthStatus,
  subscribeLocalData,
  type ContractRentCalendar,
  type RentCalendarMonth,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { radius, space, touchTarget, typography } from '../theme/tokens';
import { formatDateTr } from '../utils/format-date';

function statusLabel(status: RentCalendarMonth['displayStatus']): string {
  if (status === 'paid') return tr.portfolio.paid;
  if (status === 'partial') return tr.portfolio.partialShort;
  if (status === 'overdue') return tr.portfolio.overdue;
  if (status === 'pending') return tr.portfolio.pending;
  return '—';
}

function statusTone(
  status: RentCalendarMonth['displayStatus'],
  colors: ReturnType<typeof useColors>,
): { backgroundColor: string; color: string } {
  if (status === 'paid') {
    return { backgroundColor: colors.statusSuccessBg, color: colors.statusSuccessFg };
  }
  if (status === 'partial') {
    return { backgroundColor: colors.statusWarningBg, color: colors.statusWarningFg };
  }
  if (status === 'overdue') {
    return { backgroundColor: colors.statusDangerBg, color: colors.statusDangerFg };
  }
  if (status === 'pending') {
    return { backgroundColor: colors.statusVacantBg, color: colors.statusVacantFg };
  }
  return { backgroundColor: colors.bgSubtle, color: colors.textMuted };
}

export function RentCalendar(props: {
  propertyId?: string | null;
  contractId?: string | null;
  refreshKey?: number;
  onChanged?: () => void;
}): React.JSX.Element | null {
  const colors = useColors();
  const [calendar, setCalendar] = useState<ContractRentCalendar | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [partialAmount, setPartialAmount] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [receiptPeriodId, setReceiptPeriodId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<'paid' | 'pending' | null>(null);

  async function load(): Promise<void> {
    setErrorText(null);
    try {
      if (props.contractId) {
        setCalendar(await getContractRentCalendar(props.contractId));
        return;
      }
      if (props.propertyId) {
        setCalendar(await getPropertyRentCalendar(props.propertyId));
        return;
      }
      setCalendar(null);
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    }
  }

  useEffect(() => {
    void load();
  }, [props.propertyId, props.contractId, props.refreshKey]);

  useEffect(() => subscribeLocalData(() => void load()), [props.propertyId, props.contractId]);

  if (!props.propertyId && !props.contractId) return null;

  const selected = calendar?.months.find((row) => row.key === selectedKey) ?? null;

  function selectMonth(row: RentCalendarMonth): void {
    if (row.displayStatus === 'none') return;
    setSelectedKey(row.key);
    const remaining = Math.max(0, row.amountMinor - row.paidAmountMinor);
    setPartialAmount(String((row.paidAmountMinor || remaining / 2 || 0) / 100));
    setErrorText(null);
  }

  function applyStatus(status: 'paid' | 'partial' | 'pending'): void {
    if (!calendar || !selected || selected.displayStatus === 'none' || busy) return;
    if (status === 'partial') {
      const parsed = parseMajorAmountToMinor(partialAmount);
      if (parsed === null || parsed <= 0 || parsed >= selected.amountMinor) {
        setErrorText(tr.portfolio.partialInvalidAmount);
        return;
      }
    }
    if (status === 'paid' || status === 'pending') {
      setPendingStatus(status);
      return;
    }
    applyStatusNow(status);
  }

  function confirmPendingStatus(): void {
    const status = pendingStatus;
    setPendingStatus(null);
    if (!status) return;
    applyStatusNow(status);
  }

  function applyStatusNow(status: 'paid' | 'partial' | 'pending'): void {
    if (!calendar || !selected || selected.displayStatus === 'none' || busy) return;
    let amount: number | undefined;
    if (status === 'partial') {
      const parsed = parseMajorAmountToMinor(partialAmount);
      if (parsed === null || parsed <= 0 || parsed >= selected.amountMinor) {
        setErrorText(tr.portfolio.partialInvalidAmount);
        return;
      }
      amount = parsed;
    }
    setBusy(true);
    void setContractRentMonthStatus(
      calendar.contractId,
      selected.year,
      selected.month,
      status,
      amount,
    )
      .then((next) => {
        setCalendar(next);
        props.onChanged?.();
      })
      .catch((err: unknown) =>
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
      )
      .finally(() => setBusy(false));
  }

  return (
    <View style={styles.wrap}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.rentCalendar}</Text>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.portfolio.rentCalendarHint}</Text>
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {!calendar || calendar.months.every((row) => row.displayStatus === 'none') ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {tr.portfolio.rentCalendarEmpty}
        </Text>
      ) : (
        <View style={styles.grid}>
          {calendar.months.map((row) => {
            const tone = statusTone(row.displayStatus, colors);
            const active = row.key === selectedKey;
            const monthName = tr.dashboard.monthNames[row.month - 1] ?? String(row.month);
            return (
              <Pressable
                key={row.key}
                accessibilityRole="button"
                accessibilityLabel={`${monthName} ${row.year} ${statusLabel(row.displayStatus)}`}
                disabled={row.displayStatus === 'none'}
                onPress={() => selectMonth(row)}
                style={[
                  styles.cell,
                  {
                    backgroundColor: tone.backgroundColor,
                    borderColor: active ? colors.accentPrimary : 'transparent',
                    opacity: row.displayStatus === 'none' ? 0.45 : 1,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: tone.color }]} numberOfLines={1}>
                  {monthName.slice(0, 3)}
                </Text>
                <Text style={[styles.year, { color: tone.color }]}>{String(row.year).slice(2)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.legend}>
        {(
          [
            ['paid', tr.portfolio.paid],
            ['partial', tr.portfolio.partialShort],
            ['overdue', tr.portfolio.overdue],
            ['pending', tr.portfolio.pending],
          ] as const
        ).map(([status, label]) => {
          const tone = statusTone(status, colors);
          return (
            <View key={status} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: tone.color }]} />
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {selected && selected.displayStatus !== 'none' ? (
        <View style={[styles.detail, { backgroundColor: colors.bgSubtle }]}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {tr.dashboard.monthNames[selected.month - 1]} {selected.year}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.monthRentAmount}: {formatMoneyTr(selected.amountMinor, 'TRY')}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.monthDueDate}: {formatDateTr(selected.dueDate)}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.monthPaidDate}:{' '}
            {selected.paidAt ? formatDateTr(selected.paidAt) : tr.portfolio.noPaymentDate}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.monthPaidAmount}: {formatMoneyTr(selected.paidAmountMinor, 'TRY')}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.monthStatus}: {statusLabel(selected.displayStatus)}
          </Text>
          {(selected.paymentStatus === 'paid' || selected.paymentStatus === 'partial') &&
          selected.periodId ? (
            <ReceiptButton onPress={() => setReceiptPeriodId(selected.periodId)} />
          ) : null}
          <TextInput
            accessibilityLabel={tr.portfolio.partialAmount}
            value={partialAmount}
            onChangeText={setPartialAmount}
            keyboardType="decimal-pad"
            placeholder={tr.portfolio.partialAmount}
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.borderDefault,
                color: colors.textPrimary,
              },
            ]}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => applyStatus('paid')}
              style={[styles.actionBtn, { backgroundColor: colors.statusSuccessBg, opacity: busy ? 0.7 : 1 }]}
            >
              <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>
                {tr.portfolio.paid}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => applyStatus('partial')}
              style={[styles.actionBtn, { backgroundColor: colors.statusWarningBg, opacity: busy ? 0.7 : 1 }]}
            >
              <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
                {tr.portfolio.partialShort}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => applyStatus('pending')}
              style={[styles.actionBtn, { backgroundColor: colors.statusVacantBg, opacity: busy ? 0.7 : 1 }]}
            >
              <Text style={[typography.caption, { color: colors.statusVacantFg }]}>
                {tr.portfolio.pending}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <ConfirmSheet
        visible={pendingStatus === 'paid'}
        title={tr.dashboard.collectPayment}
        message={tr.portfolio.collectConfirm}
        confirmLabel={tr.dashboard.collectConfirmAction}
        busy={busy}
        onClose={() => {
          if (busy) return;
          setPendingStatus(null);
        }}
        onConfirm={confirmPendingStatus}
      />
      <ConfirmSheet
        visible={pendingStatus === 'pending'}
        title={tr.portfolio.revertPending}
        message={tr.portfolio.revertConfirm}
        confirmLabel={tr.portfolio.revertPending}
        busy={busy}
        onClose={() => {
          if (busy) return;
          setPendingStatus(null);
        }}
        onConfirm={confirmPendingStatus}
      />
      <PaymentReceiptModal periodId={receiptPeriodId} onClose={() => setReceiptPeriodId(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[2] },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  cell: {
    width: '22%',
    flexGrow: 1,
    minHeight: 52,
    borderRadius: radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[1],
  },
  year: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '600',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[3],
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  detail: {
    borderRadius: radius.md,
    padding: space[3],
    gap: space[1],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    marginTop: space[1],
  },
  actions: {
    flexDirection: 'row',
    gap: space[2],
    marginTop: space[1],
  },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
