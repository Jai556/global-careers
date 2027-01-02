import type { DisplayCurrency } from '@/lib/currency';

export type LatLon = readonly [lat: number, lon: number];

/** Marker position and clock for each hiring country, keyed by the slug in data/countries. */
export const COUNTRY_PLACES: Record<string, { at: LatLon; timeZone: string }> = {
  india: { at: [20.6, 78.9], timeZone: 'Asia/Kolkata' },
  'united-states': { at: [39.1, -94.6], timeZone: 'America/New_York' },
  china: { at: [34.3, 108.9], timeZone: 'Asia/Shanghai' },
  japan: { at: [35.7, 139.7], timeZone: 'Asia/Tokyo' },
  'south-korea': { at: [37.6, 127], timeZone: 'Asia/Seoul' },
  'united-kingdom': { at: [51.5, -0.1], timeZone: 'Europe/London' },
  germany: { at: [52.5, 13.4], timeZone: 'Europe/Berlin' },
  france: { at: [48.9, 2.4], timeZone: 'Europe/Paris' },
  netherlands: { at: [52.4, 4.9], timeZone: 'Europe/Amsterdam' },
  switzerland: { at: [47.4, 8.5], timeZone: 'Europe/Zurich' },
  australia: { at: [-33.9, 151.2], timeZone: 'Australia/Sydney' },
  canada: { at: [43.7, -79.4], timeZone: 'America/Toronto' },
  singapore: { at: [1.35, 103.8], timeZone: 'Asia/Singapore' }
};

const CITY_PLACES: Record<string, LatLon> = {
  bengaluru: [12.97, 77.59], bangalore: [12.97, 77.59], hyderabad: [17.39, 78.49], mumbai: [19.08, 72.88],
  pune: [18.52, 73.86], chennai: [13.08, 80.27], delhi: [28.61, 77.21], gurugram: [28.46, 77.03],
  gurgaon: [28.46, 77.03], noida: [28.54, 77.39], kolkata: [22.57, 88.36], ahmedabad: [23.02, 72.57],
  'new york': [40.71, -74.01], 'san francisco': [37.77, -122.42], 'palo alto': [37.44, -122.14],
  'mountain view': [37.39, -122.08], 'san jose': [37.34, -121.89], seattle: [47.61, -122.33],
  austin: [30.27, -97.74], boston: [42.36, -71.06], chicago: [41.88, -87.63], 'los angeles': [34.05, -118.24],
  denver: [39.74, -104.99], atlanta: [33.75, -84.39], miami: [25.76, -80.19],
  beijing: [39.9, 116.4], shanghai: [31.23, 121.47], shenzhen: [22.54, 114.06], hangzhou: [30.27, 120.16],
  guangzhou: [23.13, 113.26], tokyo: [35.68, 139.69], osaka: [34.69, 135.5], seoul: [37.57, 126.98],
  london: [51.51, -0.13], manchester: [53.48, -2.24], edinburgh: [55.95, -3.19], bristol: [51.45, -2.59],
  berlin: [52.52, 13.41], munich: [48.14, 11.58], münchen: [48.14, 11.58], hamburg: [53.55, 9.99],
  frankfurt: [50.11, 8.68], cologne: [50.94, 6.96], stuttgart: [48.78, 9.18], paris: [48.86, 2.35],
  lyon: [45.76, 4.84], amsterdam: [52.37, 4.9], rotterdam: [51.92, 4.48], utrecht: [52.09, 5.12],
  eindhoven: [51.44, 5.48], zurich: [47.38, 8.54], zürich: [47.38, 8.54], geneva: [46.2, 6.14],
  lausanne: [46.52, 6.63], sydney: [-33.87, 151.21], melbourne: [-37.81, 144.96], brisbane: [-27.47, 153.03],
  perth: [-31.95, 115.86], canberra: [-35.28, 149.13], toronto: [43.65, -79.38], vancouver: [49.28, -123.12],
  montreal: [45.5, -73.57], ottawa: [45.42, -75.7], calgary: [51.05, -114.07], singapore: [1.35, 103.82]
};

/**
 * Places a job at its city when we know where that is. Otherwise it sits on the country marker
 * and is labelled with the country alone, so a pin never claims a city it is not on.
 */
export function locateJob(city: string, country: { name: string; slug: string }): { at: LatLon; place: string } | null {
  const key = city.toLowerCase();
  const remote = key.includes('remote');
  const known = remote ? undefined : Object.keys(CITY_PLACES).find(name => key.includes(name));
  if (known) {
    const name = known.replace(/(^|\s)\S/g, letter => letter.toUpperCase());
    return { at: CITY_PLACES[known], place: name === country.name ? name : `${name}, ${country.name}` };
  }
  const hub = COUNTRY_PLACES[country.slug];
  return hub ? { at: hub.at, place: remote ? `Remote, ${country.name}` : country.name } : null;
}

/** Longitude the camera opens on, chosen so the nearest hiring countries are in view. */
export const OPENING_LON: Record<DisplayCurrency, number> = {
  INR: 112, USD: -84, EUR: 14, GBP: 10, SGD: 112, CAD: -84, AUD: 132, ORIGINAL: 112
};

// Hiring cities sit much further north in Europe and America than in Asia and Australia.
const CAMERA_TILTS = [[-180, -0.6], [-130, -0.38], [-75, -0.36], [10, -0.3], [75, -0.58], [112, -0.74], [140, -0.84], [180, -0.6]] as const;

/** Camera latitude in radians for a longitude in radians, easing between regions as the globe turns. */
export function cameraTilt(lon: number): number {
  const deg = ((((lon * 180) / Math.PI + 180) % 360) + 360) % 360 - 180;
  const next = Math.max(1, CAMERA_TILTS.findIndex(([at]) => at >= deg));
  const [fromLon, fromTilt] = CAMERA_TILTS[next - 1];
  const [toLon, toTilt] = CAMERA_TILTS[next];
  const f = (1 - Math.cos(((deg - fromLon) / (toLon - fromLon)) * Math.PI)) / 2;
  return fromTilt + (toTilt - fromTilt) * f;
}

/** Light trails leave from the region whose currency the visitor is reading in. */
export const ORIGIN_BY_CURRENCY: Record<DisplayCurrency, LatLon> = {
  INR: COUNTRY_PLACES.india.at,
  USD: COUNTRY_PLACES['united-states'].at,
  EUR: COUNTRY_PLACES.germany.at,
  GBP: COUNTRY_PLACES['united-kingdom'].at,
  SGD: COUNTRY_PLACES.singapore.at,
  CAD: COUNTRY_PLACES.canada.at,
  AUD: COUNTRY_PLACES.australia.at,
  ORIGINAL: COUNTRY_PLACES.india.at
};
