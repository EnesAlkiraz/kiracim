import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { tr } from '../locales/tr';
import { ApiClientError, globalSearch, type SearchHit } from '../services/api-client';
import { loadRecentSearches, rememberSearch } from '../services/recent-searches';
import { useColors } from '../theme/useColors';
import { radius, space, touchTarget, typography } from '../theme/tokens';

type SearchFilter = 'all' | 'property' | 'tenant';

export function SearchScreen(props: {
  onOpenContract?: (contractId: string) => void;
  onOpenProperty?: (propertyId: string) => void;
  onOpenTenant?: (tenantId: string) => void;
  refreshKey?: number;
}): React.JSX.Element {
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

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

  return (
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
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{tr.search.recent}</Text>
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
      {visibleHits.length === 0 && searched && !errorText ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{tr.search.empty}</Text>
      ) : null}
      {visibleHits.map((hit) => (
        <Pressable
          key={`${hit.type}:${hit.id}`}
          accessibilityRole="button"
          onPress={() => {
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
            if (hit.type === 'tenant' && props.onOpenTenant) {
              props.onOpenTenant(hit.id);
            }
          }}
          style={[styles.hit, { backgroundColor: colors.bgSurface }]}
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
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space[4],
    gap: space[3],
    paddingBottom: space[8],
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
    width: 32,
    height: 32,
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
  hit: {
    borderRadius: radius.lg,
    padding: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
  },
  hitIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
