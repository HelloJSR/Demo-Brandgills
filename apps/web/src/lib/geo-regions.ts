import { COUNTRY_OPTIONS } from "@/lib/currency";

// Country / state / city lookups for location filtering. Campaign and
// profile locations are free text (usually an OpenStreetMap address like
// "Bengaluru, Bangalore North, Karnataka, 560001, India"), so they are
// parsed here into an ISO country code, a state and a popular city.

/** Country → state → its popular cities. Countries not listed are filtered by country only. */
export const REGIONS: Record<string, Record<string, string[]>> = {
  IN: {
    "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati", "Nellore"],
    "Arunachal Pradesh": ["Itanagar", "Tawang", "Pasighat"],
    Assam: ["Guwahati", "Dibrugarh", "Silchar", "Jorhat"],
    Bihar: ["Patna", "Gaya", "Bhagalpur", "Muzaffarpur"],
    Chhattisgarh: ["Raipur", "Bhilai", "Bilaspur", "Korba"],
    Goa: ["Panaji", "Margao", "Vasco da Gama", "Mapusa"],
    Gujarat: ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar"],
    Haryana: ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal"],
    "Himachal Pradesh": ["Shimla", "Manali", "Dharamshala", "Solan"],
    Jharkhand: ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro"],
    Karnataka: ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Belagavi"],
    Kerala: ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur"],
    "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain"],
    Maharashtra: ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Aurangabad"],
    Manipur: ["Imphal"],
    Meghalaya: ["Shillong"],
    Mizoram: ["Aizawl"],
    Nagaland: ["Kohima", "Dimapur"],
    Odisha: ["Bhubaneswar", "Cuttack", "Puri", "Rourkela"],
    Punjab: ["Ludhiana", "Amritsar", "Jalandhar", "Mohali", "Patiala"],
    Rajasthan: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer"],
    Sikkim: ["Gangtok"],
    "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem"],
    Telangana: ["Hyderabad", "Warangal", "Karimnagar", "Nizamabad"],
    Tripura: ["Agartala"],
    "Uttar Pradesh": ["Lucknow", "Noida", "Ghaziabad", "Kanpur", "Agra", "Varanasi", "Prayagraj"],
    Uttarakhand: ["Dehradun", "Haridwar", "Rishikesh", "Nainital"],
    "West Bengal": ["Kolkata", "Howrah", "Siliguri", "Durgapur"],
    "Andaman and Nicobar Islands": ["Port Blair"],
    Chandigarh: ["Chandigarh"],
    "Dadra and Nagar Haveli and Daman and Diu": ["Daman", "Silvassa", "Diu"],
    Delhi: ["New Delhi", "Delhi"],
    "Jammu and Kashmir": ["Srinagar", "Jammu"],
    Ladakh: ["Leh", "Kargil"],
    Lakshadweep: ["Kavaratti"],
    Puducherry: ["Puducherry", "Karaikal"],
  },
  AE: {
    "Abu Dhabi": ["Abu Dhabi", "Al Ain", "Ruwais"],
    Dubai: ["Dubai", "Jebel Ali", "Hatta"],
    Sharjah: ["Sharjah", "Khor Fakkan", "Kalba"],
    Ajman: ["Ajman", "Masfout"],
    "Umm Al Quwain": ["Umm Al Quwain"],
    "Ras Al Khaimah": ["Ras Al Khaimah"],
    Fujairah: ["Fujairah", "Dibba"],
  },
  SA: {
    Riyadh: ["Riyadh", "Al Kharj"],
    Makkah: ["Jeddah", "Mecca", "Taif"],
    Madinah: ["Medina", "Yanbu"],
    "Eastern Province": ["Dammam", "Khobar", "Dhahran", "Jubail"],
    Asir: ["Abha", "Khamis Mushait"],
    Tabuk: ["Tabuk"],
    Qassim: ["Buraidah", "Unaizah"],
    Hail: ["Hail"],
    "Northern Borders": ["Arar"],
    Jazan: ["Jazan"],
    Najran: ["Najran"],
    "Al Bahah": ["Al Bahah"],
    "Al Jawf": ["Sakakah"],
  },
  GB: {
    England: ["London", "Manchester", "Birmingham", "Liverpool", "Leeds", "Bristol"],
    Scotland: ["Edinburgh", "Glasgow", "Aberdeen"],
    Wales: ["Cardiff", "Swansea"],
    "Northern Ireland": ["Belfast", "Derry"],
  },
  US: {
    Alabama: ["Montgomery", "Huntsville", "Birmingham"],
    Alaska: ["Anchorage", "Juneau"],
    Arizona: ["Phoenix", "Tucson", "Scottsdale"],
    Arkansas: ["Little Rock"],
    California: ["Los Angeles", "San Francisco", "San Diego", "San Jose"],
    Colorado: ["Denver", "Colorado Springs"],
    Connecticut: ["Hartford", "New Haven"],
    Delaware: ["Wilmington", "Dover"],
    "District of Columbia": ["Washington DC"],
    Florida: ["Miami", "Orlando", "Tampa", "Jacksonville"],
    Georgia: ["Atlanta", "Savannah"],
    Hawaii: ["Honolulu"],
    Idaho: ["Boise"],
    Illinois: ["Chicago", "Naperville"],
    Indiana: ["Indianapolis"],
    Iowa: ["Des Moines"],
    Kansas: ["Wichita", "Topeka"],
    Kentucky: ["Louisville", "Lexington"],
    Louisiana: ["New Orleans", "Baton Rouge"],
    Maine: ["Bangor"],
    Maryland: ["Baltimore", "Annapolis"],
    Massachusetts: ["Boston", "Cambridge"],
    Michigan: ["Detroit", "Grand Rapids"],
    Minnesota: ["Minneapolis", "Saint Paul"],
    Mississippi: ["Jackson"],
    Missouri: ["Kansas City", "St. Louis"],
    Montana: ["Billings"],
    Nebraska: ["Omaha"],
    Nevada: ["Las Vegas", "Reno"],
    "New Hampshire": ["Nashua"],
    "New Jersey": ["Newark", "Jersey City"],
    "New Mexico": ["Albuquerque", "Santa Fe"],
    "New York": ["New York City", "Buffalo"],
    "North Carolina": ["Charlotte", "Raleigh"],
    "North Dakota": ["Fargo"],
    Ohio: ["Columbus", "Cleveland", "Cincinnati"],
    Oklahoma: ["Oklahoma City", "Tulsa"],
    Oregon: ["Portland"],
    Pennsylvania: ["Philadelphia", "Pittsburgh"],
    "Rhode Island": ["Providence"],
    "South Carolina": ["Charleston", "Greenville"],
    "South Dakota": ["Sioux Falls"],
    Tennessee: ["Nashville", "Memphis"],
    Texas: ["Houston", "Dallas", "Austin", "San Antonio"],
    Utah: ["Salt Lake City"],
    Vermont: ["Burlington"],
    Virginia: ["Virginia Beach", "Richmond"],
    Washington: ["Seattle", "Spokane"],
    "West Virginia": ["Morgantown"],
    Wisconsin: ["Milwaukee", "Madison"],
    Wyoming: ["Cheyenne"],
  },
  CA: {
    Alberta: ["Calgary", "Edmonton"],
    "British Columbia": ["Vancouver", "Victoria"],
    Manitoba: ["Winnipeg"],
    "New Brunswick": ["Moncton", "Fredericton"],
    "Newfoundland and Labrador": ["St. John's"],
    "Nova Scotia": ["Halifax"],
    Ontario: ["Toronto", "Ottawa", "Mississauga", "Hamilton"],
    "Prince Edward Island": ["Charlottetown"],
    Quebec: ["Montreal", "Quebec City"],
    Saskatchewan: ["Saskatoon", "Regina"],
    "Northwest Territories": ["Yellowknife"],
    Nunavut: ["Iqaluit"],
    Yukon: ["Whitehorse"],
  },
  AU: {
    "New South Wales": ["Sydney", "Newcastle", "Wollongong"],
    Victoria: ["Melbourne", "Geelong"],
    Queensland: ["Brisbane", "Gold Coast", "Cairns"],
    "Western Australia": ["Perth"],
    "South Australia": ["Adelaide"],
    Tasmania: ["Hobart"],
    "Australian Capital Territory": ["Canberra"],
    "Northern Territory": ["Darwin"],
  },
  // Each country uses its own divisions: emirates, governorates, provinces, regions, Länder…
  QA: {
    Doha: ["Doha"],
    "Al Rayyan": ["Al Rayyan"],
    "Al Wakrah": ["Al Wakrah", "Mesaieed"],
    "Al Khor": ["Al Khor"],
    "Al Daayen": ["Lusail"],
    "Umm Salal": ["Umm Salal Mohammed"],
    "Al Shamal": ["Madinat ash Shamal"],
    "Al Shahaniya": ["Al Shahaniya"],
  },
  KW: {
    "Al Asimah": ["Kuwait City"],
    Hawalli: ["Hawalli", "Salmiya"],
    Farwaniya: ["Farwaniya", "Jleeb Al-Shuyoukh"],
    Ahmadi: ["Ahmadi", "Fahaheel", "Mangaf"],
    Jahra: ["Jahra"],
    "Mubarak Al-Kabeer": ["Mubarak Al-Kabeer"],
  },
  OM: {
    Muscat: ["Muscat", "Seeb", "Muttrah"],
    Dhofar: ["Salalah"],
    "Al Batinah North": ["Sohar"],
    "Al Batinah South": ["Barka", "Rustaq"],
    "Ad Dakhiliyah": ["Nizwa"],
    "Ash Sharqiyah South": ["Sur"],
    "Ash Sharqiyah North": ["Ibra"],
    "Ad Dhahirah": ["Ibri"],
    "Al Buraimi": ["Buraimi"],
    Musandam: ["Khasab"],
    "Al Wusta": ["Haima"],
  },
  BH: {
    Capital: ["Manama", "Sitra"],
    Muharraq: ["Muharraq"],
    Northern: ["Hamad Town", "Budaiya"],
    Southern: ["Riffa", "Isa Town"],
  },
  PK: {
    Punjab: ["Lahore", "Faisalabad", "Rawalpindi", "Multan", "Gujranwala", "Sialkot"],
    Sindh: ["Karachi", "Hyderabad", "Sukkur", "Larkana"],
    "Khyber Pakhtunkhwa": ["Peshawar", "Mardan", "Abbottabad", "Mingora"],
    Balochistan: ["Quetta", "Gwadar", "Turbat"],
    "Islamabad Capital Territory": ["Islamabad"],
    "Gilgit-Baltistan": ["Gilgit", "Skardu"],
    "Azad Kashmir": ["Muzaffarabad", "Mirpur"],
  },
  BD: {
    Dhaka: ["Dhaka", "Gazipur", "Narayanganj"],
    Chattogram: ["Chattogram", "Cox's Bazar", "Cumilla"],
    Rajshahi: ["Rajshahi", "Bogura"],
    Khulna: ["Khulna", "Jessore"],
    Barishal: ["Barishal"],
    Sylhet: ["Sylhet"],
    Rangpur: ["Rangpur", "Dinajpur"],
    Mymensingh: ["Mymensingh"],
  },
  LK: {
    Western: ["Colombo", "Negombo", "Gampaha", "Kalutara"],
    Central: ["Kandy", "Nuwara Eliya", "Matale"],
    Southern: ["Galle", "Matara", "Hambantota"],
    Northern: ["Jaffna"],
    Eastern: ["Trincomalee", "Batticaloa"],
    "North Western": ["Kurunegala", "Chilaw"],
    "North Central": ["Anuradhapura", "Polonnaruwa"],
    Uva: ["Badulla"],
    Sabaragamuwa: ["Ratnapura", "Kegalle"],
  },
  NP: {
    Koshi: ["Biratnagar", "Dharan"],
    Madhesh: ["Janakpur", "Birgunj"],
    Bagmati: ["Kathmandu", "Lalitpur", "Bhaktapur"],
    Gandaki: ["Pokhara"],
    Lumbini: ["Butwal", "Bhairahawa", "Nepalgunj"],
    Karnali: ["Birendranagar"],
    Sudurpashchim: ["Dhangadhi", "Mahendranagar"],
  },
  SG: {
    Singapore: ["Singapore"],
  },
  MY: {
    "Kuala Lumpur": ["Kuala Lumpur"],
    Selangor: ["Shah Alam", "Petaling Jaya", "Subang Jaya", "Klang"],
    Johor: ["Johor Bahru", "Iskandar Puteri"],
    Penang: ["George Town", "Butterworth"],
    Perak: ["Ipoh", "Taiping"],
    Sabah: ["Kota Kinabalu", "Sandakan"],
    Sarawak: ["Kuching", "Miri"],
    Kedah: ["Alor Setar", "Sungai Petani"],
    Kelantan: ["Kota Bharu"],
    Terengganu: ["Kuala Terengganu"],
    Pahang: ["Kuantan"],
    "Negeri Sembilan": ["Seremban"],
    Melaka: ["Melaka"],
    Perlis: ["Kangar"],
    Putrajaya: ["Putrajaya"],
    Labuan: ["Labuan"],
  },
  NZ: {
    Auckland: ["Auckland"],
    Wellington: ["Wellington", "Lower Hutt"],
    Canterbury: ["Christchurch", "Timaru"],
    Waikato: ["Hamilton", "Taupo"],
    "Bay of Plenty": ["Tauranga", "Rotorua"],
    Otago: ["Dunedin", "Queenstown"],
    "Manawatu-Whanganui": ["Palmerston North", "Whanganui"],
    Northland: ["Whangarei"],
    "Hawke's Bay": ["Napier", "Hastings"],
    Southland: ["Invercargill"],
    Nelson: ["Nelson"],
    Taranaki: ["New Plymouth"],
    Gisborne: ["Gisborne"],
    Marlborough: ["Blenheim"],
    "West Coast": ["Greymouth"],
  },
  ZA: {
    Gauteng: ["Johannesburg", "Pretoria", "Soweto", "Ekurhuleni"],
    "Western Cape": ["Cape Town", "Stellenbosch", "George"],
    "KwaZulu-Natal": ["Durban", "Pietermaritzburg", "Richards Bay"],
    "Eastern Cape": ["Gqeberha", "East London", "Mthatha"],
    "Free State": ["Bloemfontein"],
    Limpopo: ["Polokwane"],
    Mpumalanga: ["Mbombela", "Emalahleni"],
    "North West": ["Rustenburg", "Mahikeng"],
    "Northern Cape": ["Kimberley"],
  },
  DE: {
    "Baden-Württemberg": ["Stuttgart", "Karlsruhe", "Mannheim", "Freiburg"],
    Bavaria: ["Munich", "Nuremberg", "Augsburg"],
    Berlin: ["Berlin"],
    Brandenburg: ["Potsdam", "Cottbus"],
    Bremen: ["Bremen", "Bremerhaven"],
    Hamburg: ["Hamburg"],
    Hesse: ["Frankfurt", "Wiesbaden", "Kassel", "Darmstadt"],
    "Lower Saxony": ["Hanover", "Braunschweig", "Osnabrück"],
    "Mecklenburg-Vorpommern": ["Rostock", "Schwerin"],
    "North Rhine-Westphalia": ["Cologne", "Düsseldorf", "Dortmund", "Essen"],
    "Rhineland-Palatinate": ["Mainz", "Koblenz"],
    Saarland: ["Saarbrücken"],
    Saxony: ["Leipzig", "Dresden", "Chemnitz"],
    "Saxony-Anhalt": ["Magdeburg", "Halle"],
    "Schleswig-Holstein": ["Kiel", "Lübeck"],
    Thuringia: ["Erfurt", "Jena"],
  },
  FR: {
    "Île-de-France": ["Paris", "Versailles"],
    "Provence-Alpes-Côte d'Azur": ["Marseille", "Nice", "Cannes", "Toulon"],
    "Auvergne-Rhône-Alpes": ["Lyon", "Grenoble", "Saint-Étienne"],
    Occitanie: ["Toulouse", "Montpellier"],
    "Nouvelle-Aquitaine": ["Bordeaux", "Limoges"],
    "Hauts-de-France": ["Lille", "Amiens"],
    "Grand Est": ["Strasbourg", "Reims", "Metz"],
    "Pays de la Loire": ["Nantes", "Angers"],
    Brittany: ["Rennes", "Brest"],
    Normandy: ["Rouen", "Caen"],
    "Bourgogne-Franche-Comté": ["Dijon", "Besançon"],
    "Centre-Val de Loire": ["Orléans", "Tours"],
    Corsica: ["Ajaccio", "Bastia"],
  },
};

