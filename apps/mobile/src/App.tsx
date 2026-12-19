import { StatusBar } from 'expo-status-bar';
import type React from 'react';
import { RootErrorBoundary } from './components/RootErrorBoundary';
import { AuthScreen } from './screens/AuthScreen';

export function App(): React.JSX.Element {
  return (
    <RootErrorBoundary>
      <StatusBar style="auto" />
      <AuthScreen />
    </RootErrorBoundary>
  );
}
