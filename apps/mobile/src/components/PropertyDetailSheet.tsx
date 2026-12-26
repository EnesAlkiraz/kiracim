import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr, isValidCalendarDate, parseMajorAmountToMinor, todayInTimeZone } from '@kiracim/shared';
import { ConfirmSheet } from './ConfirmSheet';
import { FormSheet } from './FormSheet';
import { PaymentReceiptModal } from './PaymentReceiptModal';
import { ReceiptButton } from './ReceiptButton';
import { ReminderActions } from './ReminderActions';
import { RentCalendar } from './RentCalendar';
import { RentIncreaseCard } from './RentIncreaseCard';
import { tr } from '../locales/tr';
import { confirmAction } from '../utils/confirm-action';
import { formatDateTr, formatMonthYearTr, isPaymentDayOutOfRange } from '../utils/format-date';
import { rentBadgeKind, rentBadgeLabel } from '../utils/rent-status';
import {
  addMaintenanceNote,
  ApiClientError,
  archiveProperty,
  assignTenantToProperty,
  createExpense,
  createTenant,
  deleteExpense,
  deleteMaintenanceNote,
  getProperty,
  getPropertyRentStatus,
  listContractsForUnit,
  listExpenses,
  listTenants,
  listUnits,
  markRentPeriodPaid,
  revertRentPeriodPayment,
  toggleMaintenanceNote,
  unassignTenantFromProperty,
  updateProperty,
  type ExpenseCategory,
  type ExpenseRecord,
  type PropertyRentStatus,
  type PropertyStatus,
  type PropertySummary,
  type TenantSummary,
} from '../services/api-client';

const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Tadilat',
  'Bakım',
  'Vergi',
  'Sigorta',
  'Diğer',
];
import { useColors } from '../theme/useColors';
import { radius, space, touchTarget, typography } from '../theme/tokens';

function majorFromMinor(value: number): string {
  return String(value / 100);
}

function parseRequiredRent(value: string): number | null {
  const minor = parseMajorAmountToMinor(value);
  if (minor === null || minor <= 0) return null;
  return minor;
}

function parseOptionalAmount(value: string): number | null {
  if (!value.trim()) return 0;
  return parseMajorAmountToMinor(value);
}

function statusLabel(status: PropertyStatus): string {
  if (status === 'rented') return tr.portfolio.occupied;
  if (status === 'renovation') return tr.portfolio.renovation;
  return tr.portfolio.vacant;
}

function remainingMinor(status: PropertyRentStatus): number {
  return Math.max(0, status.amountMinor - (status.paidAmountMinor ?? 0));
}

function rentStatusLabel(status: PropertyRentStatus): string {
  return rentBadgeLabel(rentBadgeKind(status, todayInTimeZone('Europe/Istanbul')));
}

