import { displayTitle, initials } from '../display';
import { linkUrl } from '../links';

const today = '2026-12-06';
const base = { created_at: '2026-12-05T18:00:00.000Z' };

describe('displayTitle fallback', () => {
  it('prefers name with description as subtitle', () => {
    expect(displayTitle({ ...base, name: 'Veronika', description: 'Tattoos, e-bike' }, today)).toEqual({
      title: 'Veronika',
      subtitle: 'Tattoos, e-bike',
      from: 'name',
    });
  });

  it('uses the met line as subtitle when there is no description', () => {
    expect(displayTitle({ ...base, name: 'John', met_on: '2025-04-27', met_place: 'RLC' }, today)).toEqual({
      title: 'John',
      subtitle: 'Met Apr 27, 2025 · RLC',
      from: 'name',
    });
  });

  it('falls back to description', () => {
    expect(displayTitle({ ...base, description: 'Blonde kid, UK Cruise' }, today).title).toBe('Blonde kid, UK Cruise');
  });

  it('falls back to met info, approximate dates included', () => {
    expect(displayTitle({ ...base, met_on: '2026-12-05', met_place: 'Orlando' }, today).title).toBe(
      'Met Dec 5 · Orlando',
    );
    expect(displayTitle({ ...base, met_on: '2025-04-01', met_on_approx: 1 }, today).title).toBe('Met ~Apr 2025');
  });

  it('falls back to tag, then Unnamed', () => {
    expect(displayTitle({ ...base, first_tag: 'RLC' }, today).title).toBe('RLC · Dec 5');
    expect(displayTitle({ ...base, name: '   ' }, today).title).toBe('Unnamed · Dec 5');
  });
});

describe('initials', () => {
  it('takes first and last word', () => {
    expect(initials('Gavin Anderson')).toBe('GA');
    expect(initials('veronika')).toBe('V');
    expect(initials('  ')).toBeNull();
    expect(initials(null)).toBeNull();
  });
});

describe('linkUrl', () => {
  it('builds profile URLs from handles', () => {
    expect(linkUrl('instagram', '@someone')).toBe('https://instagram.com/someone');
    expect(linkUrl('bluesky', 'me.bsky.social')).toBe('https://bsky.app/profile/me.bsky.social');
    expect(linkUrl('mastodon', '@me@mastodon.social')).toBe('https://mastodon.social/@me');
    expect(linkUrl('phone', '(555) 123-4567')).toBe('tel:5551234567');
  });

  it('passes full URLs through and rejects unusable values', () => {
    expect(linkUrl('facebook', 'https://facebook.com/profile.php?id=1')).toBe('https://facebook.com/profile.php?id=1');
    expect(linkUrl('mastodon', 'justaname')).toBeNull();
    expect(linkUrl('other', 'something')).toBeNull();
  });
});
