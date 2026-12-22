import { StatusBar } from 'expo-status-bar';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootErrorBoundary } from './components/RootErrorBoundary';
import { AuthScreen } from './screens/AuthScreen';

export function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <RootErrorBoundary>
        <StatusBar style="dark" />
        <AuthScreen />
      </RootErrorBoundary>
    </SafeAreaProvider>
  );
}
