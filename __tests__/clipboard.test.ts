import { expect, it, vi } from 'vitest';
import { setStringAsync } from 'expo-clipboard';
import { copyText } from '../src/utils/clipboard';

vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));

it('only confirms a successful clipboard write', async () => {
  vi.mocked(setStringAsync).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect(await copyText('test reminder')).toBe(true);
  expect(setStringAsync).toHaveBeenCalledWith('test reminder');
  expect(await copyText('test code')).toBe(false);
});

it('reports a denied clipboard write without an unhandled rejection', async () => {
  vi.mocked(setStringAsync).mockRejectedValueOnce(new Error('Permission denied'));
  expect(await copyText('test code')).toBe(false);
});
