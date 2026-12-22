import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr, parseMajorAmountToMinor, todayInTimeZone } from '@kiracim/shared';
import { FormSheet } from './FormSheet';
import { tr } from '../locales/tr';
import { confirmAction } from '../utils/confirm-action';
import { formatDateTr, isPaymentDayOutOfRange } from '../utils/format-date';
import { rentBadgeKind, rentBadgeLabel } from '../utils/rent-status';
import {
  addMaintenanceNote,
  ApiClientError,
  archiveProperty,
  assignTenantToProperty,
  createTenant,
  deleteMaintenanceNote,
  getProperty,
  getPropertyRentStatus,
  listContractsForUnit,
  listTenants,
  listUnits,
  markRentPeriodPaid,
  revertRentPeriodPayment,
  toggleMaintenanceNote,
  unassignTenantFromProperty,
  updateProperty,
  type PropertyRentStatus,
  type PropertyStatus,
  type PropertySummary,
  type TenantSummary,
} from '../services/api-client';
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
  const [errorText, setErrorText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    if (!props.propertyId) return;
    setErrorText(null);
    try {
      const [row, tenantRows, status] = await Promise.all([
        getProperty(props.propertyId),
        listTenants(''),
        getPropertyRentStatus(props.propertyId),
      ]);
      setProperty(row);
      setTenants(tenantRows);
      setRentStatus(status);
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
  }, [props.propertyId]);

  async function saveFinance(): Promise<void> {
    if (!property) return;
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
  }

  async function saveStatus(status: PropertyStatus): Promise<void> {
    if (!property) return;
    await updateProperty(property.id, { status }, property.version);
    await reload();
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
    if (!property) return;
    void assignTenantToProperty(property.id, tenantId)
      .then(() => reload())
      .catch((err: unknown) =>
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
    if (!property || !newTenantName.trim()) return;
    const run = (): void => {
      void createTenant({
        fullName: newTenantName.trim(),
        ...(newTenantPhone.trim() ? { phone: newTenantPhone.trim() } : {}),
        propertyId: property.id,
      })
        .then(() => {
          setNewTenantName('');
          setNewTenantPhone('');
          return reload();
        })
        .catch((err: unknown) =>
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
    if (!rentStatus?.periodId) return;
    const parsed = parseMajorAmountToMinor(collectAmount);
    if (parsed === null || parsed <= 0) {
      setErrorText(tr.portfolio.collectInvalidAmount);
      return;
    }
    confirmAction(tr.dashboard.collectPayment, tr.portfolio.collectConfirm, () => {
      void markRentPeriodPaid(rentStatus.periodId as string, rentStatus.version, parsed)
        .then(() => reload())
        .catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        );
    });
  }

  function requestRevert(): void {
    if (!rentStatus?.periodId) return;
    confirmAction(tr.portfolio.revertPending, tr.portfolio.revertConfirm, () => {
      void revertRentPeriodPayment(rentStatus.periodId as string, rentStatus.version)
        .then(() => reload())
        .catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        );
    });
  }

  function openContract(): void {
    if (!contractId || !props.onOpenContract) return;
    props.onClose();
    props.onOpenContract(contractId);
  }

  function confirmRemoveProperty(): void {
    if (!property) return;
    confirmAction(
      tr.portfolio.archive,
      tr.portfolio.archivePropertyConfirm,
      () => {
        void archiveProperty(property.id, property.version)
          .then(() => props.onClose())
          .catch((err: unknown) =>
            setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
          );
      },
      tr.portfolio.archive,
    );
  }

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  return (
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
            onPress={() =>
              void saveFinance().catch((err: unknown) =>
                setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
              )
            }
            style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>{tr.portfolio.save}</Text>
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
                    onPress={() => requestCollect()}
                    style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
                  >
                    <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                      {tr.dashboard.collectPayment}
                    </Text>
                  </Pressable>
                </>
              ) : null}
              {rentStatus.paymentStatus === 'paid' || rentStatus.paymentStatus === 'partial' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => requestRevert()}
                  style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
                >
                  <Text style={[typography.label, { color: colors.accentPrimary }]}>
                    {tr.portfolio.revertPending}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.portfolio.noActiveRent}</Text>
          )}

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
              onPress={() =>
                void unassignTenantFromProperty(property.id)
                  .then(() => reload())
                  .catch((err: unknown) =>
                    setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                  )
              }
              style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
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
            onPress={() => createAndAssignTenant()}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.portfolio.createAndAssign}
            </Text>
          </Pressable>

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.maintenance}</Text>
          {property.maintenanceNotes.map((note) => (
            <View key={note.id} style={[styles.noteRow, { backgroundColor: colors.bgSubtle }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void toggleMaintenanceNote(property.id, note.id)
                    .then(() => reload())
                    .catch((err: unknown) =>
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
                onPress={() =>
                  void deleteMaintenanceNote(property.id, note.id)
                    .then(() => reload())
                    .catch((err: unknown) =>
                      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                    )
                }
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
            onPress={() => {
              if (!noteText.trim()) return;
              void addMaintenanceNote(property.id, noteText)
                .then(() => {
                  setNoteText('');
                  return reload();
                })
                .catch((err: unknown) =>
                  setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                );
            }}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>{tr.portfolio.addNote}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.archive}
            onPress={() => confirmRemoveProperty()}
            style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
          >
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>{tr.portfolio.archive}</Text>
          </Pressable>
        </>
      ) : null}
    </FormSheet>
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