export const STATES_BY_COUNTRY: Record<string, string[]> = Object.fromEntries(
  Object.entries(REGIONS).map(([code, states]) => [code, Object.keys(states)]),
);

export function citiesOf(country: string, state: string): string[] {
  return REGIONS[country]?.[state] ?? [];
}

const STATE_ALIASES: Record<string, [string, string]> = {
  orissa: ["IN", "Odisha"],
  pondicherry: ["IN", "Puducherry"],
  "nct of delhi": ["IN", "Delhi"],
  "national capital territory of delhi": ["IN", "Delhi"],
  uttaranchal: ["IN", "Uttarakhand"],
  "mecca region": ["SA", "Makkah"],
  "makkah region": ["SA", "Makkah"],
  "riyadh region": ["SA", "Riyadh"],
  "emirate of dubai": ["AE", "Dubai"],
  "abu dhabi emirate": ["AE", "Abu Dhabi"],
  "emirate of abu dhabi": ["AE", "Abu Dhabi"],
  "emirate of sharjah": ["AE", "Sharjah"],
  "sharjah emirate": ["AE", "Sharjah"],
  "ajman emirate": ["AE", "Ajman"],
  "umm al-quwain": ["AE", "Umm Al Quwain"],
  "ras al-khaimah": ["AE", "Ras Al Khaimah"],
};

