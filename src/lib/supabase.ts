import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'
import { isValidSupabaseBrowserConfig } from './supabaseConfig'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = isValidSupabaseBrowserConfig(supabaseUrl, supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
    })
  : null
