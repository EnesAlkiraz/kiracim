import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { EmptyState } from '../components/EmptyState';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { tr } from '../locales/tr';
import { ApiClientError, fetchPanelSummary, type PanelSummary } from '../services/api-client';
import { loadOfflineSnapshot, saveOfflinePanel } from '../services/offline-cache';
import { borderWidth, darkColors, lightColors, radius, space, typography } from '../theme/tokens';

function formatMoneyList(rows: { currency: string; amountMinor: number }[]): string {
  if (rows.length === 0) return '—';
  return rows
    .map((row) => formatMoneyTr(row.amountMinor, row.currency as CurrencyCode))
    .join(' · ');
}

export function DashboardScreen(): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const network = useNetworkStatus();
  const [panel, setPanel] = useState<PanelSummary | null>(null);
  const [staleAt, setStaleAt] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function reload(): Promise<void> {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorText(null);
    try {
      const fresh = await fetchPanelSummary(controller.signal);
      setPanel(fresh);
      setStaleAt(null);
      await saveOfflinePanel(fresh);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'REQUEST_ABORTED') return;
      const snapshot = await loadOfflineSnapshot();
      if (snapshot?.panel) {
        setPanel(snapshot.panel);
        setStaleAt(snapshot.savedAt);
        setErrorText(null);
        return;
      }
      setErrorText(err instanceof ApiClientError ? err.message : tr.dashboard.loadError);
    }
  }

  useEffect(() => {
    void reload();
    return () => abortRef.current?.abort();
  }, []);

  const card = { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault };

  return (
    <View style={[styles.card, card]}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.dashboard.title}</Text>
      {staleAt ? (
        <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
          {tr.network.staleData.replace('{{time}}', new Date(staleAt).toLocaleString('tr-TR'))}
        </Text>
      ) : null}
      {!network.isInternetReachable && !staleAt ? (
        <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
          {tr.network.offline}
        </Text>
      ) : null}
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {panel ? (
        <>
          <View style={styles.metrics}>
            <Metric
              label={tr.dashboard.totalProperties}
              value={String(panel.totalProperties)}
              colors={colors}
            />
            <Metric
              label={tr.dashboard.activeTenants}
              value={String(panel.activeTenants)}
              colors={colors}
            />
            <Metric
              label={tr.dashboard.occupancy}
              value={`%${panel.occupancyRatePercent}`}
              colors={colors}
            />
            <Metric
              label={tr.dashboard.expectedRent}
              value={formatMoneyList(panel.monthlyExpectedRent)}
              colors={colors}
            />
            <Metric
              label={tr.dashboard.recordedRent}
              value={formatMoneyList(panel.monthlyRecordedRent)}
              colors={colors}
            />
          </View>
          <Text style={[typography.label, { color: colors.textSecondary }]}>
            {tr.dashboard.priorities}
          </Text>
          {panel.priorityCards.length === 0 ? (
            <EmptyState message={tr.dashboard.emptyCards} />
          ) : (
            panel.priorityCards.map((item) => (
              <View
                key={`${item.kind}:${item.subtitle}:${item.dueOrEventDate ?? ''}`}
                style={styles.row}
              >
                <View style={styles.flex}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>
                    {item.title}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {item.subtitle}
                  </Text>
                </View>
              </View>
            ))
          )}
          <Text style={[typography.caption, { color: colors.textMuted }]}>{panel.disclaimer}</Text>
        </>
      ) : !errorText ? (
        <EmptyState message={tr.dashboard.loadError} />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.dashboard.refresh}
        onPress={() => void reload()}
        style={[styles.button, { backgroundColor: colors.accentPrimary }]}
      >
        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
          {tr.dashboard.refresh}
        </Text>
      </Pressable>
    </View>
  );
}

function Metric(props: {
  label: string;
  value: string;
  colors: typeof lightColors | typeof darkColors;
}): React.JSX.Element {
  return (
    <View style={styles.metric}>
      <Text style={[typography.caption, { color: props.colors.textMuted }]}>{props.label}</Text>
      <Text style={[typography.label, { color: props.colors.textPrimary }]}>{props.value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: borderWidth.hairline,
    padding: space[4],
    gap: space[3],
  },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  metric: { minWidth: '44%', gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
  button: {
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