/** Old or local spellings → the city name used in REGIONS. */
const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", mysore: "Mysuru", mangalore: "Mangaluru", hubli: "Hubballi", belgaum: "Belagavi",
  bombay: "Mumbai", poona: "Pune", madras: "Chennai", trichy: "Tiruchirappalli", calcutta: "Kolkata",
  gurgaon: "Gurugram", cochin: "Kochi", trivandrum: "Thiruvananthapuram", calicut: "Kozhikode",
  allahabad: "Prayagraj", benares: "Varanasi", banaras: "Varanasi", pondicherry: "Puducherry",
  vizag: "Visakhapatnam", baroda: "Vadodara", secunderabad: "Hyderabad",
  makkah: "Mecca", madinah: "Medina", "al khobar": "Khobar",
  nyc: "New York City", "washington d.c.": "Washington DC", "washington, d.c.": "Washington DC", "st louis": "St. Louis",
  montréal: "Montreal",
  chittagong: "Chattogram", comilla: "Cumilla", jessore: "Jessore", malacca: "Melaka", "port elizabeth": "Gqeberha", nelspruit: "Mbombela", witbank: "Emalahleni",
  münchen: "Munich", köln: "Cologne", hannover: "Hanover", nürnberg: "Nuremberg", "frankfurt am main": "Frankfurt", marseilles: "Marseille",
  "kuwait": "Kuwait City", "sri jayawardenepura kotte": "Colombo", "kathmandu valley": "Kathmandu",
};

