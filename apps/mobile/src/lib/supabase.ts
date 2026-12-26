import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

// Expo yalnızca `process.env.EXPO_PUBLIC_*` nokta erişimini web/native bundle'a gömer.
// `process.env[name]` veya destructuring üretim derlemesinde boş kalır.
const supabaseUrlEnv: unknown = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKeyEnv: unknown = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const supabaseUrlRaw = typeof supabaseUrlEnv === 'string' ? supabaseUrlEnv.trim() : '';
const supabaseAnonKeyRaw = typeof supabaseAnonKeyEnv === 'string' ? supabaseAnonKeyEnv.trim() : '';

function sanitizePublicEnv(raw: string): string {
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  const markdownLink = /^\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/.exec(value);
  if (markdownLink?.[2]) {
    value = markdownLink[2].trim();
  } else if (value.startsWith('[') && value.endsWith(']') && value.includes('://')) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

const supabaseUrl = sanitizePublicEnv(supabaseUrlRaw);
const supabaseAnonKey = sanitizePublicEnv(supabaseAnonKeyRaw);

export function isSupabaseConfigured(): boolean {
  return supabaseUrl.length > 0 && supabaseAnonKey.length > 0;
}

function createSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  try {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
  } catch {
    return null;
  }
}

export const supabase: SupabaseClient | null = createSupabaseClient();

if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}
