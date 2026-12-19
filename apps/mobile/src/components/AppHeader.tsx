import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useColors';
import { layout, space, typography } from '../theme/tokens';

export function AppHeader(props: {
  title: string;
  actionIcon?: keyof typeof Ionicons.glyphMap;
  actionLabel?: string;
  onAction?: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, space[2]),
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.borderDefault,
        },
      ]}
    >
      <View style={styles.bar}>
        <Text numberOfLines={1} style={[typography.titleMd, styles.title, { color: colors.textPrimary }]}>
          {props.title}
        </Text>
        {props.onAction && props.actionIcon ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.actionLabel ?? props.title}
            onPress={props.onAction}
            style={styles.action}
          >
            <Ionicons name={props.actionIcon} size={22} color={colors.accentPrimary} />
          </Pressable>
        ) : (
          <View style={styles.action} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    minHeight: layout.headerHeight,
    paddingHorizontal: space[4],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
  },
  title: {
    flex: 1,
  },
  action: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
