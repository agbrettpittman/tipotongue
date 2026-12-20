import Constants from 'expo-constants';

import { getSetting, setSetting } from '@/db/settings';

import { emitDataChanged } from './events';

const LATEST_RELEASE = 'https://api.github.com/repos/agbrettpittman/tipotongue/releases/latest';
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

export type Release = { version: string; apkUrl: string | null; pageUrl: string };

export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

function parts(version: string): number[] {
  return version
    .replace(/^v/, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((p) => parseInt(p, 10) || 0);
}

/** Positive when a is newer than b. Pre-release and build suffixes are ignored. */
export function compareVersions(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name?: string; browser_download_url?: string }[];
};

export function parseRelease(json: GitHubRelease): Release | null {
  if (!json.tag_name || !json.html_url || json.draft || json.prerelease) return null;
  const apk = json.assets?.find((a) => a.name?.endsWith('.apk') && a.browser_download_url);
  return { version: json.tag_name.replace(/^v/, ''), apkUrl: apk?.browser_download_url ?? null, pageUrl: json.html_url };
}

/** The newest release seen by the last check, if it's newer than this install. */
export async function availableUpdate(): Promise<Release | null> {
  const saved = await getSetting('update_latest');
  if (!saved) return null;
  try {
    const release = JSON.parse(saved) as Release;
    return compareVersions(release.version, currentVersion()) > 0 ? release : null;
  } catch {
    return null;
  }
}

/**
 * Asks GitHub for the latest release, at most once a day unless forced, and remembers it.
 * Returns the update if there is one. Throws on network errors only when forced.
 */
export async function checkForUpdate(force = false): Promise<Release | null> {
  if (!force) {
    const checkedAt = await getSetting('update_checked_at');
    if (checkedAt && Date.now() - Date.parse(checkedAt) < CHECK_EVERY_MS) return availableUpdate();
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(LATEST_RELEASE, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const release = parseRelease(await res.json());
    await setSetting('update_checked_at', new Date().toISOString());
    await setSetting('update_latest', release ? JSON.stringify(release) : null);
    emitDataChanged();
    return availableUpdate();
  } catch (e) {
    if (force) throw e;
    return availableUpdate();
  } finally {
    clearTimeout(timer);
  }
}
