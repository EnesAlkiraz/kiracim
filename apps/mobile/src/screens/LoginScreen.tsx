import type React from 'react';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '../locales/tr';
import { signInWithEmail, signUpWithEmail } from '../services/cloud-session';
import type { AccountProfile } from '../services/domain-types';
import { useColors } from '../theme/useColors';
import { radius, shadow, space, touchTarget, typography } from '../theme/tokens';

export function LoginScreen(props: {
  onAuthenticated: (profile: AccountProfile) => void;
  onCancel?: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const inputStyle = {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.borderDefault,
    color: colors.textPrimary,
  };

  async function handleSubmit(): Promise<void> {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const profile = await signInWithEmail({ email, password });
        props.onAuthenticated(profile);
        return;
      }
      const result = await signUpWithEmail({ email, password, fullName });
      if (result.verificationRequired || !result.profile) {
        setInfo(tr.auth.registerSuccess);
        setMode('login');
        return;
      }
      props.onAuthenticated(result.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr.auth.genericError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bgCanvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space[8], paddingBottom: insets.bottom + space[6] },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[typography.titleLg, { color: colors.textPrimary }]}>{tr.appName}</Text>
        <Text style={[typography.body, { color: colors.textSecondary }]}>{tr.tagline}</Text>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
            {mode === 'login' ? tr.auth.loginTitle : tr.auth.registerTitle}
          </Text>

          {mode === 'register' ? (
            <>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {tr.auth.fullNameLabel}
              </Text>
              <TextInput
                accessibilityLabel={tr.auth.fullNameLabel}
                placeholder={tr.auth.fullNamePlaceholder}
                placeholderTextColor={colors.textMuted}
                value={fullName}
                onChangeText={setFullName}
                style={[styles.input, inputStyle]}
              />
            </>
          ) : null}

          <Text style={[typography.caption, { color: colors.textSecondary }]}>{tr.auth.emailLabel}</Text>
          <TextInput
            accessibilityLabel={tr.auth.emailLabel}
            placeholder={tr.auth.emailPlaceholder}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            style={[styles.input, inputStyle]}
          />

          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {tr.auth.passwordLabel}
          </Text>
          <TextInput
            accessibilityLabel={tr.auth.passwordLabel}
            placeholder={tr.auth.passwordHint}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
            value={password}
            onChangeText={setPassword}
            style={[styles.input, inputStyle]}
          />
          {mode === 'register' ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>{tr.auth.passwordHint}</Text>
          ) : null}

          {error ? (
            <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{error}</Text>
          ) : null}
          {info ? (
            <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>{info}</Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === 'login' ? tr.auth.loginAction : tr.auth.registerAction}
            disabled={busy}
            onPress={() => void handleSubmit()}
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 },
            ]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {busy ? tr.auth.loading : mode === 'login' ? tr.auth.loginAction : tr.auth.registerAction}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode((value) => (value === 'login' ? 'register' : 'login'));
              setError(null);
              setInfo(null);
            }}
            style={styles.switchBtn}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {mode === 'login' ? tr.auth.switchToRegister : tr.auth.switchToLogin}
            </Text>
          </Pressable>
          {props.onCancel ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.portfolio.cancel}
              onPress={props.onCancel}
              style={styles.switchBtn}
            >
              <Text style={[typography.label, { color: colors.textSecondary }]}>
                {tr.portfolio.cancel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: space[4],
    gap: space[3],
  },
  card: {
    marginTop: space[4],
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
    ...shadow.card,
  },
  input: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space[3],
    fontSize: typography.body.fontSize,
  },
  primaryBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[2],
  },
  switchBtn: {
    minHeight: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
