import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { PaymentReceiptModal } from '../components/PaymentReceiptModal';
import { ReceiptButton } from '../components/ReceiptButton';
import { RentCalendar } from '../components/RentCalendar';
import { RentIncreaseCard } from '../components/RentIncreaseCard';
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
import { confirmAction } from '../utils/confirm-action';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, touchTarget, typography } from '../theme/tokens';

function lifecycleLabel(status: LeaseContractDetail['lifecycleStatus']): string {
  if (status === 'active') return tr.contractDetail.statusActive;
  if (status === 'completed') return tr.contractDetail.statusCompleted;
  if (status === 'renewed') return tr.contractDetail.statusRenewed;
  if (status === 'early_terminated') return tr.contractDetail.statusEarlyTerminated;
  return status;
}

function paymentLabel(status: RentPeriodSummary['paymentStatus']): string {
  if (status === 'pending') return tr.contractDetail.paymentPending;
  if (status === 'paid') return tr.contractDetail.paymentPaid;
  if (status === 'partial') return tr.contractDetail.paymentPartial;
  if (status === 'cancelled') return tr.contractDetail.paymentCancelled;
  return status;
}

export function ContractDetailScreen(props: {
  contractId: string;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [detail, setDetail] = useState<LeaseContractDetail | null>(null);
  const [periods, setPeriods] = useState<RentPeriodSummary[]>([]);
  const [rentInput, setRentInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [receiptPeriodId, setReceiptPeriodId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingPaid, setPendingPaid] = useState<RentPeriodSummary | null>(null);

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
        subtitle: `${row.startDate} · ${lifecycleLabel(row.lifecycleStatus)}`,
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
    if (!detail || busy) return;
    const parsed = Number.parseFloat(rentInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorText(tr.portfolio.rentInvalid);
      return;
    }
    const monthlyRentMinor = Math.round(parsed * 100);
    setBusy(true);
    setErrorText(null);
    try {
      await updateLeaseContract(detail.id, { monthlyRentMinor }, detail.version);
      await reload();
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.contractDetail.loadError);
    } finally {
      setBusy(false);
    }
  }

  function requestMarkPaid(period: RentPeriodSummary): void {
    if (busy) return;
    setPendingPaid(period);
  }

  function confirmMarkPaid(): void {
    const period = pendingPaid;
    if (!period || busy) return;
    setPendingPaid(null);
    setBusy(true);
    void markRentPeriodPaid(period.id, period.version)
      .then(() => reload())
      .catch((err: unknown) => {
        setErrorText(err instanceof ApiClientError ? err.message : tr.contractDetail.loadError);
      })
      .finally(() => setBusy(false));
  }

  return (
    <ScrollView
      style={[
        styles.card,
        shadow.card,
        { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
      ]}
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
            {tr.contractDetail.status}: {lifecycleLabel(detail.lifecycleStatus)}
          </Text>
          <View style={styles.row}>
            <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
              {tr.local.editMonthlyRent}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.save}
              disabled={busy}
              onPress={() => void saveRent()}
            >
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {busy ? tr.account.busy : tr.portfolio.save}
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
          {detail.lifecycleStatus === 'active' ? (
            <>
              <RentCalendar
                contractId={detail.id}
                onChanged={() => {
                  void reload();
                }}
              />
              <RentIncreaseCard
                contractId={detail.id}
                onApplied={() => {
                  void reload();
                }}
              />
            </>
          ) : null}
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
                    {paymentLabel(period.paymentStatus)}
                  </Text>
                </View>
                {period.paymentStatus === 'pending' || period.paymentStatus === 'partial' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.local.markPaid}
                    disabled={busy}
                    onPress={() => requestMarkPaid(period)}
                    style={[
                      styles.button,
                      { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 },
                    ]}
                  >
                    <Text style={[typography.caption, { color: colors.accentOnPrimary }]}>
                      {tr.local.markPaid}
                    </Text>
                  </Pressable>
                ) : null}
                {period.paymentStatus === 'paid' || period.paymentStatus === 'partial' ? (
                  <ReceiptButton onPress={() => setReceiptPeriodId(period.id)} />
                ) : null}
              </View>
            ))
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.archive}
            disabled={busy}
            onPress={() =>
              confirmAction(
                tr.portfolio.archive,
                tr.portfolio.archiveContractConfirm,
                () => {
                  setBusy(true);
                  void archiveLeaseContract(detail.id, detail.version)
                    .then(() => props.onClose())
                    .catch((err: unknown) => {
                      setErrorText(
                        err instanceof ApiClientError ? err.message : tr.contractDetail.loadError,
                      );
                    })
                    .finally(() => setBusy(false));
                },
                tr.portfolio.archive,
              )
            }
          >
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>
              {tr.portfolio.archive}
            </Text>
          </Pressable>
        </>
      ) : null}
      <ConfirmSheet
        visible={Boolean(pendingPaid)}
        title={tr.dashboard.collectPayment}
        message={tr.portfolio.collectConfirm}
        confirmLabel={tr.dashboard.collectConfirmAction}
        busy={busy}
        onClose={() => {
          if (busy) return;
          setPendingPaid(null);
        }}
        onConfirm={confirmMarkPaid}
      />
      <PaymentReceiptModal periodId={receiptPeriodId} onClose={() => setReceiptPeriodId(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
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
