import type React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';

export function ReceiptButton(props: { onPress: () => void }): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr.portfolio.receipt}
      onPress={props.onPress}
      style={[styles.btn, { borderColor: colors.borderDefault, backgroundColor: colors.bgSurface }]}
    >
      <Text style={[typography.caption, { color: colors.accentPrimary }]}>{tr.portfolio.receipt}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
});
