import { availableUpdate, checkForUpdate, compareVersions, parseRelease } from '../updates';

const mockSettings: Record<string, string | null> = {};
const mockFetch = jest.fn();

jest.mock('expo-constants', () => ({ expoConfig: { version: '0.2.1' } }));
jest.mock('../events', () => ({ emitDataChanged: jest.fn() }));
jest.mock('@/db/settings', () => ({
  getSetting: jest.fn(async (key: string) => mockSettings[key] ?? null),
  setSetting: jest.fn(async (key: string, value: string | null) => {
    mockSettings[key] = value;
  }),
}));

const release = (tag: string) => ({
  tag_name: tag,
  html_url: `https://github.com/x/releases/tag/${tag}`,
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://example.test/notes.txt' },
    { name: `tipotongue-${tag.slice(1)}.apk`, browser_download_url: `https://example.test/${tag}.apk` },
  ],
});

beforeEach(() => {
  for (const k of Object.keys(mockSettings)) delete mockSettings[k];
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
});

test('versions compare numerically, ignoring a leading v and suffixes', () => {
  expect(compareVersions('0.2.10', '0.2.9')).toBeGreaterThan(0);
  expect(compareVersions('v0.3.0', '0.2.1')).toBeGreaterThan(0);
  expect(compareVersions('0.2.1', '0.2.1')).toBe(0);
  expect(compareVersions('0.2', '0.2.0')).toBe(0);
  expect(compareVersions('0.0.0-dev', '0.2.1')).toBeLessThan(0);
});

test('a release gives its version, APK and page; drafts and pre-releases are ignored', () => {
  expect(parseRelease(release('v0.2.2'))).toEqual({
    version: '0.2.2',
    apkUrl: 'https://example.test/v0.2.2.apk',
    pageUrl: 'https://github.com/x/releases/tag/v0.2.2',
  });
  expect(parseRelease({ ...release('v0.2.2'), assets: [] })?.apkUrl).toBeNull();
  expect(parseRelease({ ...release('v0.3.0'), prerelease: true })).toBeNull();
  expect(parseRelease({})).toBeNull();
});

test('finds a newer release and remembers it', async () => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => release('v0.2.2') });
  expect((await checkForUpdate())?.version).toBe('0.2.2');
  expect((await availableUpdate())?.version).toBe('0.2.2');
});

test('the installed version or older is not an update', async () => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => release('v0.2.1') });
  expect(await checkForUpdate()).toBeNull();
});

test('checks at most once a day unless asked', async () => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => release('v0.2.2') });
  await checkForUpdate();
  await checkForUpdate();
  expect(mockFetch).toHaveBeenCalledTimes(1);
  await checkForUpdate(true);
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

test('network trouble is quiet in the background but reported when asked', async () => {
  mockFetch.mockRejectedValue(new Error('offline'));
  expect(await checkForUpdate()).toBeNull();
  await expect(checkForUpdate(true)).rejects.toThrow('offline');
  mockFetch.mockResolvedValue({ ok: false, status: 403 });
  await expect(checkForUpdate(true)).rejects.toThrow('403');
});
