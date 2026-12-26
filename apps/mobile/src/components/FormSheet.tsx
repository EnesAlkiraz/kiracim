import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, touchTarget, typography } from '../theme/tokens';

export function FormSheet(props: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  compact?: boolean;
}): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();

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
            props.compact ? styles.sheetCompact : styles.sheetTall,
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
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.body}
            style={[
              props.compact ? styles.scrollCompact : styles.scroll,
              Platform.OS === 'web' ? webScrollStyle : null,
            ]}
            nestedScrollEnabled
          >
            {props.children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const webScrollStyle = {
  overflow: 'auto',
  overflowY: 'auto',
} as unknown as ViewStyle;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    paddingHorizontal: space[4],
    overflow: 'hidden',
  },
  sheetTall: {
    height: '82%',
    maxHeight: '82%',
  },
  sheetCompact: {
    maxHeight: '78%',
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollCompact: {
    maxHeight: 420,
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
  body: {
    gap: space[3],
    paddingBottom: space[8],
  },
});
