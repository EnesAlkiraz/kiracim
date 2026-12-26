import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { formatMoneyTr, parseMajorAmountToMinor, todayInTimeZone } from '@kiracim/shared';
import { EmptyState } from '../components/EmptyState';
import { FormSheet } from '../components/FormSheet';
import { LocationPickerModal, LocationSelectRow } from '../components/LocationPickerModal';
import { PaymentReceiptModal } from '../components/PaymentReceiptModal';
import { PropertyDetailSheet } from '../components/PropertyDetailSheet';
import { ReceiptButton } from '../components/ReceiptButton';
import { ReminderActions } from '../components/ReminderActions';
import { listDistricts, listProvinces } from '../data/tr-locations';
import { loadOfflineSnapshot, saveOfflineProperties } from '../services/offline-cache';
import { getLocalCacheGeneration } from '../services/local-data-store';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  archiveProperty,
  archiveTenant,
  createProperty,
  createTenant,
  getProperty,
  getPropertyRentStatus,
  getTenant,
  listContractsForUnit,
  listProperties,
  listTenants,
  listUnits,
  unassignTenantFromProperty,
  updateProperty,
  updateTenant,
  type PropertyKind,
  type PropertyRentStatus,
  type PropertyStatus,
  type PropertySummary,
  type TenantSummary,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { layout, radius, shadow, space, touchTarget, typography } from '../theme/tokens';
import { confirmAction } from '../utils/confirm-action';
import { formatDateTr, formatMonthYearTr, isPaymentDayOutOfRange } from '../utils/format-date';
import { rentBadgeKind, rentBadgeLabel, type RentBadgeKind } from '../utils/rent-status';

type SheetKind = 'property' | 'tenant' | null;

function parseRequiredRent(value: string): number | null {
  const minor = parseMajorAmountToMinor(value);
  if (minor === null || minor <= 0) return null;
  return minor;
}

