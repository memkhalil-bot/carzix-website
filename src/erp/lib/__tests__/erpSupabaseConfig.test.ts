import { describe, expect, it } from 'vitest';
import { isErpSupabaseConfigured, shouldEnableVercelTelemetry } from '../../../lib/erpSupabaseConfig';

const hosted = 'https://bmhzbdmnjmukldfxjkkq.supabase.co';
const contabo = 'https://carzix-api-185-217-126-247.nip.io';
const permanent = 'https://api.carzix.qa';
const key = 'test-public-key';

describe('CARZIX database origin guard', () => {
  it.each([hosted, contabo, permanent, hosted + '/', contabo + '/', permanent + '/'])(
    'allows the exact approved production origin %s',
    (url) => expect(isErpSupabaseConfigured(url, key, true)).toBe(true),
  );

  it.each([
    'https://another-project.supabase.co',
    'http://api.carzix.qa',
    permanent + '.example.org',
    permanent + '/rest/v1',
    permanent + '?query=unexpected',
    permanent + '@example.org',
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

describe('Vercel telemetry during CARZIX migration', () => {
  it.each([hosted, hosted + '/'])('keeps hosted production telemetry enabled for %s', (url) => {
    expect(shouldEnableVercelTelemetry(url, true)).toBe(true);
  });

  it.each([contabo, contabo + '/', permanent, permanent + '/', undefined, '', hosted + '.example.org'])('disables telemetry for %s', (url) => {
    expect(shouldEnableVercelTelemetry(url, true)).toBe(false);
  });

  it('does not enable telemetry in development', () => {
    expect(shouldEnableVercelTelemetry(hosted, false)).toBe(false);
  });
});
