import type React from 'react';
import { Component } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { lightColors } from '../theme/tokens';

interface RootErrorBoundaryProps {
  children: React.ReactNode;
}

interface RootErrorBoundaryState {
  error: Error | null;
}

export class RootErrorBoundary extends Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return { error };
  }

  override render(): React.ReactNode {
    if (this.state.error) {
      return (
        <View style={styles.root}>
          <Text style={styles.title}>Uygulama başlatılamadı</Text>
          <Text style={styles.message}>
            Beklenmeyen bir hata oluştu. Sayfayı yenileyip tekrar deneyin.
          </Text>
          {__DEV__ ? (
            <Text style={styles.detail}>{this.state.error.message}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              this.setState({ error: null });
              const win = globalThis as { location?: { reload: () => void } };
              win.location?.reload();
            }}
            style={styles.button}
          >
            <Text style={styles.buttonLabel}>Yenile</Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
    backgroundColor: lightColors.bgCanvas,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: lightColors.textPrimary,
  },
  message: {
    fontSize: 16,
    color: lightColors.textSecondary,
  },
  detail: {
    fontSize: 13,
    color: lightColors.statusDangerFg,
  },
  button: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: lightColors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: lightColors.accentOnPrimary,
  },
});