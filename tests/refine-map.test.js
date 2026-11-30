import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { countryOptions, formatValue, pickCountry, pickNearestCountry } from '../src/viz/mapData.js';

const baseGeojson = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/base/countries-110m.geojson'), 'utf8'));
const tradePayload = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/01-01/trade-share-map.json'), 'utf8'));

describe('refine map options', () => {
  it('returns Korean country options with source values and null for missing data', () => {
    const options = countryOptions(baseGeojson, tradePayload);
    expect(options.find(({ iso }) => iso === 'KOR').value).toBeCloseTo(82.258, 3);
    expect(options.find(({ iso }) => iso === 'PRK').value).toBeNull();
    expect(options.map(({ name }) => name)).toEqual([...options.map(({ name }) => name)].sort((a, b) => a.localeCompare(b, 'ko')));
  });

  it('formats map values to one decimal place with the configured unit', () => {
    expect(formatValue(82.258, '%')).toBe('82.3%');
    expect(formatValue(null, '%')).toBe('자료 없음');
  });
});

describe('pickCountry', () => {
  it('prefers the country under the click point when several are in the hit box', () => {
    const neighboring = { properties: { iso_a3: 'USA', value: 24.9 } };
    const containing = { properties: { iso_a3: 'KOR', value: 82.2 } };

    expect(pickCountry([neighboring, containing], 'KOR')).toBe(containing);
  });

  it('skips countries without a value and returns null when none have data', () => {
    const missing = { properties: { iso_a3: 'PRK', value: null } };
    const available = { properties: { iso_a3: 'KOR', value: 82.2 } };

    expect(pickCountry([missing, available])).toBe(available);
    expect(pickCountry([missing])).toBeNull();
  });

  it('returns null for an empty feature list', () => {
    expect(pickCountry([])).toBeNull();
  });
});

describe('pickNearestCountry', () => {
  const country = (iso, value) => ({ properties: { iso_a3: iso, value } });

  it('chooses the first radius that contains a country with data', () => {
    const missing = country('PRK', null);
    const nearest = country('KOR', 82.2);
    const farther = country('CHN', 23.4);

    expect(pickNearestCountry([[missing], [nearest], [farther], []])).toBe(nearest);
  });

  it('prefers the country under the click point among features at the first matching radius', () => {
    const neighboring = country('CHN', 23.4);
    const containing = country('KOR', 82.2);

    expect(pickNearestCountry([[], [neighboring, containing], [country('USA', 24.9)]], 'KOR')).toBe(containing);
  });

  it('returns null when every radius contains only countries without values', () => {
    expect(pickNearestCountry([[country('PRK', null)], [], [country('ATA', '')], []])).toBeNull();
  });
});