const COUNTRY_ALIASES: Record<string, string> = {
  uae: "AE", "u.a.e.": "AE", "u.a.e": "AE", emirates: "AE",
  usa: "US", "u.s.a.": "US", us: "US", "united states of america": "US", america: "US",
  uk: "GB", "u.k.": "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB", britain: "GB", "great britain": "GB",
  ksa: "SA", bharat: "IN",
};

const COUNTRY_BY_NAME = new Map<string, string>([
  ...COUNTRY_OPTIONS.map((c) => [c.label.toLowerCase(), c.code] as [string, string]),
  ...Object.entries(COUNTRY_ALIASES),
]);
const COUNTRY_LABEL = new Map(COUNTRY_OPTIONS.map((c) => [c.code, c.label]));

type Hit = { country: string; state: string; city?: string };

function index(map: Map<string, Hit[]>, name: string, hit: Hit) {
  const key = name.toLowerCase();
  map.set(key, [...(map.get(key) ?? []), hit]);
}
const STATE_BY_NAME = new Map<string, Hit[]>();
const CITY_BY_NAME = new Map<string, Hit[]>();
for (const [country, states] of Object.entries(REGIONS)) {
  for (const [state, cities] of Object.entries(states)) {
    index(STATE_BY_NAME, state, { country, state });
    for (const city of cities) index(CITY_BY_NAME, city, { country, state, city });
  }
}
for (const [alias, [country, state]] of Object.entries(STATE_ALIASES)) index(STATE_BY_NAME, alias, { country, state });
for (const [alias, city] of Object.entries(CITY_ALIASES)) for (const hit of CITY_BY_NAME.get(city.toLowerCase()) ?? []) index(CITY_BY_NAME, alias, hit);

