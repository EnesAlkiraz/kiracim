import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { layout, space, typography } from '../theme/tokens';

export type AppSection = 'dashboard' | 'search' | 'reports' | 'portfolio' | 'account';

const TABS: {
  key: AppSection;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'dashboard', label: tr.portfolio.tabDashboard, icon: 'grid-outline', iconActive: 'grid' },
  { key: 'search', label: tr.portfolio.tabSearch, icon: 'search-outline', iconActive: 'search' },
  {
    key: 'reports',
    label: tr.portfolio.tabReports,
    icon: 'stats-chart-outline',
    iconActive: 'stats-chart',
  },
  {
    key: 'portfolio',
    label: tr.portfolio.tabPortfolio,
    icon: 'business-outline',
    iconActive: 'business',
  },
  { key: 'account', label: tr.portfolio.tabAccount, icon: 'person-outline', iconActive: 'person' },
];

export function BottomTabBar(props: {
  section: AppSection;
  onChange: (section: AppSection) => void;
}): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.borderDefault,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {TABS.map((tab) => {
        const active = props.section === tab.key;
        const color = active ? colors.accentPrimary : colors.textMuted;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            onPress={() => props.onChange(tab.key)}
            style={styles.item}
          >
            <Ionicons name={active ? tab.iconActive : tab.icon} size={22} color={color} />
            <Text numberOfLines={1} style={[typography.caption, { color }]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: layout.tabBarHeight,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: space[2],
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 48,
  },
});
