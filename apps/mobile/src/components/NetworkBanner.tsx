import type React from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { tr } from '../locales/tr';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { darkColors, lightColors, space, typography } from '../theme/tokens';

export function NetworkBanner(): React.JSX.Element | null {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const { isConnected, isInternetReachable } = useNetworkStatus();
  const offline = !isConnected || !isInternetReachable;

  if (!offline) return null;

  return (
    <View
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: colors.statusWarningBg }]}
    >
      <Text style={[typography.caption, { color: colors.statusWarningFg }]}>
        {tr.network.offline}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
});
