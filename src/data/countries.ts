export interface Country {
  name: string;
  slug: string;
  code: string;
}

export const COUNTRIES: Country[] = [
  { name: "India", slug: "india", code: "IN" },
  { name: "United States", slug: "united-states", code: "US" },
  { name: "China", slug: "china", code: "CN" },
  { name: "Japan", slug: "japan", code: "JP" },
  { name: "South Korea", slug: "south-korea", code: "KR" },
  { name: "United Kingdom", slug: "united-kingdom", code: "GB" },
  { name: "Germany", slug: "germany", code: "DE" },
  { name: "France", slug: "france", code: "FR" },
  { name: "Netherlands", slug: "netherlands", code: "NL" },
  { name: "Switzerland", slug: "switzerland", code: "CH" },
  { name: "Australia", slug: "australia", code: "AU" },
  { name: "Canada", slug: "canada", code: "CA" },
  { name: "Singapore", slug: "singapore", code: "SG" },
];
