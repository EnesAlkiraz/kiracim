import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  archiveLeaseContract,
  fetchLeaseContract,
  listRentPeriods,
  markRentPeriodPaid,
  updateLeaseContract,
  type LeaseContractDetail,
  type RentPeriodSummary,
} from '../services/api-client';
import { rememberContractSummary } from '../services/offline-cache';
import { useColors } from '../theme/useColors';
import { radius, space, touchTarget, typography } from '../theme/tokens';

export function ContractDetailScreen(props: {
  contractId: string;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [detail, setDetail] = useState<LeaseContractDetail | null>(null);
  const [periods, setPeriods] = useState<RentPeriodSummary[]>([]);
  const [rentInput, setRentInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const row = await fetchLeaseContract(props.contractId);
      setDetail(row);
      setRentInput(String(row.monthlyRentMinor / 100));
      setPeriods(await listRentPeriods(props.contractId));
      await rememberContractSummary({
        id: row.id,
        title: `${tr.contractDetail.title} ${row.id.slice(0, 8)}`,
        subtitle: `${row.startDate} · ${row.lifecycleStatus}`,
        lifecycleStatus: row.lifecycleStatus,
        savedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.contractDetail.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, [props.contractId]);

  async function saveRent(): Promise<void> {
    if (!detail) return;
    const parsed = Number.parseFloat(rentInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const monthlyRentMinor = Math.round(parsed * 100);
    await updateLeaseContract(detail.id, { monthlyRentMinor }, detail.version);
    await reload();
  }

  return (
    <ScrollView
      style={[styles.card, { backgroundColor: colors.bgSurface }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.row}>
        <Text style={[typography.titleMd, styles.flex, { color: colors.textPrimary }]}>
          {tr.contractDetail.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.contractDetail.close}
          onPress={props.onClose}
          style={styles.iconBtn}
        >
          <Ionicons name="close" size={22} color={colors.textSecondary} />
        </Pressable>
      </View>
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {detail ? (
        <>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {tr.contractDetail.start}: {detail.startDate}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {tr.contractDetail.rent}:{' '}
            {formatMoneyTr(detail.monthlyRentMinor, detail.currency as CurrencyCode)}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {tr.contractDetail.status}: {detail.lifecycleStatus}
          </Text>
          <View style={styles.row}>
            <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
              {tr.local.editMonthlyRent}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.save}
              onPress={() => void saveRent()}
            >
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {tr.portfolio.save}
              </Text>
            </Pressable>
          </View>
          <TextInput
            accessibilityLabel={tr.local.editMonthlyRent}
            value={rentInput}
            onChangeText={setRentInput}
            keyboardType="decimal-pad"
            style={[
              styles.rentInput,
              {
                backgroundColor: colors.bgSubtle,
                borderColor: colors.borderDefault,
                color: colors.textPrimary,
              },
            ]}
          />
          <Text style={[typography.label, { color: colors.textSecondary }]}>
            {tr.local.rentPeriods}
          </Text>
          {periods.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {tr.local.noRentPeriods}
            </Text>
          ) : (
            periods.map((period) => (
              <View key={period.id} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {period.dueDate}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {formatMoneyTr(period.amountMinor, period.currency as CurrencyCode)} ·{' '}
                    {period.paymentStatus}
                  </Text>
                </View>
                {period.paymentStatus === 'pending' || period.paymentStatus === 'partial' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.local.markPaid}
                    onPress={() =>
                      void markRentPeriodPaid(period.id, period.version).then(() => reload())
                    }
                    style={[styles.button, { backgroundColor: colors.accentPrimary }]}
                  >
                    <Text style={[typography.caption, { color: colors.accentOnPrimary }]}>
                      {tr.local.markPaid}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.archive}
            onPress={() =>
              void archiveLeaseContract(detail.id, detail.version).then(() => props.onClose())
            }
          >
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>
              {tr.portfolio.archive}
            </Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.lg,
  },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: space[8],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  flex: { flex: 1 },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    minHeight: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  rentInput: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
});
