import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import DataMap from '../src/viz/DataMap.jsx';

const base = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/base/countries-110m.geojson'), 'utf8'));
const trade = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/01-01/trade-share-map.json'), 'utf8'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('map value selection', () => {
  it('lets students choose a country accessibly and reports only a value present in the map source', async () => {
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).includes('countries-110m') ? base : trade),
    })));
    const onSelectValue = vi.fn();
    render(<DataMap
      url="/data/01-01/trade-share-map.json"
      config={{ kind: 'choropleth', unit: '%' }}
      alt="국가별 무역 비중 지도"
      fallback={<p>자료를 표시할 수 없습니다.</p>}
      selectable
      onSelectValue={onSelectValue}
    />);

    const picker = await screen.findByRole('combobox', { name: '지도에서 고를 국가' });
    expect([...picker.options].some((option) => option.value === 'PRK')).toBe(false);
    fireEvent.change(picker, { target: { value: 'KOR' } });
    await waitFor(() => expect(onSelectValue).toHaveBeenCalledWith(expect.objectContaining({
      iso: 'KOR',
      name: '대한민국',
      value: trade.values.KOR,
      unit: '%',
    })));
  });

  it('uses the same finite-value check for the keyboard country list and keeps zero selectable', async () => {
    const onSelectValue = vi.fn();
    const values = { KOR: '', USA: 'not a number', PRK: 0, CHN: '42.5' };
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).includes('countries-110m') ? base : { ...trade, values }),
    })));
    const { rerender } = render(<DataMap
      url="/data/validity-check-map.json"
      config={{ kind: 'choropleth', unit: '%' }}
      alt="검증 지도"
      fallback={<p>자료를 표시할 수 없습니다.</p>}
      selectable
      onSelectValue={onSelectValue}
    />);

    const picker = await screen.findByRole('combobox', { name: '지도에서 고를 국가' });
    expect([...picker.options].map((option) => option.value)).toContain('PRK');
    expect([...picker.options].map((option) => option.value)).toContain('CHN');
    expect([...picker.options].map((option) => option.value)).not.toContain('KOR');
    expect([...picker.options].map((option) => option.value)).not.toContain('USA');
    fireEvent.change(picker, { target: { value: 'PRK' } });
    await waitFor(() => expect(onSelectValue).toHaveBeenCalledWith(expect.objectContaining({ iso: 'PRK', value: 0 })));
    fireEvent.change(picker, { target: { value: 'CHN' } });
    await waitFor(() => expect(onSelectValue).toHaveBeenCalledWith(expect.objectContaining({ iso: 'CHN', value: 42.5 })));
  });

  it('explains when the map contains no selectable country values', async () => {
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).includes('countries-110m') ? base : { ...trade, values: {} }),
    })));
    render(<DataMap
      url="/data/empty-values-map.json"
      config={{ kind: 'choropleth', unit: '%' }}
      alt="값이 없는 지도"
      fallback={<p>자료를 표시할 수 없습니다.</p>}
      selectable
    />);
    expect(await screen.findByText('이 지도에는 선택할 수 있는 국가 값이 없습니다.')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '지도에서 고를 국가' })).toBeNull();
  });
});
