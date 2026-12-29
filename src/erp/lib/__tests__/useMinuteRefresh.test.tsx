import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REFRESH_INTERVAL_MS,useMinuteRefresh } from '../useMinuteRefresh';
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
describe('minute refresh',()=>{
 it('refreshes immediately and each minute, with cleanup on unmount',async()=>{
  vi.useFakeTimers();
  vi.spyOn(document,'hidden','get').mockReturnValue(false);
  const load=vi.fn().mockResolvedValue(undefined);
  const {unmount}=renderHook(()=>useMinuteRefresh(load));
  await act(async()=>{});
  expect(load).toHaveBeenCalledTimes(1);
  await act(async()=>{await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);});
  expect(load).toHaveBeenCalledTimes(2);
  unmount();
  await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);
  expect(load).toHaveBeenCalledTimes(2);
 });
 it('catches up on return to the tab and never overlaps requests',async()=>{
  vi.useFakeTimers();
  const visibility=vi.spyOn(document,'hidden','get').mockReturnValue(false);
  let release!:()=>void;
  const load=vi.fn().mockImplementationOnce(()=>new Promise<void>(r=>{release=r;})).mockResolvedValue(undefined);
  renderHook(()=>useMinuteRefresh(load));
  await act(async()=>{await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);});
  expect(load).toHaveBeenCalledTimes(1);
  await act(async()=>{release();});
  visibility.mockReturnValue(true);
  await act(async()=>{await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);});
  expect(load).toHaveBeenCalledTimes(1);
  visibility.mockReturnValue(false);
  await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));});
  expect(load).toHaveBeenCalledTimes(2);
 });
});
