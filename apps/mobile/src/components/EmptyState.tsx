import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, typography } from '../theme/tokens';

export function EmptyState(props: { message: string }): React.JSX.Element {
  const colors = useColors();
  return (
    <View
      style={[
        styles.wrap,
        shadow.card,
        { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
      ]}
    >
      <Ionicons name="file-tray-outline" size={22} color={colors.textMuted} />
      <Text style={[typography.body, { color: colors.textMuted }]}>{props.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: space[5],
    paddingHorizontal: space[4],
    alignItems: 'center',
    gap: space[2],
  },
});
