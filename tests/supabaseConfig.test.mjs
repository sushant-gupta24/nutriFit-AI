import test from 'node:test';
import assert from 'node:assert/strict';

import { isValidSupabaseBrowserConfig } from '../src/lib/supabaseConfig.ts';

test('Supabase browser config rejects empty and placeholder settings', () => {
  assert.equal(isValidSupabaseBrowserConfig(undefined, undefined), false);
  assert.equal(isValidSupabaseBrowserConfig('https://your-project-id.supabase.co', 'your-supabase-publishable-or-anon-key'), false);
  assert.equal(isValidSupabaseBrowserConfig('https://project.supabase.co', 'placeholder-key'), false);
});

test('Supabase browser config accepts HTTPS with supported public key formats', () => {
  assert.equal(isValidSupabaseBrowserConfig('https://project.supabase.co', `sb_publishable_${'x'.repeat(32)}`), true);
  assert.equal(isValidSupabaseBrowserConfig('https://project.supabase.co', `${'a'.repeat(24)}.${'b'.repeat(24)}.${'c'.repeat(24)}`), true);
});

test('Supabase browser config rejects insecure remote URLs and malformed keys', () => {
  assert.equal(isValidSupabaseBrowserConfig('http://project.supabase.co', `sb_publishable_${'x'.repeat(32)}`), false);
  assert.equal(isValidSupabaseBrowserConfig('https://project.supabase.co', 'not-a-valid-api-key-with-enough-length'), false);
});
