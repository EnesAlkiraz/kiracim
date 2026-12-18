import type React from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { darkColors, lightColors, space, typography } from '../theme/tokens';

export function EmptyState(props: { message: string }): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  return (
    <View style={styles.wrap}>
      <Text style={[typography.body, { color: colors.textMuted }]}>{props.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: space[2],
  },
});
