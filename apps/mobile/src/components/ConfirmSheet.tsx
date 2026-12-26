import type React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { tr } from '../locales/tr';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, typography } from '../theme/tokens';

export function ConfirmSheet(props: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const busy = props.busy === true;

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      onRequestClose={props.onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.cancelLabel ?? tr.dashboard.collectCancel}
          onPress={props.onClose}
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        />
        <View
          style={[
            styles.card,
            shadow.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.titleMd, { color: colors.textPrimary }]}>{props.title}</Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>{props.message}</Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={props.cancelLabel ?? tr.dashboard.collectCancel}
              disabled={busy}
              onPress={(event) => {
                event?.stopPropagation?.();
                props.onClose();
              }}
              style={[
                styles.btn,
                styles.ghost,
                { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 },
              ]}
            >
              <Text style={[typography.label, { color: colors.textSecondary }]}>
                {props.cancelLabel ?? tr.dashboard.collectCancel}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={props.confirmLabel ?? tr.dashboard.collectConfirmAction}
              disabled={busy}
              onPress={(event) => {
                event?.stopPropagation?.();
                if (busy) return;
                props.onConfirm();
              }}
              style={[
                styles.btn,
                { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 },
              ]}
            >
              <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
                {props.confirmLabel ?? tr.dashboard.collectConfirmAction}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: space[5],
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space[5],
    gap: space[3],
  },
  actions: {
    flexDirection: 'row',
    gap: space[3],
    marginTop: space[2],
  },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
});