export function PropertyDetailSheet(props: {
  propertyId: string | null;
  refreshKey?: number | undefined;
  onClose: () => void;
  onOpenContract?: (contractId: string) => void;
}): React.JSX.Element {
  const colors = useColors();
  const [property, setProperty] = useState<(PropertySummary & { addressLine: string }) | null>(null);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [rentStatus, setRentStatus] = useState<PropertyRentStatus | null>(null);
  const [rent, setRent] = useState('');
  const [dues, setDues] = useState('');
  const [deposit, setDeposit] = useState('');
  const [paymentDay, setPaymentDay] = useState('1');
  const [noteText, setNoteText] = useState('');
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantPhone, setNewTenantPhone] = useState('');
  const [collectAmount, setCollectAmount] = useState('');
  const [contractId, setContractId] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('Bakım');
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayInTimeZone('Europe/Istanbul'));
  const [expenseNote, setExpenseNote] = useState('');
  const [receiptPeriodId, setReceiptPeriodId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [payConfirmOpen, setPayConfirmOpen] = useState(false);
  const [revertConfirmOpen, setRevertConfirmOpen] = useState(false);

  async function reload(): Promise<void> {
    if (!props.propertyId) return;
    setErrorText(null);
    try {
      const [row, tenantRows, status, expenseRows] = await Promise.all([
        getProperty(props.propertyId),
        listTenants(''),
        getPropertyRentStatus(props.propertyId),
        listExpenses(props.propertyId),
      ]);
      setProperty(row);
      setTenants(tenantRows);
      setRentStatus(status);
      setExpenses(expenseRows);
      setRent(majorFromMinor(row.monthlyRentMinor));
      setDues(majorFromMinor(row.duesMinor));
      setDeposit(majorFromMinor(row.depositMinor));
      setPaymentDay(String(row.paymentDay));
      setCollectAmount(majorFromMinor(remainingMinor(status)));
      const units = await listUnits(props.propertyId);
      const unit = units[0];
      if (unit) {
        const contracts = await listContractsForUnit(unit.id);
        const active = contracts.find((item) => item.lifecycleStatus === 'active') ?? contracts[0];
        setContractId(active?.id ?? null);
      } else {
        setContractId(null);
      }
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    }
  }

  useEffect(() => {
    if (props.propertyId) void reload();
  }, [props.propertyId, props.refreshKey]);

  async function runBusy(task: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }

  async function saveFinance(): Promise<void> {
    if (!property || busy) return;
    setErrorText(null);
    const rentMinor = parseRequiredRent(rent);
    if (rentMinor === null) {
      setErrorText(tr.portfolio.rentRequired);
      return;
    }
    const duesMinor = parseOptionalAmount(dues);
    const depositMinor = parseOptionalAmount(deposit);
    if (duesMinor === null || depositMinor === null) {
      setErrorText(tr.portfolio.invalidAmount);
      return;
    }
    const day = Number.parseInt(paymentDay, 10);
    await runBusy(async () => {
      await updateProperty(
        property.id,
        {
          monthlyRentMinor: rentMinor,
          duesMinor,
          depositMinor,
          paymentDay: Number.isFinite(day) ? day : property.paymentDay,
        },
        property.version,
      );
      await reload();
    });
  }

  async function saveStatus(status: PropertyStatus): Promise<void> {
    if (!property) return;
    await runBusy(async () => {
      await updateProperty(property.id, { status }, property.version);
      await reload();
    });
  }

  function requestStatusChange(status: PropertyStatus): void {
    if (!property || status === property.status) return;
    setErrorText(null);
    if (status === 'rented' && !property.tenantId) {
      setErrorText(tr.portfolio.rentedNeedsTenant);
      return;
    }
    if ((status === 'vacant' || status === 'renovation') && property.tenantId) {
      confirmAction(tr.portfolio.status, tr.portfolio.vacateTenantConfirm, () => {
        void saveStatus(status).catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        );
      });
      return;
    }
    void saveStatus(status).catch((err: unknown) =>
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
    );
  }

  function assignTenant(tenantId: string): void {
    if (!property || busy) return;
    void runBusy(async () => {
      await assignTenantToProperty(property.id, tenantId);
      await reload();
    }).catch((err: unknown) =>
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
    );
  }

  function requestAssignTenant(tenant: TenantSummary): void {
    if (!property || property.tenantId === tenant.id) return;
    const moving = Boolean(tenant.propertyId && tenant.propertyId !== property.id);
    const occupied = Boolean(property.tenantId);
    if (moving || occupied) {
      const message =
        moving && occupied
          ? tr.portfolio.assignReplaceAndMoveConfirm
          : occupied
            ? tr.portfolio.assignOccupiedConfirm
            : tr.portfolio.assignMovingConfirm;
      confirmAction(tr.portfolio.assignTenant, message, () => assignTenant(tenant.id));
      return;
    }
    assignTenant(tenant.id);
  }

  function createAndAssignTenant(): void {
    if (!property || busy) return;
    if (!newTenantName.trim()) {
      setErrorText(tr.portfolio.tenantNameRequired);
      return;
    }
    const run = (): void => {
      void runBusy(async () => {
        await createTenant({
          fullName: newTenantName.trim(),
          ...(newTenantPhone.trim() ? { phone: newTenantPhone.trim() } : {}),
          propertyId: property.id,
        });
        setNewTenantName('');
        setNewTenantPhone('');
        await reload();
      }).catch((err: unknown) =>
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
      );
    };
    if (property.tenantId) {
      confirmAction(tr.portfolio.assignTenant, tr.portfolio.assignOccupiedConfirm, run);
      return;
    }
    run();
  }

  function requestCollect(): void {
    if (!rentStatus?.periodId || busy) return;
    const parsed = parseMajorAmountToMinor(collectAmount);
    if (parsed === null || parsed <= 0) {
      setErrorText(tr.portfolio.collectInvalidAmount);
      return;
    }
    setPayConfirmOpen(true);
  }

  function confirmCollect(): void {
    if (!rentStatus?.periodId || busy) return;
    const parsed = parseMajorAmountToMinor(collectAmount);
    if (parsed === null || parsed <= 0) {
      setErrorText(tr.portfolio.collectInvalidAmount);
      setPayConfirmOpen(false);
      return;
    }
    setPayConfirmOpen(false);
    void runBusy(async () => {
      await markRentPeriodPaid(rentStatus.periodId as string, rentStatus.version, parsed);
      await reload();
    }).catch((err: unknown) =>
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
    );
  }

  function requestRevert(): void {
    if (!rentStatus?.periodId || busy) return;
    setRevertConfirmOpen(true);
  }

  function confirmRevert(): void {
    if (!rentStatus?.periodId || busy) return;
    setRevertConfirmOpen(false);
    void runBusy(async () => {
      await revertRentPeriodPayment(rentStatus.periodId as string, rentStatus.version);
      await reload();
    }).catch((err: unknown) =>
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
    );
  }

  function openContract(): void {
    if (!contractId || !props.onOpenContract) {
      setErrorText(tr.portfolio.noContract);
      return;
    }
    props.onClose();
    props.onOpenContract(contractId);
  }

  function addExpense(): void {
    if (!property || busy) return;
    if (!expenseTitle.trim()) {
      setErrorText(tr.portfolio.expenseTitleRequired);
      return;
    }
    const parsed = parseMajorAmountToMinor(expenseAmount);
    if (parsed === null || parsed <= 0) {
      setErrorText(tr.portfolio.expenseInvalidAmount);
      return;
    }
    if (!isValidCalendarDate(expenseDate.trim())) {
      setErrorText(tr.portfolio.expenseDateInvalid);
      return;
    }
    setErrorText(null);
    void runBusy(async () => {
      await createExpense({
        propertyId: property.id,
        category: expenseCategory,
        title: expenseTitle.trim(),
        amountMinor: parsed,
        date: expenseDate.trim(),
        note: expenseNote.trim(),
      });
      setExpenseTitle('');
      setExpenseAmount('');
      setExpenseNote('');
      setExpenseDate(todayInTimeZone('Europe/Istanbul'));
      await reload();
    }).catch((err: unknown) =>
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
    );
  }

  function requestDeleteExpense(expense: ExpenseRecord): void {
    if (busy) return;
    confirmAction(tr.portfolio.expenses, tr.portfolio.expenseDeleteConfirm, () => {
      void runBusy(async () => {
        await deleteExpense(expense.id);
        await reload();
      }).catch((err: unknown) =>
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
      );
    });
  }

  function confirmRemoveProperty(): void {
    if (!property || busy) return;
    confirmAction(
      tr.portfolio.archive,
      tr.portfolio.archivePropertyConfirm,
      () => {
        void runBusy(async () => {
          await archiveProperty(property.id, property.version);
          props.onClose();
        }).catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        );
      },
      tr.portfolio.archive,
    );
  }

  function requestRemoveTenant(): void {
    if (!property || busy) return;
    confirmAction(tr.portfolio.removeTenant, tr.portfolio.removeTenantConfirm, () => {
      void runBusy(async () => {
        await unassignTenantFromProperty(property.id);
        await reload();
      }).catch((err: unknown) =>
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
      );
    });
  }

  function requestDeleteNote(noteId: string): void {
    if (!property || busy) return;
    confirmAction(tr.portfolio.maintenance, tr.portfolio.noteDeleteConfirm, () => {
      void runBusy(async () => {
        await deleteMaintenanceNote(property.id, noteId);
        await reload();
      }).catch((err: unknown) =>
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
      );
    });
  }

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  return (
    <>
    <FormSheet
      visible={Boolean(props.propertyId)}
      title={property?.name ?? tr.portfolio.propertyDetail}
      onClose={props.onClose}
    >
      {errorText ? (
        <View style={[styles.errorBanner, { backgroundColor: colors.statusDangerBg }]}>
          <Text style={[typography.label, { color: colors.statusDangerFg }]}>{errorText}</Text>
        </View>
      ) : null}
      {property ? (
        <>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {property.district} / {property.city}
            {property.tenantName ? ` · ${property.tenantName}` : ''}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {formatMoneyTr(property.monthlyRentMinor, 'TRY')} · {tr.portfolio.deposit}{' '}
            {formatMoneyTr(property.depositMinor, 'TRY')}
          </Text>
          {property.notes ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.portfolio.notes}: {property.notes}
            </Text>
          ) : null}

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.status}</Text>
          <View style={styles.chips}>
            {(['rented', 'vacant', 'renovation'] as const).map((status) => {
              const active = property.status === status;
              return (
                <Pressable
                  key={status}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => requestStatusChange(status)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.accentPrimary : colors.bgSubtle,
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
                    {statusLabel(status)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            accessibilityLabel={tr.portfolio.monthlyRent}
            value={rent}
            onChangeText={setRent}
            keyboardType="decimal-pad"
            placeholder={tr.portfolio.monthlyRent}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.dues}
            value={dues}
            onChangeText={setDues}
            keyboardType="decimal-pad"
            placeholder={tr.portfolio.dues}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.deposit}
            value={deposit}
            onChangeText={setDeposit}
            keyboardType="decimal-pad"
            placeholder={tr.portfolio.deposit}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.paymentDay}
            value={paymentDay}
            onChangeText={setPaymentDay}
            keyboardType="number-pad"
            maxLength={2}
            placeholder={tr.portfolio.paymentDay}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {tr.portfolio.paymentDayHint}
          </Text>
          {isPaymentDayOutOfRange(paymentDay) ? (
            <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
              {tr.portfolio.paymentDayOutOfRange}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() =>
              void saveFinance().catch((err: unknown) =>
                setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
              )
            }
            style={[styles.saveBtn, { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {busy ? tr.account.busy : tr.portfolio.save}
            </Text>
          </Pressable>

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.rentStatus}</Text>
          {rentStatus && rentStatus.paymentStatus !== 'none' ? (
            <>
              <View style={styles.row}>
                <Text style={[typography.body, styles.flex, { color: colors.textSecondary }]}>
                  {formatDateTr(rentStatus.dueDate)} · {formatMoneyTr(rentStatus.amountMinor, 'TRY')}
                  {rentStatus.paymentStatus === 'partial'
                    ? ` · ${tr.portfolio.remaining} ${formatMoneyTr(remainingMinor(rentStatus), 'TRY')}`
                    : ''}
                </Text>
                <View
                  style={[
                    styles.smallBtn,
                    {
                      backgroundColor:
                        rentBadgeKind(rentStatus) === 'paid'
                          ? colors.statusSuccessBg
                          : rentBadgeKind(rentStatus) === 'partial'
                            ? colors.statusInfoBg
                            : rentBadgeKind(rentStatus) === 'overdue'
                              ? colors.statusDangerBg
                              : colors.statusWarningBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      {
                        color:
                          rentBadgeKind(rentStatus) === 'paid'
                            ? colors.statusSuccessFg
                            : rentBadgeKind(rentStatus) === 'partial'
                              ? colors.statusInfoFg
                              : rentBadgeKind(rentStatus) === 'overdue'
                                ? colors.statusDangerFg
                                : colors.statusWarningFg,
                      },
                    ]}
                  >
                    {rentStatusLabel(rentStatus)}
                  </Text>
                </View>
              </View>
              {rentStatus.paymentStatus === 'pending' || rentStatus.paymentStatus === 'partial' ? (
                <>
                  <TextInput
                    accessibilityLabel={tr.portfolio.collectAmount}
                    value={collectAmount}
                    onChangeText={setCollectAmount}
                    keyboardType="decimal-pad"
                    placeholder={tr.portfolio.collectAmount}
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, inputStyle]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => requestCollect()}
                    style={[
                      styles.saveBtn,
                      { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 },
                    ]}
                  >
                    <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                      {tr.dashboard.collectPayment}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              {rentStatus.paymentStatus === 'paid' || rentStatus.paymentStatus === 'partial' ? (
                <>
                  {rentStatus.periodId ? (
                    <ReceiptButton onPress={() => setReceiptPeriodId(rentStatus.periodId)} />
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => requestRevert()}
                    style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
                  >
                    <Text style={[typography.label, { color: colors.accentPrimary }]}>
                      {tr.portfolio.revertPending}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              {property.tenantId &&
              (rentStatus.paymentStatus === 'pending' || rentStatus.paymentStatus === 'partial') ? (
                <ReminderActions
                  phone={tenants.find((tenant) => tenant.id === property.tenantId)?.phone}
                  tenantName={property.tenantName ?? 'Kiracı'}
                  propertyName={property.name}
                  monthLabel={
                    rentStatus.dueDate
                      ? formatMonthYearTr(rentStatus.dueDate, tr.dashboard.monthNames)
                      : tr.dashboard.thisMonthRent
                  }
                  amountMinor={remainingMinor(rentStatus) || rentStatus.amountMinor}
                  dueDate={rentStatus.dueDate ?? todayInTimeZone('Europe/Istanbul')}
                />
              ) : null}
            </>
          ) : (
            <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.portfolio.noActiveRent}</Text>
          )}

          {contractId ? (
            <>
              <RentCalendar
                propertyId={property.id}
                contractId={contractId}
                onChanged={() => {
                  void reload();
                }}
              />
              <RentIncreaseCard
                propertyId={property.id}
                contractId={contractId}
                onApplied={() => {
                  void reload();
                }}
              />
            </>
          ) : null}

          {contractId && props.onOpenContract ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.contractHistory}
              onPress={() => openContract()}
              style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
            >
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {tr.portfolio.contractHistory}
              </Text>
            </Pressable>
          ) : null}

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.assignTenant}</Text>
          {property.tenantId ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => requestRemoveTenant()}
              style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
            >
              <Text style={[typography.label, { color: colors.statusDangerFg }]}>
                {tr.portfolio.removeTenant}: {property.tenantName}
              </Text>
            </Pressable>
          ) : null}
          {tenants.map((tenant) => {
            const selected = property.tenantId === tenant.id;
            return (
              <Pressable
                key={tenant.id}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => requestAssignTenant(tenant)}
                style={[
                  styles.pick,
                  { backgroundColor: selected ? colors.accentSoft : colors.bgSubtle },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    { color: selected ? colors.accentOnSoft : colors.textPrimary },
                  ]}
                >
                  {tenant.fullName}
                  {tenant.propertyName && tenant.propertyId !== property.id
                    ? ` · ${tenant.propertyName}`
                    : ''}
                </Text>
              </Pressable>
            );
          })}
          <TextInput
            accessibilityLabel={tr.portfolio.name}
            value={newTenantName}
            onChangeText={setNewTenantName}
            placeholder={tr.portfolio.name}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.phone}
            value={newTenantPhone}
            onChangeText={setNewTenantPhone}
            placeholder={tr.portfolio.phone}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => createAndAssignTenant()}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.portfolio.createAndAssign}
            </Text>
          </Pressable>

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.expenses}</Text>
          {expenses.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {tr.portfolio.expenseEmpty}
            </Text>
          ) : (
            expenses.map((expense) => (
              <View key={expense.id} style={[styles.noteRow, { backgroundColor: colors.bgSubtle }]}>
                <View style={styles.flex}>
                  <Text style={[typography.body, { color: colors.textPrimary }]}>{expense.title}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {expense.category} · {formatDateTr(expense.date)} ·{' '}
                    {formatMoneyTr(expense.amountMinor, 'TRY')}
                  </Text>
                  {expense.note ? (
                    <Text style={[typography.caption, { color: colors.textMuted }]}>{expense.note}</Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr.portfolio.archive}
                  disabled={busy}
                  onPress={() => requestDeleteExpense(expense)}
                  hitSlop={8}
                  style={styles.iconBtn}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.statusDangerFg} />
                </Pressable>
              </View>
            ))
          )}
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.portfolio.expenseCategory}
          </Text>
          <View style={styles.chips}>
            {EXPENSE_CATEGORIES.map((category) => {
              const active = expenseCategory === category;
              return (
                <Pressable
                  key={category}
                  accessibilityRole="button"
                  onPress={() => setExpenseCategory(category)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.accentPrimary : colors.bgSubtle,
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
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            accessibilityLabel={tr.portfolio.expenseTitle}
            value={expenseTitle}
            onChangeText={setExpenseTitle}
            placeholder={tr.portfolio.expenseTitle}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.expenseAmount}
            value={expenseAmount}
            onChangeText={setExpenseAmount}
            keyboardType="decimal-pad"
            placeholder={tr.portfolio.expenseAmount}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.expenseDate}
            value={expenseDate}
            onChangeText={setExpenseDate}
            placeholder={tr.portfolio.expenseDate}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <TextInput
            accessibilityLabel={tr.portfolio.expenseNote}
            value={expenseNote}
            onChangeText={setExpenseNote}
            placeholder={tr.portfolio.expenseNote}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => addExpense()}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.portfolio.addExpense}
            </Text>
          </Pressable>

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.maintenance}</Text>
          {property.maintenanceNotes.map((note) => (
            <View key={note.id} style={[styles.noteRow, { backgroundColor: colors.bgSubtle }]}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() =>
                  void runBusy(async () => {
                    await toggleMaintenanceNote(property.id, note.id);
                    await reload();
                  }).catch((err: unknown) =>
                    setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                  )
                }
                style={styles.flex}
              >
                <Text
                  style={[
                    typography.body,
                    {
                      color: note.done ? colors.textMuted : colors.textPrimary,
                      textDecorationLine: note.done ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {note.text}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {note.done ? tr.portfolio.markDone : tr.portfolio.markOpen}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => requestDeleteNote(note.id)}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={16} color={colors.statusDangerFg} />
              </Pressable>
            </View>
          ))}
          <TextInput
            accessibilityLabel={tr.portfolio.addNote}
            value={noteText}
            onChangeText={setNoteText}
            placeholder={tr.portfolio.addNote}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              if (!noteText.trim()) {
                setErrorText(tr.portfolio.noteRequired);
                return;
              }
              void runBusy(async () => {
                await addMaintenanceNote(property.id, noteText);
                setNoteText('');
                await reload();
              }).catch((err: unknown) =>
                setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
              );
            }}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>{tr.portfolio.addNote}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.archive}
            disabled={busy}
            onPress={() => confirmRemoveProperty()}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>{tr.portfolio.archive}</Text>
          </Pressable>
        </>
      ) : null}
    </FormSheet>
    <ConfirmSheet
      visible={payConfirmOpen}
      title={tr.dashboard.collectPayment}
      message={tr.portfolio.collectConfirm}
      confirmLabel={tr.dashboard.collectConfirmAction}
      busy={busy}
      onClose={() => {
        if (busy) return;
        setPayConfirmOpen(false);
      }}
      onConfirm={confirmCollect}
    />
    <ConfirmSheet
      visible={revertConfirmOpen}
      title={tr.portfolio.revertPending}
      message={tr.portfolio.revertConfirm}
      confirmLabel={tr.portfolio.revertPending}
      busy={busy}
      onClose={() => {
        if (busy) return;
        setRevertConfirmOpen(false);
      }}
      onConfirm={confirmRevert}
    />
    <PaymentReceiptModal periodId={receiptPeriodId} onClose={() => setReceiptPeriodId(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    borderRadius: radius.sm,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  saveBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtn: {
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
  smallBtn: {
    borderRadius: radius.pill,
    paddingHorizontal: space[2],
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pick: {
    minHeight: 44,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  noteRow: {
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
