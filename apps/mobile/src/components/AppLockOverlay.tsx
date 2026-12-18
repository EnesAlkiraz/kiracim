import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
  type AppStateStatus,
} from 'react-native';
import { tr } from '../locales/tr';
import {
  authenticateWithBiometric,
  biometricUnlockAvailable,
  loadAppLockSettings,
  markUnlocked,
  shouldRequireUnlock,
  verifyPin,
  type AppLockSettings,
} from '../services/app-lock';
import {
  borderWidth,
  darkColors,
  lightColors,
  radius,
  space,
  touchTarget,
  typography,
} from '../theme/tokens';

export function AppLockOverlay(props: {
  active: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  const [locked, setLocked] = useState(false);
  const [settings, setSettings] = useState<AppLockSettings | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [biometricReady, setBiometricReady] = useState(false);

  const evaluateLock = useCallback(async (): Promise<void> => {
    if (!props.active) {
      setLocked(false);
      return;
    }
    const nextSettings = await loadAppLockSettings();
    setSettings(nextSettings);
    if (!nextSettings.enabled) {
      setLocked(false);
      return;
    }
    const need = await shouldRequireUnlock();
    setLocked(need);
    if (!need) {
      await markUnlocked();
    }
    const bio = nextSettings.useBiometric ? await biometricUnlockAvailable() : false;
    setBiometricReady(bio);
  }, [props.active]);

  useEffect(() => {
    void evaluateLock();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void evaluateLock();
    });
    return () => sub.remove();
  }, [evaluateLock]);

  async function unlockWithPin(): Promise<void> {
    if (!settings) return;
    if (!verifyPin(settings, pinInput)) {
      setErrorText(tr.appLock.wrongPin);
      return;
    }
    await markUnlocked();
    setPinInput('');
    setErrorText(null);
    setLocked(false);
  }

  async function unlockWithBio(): Promise<void> {
    const ok = await authenticateWithBiometric(tr.appLock.biometricPrompt);
    if (!ok) return;
    await markUnlocked();
    setLocked(false);
  }

  if (!props.active || !locked) {
    return <>{props.children}</>;
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bgCanvas }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
        ]}
      >
        <Text style={[typography.titleMd, { color: colors.textPrimary }]}>{tr.appLock.title}</Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>
          {tr.appLock.subtitle}
        </Text>
        <TextInput
          accessibilityLabel={tr.appLock.pinLabel}
          value={pinInput}
          onChangeText={setPinInput}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={8}
          placeholder={tr.appLock.pinPlaceholder}
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: colors.bgSubtle,
              borderColor: colors.borderDefault,
              color: colors.textPrimary,
            },
          ]}
        />
        {errorText ? (
          <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr.appLock.unlockAction}
          onPress={() => void unlockWithPin()}
          style={[styles.button, { backgroundColor: colors.accentPrimary }]}
        >
          <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
            {tr.appLock.unlockAction}
          </Text>
        </Pressable>
        {biometricReady ? (
          <Pressable accessibilityRole="button" onPress={() => void unlockWithBio()}>
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.appLock.useBiometric}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    padding: space[4],
  },
  card: {
    borderRadius: radius.md,
    borderWidth: borderWidth.hairline,
    padding: space[4],
    gap: space[3],
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  button: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
