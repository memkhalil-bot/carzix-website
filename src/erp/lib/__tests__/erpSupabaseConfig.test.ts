import { describe, expect, it } from 'vitest';
import { isErpSupabaseConfigured } from '../../../lib/erpSupabaseConfig';

const hosted = 'https://bmhzbdmnjmukldfxjkkq.supabase.co';
const contabo = 'https://carzix-api-185-217-126-247.nip.io';
const key = 'test-public-key';

describe('CARZIX database origin guard', () => {
  it.each([hosted, contabo, hosted + '/', contabo + '/'])(
    'allows the exact approved production origin %s',
    (url) => expect(isErpSupabaseConfigured(url, key, true)).toBe(true),
  );

  it.each([
    'https://another-project.supabase.co',
    'http://carzix-api-185-217-126-247.nip.io',
    contabo + '.example.org',
    contabo + '/rest/v1',
    contabo + '?unexpected=1',
    contabo + '@example.org',
  ])('rejects unapproved production URL %s', (url) => {
    expect(isErpSupabaseConfigured(url, key, true)).toBe(false);
  });

  it('fails closed when either required variable is missing', () => {
    expect(isErpSupabaseConfigured(undefined, key, true)).toBe(false);
    expect(isErpSupabaseConfigured(contabo, undefined, true)).toBe(false);
    expect(isErpSupabaseConfigured(contabo, '', true)).toBe(false);
  });

  it('preserves local development behavior', () => {
    expect(isErpSupabaseConfigured('http://localhost:54321', key, false)).toBe(true);
    expect(isErpSupabaseConfigured('http://localhost:54321', undefined, false)).toBe(false);
  });
});
