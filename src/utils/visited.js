import { COUNTRY_BY_ID } from '../data/countries';

export const CONTINENT_ORDER = ['EU', 'AS', 'AF', 'NA', 'SA', 'OC', 'AN'];
export const CONTINENT_NAMES = {
  EU: 'Europa', AS: 'Azja', AF: 'Afryka', NA: 'Ameryka Północna',
  SA: 'Ameryka Południowa', OC: 'Australia i Oceania', AN: 'Antarktyda',
};

// Odwiedzone kraje pogrupowane wg kontynentów; regiony (np. stany USA) trafiają pod swój kraj.
export const groupVisited = (ids) => {
  const byCountry = {};
  ids.forEach((id) => {
    const c = COUNTRY_BY_ID[id];
    if (!c) return;
    const countryId = c.parent || c.id;
    const country = COUNTRY_BY_ID[countryId];
    if (!country) return;
    if (!byCountry[countryId]) byCountry[countryId] = { id: countryId, name: country.name.replace(' (USA)', ''), continent: country.continent, regions: [] };
    if (c.parent) byCountry[countryId].regions.push(c.short || c.name);
  });
  const groups = {};
  Object.values(byCountry).forEach((c) => { (groups[c.continent] = groups[c.continent] || []).push(c); });
  const result = CONTINENT_ORDER.filter((k) => groups[k]).map((k) => ({
    continent: CONTINENT_NAMES[k],
    countries: groups[k]
      .map((c) => ({ ...c, regions: c.regions.sort((a, b) => a.localeCompare(b, 'pl')) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl')),
  }));
  return { groups: result, count: Object.keys(byCountry).length };
};
