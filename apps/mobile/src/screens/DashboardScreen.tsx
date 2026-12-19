import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoneyTr, todayInTimeZone } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { EmptyState } from '../components/EmptyState';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  fetchPanelSummary,
  listContractsForUnit,
  listProperties,
  listRentPeriods,
  listTenants,
  listUnits,
  markRentPeriodPaid,
  type PanelSummary,
  type RentPeriodSummary,
} from '../services/api-client';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';

interface OverdueItem {
  period: RentPeriodSummary;
  tenantName: string;
  propertyName: string;
  unitLabel: string;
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

async function loadOverdueItems(): Promise<OverdueItem[]> {
  const today = todayInTimeZone('Europe/Istanbul');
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
          if (period.paymentStatus !== 'pending' && period.paymentStatus !== 'partial') continue;
          if (period.dueDate > today) continue;
          items.push({
            period,
            tenantName: tenant?.fullName ?? 'Kiracı',
            propertyName: property.name,
            unitLabel: unit.unitNumber,
          });
        }
      }
    }
  }
  return items;
}

export function DashboardScreen(props: {
  onAddProperty: () => void;
  refreshKey?: number;
}): React.JSX.Element {
  const colors = useColors();
  const [panel, setPanel] = useState<PanelSummary | null>(null);
  const [overdue, setOverdue] = useState<OverdueItem[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  async function reload(): Promise<void> {
    setErrorText(null);
    try {
      const [fresh, overdueRows] = await Promise.all([fetchPanelSummary(), loadOverdueItems()]);
      setPanel(fresh);
      setOverdue(overdueRows);
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.dashboard.loadError);
    }
  }

  useEffect(() => {
    void reload();
  }, [props.refreshKey]);

  async function markPaid(item: OverdueItem): Promise<void> {
    try {
      await markRentPeriodPaid(item.period.id, item.period.version);
      await reload();
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.dashboard.loadError);
    }
  }

  async function collectPayment(): Promise<void> {
    const first = overdue[0];
    if (!first) {
      setInfoText(tr.dashboard.noOverdue);
      return;
    }
    setInfoText(null);
    await markPaid(first);
  }

  const expected = panel ? moneyMinor(panel.monthlyExpectedRent) : 0;
  const recorded = panel ? moneyMinor(panel.monthlyRecordedRent) : 0;
  const progress = expected > 0 ? Math.min(100, Math.round((recorded / expected) * 100)) : 0;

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
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{infoText}</Text>
      ) : null}

      {panel ? (
        <>
          <View style={[styles.progressCard, { backgroundColor: colors.bgSurface }]}>
            <View style={styles.progressHead}>
              <Text style={[typography.label, { color: colors.textPrimary }]}>
                {tr.dashboard.collectionProgress}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>%{progress}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.bgSubtle }]}>
              <View
                style={[
                  styles.fill,
                  { width: `${progress}%`, backgroundColor: colors.accentPrimary },
                ]}
              />
            </View>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {formatMoneyList(panel.monthlyRecordedRent)} / {formatMoneyList(panel.monthlyExpectedRent)}
            </Text>
          </View>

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
              icon="cash-outline"
              label={tr.dashboard.expectedRent}
              value={formatMoneyList(panel.monthlyExpectedRent)}
            />
            <KpiCard
              icon="wallet-outline"
              label={tr.dashboard.collectedRent}
              value={formatMoneyList(panel.monthlyRecordedRent)}
            />
          </View>

          {((panel.renovationProperties ?? 0) > 0 || (panel.vacantProperties ?? 0) > 0) ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {tr.dashboard.occupancy}: %{panel.occupancyRatePercent}
              {(panel.renovationProperties ?? 0) > 0
                ? ` · ${tr.dashboard.renovationSummary}: ${panel.renovationProperties}`
                : ''}
              {(panel.vacantProperties ?? 0) > 0
                ? ` · ${tr.dashboard.vacantSummary}: ${panel.vacantProperties}`
                : ''}
            </Text>
          ) : null}

          {overdue.map((item) => (
            <View
              key={item.period.id}
              style={[
                styles.alert,
                { backgroundColor: colors.statusDangerBg, borderColor: colors.statusDangerFg },
              ]}
            >
              <View style={styles.alertTop}>
                <View style={[styles.badge, { backgroundColor: colors.statusWarningBg }]}>
                  <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
                    {tr.dashboard.overdueTitle}
                  </Text>
                </View>
                <Text style={[typography.caption, { color: colors.statusDangerFg }]}>
                  {item.period.dueDate}
                </Text>
              </View>
              <Text style={[typography.label, { color: colors.textPrimary }]}>{item.tenantName}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {item.propertyName} · {item.unitLabel}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.dashboard.markPaid}
                onPress={() => void markPaid(item)}
                style={[styles.alertBtn, { backgroundColor: colors.accentPrimary }]}
              >
                <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                  {tr.dashboard.markPaid}
                </Text>
              </Pressable>
            </View>
          ))}

          {panel.priorityCards
            .filter((card) => card.kind === 'renovation')
            .map((card) => (
              <View
                key={`${card.kind}:${card.subtitle}`}
                style={[
                  styles.alert,
                  { backgroundColor: colors.statusInfoBg, borderColor: colors.statusInfoFg },
                ]}
              >
                <View style={[styles.badge, { backgroundColor: colors.statusInfoBg }]}>
                  <Text style={[typography.caption, { color: colors.statusInfoFg }]}>
                    {tr.dashboard.renovationTitle}
                  </Text>
                </View>
                <Text style={[typography.label, { color: colors.textPrimary }]}>{card.subtitle}</Text>
              </View>
            ))}

          {overdue.length === 0 &&
          panel.priorityCards.filter((card) => card.kind === 'renovation').length === 0 ? (
            <EmptyState message={tr.dashboard.emptyCards} />
          ) : null}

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
              onPress={() => void collectPayment()}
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
        </>
      ) : !errorText ? (
        <EmptyState message={tr.local.loadingData} />
      ) : null}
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
    <View style={[styles.kpi, { backgroundColor: colors.bgSurface }]}>
      <View style={[styles.kpiIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={props.icon} size={16} color={colors.accentOnSoft} />
      </View>
      <Text style={[typography.caption, { color: colors.textMuted }]}>{props.label}</Text>
      <Text numberOfLines={1} style={[typography.titleMd, { color: colors.textPrimary }]}>
        {props.value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: space[8],
  },
  progressCard: {
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
  },
  progressHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  alert: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space[4],
    gap: space[2],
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
});
