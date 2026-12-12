/**
 * Every bit of audience wording in one place, keyed by household type.
 * Components never say "partner", "family" or "housemates" directly.
 */

export type HouseholdType = 'couple' | 'family' | 'housemates'

export const HOUSEHOLD_TYPES: HouseholdType[] = ['couple', 'family', 'housemates']

export interface Copy {
  /** shown in the type picker */
  typeLabel: string
  typeHint: string
  /** "the others" in this household, lower case: partner, family, housemates */
  others: string
  /** the group as a whole: family, house */
  group: string
  /** before sign in, where no type is known */
  tagline: string
  /** onboarding */
  onboardingHint: string
  defaultCalendarName: string
  /** settings */
  peopleHint: string
  inviteHeading: string
  inviteHint: string
  shareText: (origin: string, code: string) => string
  whosHomeLabel: string
  whosHomeHint: string
  gratitudeShareLabel: string
  gratitudeShareHint: string
  gratitudeIntro: string
  gratitudeDayHint: string
  /** day sheet person label for a shared gratitude entry when the person is unknown */
  otherPerson: string
  /** empty states */
  noPlans: string
  noRosters: string
  noPeople: string
  /** visibility hint for the busy option */
  busyHint: string
}

const shareTextFor = (code: string, origin: string) =>
  `Join our SwingCal calendar. Open ${origin}, create an account, choose "Join with an invite code" and enter ${code}`

const coupleAndFamily = {
  others: 'partner',
  tagline: 'The shared calendar for shift and FIFO families',
  shareText: (origin: string, code: string) => shareTextFor(code, origin),
  whosHomeLabel: "Who's home",
  gratitudeShareLabel: 'Share with my partner',
  gratitudeShareHint: 'They can read your two things on each day',
  gratitudeIntro: 'Each evening SwingCal asks for two things you were grateful for. Entries are private unless you choose to share them with your partner.',
  gratitudeDayHint: 'Your two things, plus your partner\'s if they share.',
  otherPerson: 'Partner',
  noPlans: 'Nothing planned yet. Tap a day to add something.',
  noRosters: 'No rosters yet. Set one up for a person in Settings to colour the year.',
  noPeople: 'Add people in Settings to roster their shifts.',
  busyHint: 'Others see "Busy", the time and whose it is',
}

export const COPY: Record<HouseholdType, Copy> = {
  couple: {
    ...coupleAndFamily,
    typeLabel: 'Couple',
    typeHint: 'Just the two of you',
    group: 'family',
    onboardingHint: 'One calendar per couple. Start a new one, or join the one your partner already made.',
    defaultCalendarName: 'Our calendar',
    peopleHint: 'Each person can have a roster. People with a login are you and your partner; anyone else is someone you keep track of.',
    inviteHeading: 'Invite your partner',
    inviteHint: 'They create their own login, then choose "Join with an invite code" and enter this code.',
    whosHomeHint: 'A two week strip of who is on days, nights, off or on leave.',
  },
  family: {
    ...coupleAndFamily,
    typeLabel: 'Family',
    typeHint: 'Partners and kids',
    group: 'family',
    onboardingHint: 'One calendar per family. Start a new one, or join the one your partner already made.',
    defaultCalendarName: 'Our family calendar',
    peopleHint: 'Each person can have a roster. People with a login are your partners; the rest are family members you track for them.',
    inviteHeading: 'Invite your partner',
    inviteHint: 'They create their own login, then choose "Join with an invite code" and enter this code.',
    whosHomeHint: 'A two week strip of who is on days, nights, off or on leave.',
  },
  housemates: {
    typeLabel: 'Housemates',
    typeHint: 'A share house',
    others: 'housemates',
    group: 'house',
    tagline: 'The shared calendar for shift workers and share houses',
    onboardingHint: 'One calendar per house. Start a new one, or join the one a housemate already made.',
    defaultCalendarName: 'Our house',
    peopleHint: 'Each housemate can have a roster. People with a login manage their own plans; add anyone else you want to keep track of.',
    inviteHeading: 'Invite your housemates',
    inviteHint: 'Each housemate creates their own login, then chooses "Join with an invite code" and enters this code. Up to six logins per house.',
    shareText: (origin, code) => `Join our house calendar on SwingCal. Open ${origin}, create an account, choose "Join with an invite code" and enter ${code}`,
    whosHomeLabel: "Who's home",
    whosHomeHint: 'A two week strip of which housemates are on days, nights, off or away.',
    gratitudeShareLabel: 'Share with the house',
    gratitudeShareHint: 'Your housemates can read your two things on each day',
    gratitudeIntro: 'Each evening SwingCal asks for two things you were grateful for. Entries are private unless you choose to share them with the house.',
    gratitudeDayHint: 'Your two things, plus any housemate who shares.',
    otherPerson: 'Housemate',
    noPlans: 'Nothing planned yet. Tap a day to add something for the house.',
    noRosters: 'No rosters yet. Set one up for a housemate in Settings to colour the year.',
    noPeople: 'Add housemates in Settings to roster their shifts.',
    busyHint: 'Housemates see "Busy", the time and whose it is',
  },
}

/** Copy for a type, or the family wording when no household is known yet. */
export function copyFor(type: HouseholdType | null | undefined): Copy {
  return COPY[type ?? 'family']
}

export function isHouseholdType(x: unknown): x is HouseholdType {
  return x === 'couple' || x === 'family' || x === 'housemates'
}

/** Default for the who's home strip when the user has not chosen. */
export function whosHomeDefault(type: HouseholdType): boolean {
  return type === 'housemates'
}
