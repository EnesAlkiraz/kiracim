import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import { EmptyState } from '../components/EmptyState';
import { FormSheet } from '../components/FormSheet';
import { PropertyDetailSheet } from '../components/PropertyDetailSheet';
import { loadOfflineSnapshot, saveOfflineProperties } from '../services/offline-cache';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  archiveProperty,
  archiveTenant,
  createProperty,
  createTenant,
  getProperty,
  getTenant,
  listProperties,
  listTenants,
  updateProperty,
  updateTenant,
  type PropertyKind,
  type PropertyStatus,
  type PropertySummary,
  type TenantSummary,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { layout, radius, space, touchTarget, typography } from '../theme/tokens';

type SheetKind = 'property' | 'tenant' | null;

function parseMajor(value: string): number {
  const parsed = Number.parseFloat(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

function kindLabel(kind: PropertyKind): string {
  if (kind === 'house') return tr.portfolio.kindHouse;
  if (kind === 'shop') return tr.portfolio.kindShop;
  return tr.portfolio.kindApartment;
}

function statusLabel(status: PropertyStatus): string {
  if (status === 'rented') return tr.portfolio.occupied;
  if (status === 'renovation') return tr.portfolio.renovation;
  return tr.portfolio.vacant;
}

export function PortfolioScreen(props: {
  onOpenContract?: (contractId: string) => void;
  openAddProperty?: boolean;
  onAddPropertyConsumed?: () => void;
  refreshKey?: number;
  openPropertyId?: string | null;
  openTenantId?: string | null;
  onOpenConsumed?: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [tab, setTab] = useState<'properties' | 'tenants'>('properties');
  const [query, setQuery] = useState('');
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [detailPropertyId, setDetailPropertyId] = useState<string | null>(null);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [kind, setKind] = useState<PropertyKind>('apartment');
  const [status, setStatus] = useState<PropertyStatus>('vacant');
  const [rent, setRent] = useState('');
  const [dues, setDues] = useState('');
  const [deposit, setDeposit] = useState('');
  const [paymentDay, setPaymentDay] = useState('1');
  const [notes, setNotes] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [linkedPropertyId, setLinkedPropertyId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const [propertyRows, tenantRows] = await Promise.all([
        listProperties(tab === 'properties' ? query.trim() : ''),
        listTenants(tab === 'tenants' ? query.trim() : ''),
      ]);
      setProperties(propertyRows);
      setTenants(tenantRows);
      if (tab === 'properties') await saveOfflineProperties(propertyRows);
    } catch (err) {
      if (tab === 'properties') {
        const snapshot = await loadOfflineSnapshot();
        if (snapshot && snapshot.properties.length > 0) {
          setProperties(snapshot.properties);
          setErrorText(null);
          return;
        }
      }
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, [tab, query, props.refreshKey]);

  useEffect(() => {
    if (props.openAddProperty) {
      setTab('properties');
      openCreateProperty();
      props.onAddPropertyConsumed?.();
    }
  }, [props.openAddProperty]);

  useEffect(() => {
    if (props.openPropertyId) {
      setTab('properties');
      setDetailPropertyId(props.openPropertyId);
      props.onOpenConsumed?.();
    }
    if (props.openTenantId) {
      setTab('tenants');
      void getTenant(props.openTenantId)
        .then((tenant) => beginEditTenant(tenant))
        .catch(() => undefined);
      props.onOpenConsumed?.();
    }
  }, [props.openPropertyId, props.openTenantId]);

  function resetForm(): void {
    setName('');
    setAddress('');
    setCity('');
    setDistrict('');
    setKind('apartment');
    setStatus('vacant');
    setRent('');
    setDues('');
    setDeposit('');
    setPaymentDay('1');
    setNotes('');
    setPhone('');
    setEmail('');
    setStartDate('');
    setEndDate('');
    setLinkedPropertyId(null);
    setEditingPropertyId(null);
    setEditingTenantId(null);
  }

  function closeSheet(): void {
    setSheet(null);
    resetForm();
  }

  function openCreateProperty(): void {
    resetForm();
    setSheet('property');
  }

  function openCreateTenant(): void {
    resetForm();
    setSheet('tenant');
  }

  async function saveProperty(): Promise<void> {
    const day = Number.parseInt(paymentDay, 10);
    const payload = {
      name,
      addressLine: address,
      city,
      district,
      kind,
      status,
      monthlyRentMinor: parseMajor(rent),
      duesMinor: parseMajor(dues),
      depositMinor: parseMajor(deposit),
      paymentDay: Number.isFinite(day) ? day : 1,
      notes,
    };
    if (editingPropertyId) {
      const current = properties.find((item) => item.id === editingPropertyId);
      const version = current?.version ?? (await getProperty(editingPropertyId)).version;
      await updateProperty(editingPropertyId, payload, version);
      setEditingPropertyId(null);
    } else {
      await createProperty(payload);
    }
    closeSheet();
    await reload();
  }

  async function saveTenant(): Promise<void> {
    const payload = {
      fullName: name,
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(startDate.trim() ? { startDate: startDate.trim() } : {}),
      endDate: endDate.trim() || null,
      propertyId: linkedPropertyId,
    };
    if (editingTenantId) {
      const current = tenants.find((item) => item.id === editingTenantId);
      if (!current) return;
      await updateTenant(
        editingTenantId,
        {
          fullName: name,
          phone: phone.trim() ? phone.trim() : null,
          email: email.trim() ? email.trim() : null,
          startDate: startDate.trim() || null,
          endDate: endDate.trim() || null,
          propertyId: linkedPropertyId,
        },
        current.version,
      );
      setEditingTenantId(null);
    } else {
      await createTenant(payload);
    }
    closeSheet();
    await reload();
  }

  function beginEditProperty(item: PropertySummary): void {
    setEditingPropertyId(item.id);
    setName(item.name);
    setCity(item.city);
    setDistrict(item.district);
    setKind(item.kind);
    setStatus(item.status);
    setRent(String(item.monthlyRentMinor / 100));
    setDues(String(item.duesMinor / 100));
    setDeposit(String(item.depositMinor / 100));
    setPaymentDay(String(item.paymentDay));
    setNotes(item.notes);
    setSheet('property');
    void getProperty(item.id)
      .then((detail) => setAddress(detail.addressLine))
      .catch(() => setAddress(''));
  }

  function beginEditTenant(item: TenantSummary): void {
    setEditingTenantId(item.id);
    setName(item.fullName);
    setPhone(item.phone ?? '');
    setEmail(item.email ?? '');
    setStartDate(item.startDate ?? '');
    setEndDate(item.endDate ?? '');
    setLinkedPropertyId(item.propertyId);
    setSheet('tenant');
  }

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.segment, { backgroundColor: colors.bgSubtle }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setTab('properties')}
            style={[
              styles.segmentItem,
              tab === 'properties' ? { backgroundColor: colors.bgSurface } : null,
            ]}
          >
            <Text
              style={[
                typography.label,
                { color: tab === 'properties' ? colors.textPrimary : colors.textSecondary },
              ]}
            >
              {tr.portfolio.properties}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setTab('tenants')}
            style={[
              styles.segmentItem,
              tab === 'tenants' ? { backgroundColor: colors.bgSurface } : null,
            ]}
          >
            <Text
              style={[
                typography.label,
                { color: tab === 'tenants' ? colors.textPrimary : colors.textSecondary },
              ]}
            >
              {tr.portfolio.tenants}
            </Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            accessibilityLabel={tr.portfolio.searchPlaceholder}
            value={query}
            onChangeText={setQuery}
            placeholder={tr.portfolio.searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
        </View>

        {errorText ? (
          <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
        ) : null}

        {tab === 'properties' ? (
          <>
            {properties.length === 0 ? <EmptyState message={tr.portfolio.emptyProperties} /> : null}
            {properties.map((item) => {
              const rented = item.status === 'rented';
              const renovation = item.status === 'renovation';
              return (
                <View key={item.id} style={[styles.card, { backgroundColor: colors.bgSurface }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setDetailPropertyId(item.id)}
                    style={styles.cardMain}
                  >
                    <View style={styles.cardTitleRow}>
                      <Text style={[typography.label, styles.flex, { color: colors.textPrimary }]}>
                        {item.name}
                      </Text>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: rented
                              ? colors.statusSuccessBg
                              : renovation
                                ? colors.statusInfoBg
                                : colors.statusWarningBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            {
                              color: rented
                                ? colors.statusSuccessFg
                                : renovation
                                  ? colors.statusInfoFg
                                  : colors.statusWarningFg,
                            },
                          ]}
                        >
                          {statusLabel(item.status)}
                        </Text>
                      </View>
                    </View>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {kindLabel(item.kind)} · {item.district} / {item.city}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                      {formatMoneyTr(item.monthlyRentMinor, 'TRY')}
                      {item.tenantName ? ` · ${item.tenantName}` : ''}
                    </Text>
                  </Pressable>
                  <View style={styles.iconRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.local.edit}
                      onPress={() => beginEditProperty(item)}
                      style={styles.iconBtn}
                    >
                      <Ionicons name="pencil-outline" size={18} color={colors.accentPrimary} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.portfolio.archive}
                      onPress={() => void archiveProperty(item.id, item.version).then(() => reload())}
                      style={styles.iconBtn}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.statusDangerFg} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </>
        ) : (
          <>
            {tenants.length === 0 ? <EmptyState message={tr.portfolio.emptyTenants} /> : null}
            {tenants.map((item) => (
              <View key={item.id} style={[styles.card, { backgroundColor: colors.bgSurface }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => beginEditTenant(item)}
                  style={styles.cardMain}
                >
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{item.fullName}</Text>
                  {item.phone ? (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {item.phone}
                    </Text>
                  ) : null}
                  <Text style={[typography.caption, { color: colors.textMuted }]}>
                    {item.propertyName ?? tr.portfolio.unassigned}
                    {item.monthlyRentMinor
                      ? ` · ${formatMoneyTr(item.monthlyRentMinor, 'TRY')}`
                      : ''}
                  </Text>
                </Pressable>
                <View style={styles.iconRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.local.edit}
                    onPress={() => beginEditTenant(item)}
                    style={styles.iconBtn}
                  >
                    <Ionicons name="pencil-outline" size={18} color={colors.accentPrimary} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.portfolio.archive}
                    onPress={() => void archiveTenant(item.id, item.version).then(() => reload())}
                    style={styles.iconBtn}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.statusDangerFg} />
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tab === 'properties' ? tr.portfolio.addProperty : tr.portfolio.addTenant}
        onPress={() => (tab === 'properties' ? openCreateProperty() : openCreateTenant())}
        style={[styles.fab, { backgroundColor: colors.accentPrimary }]}
      >
        <Ionicons name="add" size={28} color={colors.accentOnPrimary} />
      </Pressable>

      <PropertyDetailSheet
        propertyId={detailPropertyId}
        onClose={() => {
          setDetailPropertyId(null);
          void reload();
        }}
      />

      <FormSheet
        visible={sheet === 'property'}
        title={editingPropertyId ? tr.local.edit : tr.portfolio.addProperty}
        onClose={closeSheet}
      >
        <View style={styles.chips}>
          {(['house', 'apartment', 'shop'] as const).map((value) => {
            const active = kind === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                onPress={() => setKind(value)}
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
                  {kindLabel(value)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          accessibilityLabel={tr.portfolio.name}
          value={name}
          onChangeText={setName}
          placeholder={tr.portfolio.name}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.address}
          value={address}
          onChangeText={setAddress}
          placeholder={tr.portfolio.address}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.city}
          value={city}
          onChangeText={setCity}
          placeholder={tr.portfolio.city}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.district}
          value={district}
          onChangeText={setDistrict}
          placeholder={tr.portfolio.district}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <View style={styles.chips}>
          {(['rented', 'vacant', 'renovation'] as const).map((value) => {
            const active = status === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                onPress={() => setStatus(value)}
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
                  {statusLabel(value)}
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
        <TextInput
          accessibilityLabel={tr.portfolio.notes}
          value={notes}
          onChangeText={setNotes}
          placeholder={tr.portfolio.notes}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.save}
          onPress={() =>
            void saveProperty().catch((err: unknown) =>
              setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
            )
          }
          style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>{tr.portfolio.save}</Text>
        </Pressable>
      </FormSheet>

      <FormSheet
        visible={sheet === 'tenant'}
        title={editingTenantId ? tr.portfolio.tenantDetail : tr.portfolio.addTenant}
        onClose={closeSheet}
      >
        <TextInput
          accessibilityLabel={tr.portfolio.name}
          value={name}
          onChangeText={setName}
          placeholder={tr.portfolio.name}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.phone}
          value={phone}
          onChangeText={setPhone}
          placeholder={tr.portfolio.phone}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.email}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder={tr.portfolio.email}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.startDate}
          value={startDate}
          onChangeText={setStartDate}
          placeholder={tr.portfolio.startDate}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.portfolio.endDate}
          value={endDate}
          onChangeText={setEndDate}
          placeholder={tr.portfolio.endDate}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          {tr.portfolio.linkedProperty}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setLinkedPropertyId(null)}
          style={[
            styles.pick,
            { backgroundColor: linkedPropertyId === null ? colors.accentSoft : colors.bgSubtle },
          ]}
        >
          <Text
            style={[
              typography.body,
              { color: linkedPropertyId === null ? colors.accentOnSoft : colors.textPrimary },
            ]}
          >
            {tr.portfolio.noProperty}
          </Text>
        </Pressable>
        {properties.map((property) => {
          const selected = linkedPropertyId === property.id;
          return (
            <Pressable
              key={property.id}
              accessibilityRole="button"
              onPress={() => setLinkedPropertyId(property.id)}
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
                {property.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.save}
          onPress={() =>
            void saveTenant().catch((err: unknown) =>
              setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
            )
          }
          style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>{tr.portfolio.save}</Text>
        </Pressable>
      </FormSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: 120,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  searchInput: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    fontSize: typography.body.fontSize,
  },
  card: {
    borderRadius: radius.lg,
    padding: space[3],
    gap: space[2],
  },
  cardMain: {
    gap: space[1],
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: space[2],
    paddingVertical: 2,
  },
  iconRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space[1],
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: space[4],
    bottom: space[4],
    width: layout.fabSize,
    height: layout.fabSize,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  pick: {
    minHeight: 44,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
});
