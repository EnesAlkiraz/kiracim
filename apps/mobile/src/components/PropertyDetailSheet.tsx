import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import { FormSheet } from './FormSheet';
import { tr } from '../locales/tr';
import {
  addMaintenanceNote,
  ApiClientError,
  assignTenantToProperty,
  createTenant,
  deleteMaintenanceNote,
  getProperty,
  getPropertyRentStatus,
  listTenants,
  setPropertyRentPaid,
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

function parseMajor(value: string): number {
  const parsed = Number.parseFloat(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

function statusLabel(status: PropertyStatus): string {
  if (status === 'rented') return tr.portfolio.occupied;
  if (status === 'renovation') return tr.portfolio.renovation;
  return tr.portfolio.vacant;
}

export function PropertyDetailSheet(props: {
  propertyId: string | null;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [property, setProperty] = useState<(PropertySummary & { addressLine: string }) | null>(null);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [rentStatus, setRentStatus] = useState<PropertyRentStatus | null>(null);
  const [rent, setRent] = useState('');
  const [dues, setDues] = useState('');
  const [paymentDay, setPaymentDay] = useState('1');
  const [noteText, setNoteText] = useState('');
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantPhone, setNewTenantPhone] = useState('');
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
      setPaymentDay(String(row.paymentDay));
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    }
  }

  useEffect(() => {
    if (props.propertyId) void reload();
  }, [props.propertyId]);

  async function saveFinance(): Promise<void> {
    if (!property) return;
    const day = Number.parseInt(paymentDay, 10);
    await updateProperty(
      property.id,
      {
        monthlyRentMinor: parseMajor(rent),
        duesMinor: parseMajor(dues),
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
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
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

          <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.portfolio.status}</Text>
          <View style={styles.chips}>
            {(['rented', 'vacant', 'renovation'] as const).map((status) => {
              const active = property.status === status;
              return (
                <Pressable
                  key={status}
                  accessibilityRole="button"
                  onPress={() =>
                    void saveStatus(status).catch((err: unknown) =>
                      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                    )
                  }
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
            accessibilityLabel={tr.portfolio.paymentDay}
            value={paymentDay}
            onChangeText={setPaymentDay}
            keyboardType="number-pad"
            maxLength={2}
            placeholder={tr.portfolio.paymentDay}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, inputStyle]}
          />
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
            <View style={styles.row}>
              <Text style={[typography.body, styles.flex, { color: colors.textSecondary }]}>
                {rentStatus.dueDate} · {formatMoneyTr(rentStatus.amountMinor, 'TRY')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void setPropertyRentPaid(property.id, rentStatus.paymentStatus !== 'paid')
                    .then(() => reload())
                    .catch((err: unknown) =>
                      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                    )
                }
                style={[
                  styles.smallBtn,
                  {
                    backgroundColor:
                      rentStatus.paymentStatus === 'paid' ? colors.statusSuccessBg : colors.statusWarningBg,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    {
                      color:
                        rentStatus.paymentStatus === 'paid'
                          ? colors.statusSuccessFg
                          : colors.statusWarningFg,
                    },
                  ]}
                >
                  {rentStatus.paymentStatus === 'paid' ? tr.portfolio.paid : tr.portfolio.pending}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.portfolio.noActiveRent}</Text>
          )}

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
                onPress={() =>
                  void assignTenantToProperty(property.id, tenant.id)
                    .then(() => reload())
                    .catch((err: unknown) =>
                      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
                    )
                }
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
            onPress={() => {
              if (!newTenantName.trim()) return;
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
            }}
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
        </>
      ) : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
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
    minHeight: 36,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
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
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
