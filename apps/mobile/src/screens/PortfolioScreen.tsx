import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmptyState } from '../components/EmptyState';
import { FormSheet } from '../components/FormSheet';
import { loadOfflineSnapshot, saveOfflineProperties } from '../services/offline-cache';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  archiveProperty,
  archiveTenant,
  archiveUnit,
  createLeaseContract,
  createProperty,
  createTenant,
  createUnit,
  getProperty,
  listContractsForUnit,
  listProperties,
  listTenants,
  listUnits,
  updateProperty,
  updateTenant,
  updateUnit,
  type LeaseContractDetail,
  type PropertySummary,
  type TenantSummary,
  type UnitSummary,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { layout, radius, space, touchTarget, typography } from '../theme/tokens';

type SheetKind = 'property' | 'tenant' | 'unit' | 'contract' | null;

export function PortfolioScreen(props: {
  onOpenContract?: (contractId: string) => void;
  openAddProperty?: boolean;
  onAddPropertyConsumed?: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [tab, setTab] = useState<'properties' | 'tenants'>('properties');
  const [query, setQuery] = useState('');
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [units, setUnits] = useState<UnitSummary[]>([]);
  const [contracts, setContracts] = useState<LeaseContractDetail[]>([]);
  const [occupancy, setOccupancy] = useState<Record<string, 'occupied' | 'vacant'>>({});
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [phone, setPhone] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [contractStart, setContractStart] = useState('');
  const [contractRent, setContractRent] = useState('');
  const [contractPaymentDay, setContractPaymentDay] = useState('5');
  const [contractTenantId, setContractTenantId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      if (tab === 'properties') {
        const rows = await listProperties(query.trim());
        setProperties(rows);
        await saveOfflineProperties(rows);
        setTenants(await listTenants(''));
        const nextOccupancy: Record<string, 'occupied' | 'vacant'> = {};
        for (const property of rows) {
          const unitRows = await listUnits(property.id);
          nextOccupancy[property.id] = unitRows.some((unit) => unit.occupancyStatus === 'occupied')
            ? 'occupied'
            : 'vacant';
        }
        setOccupancy(nextOccupancy);
        if (selectedPropertyId) {
          const unitRows = await listUnits(selectedPropertyId);
          setUnits(unitRows);
          if (selectedUnitId) {
            setContracts(await listContractsForUnit(selectedUnitId));
          }
        }
      } else {
        setTenants(await listTenants(query.trim()));
      }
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
  }, [tab]);

  useEffect(() => {
    if (props.openAddProperty) {
      setTab('properties');
      openCreateProperty();
      props.onAddPropertyConsumed?.();
    }
  }, [props.openAddProperty]);

  function resetForm(): void {
    setName('');
    setAddress('');
    setCity('');
    setDistrict('');
    setPhone('');
    setUnitNumber('');
    setEditingPropertyId(null);
    setEditingTenantId(null);
    setEditingUnitId(null);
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
    if (editingPropertyId) {
      const current = properties.find((p) => p.id === editingPropertyId);
      if (!current) return;
      await updateProperty(
        editingPropertyId,
        { name, addressLine: address, city, district },
        current.version,
      );
      setEditingPropertyId(null);
    } else {
      await createProperty({ name, addressLine: address, city, district });
    }
    closeSheet();
    await reload();
  }

  async function saveTenant(): Promise<void> {
    if (editingTenantId) {
      const current = tenants.find((t) => t.id === editingTenantId);
      if (!current) return;
      await updateTenant(
        editingTenantId,
        phone.trim() ? { fullName: name, phone: phone.trim() } : { fullName: name, phone: null },
        current.version,
      );
      setEditingTenantId(null);
    } else {
      await createTenant(phone.trim() ? { fullName: name, phone: phone.trim() } : { fullName: name });
    }
    closeSheet();
    await reload();
  }

  async function saveUnit(): Promise<void> {
    if (!selectedPropertyId) return;
    if (editingUnitId) {
      const current = units.find((u) => u.id === editingUnitId);
      if (!current) return;
      await updateUnit(editingUnitId, unitNumber, current.version);
      setEditingUnitId(null);
    } else {
      await createUnit(selectedPropertyId, unitNumber);
    }
    closeSheet();
    await reload();
  }

  async function saveContract(): Promise<void> {
    if (!selectedUnitId || !contractTenantId) return;
    const rent = Number.parseFloat(contractRent.replace(',', '.'));
    if (!Number.isFinite(rent) || rent <= 0) return;
    const day = Number.parseInt(contractPaymentDay, 10);
    await createLeaseContract({
      unitId: selectedUnitId,
      tenantId: contractTenantId,
      startDate: contractStart.trim() || new Date().toISOString().slice(0, 10),
      monthlyRentMinor: Math.round(rent * 100),
      paymentDay: Number.isFinite(day) ? day : 5,
    });
    setContractRent('');
    setContractStart('');
    setSheet(null);
    await reload();
  }

  function beginEditProperty(item: PropertySummary): void {
    setEditingPropertyId(item.id);
    setName(item.name);
    setCity(item.city);
    setDistrict(item.district);
    setSelectedPropertyId(item.id);
    setSheet('property');
    void getProperty(item.id)
      .then((detail) => setAddress(detail.addressLine))
      .catch(() => setAddress(''));
  }

  function beginEditTenant(item: TenantSummary): void {
    setEditingTenantId(item.id);
    setName(item.fullName);
    setPhone(item.phone ?? '');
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
            onSubmitEditing={() => void reload()}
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
              const occupied = occupancy[item.id] === 'occupied';
              const selected = selectedPropertyId === item.id;
              return (
                <View key={item.id} style={[styles.card, { backgroundColor: colors.bgSurface }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void listUnits(item.id).then((rows) => {
                        setSelectedPropertyId(item.id);
                        setSelectedUnitId(null);
                        setUnits(rows);
                        setContracts([]);
                      })
                    }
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
                            backgroundColor: occupied
                              ? colors.statusSuccessBg
                              : colors.statusWarningBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            {
                              color: occupied ? colors.statusSuccessFg : colors.statusWarningFg,
                            },
                          ]}
                        >
                          {occupied ? tr.portfolio.occupied : tr.portfolio.vacant}
                        </Text>
                      </View>
                    </View>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {item.district} / {item.city}
                      {item.ageYears !== null ? ` · ${tr.portfolio.age} ${item.ageYears}` : ''}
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
                  {selected ? (
                    <View style={styles.nested}>
                      <Text style={[typography.caption, { color: colors.textMuted }]}>
                        {tr.portfolio.units}
                      </Text>
                      {units.map((unit) => (
                        <View
                          key={unit.id}
                          style={[styles.unitRow, { backgroundColor: colors.bgSubtle }]}
                        >
                          <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                              void listContractsForUnit(unit.id).then((rows) => {
                                setSelectedUnitId(unit.id);
                                setContracts(rows);
                                setContractTenantId(null);
                              })
                            }
                            style={styles.flex}
                          >
                            <Text style={[typography.caption, { color: colors.textPrimary }]}>
                              {unit.unitNumber} ·{' '}
                              {unit.occupancyStatus === 'occupied'
                                ? tr.portfolio.occupied
                                : tr.portfolio.vacant}
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setEditingUnitId(unit.id);
                              setUnitNumber(unit.unitNumber);
                              setSheet('unit');
                            }}
                            style={styles.iconBtn}
                          >
                            <Ionicons name="pencil-outline" size={16} color={colors.accentPrimary} />
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr.local.deleteUnit}
                            onPress={() =>
                              void archiveUnit(unit.id, unit.version).then(() => reload())
                            }
                            style={styles.iconBtn}
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.statusDangerFg} />
                          </Pressable>
                        </View>
                      ))}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr.portfolio.addUnit}
                        onPress={() => {
                          setEditingUnitId(null);
                          setUnitNumber('');
                          setSheet('unit');
                        }}
                        style={[styles.inlineBtn, { borderColor: colors.borderDefault }]}
                      >
                        <Text style={[typography.label, { color: colors.accentPrimary }]}>
                          {tr.portfolio.addUnit}
                        </Text>
                      </Pressable>
                      {selectedUnitId ? (
                        <>
                          {contracts.map((c) => (
                            <Pressable
                              key={c.id}
                              accessibilityRole="button"
                              onPress={() => props.onOpenContract?.(c.id)}
                            >
                              <Text style={[typography.caption, { color: colors.accentPrimary }]}>
                                {tr.local.openContract}: {c.startDate} · {c.lifecycleStatus}
                              </Text>
                            </Pressable>
                          ))}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr.local.addContract}
                            onPress={() => setSheet('contract')}
                            style={[styles.inlineBtn, { borderColor: colors.borderDefault }]}
                          >
                            <Text style={[typography.label, { color: colors.accentPrimary }]}>
                              {tr.local.addContract}
                            </Text>
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        ) : (
          <>
            {tenants.length === 0 ? <EmptyState message={tr.portfolio.emptyTenants} /> : null}
            {tenants.map((item) => (
              <View key={item.id} style={[styles.card, { backgroundColor: colors.bgSurface }]}>
                <View style={styles.cardMain}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{item.fullName}</Text>
                  {item.phone ? (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                      {item.phone}
                    </Text>
                  ) : null}
                </View>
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

      <FormSheet
        visible={sheet === 'property'}
        title={editingPropertyId ? tr.local.edit : tr.portfolio.addProperty}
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
        title={editingTenantId ? tr.local.edit : tr.portfolio.addTenant}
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

      <FormSheet
        visible={sheet === 'unit'}
        title={editingUnitId ? tr.local.edit : tr.portfolio.addUnit}
        onClose={closeSheet}
      >
        <TextInput
          accessibilityLabel={tr.portfolio.unitNumber}
          value={unitNumber}
          onChangeText={setUnitNumber}
          placeholder={tr.portfolio.unitNumber}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.save}
          onPress={() =>
            void saveUnit().catch((err: unknown) =>
              setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
            )
          }
          style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>{tr.portfolio.save}</Text>
        </Pressable>
      </FormSheet>

      <FormSheet visible={sheet === 'contract'} title={tr.local.addContract} onClose={() => setSheet(null)}>
        {tenants.length === 0 ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {tr.portfolio.emptyTenants}
          </Text>
        ) : (
          tenants.map((tenant) => (
            <Pressable
              key={tenant.id}
              accessibilityRole="button"
              onPress={() => setContractTenantId(tenant.id)}
              style={[
                styles.tenantPick,
                {
                  backgroundColor:
                    contractTenantId === tenant.id ? colors.accentSoft : colors.bgSubtle,
                },
              ]}
            >
              <Text
                style={[
                  typography.body,
                  {
                    color:
                      contractTenantId === tenant.id ? colors.accentOnSoft : colors.textPrimary,
                  },
                ]}
              >
                {tenant.fullName}
              </Text>
            </Pressable>
          ))
        )}
        <TextInput
          accessibilityLabel={tr.local.contractStart}
          value={contractStart}
          onChangeText={setContractStart}
          placeholder={tr.local.contractStart}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.local.monthlyRent}
          value={contractRent}
          onChangeText={setContractRent}
          keyboardType="decimal-pad"
          placeholder={tr.local.monthlyRent}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <TextInput
          accessibilityLabel={tr.local.paymentDay}
          value={contractPaymentDay}
          onChangeText={setContractPaymentDay}
          keyboardType="number-pad"
          maxLength={2}
          placeholder={tr.local.paymentDay}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.local.addContract}
          onPress={() =>
            void saveContract().catch((err: unknown) =>
              setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
            )
          }
          style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
            {tr.local.addContract}
          </Text>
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
  nested: {
    gap: space[2],
    paddingTop: space[1],
  },
  unitRow: {
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineBtn: {
    minHeight: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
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
  tenantPick: {
    minHeight: 44,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
});
