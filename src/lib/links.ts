export const LINK_KINDS = [
  'phone',
  'email',
  'instagram',
  'facebook',
  'linkedin',
  'x',
  'bluesky',
  'mastodon',
  'github',
  'website',
  'other',
] as const;

export type LinkKind = (typeof LINK_KINDS)[number];

export const LINK_LABELS: Record<LinkKind, string> = {
  phone: 'Phone',
  email: 'Email',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  x: 'X',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  github: 'GitHub',
  website: 'Website',
  other: 'Other',
};

const isUrl = (v: string) => /^https?:\/\//i.test(v);
const handle = (v: string) => v.trim().replace(/^@/, '');

/** URL that opens the link, or null if it can't be opened. */
export function linkUrl(kind: LinkKind, raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (kind === 'phone') return `tel:${value.replace(/[^\d+]/g, '')}`;
  if (kind === 'email') return `mailto:${value}`;
  if (isUrl(value)) return value;

  switch (kind) {
    case 'instagram':
      return `https://instagram.com/${handle(value)}`;
    case 'linkedin':
      return `https://linkedin.com/in/${handle(value)}`;
    case 'x':
      return `https://x.com/${handle(value)}`;
    case 'bluesky':
      return `https://bsky.app/profile/${handle(value)}`;
    case 'github':
      return `https://github.com/${handle(value)}`;
    case 'facebook':
      return `https://facebook.com/${handle(value)}`;
    case 'mastodon': {
      // @user@instance or user@instance
      const m = handle(value).match(/^([^@]+)@(.+)$/);
      return m ? `https://${m[2]}/@${m[1]}` : null;
    }
    case 'website':
      return `https://${value}`;
    default:
      return null;
  }
}
