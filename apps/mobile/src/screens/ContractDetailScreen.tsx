import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  fetchLeaseContract,
  type LeaseContractDetail,
} from '../services/api-client';
import { loadOfflineSnapshot, rememberContractSummary } from '../services/offline-cache';
import {
  borderWidth,
  darkColors,
  lightColors,
  radius,
  space,
  touchTarget,
  typography,
} from '../theme/tokens';

export function ContractDetailScreen(props: {
  contractId: string;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const [detail, setDetail] = useState<LeaseContractDetail | null>(null);
  const [cachedSummary, setCachedSummary] = useState<{ title: string; subtitle: string } | null>(
    null,
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function reload(): Promise<void> {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorText(null);
    setCachedSummary(null);
    try {
      const row = await fetchLeaseContract(props.contractId, controller.signal);
      setDetail(row);
      await rememberContractSummary({
        id: row.id,
        title: `${tr.contractDetail.title} ${row.id.slice(0, 8)}`,
        subtitle: `${row.startDate} · ${row.lifecycleStatus}`,
        lifecycleStatus: row.lifecycleStatus,
        savedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'REQUEST_ABORTED') return;
      const snapshot = await loadOfflineSnapshot();
      const cached = snapshot?.contracts.find((item) => item.id === props.contractId);
      if (cached) {
        setCachedSummary({ title: cached.title, subtitle: cached.subtitle });
        setDetail(null);
        setErrorText(null);
        return;
      }
      setErrorText(err instanceof ApiClientError ? err.message : tr.contractDetail.loadError);
    }
  }

  useEffect(() => {
    void reload();
    return () => abortRef.current?.abort();
  }, [props.contractId]);

  const card = { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault };

  return (
    <View style={[styles.card, card]}>
      <View style={styles.row}>
        <Text style={[typography.titleMd, styles.flex, { color: colors.textPrimary }]}>
          {tr.contractDetail.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.contractDetail.close}
          onPress={props.onClose}
        >
          <Text style={[typography.label, { color: colors.accentPrimary }]}>
            {tr.contractDetail.close}
          </Text>
        </Pressable>
      </View>
      {cachedSummary ? (
        <>
          <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
            {tr.contractDetail.offlineCache}
          </Text>
          <Text style={[typography.label, { color: colors.textPrimary }]}>
            {cachedSummary.title}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>
            {cachedSummary.subtitle}
          </Text>
        </>
      ) : null}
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
            {tr.contractDetail.status}: {detail.lifecycleStatus}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {tr.contractDetail.version}: {detail.version}
          </Text>
        </>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.contractDetail.retry}
        onPress={() => void reload()}
        style={[styles.button, { backgroundColor: colors.accentPrimary }]}
      >
        <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
          {tr.contractDetail.retry}
        </Text>
      </Pressable>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  flex: { flex: 1 },
  button: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
