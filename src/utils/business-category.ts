export const BUSINESS_CATEGORY_OPTIONS = [
  'Salon & Beauty',
  'Restaurant/Cafe',
  'Doctor/Clinic',
  'Spa/Wellness',
  'Fitness',
  'Education/Coaching',
  'Auto Services',
  'Other',
] as const;

export type BusinessCategory = typeof BUSINESS_CATEGORY_OPTIONS[number];

const categoryAliases: Record<BusinessCategory, string[]> = {
  'Salon & Beauty': ['salon', 'beauty', 'beauty parlour', 'beauty parlor', 'salon and beauty', 'salon and beauty parlour', 'salon and beauty parlor', 'salon beauty parlour', 'salon beauty parlor'],
  'Restaurant/Cafe': ['restaurant', 'restaurants', 'cafe', 'café', 'restaurant cafe', 'restaurant and cafe', 'food'],
  'Doctor/Clinic': ['doctor', 'doctors', 'clinic', 'medical', 'healthcare', 'doctor clinic', 'doctors clinic'],
  'Spa/Wellness': ['spa', 'wellness', 'spa wellness'],
  Fitness: ['fitness', 'gym', 'yoga'],
  'Education/Coaching': ['education', 'coaching', 'tutoring', 'education coaching'],
  'Auto Services': ['auto', 'automotive', 'car service', 'auto services'],
  Other: ['other'],
};

function normalized(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ');
}

export function getBusinessCategory(value: string | null | undefined): BusinessCategory {
  const search = normalized(value ?? '');
  return BUSINESS_CATEGORY_OPTIONS.find((category) =>
    normalized(category) === search || categoryAliases[category].some((alias) => normalized(alias) === search),
  ) ?? 'Other';
}

export function getCategoryCopy(value: string | null | undefined) {
  const category = getBusinessCategory(value);
  if (category === 'Restaurant/Cafe') {
    return {
      collectionSingular: 'menu item',
      collectionPlural: 'Menu',
      bookingSingular: 'reservation',
      presets: ['Masala dosa', 'Paneer tikka', 'Veg thali', 'Coffee'],
    };
  }
  if (category === 'Doctor/Clinic') {
    return {
      collectionSingular: 'appointment type',
      collectionPlural: 'Treatments & visits',
      bookingSingular: 'appointment',
      presets: ['Consultation', 'Follow-up visit', 'Dental check-up', 'Skin consultation'],
    };
  }
  if (category === 'Spa/Wellness') {
    return {
      collectionSingular: 'treatment',
      collectionPlural: 'Treatments',
      bookingSingular: 'appointment',
      presets: ['Relaxation massage', 'Body scrub', 'Aromatherapy', 'Wellness consultation'],
    };
  }
  if (category === 'Fitness') {
    return {
      collectionSingular: 'session',
      collectionPlural: 'Sessions',
      bookingSingular: 'session',
      presets: ['Personal training', 'Yoga session', 'Fitness assessment', 'Group class'],
    };
  }
  if (category === 'Education/Coaching') {
    return {
      collectionSingular: 'class',
      collectionPlural: 'Classes',
      bookingSingular: 'class',
      presets: ['Trial class', 'One-to-one lesson', 'Group lesson', 'Study consultation'],
    };
  }
  if (category === 'Auto Services') {
    return {
      collectionSingular: 'service',
      collectionPlural: 'Auto services',
      bookingSingular: 'service appointment',
      presets: ['Oil change', 'Vehicle inspection', 'Car wash', 'Repair consultation'],
    };
  }
  if (category === 'Salon & Beauty') {
    return {
      collectionSingular: 'service',
      collectionPlural: 'Services',
      bookingSingular: 'appointment',
      presets: ['Haircut', 'Shaving', 'Hair wash', 'Facial', 'Hair coloring', 'Bridal makeup'],
    };
  }
  return {
    collectionSingular: 'service',
    collectionPlural: 'Services',
    bookingSingular: 'appointment',
    presets: ['Consultation', 'Standard service', 'Follow-up'],
  };
}

export function addDaysToDateKey(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
