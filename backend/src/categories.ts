const LABELS: Record<string, string> = {
  museum: 'музей',
  gallery: 'галерея',
  artwork: 'арт-об\'єкт',
  attraction: 'атракція',
  theme_park: 'парк розваг',
  zoo: 'зоопарк',
  viewpoint: 'оглядовий майданчик',
  hotel: 'готель',
  hostel: 'хостел',
  guest_house: 'гостьовий будинок',
  camp_site: 'кемпінг',
  castle: 'замок',
  ruins: 'руїни',
  monument: 'пам\'ятник',
  memorial: 'меморіал',
  archaeological_site: 'археологічна пам\'ятка',
  fort: 'фортеця',
  manor: 'садиба',
  palace: 'палац',
  church: 'храм',
  cathedral: 'собор',
  monastery: 'монастир',
  chapel: 'каплиця',
  synagogue: 'синагога',
  mosque: 'мечеть',
  place_of_worship: 'храм',
  restaurant: 'ресторан',
  cafe: 'кав\'ярня',
  bar: 'бар',
  pub: 'паб',
  fast_food: 'фастфуд',
  park: 'парк',
  garden: 'сад',
  nature_reserve: 'заповідник',
  beach: 'пляж',
  peak: 'вершина',
  island: 'острів',
  cave: 'печера',
  spring: 'джерело',
  theatre: 'театр',
  cinema: 'кінотеатр',
  arts_centre: 'артцентр',
  library: 'бібліотека',
  university: 'університет',
  fountain: 'фонтан',
  square: 'площа',
  marketplace: 'ринок',
  townhall: 'ратуша',
  historic: 'історичне місце',
  tourism: 'туристичне місце',
  amenity: 'заклад',
  leisure: 'дозвілля',
  natural: 'природа',
  building: 'будівля',
};

const SKIP_CLASS = new Set([
  'highway',
  'railway',
  'aeroway',
  'boundary',
  'landuse',
  'place',
  'waterway',
  'office',
  'military',
]);

const JUNK_NAME =
  /^(бмп|бтр|ісу?-?|т-\d|зіс|зис|д-\d|2с\d|азг|вав-|бм-\d|мл-\d|м-\d{2}|а-\d{2}|су-\d|автомоб)/i;

export function isJunkPlaceName(name?: string): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  if (JUNK_NAME.test(trimmed)) return true;
  if (/макет під/i.test(trimmed)) return true;
  return false;
}

export function isLandmarkName(name: string): boolean {
  return /собор|лавр|музей|театр|площа|ворота|замок|палац|ратуш|галере|парк|кірха|мечеть|синагог/i.test(name);
}

export function isUsefulPlace(
  osmClass?: string,
  osmType?: string,
  name?: string,
  extra?: Record<string, string>,
): boolean {
  if (isJunkPlaceName(name)) return false;
  if (osmType === 'memorial' || extra?.historic === 'memorial') {
    if (!name || !/пам.?ят|музей|собор|лавр|геро/i.test(name)) return false;
  }
  if (!osmClass) return true;
  if (SKIP_CLASS.has(osmClass)) return false;
  if (osmClass === 'amenity' && osmType && ['parking', 'toilets', 'bench', 'waste_basket', 'atm'].includes(osmType)) {
    return false;
  }
  return true;
}

export function categoryLabel(osmClass?: string, osmType?: string, extra?: Record<string, string>): string {
  const fromExtra = extra?.tourism || extra?.historic || extra?.amenity || extra?.leisure;
  if (fromExtra && LABELS[fromExtra]) return LABELS[fromExtra];
  if (osmType && LABELS[osmType]) return LABELS[osmType];
  if (osmClass && LABELS[osmClass]) return LABELS[osmClass];
  return osmType || osmClass || 'місце';
}

export function toRating(importance?: number, hasPhoto = false, extractLen = 0): number | null {
  if (importance != null && Number.isFinite(importance)) {
    const value = 1.4 + importance * 5.2;
    return Math.round(Math.min(5, Math.max(1, value)) * 10) / 10;
  }

  if (!hasPhoto && extractLen < 80) return null;

  let score = 3.1;
  if (hasPhoto) score += 0.6;
  if (extractLen > 280) score += 0.5;
  if (extractLen > 700) score += 0.4;
  return Math.round(Math.min(5, score) * 10) / 10;
}
