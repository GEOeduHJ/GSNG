import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { countryOptions, formatValue } from '../src/viz/mapData.js';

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
