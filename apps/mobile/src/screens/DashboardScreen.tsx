import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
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
import type { CurrencyCode } from '@kiracim/shared';
import { ActivityTimeline } from '../components/ActivityTimeline';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { EmptyState } from '../components/EmptyState';
import { FormSheet } from '../components/FormSheet';
import { PaymentReceiptModal } from '../components/PaymentReceiptModal';
import { ReceiptButton } from '../components/ReceiptButton';
import { ReminderActions } from '../components/ReminderActions';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  fetchActivityFeed,
  fetchLocalDataHealth,
  fetchPanelSummary,
  getPropertyRentStatus,
  listContractsForUnit,
  listLifecycleAlerts,
  listProperties,
  listRentPeriods,
  listTenants,
  listUnits,
  loadSampleAppData,
  markRentPeriodPaid,
  revertRentPeriodPayment,
  type ActivityEvent,
  type LifecycleAlert,
  type LocalDataHealth,
  type PanelSummary,
  type PropertyRentStatus,
  type PropertySummary,
  type RentPeriodSummary,
} from '../services/api-client';
import { getActiveCloudUser, isRemoteAuthEnabled } from '../services/cloud-session';
import {
  getLocalCacheGeneration,
  isCloudDataActive,
  isLocalMemoryReady,
  subscribeLocalData,
} from '../services/local-data-store';
import { formatHealthLine } from '../utils/health-copy';
import { useColors } from '../theme/useColors';
import { layout, radius, shadow, space, touchTarget, typography } from '../theme/tokens';
import { confirmAction } from '../utils/confirm-action';
import { formatDateTr, formatMonthYearTr } from '../utils/format-date';
import {
  hasOpenMaintenance,
  rentBadgeKind,
  rentBadgeLabel,
  type RentBadgeKind,
} from '../utils/rent-status';

interface OverdueItem {
  period: RentPeriodSummary;
  tenantName: string;
  tenantPhone: string | null;
  propertyId: string;
  propertyName: string;
  unitLabel: string;
}

interface MonthRentRow {
  property: PropertySummary;
  status: PropertyRentStatus;
  badge: RentBadgeKind;
  tenantPhone: string | null;
}

function formatMoneyList(rows: { currency: string; amountMinor: number }[]): string {
  if (rows.length === 0) return '₺0';
  return rows
    .map((row) => formatMoneyTr(row.amountMinor, row.currency as CurrencyCode))
    .join(' · ');
}

function moneyMinor(rows: { amountMinor: number }[]): number {
  return rows.reduce((sum, row) => sum + row.amountMinor, 0);
}

function remainingMinor(period: RentPeriodSummary): number {
  return Math.max(0, period.amountMinor - (period.paidAmountMinor ?? 0));
}

function remainingStatusMinor(status: PropertyRentStatus): number {
  return Math.max(0, status.amountMinor - (status.paidAmountMinor ?? 0));
}

function propertyHeading(propertyName: string, unitLabel: string): string {
  const property = propertyName.trim();
  const unit = unitLabel.trim();
  if (!property) return unit;
  if (!unit) return property;
  const propertyFold = property.toLocaleLowerCase('tr-TR');
  const unitFold = unit.toLocaleLowerCase('tr-TR');
  if (propertyFold === unitFold) return property;
  if (propertyFold.includes(unitFold) || unitFold.includes(propertyFold)) {
    return property.length >= unit.length ? property : unit;
  }
  return `${property} · ${unit}`;
}

function stopPress(event?: GestureResponderEvent): void {
  event?.stopPropagation?.();
}

function paymentStatusOf(
  status: PropertyRentStatus['paymentStatus'],
): RentPeriodSummary['paymentStatus'] {
  if (status === 'paid' || status === 'partial') return status;
  return 'pending';
}

function majorFromMinor(value: number): string {
  return String(value / 100);
}

