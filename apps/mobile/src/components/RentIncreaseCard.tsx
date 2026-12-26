import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr, todayInTimeZone } from '@kiracim/shared';
import { tr } from '../locales/tr';
import { confirmAction } from '../utils/confirm-action';
import { formatYearMonthTr } from '../utils/format-date';
import {
  ApiClientError,
  applyRentIncrease,
  getContractRentCalendar,
  getPropertyRentCalendar,
  subscribeLocalData,
  type ContractRentCalendar,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { radius, space, touchTarget, typography } from '../theme/tokens';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function upcomingMonths(count: number): string[] {
  const today = todayInTimeZone('Europe/Istanbul');
  const year = Number.parseInt(today.slice(0, 4), 10);
  const month = Number.parseInt(today.slice(5, 7), 10);
  const startIndex = year * 12 + (month - 1);
  return Array.from({ length: count }, (_, i) => {
    const index = startIndex + i;
    return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
  });
}

function parseRate(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function RentIncreaseCard(props: {
  propertyId?: string | null;
  contractId?: string | null;
  refreshKey?: number;
  onApplied?: () => void;
}): React.JSX.Element | null {
  const colors = useColors();
  const months = useMemo(() => upcomingMonths(6), []);
  const [calendar, setCalendar] = useState<ContractRentCalendar | null>(null);
  const [rate, setRate] = useState('45');
  const [effectiveMonth, setEffectiveMonth] = useState(months[0] ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
  if (!calendar) return null;

  const parsedRate = parseRate(rate);
  const newRentMinor =
    parsedRate === null
      ? null
      : Math.round(calendar.monthlyRentMinor * (1 + parsedRate / 100));

  function requestApply(): void {
    if (!calendar || busy) return;
    if (parsedRate === null || newRentMinor === null) {
      setErrorText(tr.portfolio.increaseInvalidRate);
      return;
    }
    if (!effectiveMonth) {
      setErrorText(tr.portfolio.increaseInvalidRate);
      return;
    }
    confirmAction(tr.portfolio.applyIncrease, tr.portfolio.increaseConfirm, () => {
      setErrorText(null);
      setBusy(true);
      void applyRentIncrease(calendar.contractId, {
        ratePercent: parsedRate,
        effectiveYearMonth: effectiveMonth,
      })
        .then((next) => {
          setCalendar(next);
          setInfoText(tr.portfolio.increaseApplied);
          props.onApplied?.();
        })
        .catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        )
        .finally(() => setBusy(false));
    });
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.bgSubtle, borderColor: colors.borderDefault }]}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.applyIncrease}</Text>
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {infoText ? (
        <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>{infoText}</Text>
      ) : null}
      <Text style={[typography.caption, { color: colors.textSecondary }]}>
        {tr.portfolio.currentRent}: {formatMoneyTr(calendar.monthlyRentMinor, 'TRY')}
      </Text>
      <TextInput
        accessibilityLabel={tr.portfolio.increaseRate}
        value={rate}
        onChangeText={(value) => {
          setRate(value);
          setInfoText(null);
        }}
        keyboardType="decimal-pad"
        placeholder={tr.portfolio.increaseRate}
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
      <Text style={[typography.caption, { color: colors.textSecondary }]}>
        {tr.portfolio.newMonthlyRent}:{' '}
        {newRentMinor === null ? '—' : formatMoneyTr(newRentMinor, 'TRY')}
      </Text>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {tr.portfolio.increaseEffectiveMonth}
      </Text>
      <View style={styles.chips}>
        {months.map((key) => {
          const active = key === effectiveMonth;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => setEffectiveMonth(key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.accentPrimary : colors.bgSurface,
                  borderColor: active ? colors.accentPrimary : colors.borderDefault,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  { color: active ? colors.accentOnPrimary : colors.textSecondary },
                ]}
              >
                {formatYearMonthTr(key, tr.dashboard.monthNames)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.portfolio.applyIncrease}
        disabled={busy}
        onPress={() => requestApply()}
        style={[styles.saveBtn, { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 }]}
      >
        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
          {busy ? tr.account.busy : tr.portfolio.applyIncrease}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: space[3],
    gap: space[2],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  saveBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
