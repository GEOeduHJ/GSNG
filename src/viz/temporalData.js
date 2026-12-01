export function sharedYears(...yearLists) {
  if (!yearLists.length || yearLists.some((years) => !Array.isArray(years))) return [];
  const common = yearLists[0].map(Number).filter(Number.isFinite);
  return [...new Set(common)].filter((year) => yearLists.slice(1).every((years) => years.map(Number).includes(year))).sort((a, b) => a - b);
}

export function sharedSeriesYears(left, right) {
  if (!left || !right || left.unit !== right.unit) return [];
  return sharedYears(left.years, right.years);
}

export function sharedPopulationYears(korea, uganda) {
  if (!korea || !uganda || korea.unit !== uganda.unit) return [];
  const koreaYears = korea.years ?? (Number.isFinite(Number(korea.year)) ? [Number(korea.year)] : []);
  const ugandaYears = uganda.years ?? (Number.isFinite(Number(uganda.year)) ? [Number(uganda.year)] : []);
  return sharedYears(koreaYears, ugandaYears);
}

export function euroTradeYears(trade, accession) {
  if (!trade || !accession || trade.unit !== '백만 유로') return [];
  if (!accession.values || typeof accession.values !== 'object' || !Object.keys(accession.values).length) return [];
  return [...new Set((trade.years ?? []).map(Number))].filter(Number.isFinite).sort((a, b) => a - b);
}

export function currentEuroMembersByYear(accession, selectedYear) {
  const year = Number(selectedYear);
  if (!Number.isFinite(year) || !accession?.values || typeof accession.values !== 'object') return {};
  return Object.fromEntries(Object.entries(accession.values).map(([iso, adopted]) => [
    iso,
    Number.isFinite(Number(adopted)) && Number(adopted) <= year ? Number(adopted) : null,
  ]));
}

export function seriesValueAt(data, year, seriesName) {
  const index = (data?.years ?? []).findIndex((item) => Number(item) === Number(year));
  if (index < 0) return null;
  const series = (data?.series ?? []).find((item) => item.name === seriesName);
  const value = series?.values?.[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeSelection(mode, selection, payloads) {
  const saved = selection && typeof selection === 'object' && !Array.isArray(selection) ? selection : {};
  if (mode === 'climate') {
    const known = payloads.map((item) => item.cityId);
    const cities = Array.isArray(saved.cities) ? saved.cities.filter((id) => known.includes(id)) : known;
    return { cities: cities.length ? cities : known };
  }
  if (mode === 'energy') {
    const years = sharedSeriesYears(payloads[0], payloads[1]);
    return { year: years.includes(Number(saved.year)) ? Number(saved.year) : years.at(-1) };
  }
  if (mode === 'population') {
    const years = sharedPopulationYears(payloads[0], payloads[1]);
    return { year: years.includes(Number(saved.year)) ? Number(saved.year) : years.at(-1) };
  }
  if (mode === 'euro') {
    const years = euroTradeYears(payloads[0], payloads[1]);
    return { year: years.includes(Number(saved.year)) ? Number(saved.year) : years.at(-1) };
  }
  return {};
}