function badgeColors(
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

async function loadCollectableItems(): Promise<OverdueItem[]> {
  const [properties, tenants] = await Promise.all([listProperties(''), listTenants('')]);
  const items: OverdueItem[] = [];
  for (const property of properties) {
    const units = await listUnits(property.id);
    for (const unit of units) {
      const contracts = await listContractsForUnit(unit.id);
      for (const contract of contracts) {
        if (contract.lifecycleStatus !== 'active') continue;
        const tenant = tenants.find((row) => row.id === contract.tenancyId);
        const periods = await listRentPeriods(contract.id);
        for (const period of periods) {
          const currentMonth = todayInTimeZone('Europe/Istanbul').slice(0, 7);
          const unpaid =
            period.paymentStatus === 'pending' || period.paymentStatus === 'partial';
          const paidThisMonth =
            period.paymentStatus === 'paid' && period.dueDate.startsWith(currentMonth);
          if (!unpaid && !paidThisMonth) continue;
          items.push({
            period,
            tenantName: tenant?.fullName ?? 'Kiracı',
            tenantPhone: tenant?.phone ?? null,
            propertyId: property.id,
            propertyName: property.name,
            unitLabel: unit.unitNumber,
          });
        }
      }
    }
  }
  return items.sort((a, b) => a.period.dueDate.localeCompare(b.period.dueDate));
}

async function loadMonthRentRows(properties: PropertySummary[]): Promise<MonthRentRow[]> {
  const today = todayInTimeZone('Europe/Istanbul');
  const tenants = await listTenants('');
  const rented = properties.filter((property) => property.status === 'rented');
  const rows = await Promise.all(
    rented.map(async (property) => {
      const status = await getPropertyRentStatus(property.id);
      const tenant = property.tenantId
        ? tenants.find((row) => row.id === property.tenantId)
        : undefined;
      return {
        property,
        status,
        badge: rentBadgeKind(status, today),
        tenantPhone: tenant?.phone ?? null,
      };
    }),
  );
  return rows.filter((row) => row.badge !== 'none');
}

function reminderMonthLabel(dueDate: string | null): string {
  if (!dueDate) return tr.dashboard.thisMonthRent;
  return formatMonthYearTr(dueDate, tr.dashboard.monthNames);
}

interface DashboardViewSnapshot {
  generation: number;
  panel: PanelSummary | null;
  overdue: OverdueItem[];
  collectable: OverdueItem[];
  monthRows: MonthRentRow[];
  maintenanceAlerts: PropertySummary[];
  lifecycleAlerts: LifecycleAlert[];
  activity: ActivityEvent[];
  health: LocalDataHealth | null;
}

let dashboardViewSnapshot: DashboardViewSnapshot | null = null;

function readDashboardViewSnapshot(): DashboardViewSnapshot | null {
  if (!dashboardViewSnapshot) return null;
  if (dashboardViewSnapshot.generation !== getLocalCacheGeneration()) return null;
  return dashboardViewSnapshot;
}

export function DashboardScreen(props: {
  onAddProperty: () => void;
  onOpenProperty?: (propertyId: string) => void;
  onOpenReports?: () => void;
  onOpenAccount?: () => void;
  refreshKey?: number;
}): React.JSX.Element {
  const colors = useColors();
  const cachedView = readDashboardViewSnapshot();
  const [panel, setPanel] = useState<PanelSummary | null>(cachedView?.panel ?? null);
  const [overdue, setOverdue] = useState<OverdueItem[]>(cachedView?.overdue ?? []);
  const [collectable, setCollectable] = useState<OverdueItem[]>(cachedView?.collectable ?? []);
  const [monthRows, setMonthRows] = useState<MonthRentRow[]>(cachedView?.monthRows ?? []);
  const [maintenanceAlerts, setMaintenanceAlerts] = useState<PropertySummary[]>(
    cachedView?.maintenanceAlerts ?? [],
  );
  const [lifecycleAlerts, setLifecycleAlerts] = useState<LifecycleAlert[]>(
    cachedView?.lifecycleAlerts ?? [],
  );
  const [activity, setActivity] = useState<ActivityEvent[]>(cachedView?.activity ?? []);
  const [health, setHealth] = useState<LocalDataHealth | null>(cachedView?.health ?? null);
  const [collectOpen, setCollectOpen] = useState(false);
  const [singleCollect, setSingleCollect] = useState<OverdueItem | null>(null);
  const [singleAmount, setSingleAmount] = useState('');
  const [amountByPeriod, setAmountByPeriod] = useState<Record<string, string>>({});
  const [errorText, setErrorText] = useState<string | null>(null);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [payingPeriodId, setPayingPeriodId] = useState<string | null>(null);
  const payingPeriodIdRef = useRef<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [pendingListCollect, setPendingListCollect] = useState<OverdueItem | null>(null);
  const [pendingRevert, setPendingRevert] = useState<OverdueItem | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);
  const [bannerTone, setBannerTone] = useState<'success' | 'error' | 'info'>('info');
  const [receiptPeriodId, setReceiptPeriodId] = useState<string | null>(null);

  function setPayingLock(periodId: string | null): void {
    payingPeriodIdRef.current = periodId;
    setPayingPeriodId(periodId);
  }

  function showBanner(text: string, tone: 'success' | 'error' | 'info' = 'info'): void {
    setBannerTone(tone);
    setInfoText(text);
  }

  function defaultAmounts(items: OverdueItem[]): Record<string, string> {
    const next: Record<string, string> = {};
    for (const item of items) {
      next[item.period.id] = majorFromMinor(remainingMinor(item.period));
    }
    return next;
  }

  async function reload(): Promise<OverdueItem[]> {
    setErrorText(null);
    try {
      const [fresh, collectableRows, properties, lifecycle, activityRows, healthRow] = await Promise.all([
        fetchPanelSummary(),
        loadCollectableItems(),
        listProperties(''),
        listLifecycleAlerts(),
        fetchActivityFeed(8),
        fetchLocalDataHealth(),
      ]);
      const today = todayInTimeZone('Europe/Istanbul');
      const nextOverdue = collectableRows.filter(
        (item) =>
          item.period.dueDate < today &&
          (item.period.paymentStatus === 'pending' || item.period.paymentStatus === 'partial'),
      );
      const nextMonthRows = await loadMonthRentRows(properties);
      const nextMaintenance = properties.filter(
        (property) =>
          property.status === 'renovation' || hasOpenMaintenance(property.maintenanceNotes),
      );
      setPanel(fresh);
      setCollectable(collectableRows);
      setOverdue(nextOverdue);
      setAmountByPeriod(defaultAmounts(collectableRows));
      setMonthRows(nextMonthRows);
      setMaintenanceAlerts(nextMaintenance);
      setLifecycleAlerts(lifecycle);
      setActivity(activityRows);
      setHealth(healthRow);
      dashboardViewSnapshot = {
        generation: getLocalCacheGeneration(),
        panel: fresh,
        overdue: nextOverdue,
        collectable: collectableRows,
        monthRows: nextMonthRows,
        maintenanceAlerts: nextMaintenance,
        lifecycleAlerts: lifecycle,
        activity: activityRows,
        health: healthRow,
      };
      return collectableRows;
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.dashboard.loadError);
      return [];
    }
  }

  useEffect(() => {
    void reload();
  }, [props.refreshKey]);

  useEffect(() => {
    return subscribeLocalData(() => {
      void reload();
    });
  }, []);

  useEffect(() => {
    if (!infoText) return undefined;
    const timer = setTimeout(() => setInfoText(null), 3500);
    return () => clearTimeout(timer);
  }, [infoText]);

  function latestCollectItem(item: OverdueItem): OverdueItem {
    return (
      collectable.find((row) => row.period.id === item.period.id) ??
      overdue.find((row) => row.period.id === item.period.id) ??
      item
    );
  }

  function openSingleCollect(item: OverdueItem): void {
    const latest = latestCollectItem(item);
    setCollectError(null);
    setCollectOpen(false);
    setSingleAmount(majorFromMinor(remainingMinor(latest.period)));
    setSingleCollect(latest);
  }

  function collectItemFromMonthRow(row: MonthRentRow): OverdueItem | null {
    const periodId = row.status.periodId;
    if (!periodId || !row.status.dueDate) return null;
    const existing =
      collectable.find((item) => item.period.id === periodId) ??
      overdue.find((item) => item.period.id === periodId);
    if (existing) return existing;
    return {
      period: {
        id: periodId,
        contractId: '',
        dueDate: row.status.dueDate,
        amountMinor: row.status.amountMinor,
        currency: 'TRY',
        paymentStatus: paymentStatusOf(row.status.paymentStatus),
        paidAmountMinor: row.status.paidAmountMinor,
        version: row.status.version,
      },
      tenantName: row.property.tenantName ?? 'Kiracı',
      tenantPhone: row.tenantPhone,
      propertyId: row.property.id,
      propertyName: row.property.name,
      unitLabel: '',
    };
  }

  async function saveCollection(item: OverdueItem, amountText: string): Promise<boolean> {
    const parsed = parseMajorAmountToMinor(amountText);
    if (parsed === null || parsed <= 0) {
      setCollectError(tr.dashboard.collectInvalidAmount);
      showBanner(tr.dashboard.collectInvalidAmount, 'error');
      return false;
    }
    if (payingPeriodIdRef.current) return false;
    const latest = latestCollectItem(item);
    const remaining = remainingMinor(latest.period);
    if (parsed > remaining) {
      setCollectError(tr.dashboard.collectInvalidAmount);
      showBanner(tr.dashboard.collectInvalidAmount, 'error');
      return false;
    }
    let saved = false;
    setPayingLock(latest.period.id);
    setCollectError(null);
    try {
      await markRentPeriodPaid(latest.period.id, latest.period.version, parsed);
      saved = true;
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : tr.dashboard.loadError;
      setCollectError(message);
      showBanner(message, 'error');
      const rows = await reload();
      const fresh = rows.find((row) => row.period.id === item.period.id);
      if (fresh) {
        setSingleCollect((current) => (current?.period.id === fresh.period.id ? fresh : current));
        setSingleAmount(majorFromMinor(remainingMinor(fresh.period)));
      }
    } finally {
      setPayingLock(null);
    }
    if (saved) {
      await reload();
      showBanner(tr.dashboard.collectSaved, 'success');
      return true;
    }
    return false;
  }

  function requestCollect(item: OverdueItem, event?: GestureResponderEvent): void {
    stopPress(event);
    if (payingPeriodIdRef.current) return;
    setPendingListCollect(item);
  }

  function confirmSingleCollect(event?: GestureResponderEvent): void {
    stopPress(event);
    if (!singleCollect || payingPeriodIdRef.current) return;
    void saveCollection(singleCollect, singleAmount)
      .then((saved) => {
        if (saved) setSingleCollect(null);
      })
      .finally(() => {
        setPayingLock(null);
      });
  }

  function requestRevert(item: OverdueItem): void {
    if (payingPeriodIdRef.current || busyAction) return;
    setPendingRevert(item);
  }

  function confirmPendingRevert(): void {
    const item = pendingRevert;
    if (!item || payingPeriodIdRef.current || busyAction) return;
    setPendingRevert(null);
    setPayingLock(item.period.id);
    setBusyAction(true);
    void revertRentPeriodPayment(item.period.id, item.period.version)
      .then(async () => {
        await reload();
        showBanner(tr.dashboard.revertSaved, 'success');
      })
      .catch((err: unknown) => {
        const message = err instanceof ApiClientError ? err.message : tr.dashboard.loadError;
        setErrorText(message);
        showBanner(message, 'error');
      })
      .finally(() => {
        setPayingLock(null);
        setBusyAction(false);
      });
  }

  function collectPayment(): void {
    setInfoText(null);
    setCollectError(null);
    if (
      collectable.every(
        (item) => item.period.paymentStatus !== 'pending' && item.period.paymentStatus !== 'partial',
      )
    ) {
      showBanner(tr.dashboard.collectEmpty, 'info');
      return;
    }
    setCollectOpen(true);
  }

  function confirmLoadSample(): void {
    if (busyAction || payingPeriodId !== null) return;
    confirmAction(tr.dashboard.loadSample, tr.dashboard.loadSampleConfirm, () => {
      setBusyAction(true);
      void loadSampleAppData()
        .then(() => reload())
        .catch((err: unknown) => {
          setErrorText(err instanceof ApiClientError ? err.message : tr.dashboard.loadError);
        })
        .finally(() => setBusyAction(false));
    });
  }

  function openProperty(propertyId: string): void {
    props.onOpenProperty?.(propertyId);
  }

  const expected = panel ? moneyMinor(panel.monthlyExpectedRent) : 0;
  const recorded = panel ? moneyMinor(panel.monthlyRecordedRent) : 0;
  const progress = expected > 0 ? Math.min(100, Math.round((recorded / expected) * 100)) : 0;
  const isEmptyPortfolio = Boolean(panel && panel.totalProperties === 0);
  const today = todayInTimeZone('Europe/Istanbul');
  const monthName = formatMonthYearTr(today, tr.dashboard.monthNames);
  const supabaseReady = isRemoteAuthEnabled();
  const cloudSignedIn = supabaseReady && (isCloudDataActive() || getActiveCloudUser() !== null);
  const healthMode = !supabaseReady ? 'offline' : cloudSignedIn ? 'cloud' : 'guest';
  const healthTitle =
    healthMode === 'cloud'
      ? tr.dashboard.healthTitleCloud
      : healthMode === 'guest'
        ? tr.dashboard.healthTitleGuest
        : tr.dashboard.healthTitleOffline;
  const healthHint =
    healthMode === 'cloud'
      ? tr.dashboard.healthHintCloud
      : healthMode === 'guest'
        ? tr.dashboard.healthHintGuest
        : tr.dashboard.healthHintOffline;
  const healthDotColor =
    healthMode === 'cloud'
      ? colors.statusSuccessFg
      : healthMode === 'guest'
        ? colors.statusWarningFg
        : colors.textMuted;

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {infoText ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                bannerTone === 'success'
                  ? colors.statusSuccessBg
                  : bannerTone === 'error'
                    ? colors.statusDangerBg
                    : colors.accentSoft,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              {
                color:
                  bannerTone === 'success'
                    ? colors.statusSuccessFg
                    : bannerTone === 'error'
                      ? colors.statusDangerFg
                      : colors.accentOnSoft,
              },
            ]}
          >
            {infoText}
          </Text>
        </View>
      ) : null}

      {panel && isEmptyPortfolio ? (
        <View
          style={[
            styles.welcomeCard,
            styles.cardChrome,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
            {tr.dashboard.welcomeTitle}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {tr.dashboard.welcomeBody}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.dashboard.addProperty}
            onPress={props.onAddProperty}
            style={[styles.welcomePrimary, { backgroundColor: colors.accentPrimary }]}
          >
            <Ionicons name="add" size={18} color={colors.accentOnPrimary} />
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {tr.dashboard.addProperty}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.dashboard.loadSample}
            disabled={busyAction}
            onPress={confirmLoadSample}
            style={[
              styles.welcomeSecondary,
              {
                borderColor: colors.borderDefault,
                backgroundColor: colors.bgSubtle,
                opacity: busyAction ? 0.7 : 1,
              },
            ]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {busyAction ? tr.account.busy : tr.dashboard.loadSample}
            </Text>
          </Pressable>
        </View>
      ) : panel ? (
        <>
          <View style={[styles.heroCard, { backgroundColor: colors.accentPrimary }]}>
            <Text style={[typography.caption, { color: 'rgba(255,255,255,0.82)' }]}>{monthName}</Text>
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {tr.dashboard.collection}
            </Text>
            <Text style={[styles.heroAmount, { color: colors.accentOnPrimary }]}>
              {formatMoneyList(panel.monthlyRecordedRent)}
            </Text>
            <View style={styles.progressHead}>
              <Text style={[typography.caption, { color: 'rgba(255,255,255,0.82)' }]}>
                {formatMoneyList(panel.monthlyRecordedRent)} / {formatMoneyList(panel.monthlyExpectedRent)}
              </Text>
              <Text style={[typography.caption, { color: colors.accentOnPrimary }]}>%{progress}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: 'rgba(255,255,255,0.28)' }]}>
              <View
                style={[
                  styles.fill,
                  { width: `${progress}%`, backgroundColor: colors.accentOnPrimary },
                ]}
              />
            </View>
          </View>

          {health ? (
            <Pressable
              accessibilityRole={healthMode === 'guest' ? 'button' : 'text'}
              accessibilityLabel={healthTitle}
              disabled={healthMode !== 'guest'}
              onPress={() => {
                if (healthMode === 'guest') props.onOpenAccount?.();
              }}
              style={[
                styles.healthCard,
                styles.cardChrome,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <View style={styles.healthTitleRow}>
                <View style={[styles.healthDot, { backgroundColor: healthDotColor }]} />
                <Text style={[typography.label, { color: colors.textPrimary }]}>{healthTitle}</Text>
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {formatHealthLine(tr.dashboard.healthLine, health)}
              </Text>
              <Text style={[typography.caption, { color: colors.textMuted }]}>{healthHint}</Text>
            </Pressable>
          ) : null}

          <View style={styles.grid}>
            <KpiCard
              icon="business-outline"
              label={tr.dashboard.totalProperties}
              value={String(panel.totalProperties)}
            />
            <KpiCard
              icon="people-outline"
              label={tr.dashboard.activeTenants}
              value={String(panel.activeTenants)}
            />
            <KpiCard
              icon="pie-chart-outline"
              label={tr.dashboard.occupancy}
              value={`%${panel.occupancyRatePercent}`}
            />
            <KpiCard
              icon="wallet-outline"
              label={tr.dashboard.collection}
              value={formatMoneyList(panel.monthlyRecordedRent)}
            />
          </View>

          {overdue.map((item) => {
            const remaining = remainingMinor(item.period);
            const heading = propertyHeading(item.propertyName, item.unitLabel);
            return (
              <View
                key={item.period.id}
                style={[
                  styles.alert,
                  { backgroundColor: colors.statusDangerBg, borderColor: colors.statusDangerFg },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${tr.dashboard.overdueTitle}: ${heading}`}
                  onPress={() => openProperty(item.propertyId)}
                >
                  <View style={styles.alertTop}>
                    <View style={[styles.badge, { backgroundColor: colors.statusDangerBg }]}>
                      <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                        {tr.dashboard.overdueTitle}
                      </Text>
                    </View>
                    <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                      {formatDateTr(item.period.dueDate)}
                    </Text>
                  </View>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{item.tenantName}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {heading}
                  </Text>
                  <Text style={[typography.label, { color: colors.statusDangerFg }]}>
                    {formatMoneyTr(remaining, item.period.currency as CurrencyCode)}
                    {item.period.paymentStatus === 'partial'
                      ? ` · ${tr.dashboard.remaining}`
                      : ''}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr.dashboard.collectPayment}
                  disabled={payingPeriodId === item.period.id}
                  onPress={(event) => {
                    stopPress(event);
                    openSingleCollect(item);
                  }}
                  style={[
                    styles.alertBtn,
                    {
                      backgroundColor: colors.accentPrimary,
                      opacity: payingPeriodId === item.period.id ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                    {tr.dashboard.collectPayment}
                  </Text>
                </Pressable>
                <View style={styles.reminderGap}>
                  <ReminderActions
                    phone={item.tenantPhone}
                    tenantName={item.tenantName}
                    propertyName={heading}
                    monthLabel={reminderMonthLabel(item.period.dueDate)}
                    amountMinor={remaining}
                    dueDate={item.period.dueDate}
                  />
                </View>
                {item.period.paymentStatus === 'partial' ? (
                  <View style={styles.receiptGap}>
                    <ReceiptButton
                      onPress={() => {
                        setReceiptPeriodId(item.period.id);
                      }}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}

          {maintenanceAlerts.map((property) => {
            const openNote = property.maintenanceNotes.find((note) => !note.done);
            return (
              <Pressable
                key={property.id}
                accessibilityRole="button"
                accessibilityLabel={`${tr.dashboard.renovationTitle}: ${property.name}`}
                onPress={() => openProperty(property.id)}
                style={[
                  styles.alert,
                  styles.cardChrome,
                  styles.renovationCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    borderLeftWidth: 4,
                    borderLeftColor: colors.accentPrimary,
                  },
                ]}
              >
                <View style={[styles.badge, { backgroundColor: colors.statusInfoBg }]}>
                  <Text style={[typography.caption, { color: colors.statusInfoFg }]}>
                    {tr.dashboard.renovationTitle}
                  </Text>
                </View>
                <Text style={[typography.label, { color: colors.textPrimary }]}>{property.name}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {openNote
                    ? openNote.text
                    : `${property.district} / ${property.city}`}
                </Text>
              </Pressable>
            );
          })}

          {lifecycleAlerts.map((alert) => {
            const ending = alert.kind === 'contract_ending';
            const due = alert.dueOrEventDate;
            const arrived = Boolean(due && due.slice(0, 7) <= today.slice(0, 7));
            return (
              <Pressable
                key={`${alert.kind}-${alert.propertyId}-${alert.dueOrEventDate ?? ''}`}
                accessibilityRole="button"
                accessibilityLabel={`${alert.title}: ${alert.subtitle}`}
                onPress={() => openProperty(alert.propertyId)}
                style={[
                  styles.alert,
                  styles.cardChrome,
                  styles.renovationCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    borderLeftWidth: 4,
                    borderLeftColor: ending ? colors.statusWarningFg : colors.accentPrimary,
                  },
                ]}
              >
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: ending ? colors.statusWarningBg : colors.statusInfoBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: ending ? colors.statusWarningFg : colors.statusInfoFg },
                    ]}
                  >
                    {ending ? tr.dashboard.contractEndingTitle : tr.dashboard.rentIncreaseTitle}
                  </Text>
                </View>
                <Text style={[typography.label, { color: colors.textPrimary }]}>{alert.subtitle}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {ending
                    ? tr.dashboard.contractEndingSubtitle
                    : arrived
                      ? tr.dashboard.rentIncreaseDue
                      : tr.dashboard.rentIncreaseApproaching}
                  {due ? ` · ${formatDateTr(due)}` : ''}
                </Text>
              </Pressable>
            );
          })}

          {overdue.length === 0 && maintenanceAlerts.length === 0 && lifecycleAlerts.length === 0 ? (
            <EmptyState message={tr.dashboard.emptyCards} />
          ) : null}

          <View
            style={[
              styles.monthCard,
              styles.cardChrome,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {tr.dashboard.thisMonthRent}
            </Text>
            {monthRows.length === 0 ? (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {tr.dashboard.thisMonthRentEmpty}
              </Text>
            ) : (
              monthRows.map((row) => {
                const tone = badgeColors(row.badge, colors);
                const unpaid = row.badge === 'pending' || row.badge === 'overdue' || row.badge === 'partial';
                const paidLike = row.badge === 'paid' || row.badge === 'partial';
                return (
                  <View
                    key={row.property.id}
                    style={[styles.monthRow, { borderColor: colors.borderDefault }]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${row.property.name} ${rentBadgeLabel(row.badge)}`}
                      onPress={() => openProperty(row.property.id)}
                      style={styles.monthMain}
                    >
                      <View style={styles.flex}>
                        <Text style={[typography.label, { color: colors.textPrimary }]}>
                          {row.property.name}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                          {row.property.tenantName ?? tr.reports.noTenant}
                          {' · '}
                          {formatMoneyTr(row.status.amountMinor, 'TRY')}
                          {row.badge === 'partial'
                            ? ` · ${tr.dashboard.remaining} ${formatMoneyTr(remainingStatusMinor(row.status), 'TRY')}`
                            : ''}
                        </Text>
                      </View>
                      <View style={[styles.rentBadge, { backgroundColor: tone.backgroundColor }]}>
                        <Text style={[typography.caption, { color: tone.color }]}>
                          {rentBadgeLabel(row.badge)}
                        </Text>
                      </View>
                    </Pressable>
                    {unpaid ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr.dashboard.collectPayment}
                        disabled={payingPeriodId === row.status.periodId}
                        onPress={(event) => {
                          stopPress(event);
                          const item = collectItemFromMonthRow(row);
                          if (item) openSingleCollect(item);
                        }}
                        style={[
                          styles.alertBtn,
                          {
                            backgroundColor: colors.accentPrimary,
                            opacity: payingPeriodId === row.status.periodId ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                          {tr.dashboard.collectPayment}
                        </Text>
                      </Pressable>
                    ) : null}
                    {unpaid ? (
                      <View style={styles.reminderGap}>
                        <ReminderActions
                          phone={row.tenantPhone}
                          tenantName={row.property.tenantName ?? 'Kiracı'}
                          propertyName={row.property.name}
                          monthLabel={reminderMonthLabel(row.status.dueDate)}
                          amountMinor={remainingStatusMinor(row.status) || row.status.amountMinor}
                          dueDate={row.status.dueDate ?? today}
                        />
                      </View>
                    ) : null}
                    {paidLike && row.status.periodId ? (
                      <View style={styles.receiptGap}>
                        <ReceiptButton onPress={() => setReceiptPeriodId(row.status.periodId)} />
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          <View
            style={[
              styles.monthCard,
              styles.cardChrome,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {tr.dashboard.activityTitle}
            </Text>
            <ActivityTimeline events={activity} onOpenProperty={openProperty} />
          </View>

          <Text style={[typography.label, { color: colors.textSecondary }]}>
            {tr.dashboard.quickActions}
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.dashboard.addProperty}
              onPress={props.onAddProperty}
              style={[styles.actionBtn, { backgroundColor: colors.accentPrimary }]}
            >
              <Ionicons name="add" size={18} color={colors.accentOnPrimary} />
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.dashboard.addProperty}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.dashboard.collectPayment}
              onPress={() => collectPayment()}
              style={[
                styles.actionBtn,
                styles.actionGhost,
                { borderColor: colors.borderDefault, backgroundColor: colors.bgSurface },
              ]}
            >
              <Ionicons name="cash-outline" size={18} color={colors.accentPrimary} />
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {tr.dashboard.collectPayment}
              </Text>
            </Pressable>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.dashboard.loadSample}
              disabled={busyAction}
              onPress={confirmLoadSample}
              style={[
                styles.actionBtn,
                styles.actionGhost,
                {
                  borderColor: colors.borderDefault,
                  backgroundColor: colors.bgSurface,
                  opacity: busyAction ? 0.7 : 1,
                },
              ]}
            >
              <Ionicons name="albums-outline" size={18} color={colors.accentPrimary} />
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {tr.dashboard.loadSample}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.dashboard.openReports}
              onPress={() => props.onOpenReports?.()}
              style={[
                styles.actionBtn,
                styles.actionGhost,
                { borderColor: colors.borderDefault, backgroundColor: colors.bgSurface },
              ]}
            >
              <Ionicons name="stats-chart-outline" size={18} color={colors.accentPrimary} />
              <Text style={[typography.label, { color: colors.accentPrimary }]}>
                {tr.dashboard.openReports}
              </Text>
            </Pressable>
          </View>
        </>
      ) : !errorText && !isLocalMemoryReady() ? (
        <EmptyState message={tr.local.loadingData} />
      ) : null}

      {panel?.disclaimer ? (
        <Text style={[typography.caption, styles.disclaimer, { color: colors.textMuted }]}>
          {panel.disclaimer}
        </Text>
      ) : null}

      <FormSheet
        visible={Boolean(singleCollect)}
        title={tr.dashboard.collectSingleTitle}
        compact
        onClose={() => {
          if (payingPeriodId) return;
          setSingleCollect(null);
        }}
      >
        {singleCollect ? (
          <View style={[styles.collectCard, { backgroundColor: colors.bgSubtle }]}>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {singleCollect.tenantName}
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {propertyHeading(singleCollect.propertyName, singleCollect.unitLabel)}
            </Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {tr.dashboard.collectPeriod}: {formatDateTr(singleCollect.period.dueDate)}
            </Text>
            <Text style={[typography.label, { color: colors.textPrimary }]}>
              {tr.dashboard.remaining}:{' '}
              {formatMoneyTr(
                remainingMinor(singleCollect.period),
                singleCollect.period.currency as CurrencyCode,
              )}
            </Text>
            {collectError ? (
              <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{collectError}</Text>
            ) : null}
            <TextInput
              accessibilityLabel={tr.dashboard.collectAmount}
              value={singleAmount}
              onChangeText={setSingleAmount}
              keyboardType="decimal-pad"
              placeholder={tr.dashboard.collectAmount}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.amountInput,
                {
                  backgroundColor: colors.bgSurface,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.dashboard.collectConfirmAction}
              disabled={payingPeriodId === singleCollect.period.id}
              onPress={(event) => confirmSingleCollect(event)}
              style={[
                styles.alertBtn,
                {
                  backgroundColor: colors.accentPrimary,
                  opacity: payingPeriodId === singleCollect.period.id ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {tr.dashboard.collectConfirmAction}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </FormSheet>
      <FormSheet
        visible={collectOpen}
        title={tr.dashboard.collectTitle}
        onClose={() => setCollectOpen(false)}
      >
        {collectError ? (
          <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{collectError}</Text>
        ) : null}
        {collectable.filter(
          (item) => item.period.paymentStatus === 'pending' || item.period.paymentStatus === 'partial',
        ).length === 0 &&
        collectable.filter((item) => item.period.paymentStatus === 'paid').length === 0 ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {tr.dashboard.collectEmpty}
          </Text>
        ) : (
          collectable.map((item) => {
            const overdueItem = item.period.dueDate < today;
            const remaining = remainingMinor(item.period);
            const unpaid =
              item.period.paymentStatus === 'pending' || item.period.paymentStatus === 'partial';
            const heading = propertyHeading(item.propertyName, item.unitLabel);
            return (
              <View
                key={item.period.id}
                style={[styles.collectCard, { backgroundColor: colors.bgSubtle }]}
              >
                <Text style={[typography.label, { color: colors.textPrimary }]}>{item.tenantName}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {heading}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {formatDateTr(item.period.dueDate)} ·{' '}
                  {item.period.paymentStatus === 'paid'
                    ? tr.portfolio.paid
                    : overdueItem
                      ? tr.portfolio.overdue
                      : tr.dashboard.upcomingTitle}
                  {item.period.paymentStatus === 'partial' ? ` · ${tr.dashboard.partialPaid}` : ''}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {formatMoneyTr(item.period.amountMinor, item.period.currency as CurrencyCode)}
                  {item.period.paymentStatus === 'partial'
                    ? ` · ${tr.dashboard.remaining} ${formatMoneyTr(remaining, item.period.currency as CurrencyCode)}`
                    : ''}
                </Text>
                {unpaid ? (
                  <>
                    <TextInput
                      accessibilityLabel={tr.dashboard.collectAmount}
                      value={amountByPeriod[item.period.id] ?? ''}
                      onChangeText={(value) =>
                        setAmountByPeriod((current) => ({ ...current, [item.period.id]: value }))
                      }
                      keyboardType="decimal-pad"
                      placeholder={tr.dashboard.collectAmount}
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.amountInput,
                        {
                          backgroundColor: colors.bgSurface,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                    <View style={styles.collectPayBlock}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr.dashboard.collectPayment}
                        disabled={payingPeriodId === item.period.id}
                        onPress={(event) => requestCollect(item, event)}
                        style={[
                          styles.alertBtn,
                          {
                            backgroundColor: colors.accentPrimary,
                            opacity: payingPeriodId === item.period.id ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                          {tr.dashboard.collectPayment}
                        </Text>
                      </Pressable>
                      <View style={styles.reminderGap}>
                        <ReminderActions
                          phone={item.tenantPhone}
                          tenantName={item.tenantName}
                          propertyName={heading}
                          monthLabel={reminderMonthLabel(item.period.dueDate)}
                          amountMinor={remaining}
                          dueDate={item.period.dueDate}
                        />
                      </View>
                    </View>
                  </>
                ) : null}
                {item.period.paymentStatus === 'partial' || item.period.paymentStatus === 'paid' ? (
                  <>
                    <ReceiptButton onPress={() => setReceiptPeriodId(item.period.id)} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.dashboard.revertPending}
                      disabled={busyAction || payingPeriodId === item.period.id}
                      onPress={(event) => {
                        stopPress(event);
                        requestRevert(item);
                      }}
                      style={[
                        styles.alertBtn,
                        {
                          backgroundColor: colors.statusWarningBg,
                          opacity: busyAction || payingPeriodId === item.period.id ? 0.7 : 1,
                        },
                      ]}
                    >
                      <Text style={[typography.label, { color: colors.statusWarningFg }]}>
                        {tr.dashboard.revertPending}
                      </Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            );
          })
        )}
      </FormSheet>
      <ConfirmSheet
        visible={Boolean(pendingListCollect)}
        title={tr.dashboard.collectPayment}
        message={tr.dashboard.collectConfirm}
        confirmLabel={tr.dashboard.collectConfirmAction}
        busy={Boolean(pendingListCollect && payingPeriodId === pendingListCollect.period.id)}
        onClose={() => {
          if (payingPeriodId) return;
          setPendingListCollect(null);
        }}
        onConfirm={() => {
          const item = pendingListCollect;
          if (!item) return;
          void saveCollection(item, amountByPeriod[item.period.id] ?? '')
            .then((saved) => {
              if (saved) {
                setPendingListCollect(null);
                setCollectOpen(false);
              }
            })
            .finally(() => {
              setPayingLock(null);
            });
        }}
      />
      <ConfirmSheet
        visible={Boolean(pendingRevert)}
        title={tr.dashboard.revertPending}
        message={tr.dashboard.revertConfirm}
        confirmLabel={tr.dashboard.revertPending}
        busy={busyAction}
        onClose={() => {
          if (busyAction) return;
          setPendingRevert(null);
        }}
        onConfirm={confirmPendingRevert}
      />
      <PaymentReceiptModal periodId={receiptPeriodId} onClose={() => setReceiptPeriodId(null)} />
    </ScrollView>
  );
}

function KpiCard(props: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}): React.JSX.Element {
  const colors = useColors();
  return (
    <View
      style={[
        styles.kpi,
        styles.cardChrome,
        { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
      ]}
    >
      <View style={[styles.kpiIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={props.icon} size={16} color={colors.accentOnSoft} />
      </View>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{props.label}</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.65}
        style={[typography.titleMd, styles.kpiValue, { color: colors.textPrimary }]}
      >
        {props.value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[4],
    paddingBottom: layout.scrollBottomPad,
  },
  cardChrome: {
    borderWidth: 1,
    ...shadow.card,
  },
  heroCard: {
    borderRadius: radius.lg,
    padding: space[5],
    gap: space[2],
  },
  heroAmount: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
  },
  progressHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[2],
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: radius.pill,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[3],
  },
  kpi: {
    width: '47.5%',
    flexGrow: 1,
    borderRadius: radius.lg,
    padding: space[3],
    gap: space[1],
    minHeight: 108,
  },
  kpiIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[1],
  },
  kpiValue: {
    width: '100%',
  },
  alert: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space[4],
    gap: space[2],
  },
  renovationCard: {
    borderLeftWidth: 4,
  },
  alertTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: space[2],
    paddingVertical: 2,
  },
  alertBtn: {
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[1],
  },
  monthCard: {
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
  },
  healthCard: {
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[1],
  },
  healthTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  healthDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  monthRow: {
    minHeight: touchTarget.minHeight,
    borderTopWidth: 1,
    paddingTop: space[2],
    gap: space[2],
  },
  monthMain: {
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
  actions: {
    flexDirection: 'row',
    gap: space[3],
  },
  actionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  actionGhost: {
    borderWidth: 1,
  },
  welcomeCard: {
    borderRadius: radius.lg,
    padding: space[5],
    gap: space[3],
  },
  welcomePrimary: {
    minHeight: 48,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
  },
  welcomeSecondary: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: {
    textAlign: 'center',
    marginTop: space[2],
  },
  collectCard: {
    borderRadius: radius.md,
    padding: space[3],
    gap: space[2],
  },
  collectPayBlock: {
    gap: space[3],
    marginTop: space[1],
  },
  reminderGap: {
    marginTop: space[4],
  },
  receiptGap: {
    marginTop: space[3],
  },
  banner: {
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  amountInput: {
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
  },
});