function parseOptionalAmount(value: string): number | null {
  if (!value.trim()) return 0;
  return parseMajorAmountToMinor(value);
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

interface PortfolioViewSnapshot {
  generation: number;
  properties: PropertySummary[];
  tenants: TenantSummary[];
  rentStatusById: Record<string, PropertyRentStatus>;
}

let portfolioViewSnapshot: PortfolioViewSnapshot | null = null;

function readPortfolioViewSnapshot(): PortfolioViewSnapshot | null {
  if (!portfolioViewSnapshot) return null;
  if (portfolioViewSnapshot.generation !== getLocalCacheGeneration()) return null;
  return portfolioViewSnapshot;
}

function rentBadgeTone(
  kind: RentBadgeKind,
  colors: ReturnType<typeof useColors>,
): { backgroundColor: string; color: string } {
  if (kind === 'paid') {
    return { backgroundColor: colors.statusSuccessBg, color: colors.statusSuccessFg };
  }
  if (kind === 'partial') {
    return { backgroundColor: colors.statusInfoBg, color: colors.statusInfoFg };
  }
  if (kind === 'overdue') {
    return { backgroundColor: colors.statusDangerBg, color: colors.statusDangerFg };
  }
  return { backgroundColor: colors.statusWarningBg, color: colors.statusWarningFg };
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
  const cachedView = readPortfolioViewSnapshot();
  const [tab, setTab] = useState<'properties' | 'tenants'>('properties');
  const [query, setQuery] = useState('');
  const [properties, setProperties] = useState<PropertySummary[]>(cachedView?.properties ?? []);
  const [rentStatusById, setRentStatusById] = useState<Record<string, PropertyRentStatus>>(
    cachedView?.rentStatusById ?? {},
  );
  const [tenants, setTenants] = useState<TenantSummary[]>(cachedView?.tenants ?? []);
  const [hasLoaded, setHasLoaded] = useState(Boolean(cachedView));
  const [detailPropertyId, setDetailPropertyId] = useState<string | null>(null);
  const [detailTenant, setDetailTenant] = useState<TenantSummary | null>(null);
  const [tenantRentStatus, setTenantRentStatus] = useState<PropertyRentStatus | null>(null);
  const [receiptPeriodId, setReceiptPeriodId] = useState<string | null>(null);
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [editingPropertyTenantId, setEditingPropertyTenantId] = useState<string | null>(null);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [propertyFormReady, setPropertyFormReady] = useState(true);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [locationPicker, setLocationPicker] = useState<'city' | 'district' | null>(null);
  const [selectCityFirst, setSelectCityFirst] = useState(false);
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
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function stopPress(event: GestureResponderEvent): void {
    event.stopPropagation();
  }

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const [propertyRows, tenantRows] = await Promise.all([
        listProperties(tab === 'properties' ? query.trim() : ''),
        listTenants(tab === 'tenants' ? query.trim() : ''),
      ]);
      setProperties(propertyRows);
      setTenants(tenantRows);
      setHasLoaded(true);
      if (tab === 'properties') await saveOfflineProperties(propertyRows);
      const rented = propertyRows.filter((item) => item.status === 'rented');
      const statusEntries = await Promise.all(
        rented.map(async (item) => {
          try {
            const status = await getPropertyRentStatus(item.id);
            return [item.id, status] as const;
          } catch (err) {
            setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
            return null;
          }
        }),
      );
      const nextStatus: Record<string, PropertyRentStatus> = {};
      for (const entry of statusEntries) {
        if (entry) nextStatus[entry[0]] = entry[1];
      }
      setRentStatusById(nextStatus);
      if (tab === 'properties' && query.trim().length === 0) {
        portfolioViewSnapshot = {
          generation: getLocalCacheGeneration(),
          properties: propertyRows,
          tenants: tenantRows,
          rentStatusById: nextStatus,
        };
      }
    } catch (err) {
      if (tab === 'properties') {
        const snapshot = await loadOfflineSnapshot();
        if (snapshot && snapshot.properties.length > 0) {
          setProperties(snapshot.properties);
          setRentStatusById({});
          setErrorText(null);
          setHasLoaded(true);
          return;
        }
      }
      setHasLoaded(true);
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
    if (!detailTenant?.propertyId) {
      setTenantRentStatus(null);
      return;
    }
    void getPropertyRentStatus(detailTenant.propertyId)
      .then(setTenantRentStatus)
      .catch((err: unknown) => {
        setTenantRentStatus(null);
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
      });
  }, [detailTenant]);

  useEffect(() => {
    if (props.openPropertyId) {
      setTab('properties');
      setDetailPropertyId(props.openPropertyId);
      props.onOpenConsumed?.();
    }
    if (props.openTenantId) {
      setTab('tenants');
      void getTenant(props.openTenantId)
        .then((tenant) => setDetailTenant(tenant))
        .catch((err: unknown) =>
          setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
        );
      props.onOpenConsumed?.();
    }
  }, [props.openPropertyId, props.openTenantId]);

  function resetForm(): void {
    setName('');
    setAddress('');
    setCity('');
    setDistrict('');
    setLocationPicker(null);
    setSelectCityFirst(false);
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
    setEditingPropertyTenantId(null);
    setEditingTenantId(null);
    setPropertyFormReady(true);
    setSheetError(null);
  }

  function closeSheet(): void {
    setSheet(null);
    resetForm();
  }

  function openCreateProperty(): void {
    resetForm();
    setPropertyFormReady(true);
    setSheet('property');
  }

  function openCreateTenant(): void {
    resetForm();
    setSheet('tenant');
  }

  function currentEditingProperty(): PropertySummary | undefined {
    return editingPropertyId ? properties.find((item) => item.id === editingPropertyId) : undefined;
  }

  function requestStatusChange(next: PropertyStatus): void {
    const hasTenant = Boolean(editingPropertyTenantId);
    if (next === 'rented' && !hasTenant) {
      setSheetError(tr.portfolio.rentedNeedsTenant);
      return;
    }
    if ((next === 'vacant' || next === 'renovation') && hasTenant && next !== status) {
      confirmAction(tr.portfolio.status, tr.portfolio.vacateTenantConfirm, () => {
        setSheetError(null);
        setStatus(next);
      });
      return;
    }
    setSheetError(null);
    setStatus(next);
  }

  async function saveProperty(): Promise<void> {
    setSheetError(null);
    if (!propertyFormReady || saving) return;
    if (!name.trim()) {
      setSheetError(tr.portfolio.nameRequired);
      return;
    }
    if (!city.trim() || !district.trim()) {
      setSheetError(tr.portfolio.cityDistrictRequired);
      return;
    }
    const rentMinor = parseRequiredRent(rent);
    if (rentMinor === null) {
      setSheetError(tr.portfolio.rentRequired);
      return;
    }
    const duesMinor = parseOptionalAmount(dues);
    const depositMinor = parseOptionalAmount(deposit);
    if (duesMinor === null || depositMinor === null) {
      setSheetError(tr.portfolio.invalidAmount);
      return;
    }
    const current = currentEditingProperty();
    if (status === 'rented' && !editingPropertyTenantId) {
      setSheetError(tr.portfolio.rentedNeedsTenant);
      return;
    }
    const day = Number.parseInt(paymentDay, 10);
    const payload = {
      name: name.trim(),
      addressLine: address,
      city: city.trim(),
      district: district.trim(),
      kind,
      status,
      monthlyRentMinor: rentMinor,
      duesMinor,
      depositMinor,
      paymentDay: Number.isFinite(day) ? day : 1,
      notes,
    };
    setSaving(true);
    try {
      if (editingPropertyId) {
        const version = current?.version ?? (await getProperty(editingPropertyId)).version;
        await updateProperty(editingPropertyId, payload, version);
        setEditingPropertyId(null);
      } else {
        await createProperty(payload);
      }
      closeSheet();
      await reload();
    } catch (err: unknown) {
      setSheetError(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    } finally {
      setSaving(false);
    }
  }

  async function persistTenant(): Promise<void> {
    if (!name.trim()) {
      setSheetError(tr.portfolio.tenantNameRequired);
      return;
    }
    const payload = {
      fullName: name.trim(),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(startDate.trim() ? { startDate: startDate.trim() } : {}),
      endDate: endDate.trim() || null,
      propertyId: linkedPropertyId,
    };
    setSaving(true);
    try {
      if (editingTenantId) {
        const current = tenants.find((item) => item.id === editingTenantId);
        if (!current) {
          setSheetError(tr.portfolio.loadError);
          return;
        }
        await updateTenant(
          editingTenantId,
          {
            fullName: name.trim(),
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
    } catch (err: unknown) {
      setSheetError(err instanceof ApiClientError ? err.message : tr.portfolio.loadError);
    } finally {
      setSaving(false);
    }
  }

  async function saveTenant(): Promise<void> {
    if (saving) return;
    setSheetError(null);
    await persistTenant();
  }

  function requestLinkProperty(property: PropertySummary): void {
    const current = editingTenantId
      ? tenants.find((item) => item.id === editingTenantId)
      : undefined;
    const occupied = Boolean(property.tenantId && property.tenantId !== editingTenantId);
    const moving = Boolean(current?.propertyId && current.propertyId !== property.id);
    if (occupied || moving) {
      const message =
        occupied && moving
          ? tr.portfolio.assignReplaceAndMoveConfirm
          : occupied
            ? tr.portfolio.assignOccupiedConfirm
            : tr.portfolio.assignMovingConfirm;
      confirmAction(tr.portfolio.linkedProperty, message, () => setLinkedPropertyId(property.id));
      return;
    }
    setLinkedPropertyId(property.id);
  }

  async function beginEditProperty(item: PropertySummary): Promise<void> {
    resetForm();
    setSheetError(null);
    setPropertyFormReady(false);
    try {
      const detail = await getProperty(item.id);
      setEditingPropertyId(item.id);
      setEditingPropertyTenantId(detail.tenantId);
      setName(detail.name);
      setAddress(detail.addressLine);
      setCity(detail.city);
      setDistrict(detail.district);
      setKind(detail.kind);
      setStatus(detail.status);
      setRent(String(detail.monthlyRentMinor / 100));
      setDues(String(detail.duesMinor / 100));
      setDeposit(String(detail.depositMinor / 100));
      setPaymentDay(String(detail.paymentDay));
      setNotes(detail.notes);
      setPropertyFormReady(true);
      setSheet('property');
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.addressLoadError);
      setPropertyFormReady(true);
    }
  }

  function beginEditTenant(item: TenantSummary): void {
    setDetailTenant(null);
    setSheetError(null);
    setEditingTenantId(item.id);
    setName(item.fullName);
    setPhone(item.phone ?? '');
    setEmail(item.email ?? '');
    setStartDate(item.startDate ?? '');
    setEndDate(item.endDate ?? '');
    setLinkedPropertyId(item.propertyId);
    setSheet('tenant');
  }

  function confirmRemoveTenantFromProperty(item: TenantSummary): void {
    if (!item.propertyId) return;
    confirmAction(
      tr.portfolio.removeFromProperty,
      tr.portfolio.removeFromPropertyConfirm,
      () => {
        void unassignTenantFromProperty(item.propertyId as string)
          .then(async () => {
            setDetailTenant(null);
            await reload();
          })
          .catch((err: unknown) =>
            setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
          );
      },
      tr.portfolio.removeFromProperty,
    );
  }

  function confirmArchiveProperty(item: PropertySummary): void {
    confirmAction(
      tr.portfolio.archive,
      tr.portfolio.archivePropertyConfirm,
      () => {
        void archiveProperty(item.id, item.version)
          .then(() => reload())
          .catch((err: unknown) =>
            setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.loadError),
          );
      },
      tr.portfolio.archive,
    );
  }

  async function openContractForProperty(propertyId: string): Promise<void> {
    const units = await listUnits(propertyId);
    const unit = units[0];
    if (!unit) {
      setErrorText(tr.portfolio.noContract);
      return;
    }
    const contracts = await listContractsForUnit(unit.id);
    const active = contracts.find((item) => item.lifecycleStatus === 'active') ?? contracts[0];
    if (!active || !props.onOpenContract) {
      setErrorText(tr.portfolio.noContract);
      return;
    }
    setDetailPropertyId(null);
    setDetailTenant(null);
    props.onOpenContract(active.id);
  }

  function confirmArchiveTenant(item: TenantSummary): void {
    confirmAction(
      tr.portfolio.archive,
      tr.portfolio.archiveTenantConfirm,
      () => {
        void archiveTenant(item.id, item.version)
          .then(() => {
            setDetailTenant(null);
            return reload();
          })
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
            {hasLoaded && properties.length === 0 ? (
              <EmptyState message={tr.portfolio.emptyProperties} />
            ) : null}
            {properties.map((item) => {
              const rented = item.status === 'rented';
              const renovation = item.status === 'renovation';
              const rentStatus = rented ? rentStatusById[item.id] : undefined;
              const rentKind = rentStatus
                ? rentBadgeKind(rentStatus, todayInTimeZone('Europe/Istanbul'))
                : 'none';
              const rentTone = rentKind !== 'none' ? rentBadgeTone(rentKind, colors) : null;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.card,
                    styles.cardChrome,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                  ]}
                >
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
                                : colors.statusVacantBg,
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
                                  : colors.statusVacantFg,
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
                    <View style={styles.cardMetaRow}>
                      <Text style={[typography.caption, styles.flex, { color: colors.textMuted }]}>
                        {formatMoneyTr(item.monthlyRentMinor, 'TRY')}
                        {item.tenantName ? ` · ${item.tenantName}` : ''}
                      </Text>
                      {rentTone ? (
                        <View
                          style={[styles.rentBadge, { backgroundColor: rentTone.backgroundColor }]}
                        >
                          <Text style={[typography.caption, { color: rentTone.color }]}>
                            {rentBadgeLabel(rentKind, true)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                  {rentStatus &&
                  (rentKind === 'pending' || rentKind === 'overdue' || rentKind === 'partial') ? (
                    <ReminderActions
                      phone={
                        tenants.find((tenant) => tenant.id === item.tenantId)?.phone ?? null
                      }
                      tenantName={item.tenantName ?? 'Kiracı'}
                      propertyName={item.name}
                      monthLabel={
                        rentStatus.dueDate
                          ? formatMonthYearTr(rentStatus.dueDate, tr.dashboard.monthNames)
                          : tr.dashboard.thisMonthRent
                      }
                      amountMinor={Math.max(
                        0,
                        rentStatus.amountMinor - (rentStatus.paidAmountMinor ?? 0),
                      )}
                      dueDate={rentStatus.dueDate ?? todayInTimeZone('Europe/Istanbul')}
                    />
                  ) : null}
                  {rentStatus?.periodId &&
                  (rentKind === 'paid' || rentKind === 'partial') ? (
                    <ReceiptButton onPress={() => setReceiptPeriodId(rentStatus.periodId)} />
                  ) : null}
                  <View style={[styles.actionRow, { borderTopColor: colors.borderDefault }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.local.edit}
                      onPress={(event) => {
                        stopPress(event);
                        void beginEditProperty(item);
                      }}
                      style={[styles.actionBtn, { backgroundColor: colors.accentSoft }]}
                    >
                      <Ionicons name="pencil-outline" size={16} color={colors.accentPrimary} />
                      <Text style={[typography.caption, { color: colors.accentPrimary }]}>
                        {tr.local.edit}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.portfolio.archive}
                      onPress={(event) => {
                        stopPress(event);
                        confirmArchiveProperty(item);
                      }}
                      style={[styles.actionBtn, { backgroundColor: colors.statusDangerBg }]}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.statusDangerFg} />
                      <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                        {tr.portfolio.archive}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </>
        ) : (
          <>
            {hasLoaded && tenants.length === 0 ? (
              <EmptyState message={tr.portfolio.emptyTenants} />
            ) : null}
            {tenants.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.card,
                  styles.cardChrome,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDetailTenant(item)}
                  style={styles.cardMain}
                >
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {item.fullName}
                  </Text>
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
                <View style={[styles.actionRow, { borderTopColor: colors.borderDefault }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.local.edit}
                    onPress={(event) => {
                      stopPress(event);
                      beginEditTenant(item);
                    }}
                    style={[styles.actionBtn, { backgroundColor: colors.accentSoft }]}
                  >
                    <Ionicons name="pencil-outline" size={16} color={colors.accentPrimary} />
                    <Text style={[typography.caption, { color: colors.accentPrimary }]}>
                      {tr.local.edit}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr.portfolio.archive}
                    onPress={(event) => {
                      stopPress(event);
                      confirmArchiveTenant(item);
                    }}
                    style={[styles.actionBtn, { backgroundColor: colors.statusDangerBg }]}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.statusDangerFg} />
                    <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                      {tr.portfolio.archive}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          tab === 'properties' ? tr.portfolio.addProperty : tr.portfolio.addTenant
        }
        onPress={() => (tab === 'properties' ? openCreateProperty() : openCreateTenant())}
        style={[styles.fab, shadow.card, { backgroundColor: colors.accentPrimary }]}
      >
        <Ionicons name="add" size={24} color={colors.accentOnPrimary} />
      </Pressable>

      <PropertyDetailSheet
        propertyId={detailPropertyId}
        refreshKey={props.refreshKey}
        onClose={() => {
          setDetailPropertyId(null);
          void reload();
        }}
        onOpenContract={(contractId) => {
          setDetailPropertyId(null);
          props.onOpenContract?.(contractId);
        }}
      />

      <FormSheet
        visible={sheet === 'property'}
        title={editingPropertyId ? tr.local.edit : tr.portfolio.addProperty}
        onClose={closeSheet}
      >
        {sheetError ? (
          <View style={[styles.errorBanner, { backgroundColor: colors.statusDangerBg }]}>
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>{sheetError}</Text>
          </View>
        ) : null}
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
          editable={propertyFormReady}
          placeholder={propertyFormReady ? tr.portfolio.address : tr.portfolio.loadingAddress}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <LocationSelectRow
          label={tr.portfolio.city}
          value={city}
          placeholder={tr.portfolio.selectCity}
          disabled={!propertyFormReady}
          onPress={() => {
            setSelectCityFirst(false);
            setLocationPicker('city');
          }}
        />
        <LocationSelectRow
          label={tr.portfolio.district}
          value={district}
          placeholder={tr.portfolio.selectDistrict}
          disabled={!propertyFormReady}
          onPress={() => {
            if (!city.trim()) {
              setSelectCityFirst(true);
              setLocationPicker('city');
              return;
            }
            setSelectCityFirst(false);
            setLocationPicker('district');
          }}
        />
        {selectCityFirst ? (
          <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
            {tr.portfolio.selectCityFirst}
          </Text>
        ) : null}
        <View style={styles.chips}>
          {(['rented', 'vacant', 'renovation'] as const).map((value) => {
            const active = status === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                onPress={() => requestStatusChange(value)}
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
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {tr.portfolio.paymentDayHint}
        </Text>
        {isPaymentDayOutOfRange(paymentDay) ? (
          <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
            {tr.portfolio.paymentDayOutOfRange}
          </Text>
        ) : null}
        <TextInput
          accessibilityLabel={tr.portfolio.notes}
          value={notes}
          onChangeText={setNotes}
          placeholder={tr.portfolio.notes}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, inputStyle]}
        />
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {tr.portfolio.notesHint}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.save}
          disabled={!propertyFormReady || saving}
          onPress={() => void saveProperty()}
          style={[
            styles.saveBtn,
            {
              backgroundColor: colors.accentPrimary,
              opacity: propertyFormReady && !saving ? 1 : 0.5,
            },
          ]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
            {saving ? tr.account.busy : tr.portfolio.save}
          </Text>
        </Pressable>
      </FormSheet>

      <LocationPickerModal
        visible={sheet === 'property' && locationPicker === 'city'}
        title={tr.portfolio.selectCity}
        items={listProvinces()}
        selected={city}
        onSelect={(value) => {
          if (value !== city) setDistrict('');
          setCity(value);
          setSelectCityFirst(false);
          setLocationPicker(null);
        }}
        onClose={() => setLocationPicker(null)}
      />
      <LocationPickerModal
        visible={sheet === 'property' && locationPicker === 'district'}
        title={tr.portfolio.selectDistrict}
        items={listDistricts(city)}
        selected={district}
        onSelect={(value) => {
          setDistrict(value);
          setLocationPicker(null);
        }}
        onClose={() => setLocationPicker(null)}
      />

      <FormSheet
        visible={sheet === 'tenant'}
        title={editingTenantId ? tr.local.edit : tr.portfolio.addTenant}
        onClose={closeSheet}
      >
        {sheetError ? (
          <View style={[styles.errorBanner, { backgroundColor: colors.statusDangerBg }]}>
            <Text style={[typography.label, { color: colors.statusDangerFg }]}>{sheetError}</Text>
          </View>
        ) : null}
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
              onPress={() => requestLinkProperty(property)}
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
                {property.tenantId
                  ? `${property.name} (${tr.portfolio.occupiedTag})`
                  : property.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.save}
          disabled={saving}
          onPress={() => void saveTenant()}
          style={[
            styles.saveBtn,
            { backgroundColor: colors.accentPrimary, opacity: saving ? 0.7 : 1 },
          ]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
            {saving ? tr.account.busy : tr.portfolio.save}
          </Text>
        </Pressable>
      </FormSheet>

      <FormSheet
        visible={Boolean(detailTenant)}
        title={tr.portfolio.tenantDetail}
        onClose={() => setDetailTenant(null)}
      >
        {detailTenant ? (
          <>
            <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
              {detailTenant.fullName}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.phone}: {detailTenant.phone ?? '—'}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.email}: {detailTenant.email ?? '—'}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.linkedProperty}: {detailTenant.propertyName ?? tr.portfolio.unassigned}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.monthlyRent}:{' '}
              {detailTenant.monthlyRentMinor
                ? formatMoneyTr(detailTenant.monthlyRentMinor, 'TRY')
                : '—'}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.startDate}: {formatDateTr(detailTenant.startDate)}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {tr.portfolio.endDate}: {formatDateTr(detailTenant.endDate)}
            </Text>
            <ReminderActions
              phone={detailTenant.phone}
              tenantName={detailTenant.fullName}
              propertyName={detailTenant.propertyName ?? 'Mülk'}
              monthLabel={
                tenantRentStatus?.dueDate
                  ? formatMonthYearTr(tenantRentStatus.dueDate, tr.dashboard.monthNames)
                  : formatMonthYearTr(todayInTimeZone('Europe/Istanbul'), tr.dashboard.monthNames)
              }
              amountMinor={
                tenantRentStatus
                  ? Math.max(
                      0,
                      tenantRentStatus.amountMinor - (tenantRentStatus.paidAmountMinor ?? 0),
                    ) || tenantRentStatus.amountMinor
                  : (detailTenant.monthlyRentMinor ?? 0)
              }
              dueDate={
                tenantRentStatus?.dueDate ?? todayInTimeZone('Europe/Istanbul')
              }
            />
            {tenantRentStatus?.periodId &&
            (tenantRentStatus.paymentStatus === 'paid' ||
              tenantRentStatus.paymentStatus === 'partial') ? (
              <ReceiptButton onPress={() => setReceiptPeriodId(tenantRentStatus.periodId)} />
            ) : null}
            {detailTenant.propertyId && props.onOpenContract ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.portfolio.contractHistory}
                onPress={() => {
                  void openContractForProperty(detailTenant.propertyId as string).catch(
                    (err: unknown) =>
                      setErrorText(
                        err instanceof ApiClientError ? err.message : tr.portfolio.loadError,
                      ),
                  );
                }}
                style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
              >
                <Text style={[typography.label, { color: colors.accentPrimary }]}>
                  {tr.portfolio.contractHistory}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.local.edit}
              onPress={() => beginEditTenant(detailTenant)}
              style={[styles.saveBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.local.edit}
              </Text>
            </Pressable>
            {detailTenant.propertyId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.portfolio.removeFromProperty}
                onPress={() => confirmRemoveTenantFromProperty(detailTenant)}
                style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
              >
                <Text style={[typography.label, { color: colors.statusDangerFg }]}>
                  {tr.portfolio.removeFromProperty}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.archive}
              onPress={() => confirmArchiveTenant(detailTenant)}
              style={[styles.ghostBtn, { borderColor: colors.borderDefault }]}
            >
              <Text style={[typography.label, { color: colors.statusDangerFg }]}>
                {tr.portfolio.archive}
              </Text>
            </Pressable>
          </>
        ) : null}
      </FormSheet>
      <PaymentReceiptModal periodId={receiptPeriodId} onClose={() => setReceiptPeriodId(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: layout.scrollBottomPad + layout.fabSize,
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
    padding: space[4],
    gap: space[3],
  },
  cardChrome: {
    borderWidth: 1,
    ...shadow.card,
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
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  rentBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: space[2],
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderTopWidth: 1,
    paddingTop: space[3],
  },
  actionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[1],
  },
  fab: {
    position: 'absolute',
    right: space[4],
    bottom: space[5],
    width: layout.fabSize,
    height: layout.fabSize,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
  errorBanner: {
    borderRadius: radius.sm,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  ghostBtn: {
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
});
