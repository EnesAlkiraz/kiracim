import { StatusBar } from 'expo-status-bar';
import type React from 'react';
import { AuthScreen } from './screens/AuthScreen';

export function App(): React.JSX.Element {
  return (
    <>
      <StatusBar style="auto" />
      <AuthScreen />
    </>
  );
}
