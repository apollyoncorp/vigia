/**
 * Which entry of the public breach lists a source of LeakCheck is. Two questions with different
 * costs: "may this be a sensitive breach?" is answered generously, because a miss would show it,
 * and "is this the same breach, so that its name can be shown?" strictly.
 */
export interface ListedBreach {
  list: 'xposedornot' | 'hibp';
  id: string;
  /** Other spellings of the name. */
  names: string[];
  domain: string;
  /** null when the list gives no date. */
  year: number | null;
  sensitive: boolean;
  /** false when the list asks not to have the breach looked up. */
  searchable: boolean;
  passwords: boolean;
}

/** Second levels under a country code, which are not the name of a site. */
const SECOND_LEVEL = new Set(['com', 'co', 'net', 'org', 'gov', 'edu']);

/** Adult and dating sites that neither public list marks as sensitive. Checked on 2026-12-26. */
const ALSO_SENSITIVE = ['myvidster.com', 'knuddels.de'];

export const plain = (text: string): string =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');

export function domainOf(text: string): string | null {
  const value = text
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toLowerCase();
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(value) ? value.replace(/^www\./, '') : null;
}

/** "craftrise.com.tr" and "craftrise.net" are both "craftrise". */
function siteName(domain: string): string {
  const labels = domain.split('.').slice(0, -1);
  if (labels.length > 1 && SECOND_LEVEL.has(labels.at(-1) as string)) labels.pop();
  return plain(labels.at(-1) ?? '');
}

const under = (a: string, b: string) => a === b || a.endsWith(`.${b}`);

export class BreachIndex {
  private readonly sensitiveNames = new Set<string>();
  private readonly sensitiveDomains: string[] = [];
  private readonly openNames = new Map<string, ListedBreach[]>();
  private readonly openDomains = new Map<string, ListedBreach[]>();

  constructor(entries: ListedBreach[]) {
    for (const entry of entries) {
      const names = entry.names.map(plain).filter(Boolean);
      if (entry.sensitive) {
        for (const name of names) this.sensitiveNames.add(name);
        if (entry.domain) {
          this.sensitiveDomains.push(entry.domain);
          this.sensitiveNames.add(plain(entry.domain));
          this.sensitiveNames.add(siteName(entry.domain));
        }
      } else if (entry.searchable) {
        for (const name of names) add(this.openNames, name, entry);
        if (entry.domain) add(this.openDomains, entry.domain, entry);
      }
    }
    for (const domain of ALSO_SENSITIVE) {
      this.sensitiveDomains.push(domain);
      this.sensitiveNames.add(plain(domain));
      this.sensitiveNames.add(siteName(domain));
    }
    this.sensitiveNames.delete('');
  }

  isSensitive(source: string): boolean {
    // Some sources name two sites, as in "CouponMom / ArmorGames".
    return source.split('/').some((part) => {
      const name = plain(part);
      // "SecretClub2015" is the site and the year of the breach.
      if ([name, name.replace(/(19|20)\d\d$/, '')].some((n) => this.sensitiveNames.has(n)))
        return true;
      const domain = domainOf(part);
      if (domain === null) return false;
      return (
        this.sensitiveNames.has(siteName(domain)) ||
        this.sensitiveDomains.some((other) => under(domain, other) || under(other, domain))
      );
    });
  }

  /** The entries that are certainly this source, none of them sensitive. */
  find(source: string): ListedBreach[] {
    const domain = domainOf(source);
    const found = new Set([
      ...((domain && this.openDomains.get(domain)) || []),
      ...(this.openNames.get(plain(source)) ?? []),
    ]);
    if (domain) {
      // "Site.com" is the entry "Site", unless the entry is about another domain.
      for (const entry of this.openNames.get(siteName(domain)) ?? []) {
        if (entry.domain === '' || entry.domain === domain) found.add(entry);
      }
    }
    return [...found];
  }
}

function add(map: Map<string, ListedBreach[]>, key: string, entry: ListedBreach): void {
  const list = map.get(key);
  if (list) list.push(entry);
  else map.set(key, [entry]);
}
