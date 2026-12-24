import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, touchTarget, typography } from '../theme/tokens';

export function LocationSelectRow(props: {
  label: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const filled = Boolean(props.value.trim());

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled === true }}
      disabled={props.disabled === true}
      onPress={props.onPress}
      style={[
        styles.selectRow,
        {
          backgroundColor: colors.bgSubtle,
          borderColor: colors.borderDefault,
          opacity: props.disabled ? 0.55 : 1,
        },
      ]}
    >
      <View style={styles.selectText}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{props.label}</Text>
        <Text
          numberOfLines={1}
          style={[typography.body, { color: filled ? colors.textPrimary : colors.textMuted }]}
        >
          {filled ? props.value : props.placeholder}
        </Text>
      </View>
      <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

export function LocationPickerModal(props: {
  visible: boolean;
  title: string;
  items: string[];
  selected: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (props.visible) setQuery('');
  }, [props.visible]);

  const items = useMemo(() => {
    const selected = props.selected.trim();
    const base =
      selected && !props.items.includes(selected) ? [selected, ...props.items] : props.items;
    const needle = query.trim().toLocaleLowerCase('tr');
    if (!needle) return base;
    return base.filter((item) => item.toLocaleLowerCase('tr').includes(needle));
  }, [props.items, props.selected, query]);

  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.portfolio.closeSheet}
          onPress={props.onClose}
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        />
        <View
          style={[
            styles.sheet,
            shadow.card,
            {
              backgroundColor: colors.bgSurface,
              borderColor: colors.borderDefault,
              paddingBottom: Math.max(insets.bottom, space[4]),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.borderDefault }]} />
          </View>
          <View style={styles.header}>
            <Text style={[typography.titleMd, styles.flex, { color: colors.textPrimary }]}>
              {props.title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.closeSheet}
              onPress={props.onClose}
              hitSlop={8}
              style={styles.close}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.bgCanvas, borderColor: colors.borderDefault },
            ]}
          >
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              accessibilityLabel={tr.portfolio.searchLocation}
              value={query}
              onChangeText={setQuery}
              placeholder={tr.portfolio.searchLocation}
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
          </View>
          <FlatList
            data={items}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={styles.list}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <Text style={[typography.body, styles.empty, { color: colors.textMuted }]}>
                {tr.portfolio.noLocationResults}
              </Text>
            }
            renderItem={({ item }) => {
              const selected = item === props.selected;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => props.onSelect(item)}
                  style={[
                    styles.item,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.bgSurface,
                      borderColor: selected ? colors.accentPrimary : colors.borderDefault,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.body,
                      styles.flex,
                      { color: selected ? colors.accentOnSoft : colors.textPrimary },
                    ]}
                  >
                    {item}
                  </Text>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.accentPrimary} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '82%',
    minHeight: '62%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    paddingHorizontal: space[4],
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: space[2],
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: radius.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: space[2],
  },
  close: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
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
    marginBottom: space[3],
  },
  searchInput: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    fontSize: typography.body.fontSize,
  },
  list: { flex: 1 },
  listContent: {
    gap: space[2],
    paddingBottom: space[6],
  },
  item: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  empty: {
    textAlign: 'center',
    paddingVertical: space[6],
  },
  selectRow: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  selectText: {
    flex: 1,
    gap: 2,
  },
});
