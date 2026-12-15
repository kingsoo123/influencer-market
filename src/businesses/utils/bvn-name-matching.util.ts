export type BvnContactCandidate = {
  id: string;
  firstName: string;
  lastName: string;
};

export type BvnLegalName = {
  firstName: string;
  middleName?: string | null;
  lastName: string;
};

function normalizeNamePart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeName(value: string): string[] {
  return normalizeNamePart(value)
    .split(' ')
    .filter(Boolean);
}

export function contactMatchesBvnName(
  contact: BvnContactCandidate,
  bvnName: BvnLegalName,
): boolean {
  const contactFirst = normalizeNamePart(contact.firstName);
  const contactLast = normalizeNamePart(contact.lastName);

  if (!contactFirst || !contactLast) {
    return false;
  }

  const bvnTokens = tokenizeName(
    [bvnName.firstName, bvnName.middleName, bvnName.lastName]
      .filter(Boolean)
      .join(' '),
  );

  if (bvnTokens.length === 0) {
    return false;
  }

  const bvnTokenSet = new Set(bvnTokens);
  return bvnTokenSet.has(contactFirst) && bvnTokenSet.has(contactLast);
}

export function matchBvnNameToContacts(
  bvnName: BvnLegalName,
  contacts: BvnContactCandidate[],
): string | null {
  for (const contact of contacts) {
    if (contactMatchesBvnName(contact, bvnName)) {
      return contact.id;
    }
  }

  return null;
}

export function formatBvnHolderName(bvnName: BvnLegalName): string {
  return [bvnName.firstName, bvnName.middleName, bvnName.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
}

export function buildBvnContactMismatchMessage(
  bvnHolderName: string | null,
): string {
  const intro = bvnHolderName
    ? `This BVN is registered to ${bvnHolderName}. That name is not on your company contact list, so we cannot create a virtual account.`
    : `This BVN does not match any name on your company contact list, so we cannot create a virtual account.`;

  return `${intro} Is the BVN holder missing from your contacts? Add them under Company profile above, save your changes, then try again.`;
}
