import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { tr } from '../locales/tr';
import { ApiClientError, globalSearch, type SearchHit } from '../services/api-client';
import { loadRecentSearches, rememberSearch } from '../services/recent-searches';
import {
  borderWidth,
  darkColors,
  lightColors,
  radius,
  space,
  touchTarget,
  typography,
} from '../theme/tokens';

export function SearchScreen(): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    void loadRecentSearches().then(setRecent);
  }, []);

  async function runSearch(term: string): Promise<void> {
    setErrorText(null);
    const q = term.trim();
    if (q.length < 1) return;
    try {
      const items = await globalSearch(q);
      setHits(items);
      await rememberSearch(q);
      setRecent(await loadRecentSearches());
    } catch (err) {
      setHits([]);
      setErrorText(err instanceof ApiClientError ? err.message : tr.search.loadError);
    }
  }

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };
  const card = { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault };

  return (
    <View style={[styles.card, card]}>
      <Text style={[typography.label, { color: colors.textPrimary }]}>{tr.search.title}</Text>
      <TextInput
        accessibilityLabel={tr.search.placeholder}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => void runSearch(query)}
        placeholder={tr.search.placeholder}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, inputStyle]}
      />
      {recent.length > 0 ? (
        <>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{tr.search.recent}</Text>
          {recent.map((item) => (
            <Pressable key={item} accessibilityRole="button" onPress={() => void runSearch(item)}>
              <Text style={[typography.body, { color: colors.accentPrimary }]}>{item}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {hits.map((hit) => (
        <View key={`${hit.type}:${hit.id}`}>
          <Text style={[typography.label, { color: colors.textPrimary }]}>{hit.title}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{hit.subtitle}</Text>
        </View>
      ))}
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
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
});