export interface Region {
  country: string | null;
  state: string | null;
  city: string | null;
}

export function countryName(code: string): string {
  return COUNTRY_LABEL.get(code) ?? code;
}

export function parseLocation(text: string | null | undefined): Region {
  const raw = (text ?? "").trim().toLowerCase();
  const segments = raw.split(",").map((s) => s.trim()).filter(Boolean);
  let country: string | null = null;
  for (let i = segments.length - 1; i >= 0 && !country; i--) country = COUNTRY_BY_NAME.get(segments[i]) ?? null;

  const find = (map: Map<string, Hit[]>, keys: string[]) => {
    for (const key of keys) {
      const hit = map.get(key)?.find((h) => !country || h.country === country);
      if (hit) return hit;
    }
    return null;
  };
  const hit = find(CITY_BY_NAME, [raw, ...segments]) ?? find(STATE_BY_NAME, segments);
  return { country: country ?? hit?.country ?? null, state: hit?.state ?? null, city: hit?.city ?? null };
}

const ANYWHERE = /^(remote|online|anywhere|worldwide|global|remote \/ any|pan india)$/i;

/** Empty or "Remote" location = open to creators anywhere. A campaign without a state (or city) in the chosen area matches all of it. */
export function matchesRegion(location: string | null | undefined, region: Region, filter: { country: string; state: string; city: string }): boolean {
  if (!filter.country) return true;
  const text = (location ?? "").trim();
  if (!text || ANYWHERE.test(text)) return true;
  if (region.country !== filter.country) return false;
  if (filter.state && region.state && region.state !== filter.state) return false;
  if (filter.city && region.city && region.city !== filter.city) return false;
  return true;
}

/** What each country calls its first-level divisions ("Emirate", "Province"…). Anything not listed is "State / region". */
const REGION_LABEL: Record<string, string> = {
  IN: "State", US: "State", AU: "State / territory", MY: "State", DE: "State",
  AE: "Emirate", SA: "Region", QA: "Municipality", KW: "Governorate", OM: "Governorate", BH: "Governorate",
  CA: "Province / territory", PK: "Province", ZA: "Province", LK: "Province", NP: "Province",
  BD: "Division", GB: "Nation", FR: "Region", NZ: "Region",
};

export function regionLabelOf(country: string): string {
  return REGION_LABEL[country] ?? "State / region";
}
