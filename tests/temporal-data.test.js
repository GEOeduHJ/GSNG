import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { currentEuroMembersByYear, euroTradeYears, normalizeSelection, seriesValueAt, sharedSeriesYears } from '../src/viz/temporalData.js';

const data = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

describe('temporal data controls use local source periods', () => {
  it('confirms the three city climate files share twelve months, units, and normal period', () => {
    const cities = ['athens', 'london', 'shanghai'].map((city) => data(`../public/data/02-01/climograph-${city}.json`));
    expect(cities.map((item) => item.period)).toEqual(['1991–2020 (ERA5 재분석)', '1991–2020 (ERA5 재분석)', '1991–2020 (ERA5 재분석)']);
    expect(cities.every((item) => item.months.length === 12 && item.unit.temperature === '°C' && item.unit.precipitation === 'mm')).toBe(true);
    expect(Math.max(...cities.flatMap((item) => item.temperature))).toBe(28.5);
    expect(Math.max(...cities.flatMap((item) => item.precipitation))).toBe(270.4);
  });

  it('offers only shared locally extracted WPP years and reproduces the original 2024 sample', () => {
    const korea = data('../public/data/03-01/population-pyramid-kor-series.json');
    const uganda = data('../public/data/03-01/population-pyramid-uga-series.json');
    const originalKorea = data('../public/data/03-01/pyramid-kor-2024.json');
    const originalUganda = data('../public/data/03-01/pyramid-uga-2024.json');
    expect(normalizeSelection('population', { year: 2001 }, [korea, uganda])).toEqual({ year: 2024 });
    expect(korea.years).toEqual([1990, 2000, 2010, 2020, 2024]);
    const korea2024 = korea.series.find((item) => item.year === 2024);
    const uganda2024 = uganda.series.find((item) => item.year === 2024);
    expect(korea2024.male).toEqual(originalKorea.male);
    expect(korea2024.female).toEqual(originalKorea.female);
    expect(uganda2024.male).toEqual(originalUganda.male);
    expect(uganda2024.female).toEqual(originalUganda.female);
    expect(korea.unit).toBe('% of total population');
    expect(korea.series[0].status).toBe('추계');
    expect(korea.series.at(-1).status).toBe('중위 변이 전망');
  });

  it('allows only genuinely shared energy years and preserves source nulls separately from zero', () => {
    const korea = data('../public/data/04-01/energy-mix-korea-series.json');
    const world = data('../public/data/04-01/energy-mix-world-series.json');
    expect(sharedSeriesYears(korea, world)).toHaveLength(46);
    expect(normalizeSelection('energy', { year: 1970 }, [world, korea]).year).toBe(2025);
    expect(seriesValueAt(korea, 1980, '천연가스')).toBeNull();
    expect(seriesValueAt(korea, 1980, '석탄')).toBe(34.04066848754883);
    expect(seriesValueAt(korea, 1980, '기타 재생에너지')).toBe(0);
  });

  it('uses only dates shared by current euro adoption dates and the fixed-composition trade series', () => {
    const trade = data('../public/data/01-02/intra-eu-exports-series.json');
    const accession = data('../public/data/01-02/euro-area-accession-year-map.json');
    expect(euroTradeYears(trade, accession)).toEqual(Array.from({ length: 24 }, (_, index) => 2002 + index));
    expect(normalizeSelection('euro', { year: 2002 }, [trade, accession]).year).toBe(2002);
    expect(sharedSeriesYears(trade, { ...accession, unit: 'year' })).toEqual([]);
    const asOf2007 = currentEuroMembersByYear(accession, 2007);
    expect(asOf2007.AUT).toBe(1999);
    expect(asOf2007.GRC).toBe(2001);
    expect(asOf2007.SVN).toBe(2007);
    expect(asOf2007.MLT).toBeNull();
    expect('GBR' in asOf2007).toBe(false);
  });
});
