import { Alert, Platform } from 'react-native';

export function confirmAction(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmLabel?: string,
): void {
  if (Platform.OS === 'web') {
    const host = globalThis as unknown as { confirm?: (value: string) => boolean };
    const confirmed =
      typeof host.confirm === 'function' ? host.confirm(`${title}\n\n${message}`) : true;
    if (confirmed) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: confirmLabel ?? 'Devam et', style: 'destructive', onPress: onConfirm },
  ]);
}
