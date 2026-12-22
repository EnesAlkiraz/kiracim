import { Alert, Platform } from 'react-native';

export function confirmAction(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmLabel?: string,
): void {
  if (Platform.OS === 'web') {
    const confirmed =
      typeof globalThis.confirm === 'function' ? globalThis.confirm(`${title}\n\n${message}`) : true;
    if (confirmed) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: confirmLabel ?? 'Devam et', style: 'destructive', onPress: onConfirm },
  ]);
}
