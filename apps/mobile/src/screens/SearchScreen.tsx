import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatMoneyTr, todayInTimeZone } from '@kiracim/shared';
import { FormSheet } from '../components/FormSheet';
import { ReminderActions } from '../components/ReminderActions';
import { tr } from '../locales/tr';
import {
  ApiClientError,
  getTenant,
  globalSearch,
  type SearchHit,
  type TenantSummary,
} from '../services/api-client';
import { getLocalCacheGeneration } from '../services/local-data-store';
import { clearRecentSearches, loadRecentSearches, rememberSearch } from '../services/recent-searches';
import { useColors } from '../theme/useColors';
import { layout, radius, shadow, space, touchTarget, typography } from '../theme/tokens';
import { formatDateTr, formatMonthYearTr } from '../utils/format-date';

type SearchFilter = 'all' | 'property' | 'tenant' | 'rent';

interface SearchViewSnapshot {
  generation: number;
  hits: SearchHit[];
}

let searchViewSnapshot: SearchViewSnapshot | null = null;

function readSearchViewSnapshot(): SearchViewSnapshot | null {
  if (!searchViewSnapshot) return null;
  if (searchViewSnapshot.generation !== getLocalCacheGeneration()) return null;
  return searchViewSnapshot;
}

export function SearchScreen(props: {
  onOpenContract?: (contractId: string) => void;
  onOpenProperty?: (propertyId: string) => void;
  onOpenTenant?: (tenantId: string) => void;
  refreshKey?: number;
}): React.JSX.Element {
  const colors = useColors();
  const cachedView = readSearchViewSnapshot();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [hits, setHits] = useState<SearchHit[]>(cachedView?.hits ?? []);
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [searched, setSearched] = useState(Boolean(cachedView));
  const [detailTenant, setDetailTenant] = useState<TenantSummary | null>(null);

  useEffect(() => {
    void loadRecentSearches().then(setRecent);
  }, []);

  async function runSearch(term: string, persistRecent: boolean): Promise<void> {
    setErrorText(null);
    const q = term.trim();
    try {
      const items = await globalSearch(q);
      setHits(items);
      setSearched(true);
      if (q.length === 0) {
        searchViewSnapshot = {
          generation: getLocalCacheGeneration(),
          hits: items,
        };
      }
      if (persistRecent && q.length > 0) {
        await rememberSearch(q);
        setRecent(await loadRecentSearches());
      }
    } catch (err) {
      setHits([]);
      setSearched(true);
      setErrorText(err instanceof ApiClientError ? err.message : tr.search.loadError);
    }
  }

  useEffect(() => {
    const handle = setTimeout(() => {
      void runSearch(query, false);
    }, 220);
    return () => clearTimeout(handle);
  }, [query, props.refreshKey]);

  const visibleHits = useMemo(() => {
    if (filter === 'all') return hits;
    return hits.filter((hit) => hit.type === filter);
  }, [filter, hits]);

  const isBrowse = query.trim().length === 0;
  const groupedBrowse = isBrowse && filter === 'all';
  const propertyHits = hits.filter((hit) => hit.type === 'property');
  const tenantHits = hits.filter((hit) => hit.type === 'tenant');
  const rentHits = hits.filter((hit) => hit.type === 'rent');

  async function openTenantDetail(tenantId: string): Promise<void> {
    try {
      const tenant = await getTenant(tenantId);
      setDetailTenant(tenant);
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : tr.search.loadError);
    }
  }

  function openHit(hit: SearchHit): void {
    if (hit.type === 'contract' && props.onOpenContract) {
      props.onOpenContract(hit.id);
      return;
    }
    if ((hit.type === 'property' || hit.type === 'rent') && hit.propertyId && props.onOpenProperty) {
      props.onOpenProperty(hit.propertyId);
      return;
    }
    if (hit.type === 'property' && props.onOpenProperty) {
      props.onOpenProperty(hit.id);
      return;
    }
    if (hit.type === 'tenant') {
      void openTenantDetail(hit.tenantId ?? hit.id);
      return;
    }
    if (hit.type === 'rent' && hit.tenantId) {
      void openTenantDetail(hit.tenantId);
      return;
    }
    setErrorText(tr.search.openFailed);
  }

  function renderHit(hit: SearchHit): React.JSX.Element {
    return (
      <Pressable
        key={`${hit.type}:${hit.id}`}
        accessibilityRole="button"
        onPress={() => openHit(hit)}
        style={[
          styles.hit,
          styles.cardChrome,
          { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
        ]}
      >
        <View style={[styles.hitIcon, { backgroundColor: colors.accentSoft }]}>
          <Ionicons
            name={
              hit.type === 'property'
                ? 'business-outline'
                : hit.type === 'tenant'
                  ? 'person-outline'
                  : hit.type === 'rent'
                    ? 'cash-outline'
                    : 'document-text-outline'
            }
            size={16}
            color={colors.accentOnSoft}
          />
        </View>
        <View style={styles.flex}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>{hit.title}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{hit.subtitle}</Text>
        </View>
      </Pressable>
    );
  }

  function renderGroup(title: string, items: SearchHit[]): React.JSX.Element | null {
    if (items.length === 0) return null;
    return (
      <View style={styles.group}>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{title}</Text>
        {items.map((hit) => renderHit(hit))}
      </View>
    );
  }

  return (
    <>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            accessibilityLabel={tr.search.placeholder}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch(query, true)}
            placeholder={tr.search.placeholder}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.textPrimary }]}
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.search.clear}
              onPress={() => {
                setQuery('');
              }}
              hitSlop={8}
              style={styles.clear}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.chips}>
          {(
            [
              ['all', tr.search.filterAll],
              ['property', tr.search.filterProperty],
              ['tenant', tr.search.filterTenant],
              ['rent', tr.search.filterRent],
            ] as const
          ).map(([key, label]) => {
            const active = filter === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={() => setFilter(key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accentPrimary : colors.bgSurface,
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
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {recent.length > 0 && query.trim().length === 0 ? (
          <>
            <View style={styles.recentHead}>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{tr.search.recent}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.search.clear}
                onPress={() => {
                  void clearRecentSearches()
                    .then(() => setRecent([]))
                    .catch((err: unknown) =>
                      setErrorText(err instanceof ApiClientError ? err.message : tr.search.loadError),
                    );
                }}
              >
                <Text style={[typography.caption, { color: colors.accentPrimary }]}>{tr.search.clear}</Text>
              </Pressable>
            </View>
            <View style={styles.chips}>
              {recent.map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  onPress={() => {
                    setQuery(item);
                    void runSearch(item, true);
                  }}
                  style={[
                    styles.chip,
                    { backgroundColor: colors.bgSubtle, borderColor: colors.borderDefault },
                  ]}
                >
                  <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                  <Text style={[typography.caption, { color: colors.textPrimary }]}>{item}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {errorText ? (
          <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
        ) : null}

        {groupedBrowse ? (
          <>
            <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.search.browseHint}</Text>
            {propertyHits.length === 0 && tenantHits.length === 0 && rentHits.length === 0 && searched && !errorText ? (
              <Text style={[typography.body, { color: colors.textMuted }]}>{tr.search.empty}</Text>
            ) : null}
            {renderGroup(tr.search.filterProperty, propertyHits)}
            {renderGroup(tr.search.filterTenant, tenantHits)}
            {renderGroup(tr.search.groupRents, rentHits)}
          </>
        ) : (
          <>
            {visibleHits.length === 0 && searched && !errorText ? (
              <Text style={[typography.body, { color: colors.textMuted }]}>{tr.search.empty}</Text>
            ) : null}
            {visibleHits.map((hit) => renderHit(hit))}
          </>
        )}
      </ScrollView>

      <FormSheet
        visible={Boolean(detailTenant)}
        title={tr.portfolio.tenantDetail}
        onClose={() => setDetailTenant(null)}
      >
        {detailTenant ? (
          <>
            <Text style={[typography.titleMd, { color: colors.textPrimary }]}>{detailTenant.fullName}</Text>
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
                detailTenant.startDate
                  ? formatMonthYearTr(detailTenant.startDate, tr.dashboard.monthNames)
                  : tr.dashboard.thisMonthRent
              }
              amountMinor={detailTenant.monthlyRentMinor ?? 0}
              dueDate={detailTenant.startDate ?? todayInTimeZone('Europe/Istanbul')}
            />
            {detailTenant.propertyId && props.onOpenProperty ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.search.openProperty}
                onPress={() => {
                  const propertyId = detailTenant.propertyId;
                  setDetailTenant(null);
                  if (propertyId) props.onOpenProperty?.(propertyId);
                }}
                style={[styles.actionBtn, { backgroundColor: colors.accentPrimary }]}
              >
                <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                  {tr.search.openProperty}
                </Text>
              </Pressable>
            ) : null}
            {props.onOpenTenant ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr.search.openInPortfolio}
                onPress={() => {
                  const tenantId = detailTenant.id;
                  setDetailTenant(null);
                  props.onOpenTenant?.(tenantId);
                }}
                style={[
                  styles.actionBtn,
                  { borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgSurface },
                ]}
              >
                <Text style={[typography.label, { color: colors.accentPrimary }]}>
                  {tr.search.openInPortfolio}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </FormSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: layout.scrollBottomPad,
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
  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    fontSize: typography.body.fontSize,
  },
  clear: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
  },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
  },
  recentHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  group: {
    gap: space[2],
  },
  hit: {
    borderRadius: radius.lg,
    padding: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
  },
  cardChrome: {
    borderWidth: 1,
    ...shadow.card,
  },
  hitIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
});
