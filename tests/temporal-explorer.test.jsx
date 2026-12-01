import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import TemporalExplorer from '../src/viz/TemporalExplorer.jsx';
import { clearJsonCache } from '../src/viz/useJson.js';

const read = (path) => import.meta.glob('../public/data/**/*.json', { eager: true, query: '?raw', import: 'default' })[path]?.replace(/^\uFEFF/, '');
const files = {
  '/data/02-01/climograph-athens.json': '../public/data/02-01/climograph-athens.json',
  '/data/02-01/climograph-london.json': '../public/data/02-01/climograph-london.json',
  '/data/02-01/climograph-shanghai.json': '../public/data/02-01/climograph-shanghai.json',
  '/data/03-01/population-pyramid-kor-series.json': '../public/data/03-01/population-pyramid-kor-series.json',
  '/data/03-01/population-pyramid-uga-series.json': '../public/data/03-01/population-pyramid-uga-series.json',
  '/data/04-01/energy-mix-world-series.json': '../public/data/04-01/energy-mix-world-series.json',
  '/data/04-01/energy-mix-korea-series.json': '../public/data/04-01/energy-mix-korea-series.json',
  '/data/01-02/intra-eu-exports-series.json': '../public/data/01-02/intra-eu-exports-series.json',
  '/data/01-02/euro-area-accession-year-map.json': '../public/data/01-02/euro-area-accession-year-map.json',
};

const config = (mode, subset) => ({ explorer: mode, files: subset.map((file) => ({ ...file, sourceId: file.sourceId ?? 'source' })) });
function actualStepConfig(unit, lessonIndex, stepId) {
  const markdown = readFileSync(resolve(process.cwd(), `content/book/${unit}/lesson-${lessonIndex}.md`), 'utf8');
  const match = markdown.match(/^---\n([\s\S]*?)\n---/);
  return parseYaml(match[1]).steps.find((step) => step.id === stepId).config;
}
function StatefulExplorer({ config }) {
  const [value, setValue] = useState(config.defaultSelection);
  return <TemporalExplorer config={config} value={value} onChange={setValue} />;
}
const climateFiles = ['athens', 'london', 'shanghai'].map((city) => ({ cityId: city, name: city, url: `/data/02-01/climograph-${city}.json` }));
const populationFiles = ['kor', 'uga'].map((country) => ({ url: `/data/03-01/population-pyramid-${country}-series.json` }));
const energyFiles = ['world', 'korea'].map((region) => ({ url: `/data/04-01/energy-mix-${region}-series.json` }));
const euroFiles = [
  { url: '/data/01-02/intra-eu-exports-series.json' },
  { url: '/data/01-02/euro-area-accession-year-map.json' },
];

beforeEach(() => {
  clearJsonCache();
  vi.stubGlobal('fetch', async (url) => {
    const modulePath = files[new URL(url, window.location.href).pathname];
    const raw = modulePath && read(modulePath);
    return raw ? { ok: true, json: async () => JSON.parse(raw) } : { ok: false };
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); clearJsonCache(); });

describe('actual local-data period controls', () => {
  it('lets students turn cities on and off while keeping the shared climograph period and axis note visible', async () => {
    const onChange = vi.fn();
    render(<TemporalExplorer config={config('climate', climateFiles)} onChange={onChange} />);
    expect(await screen.findByText(/기온 0–30°C, 월 강수량 0–300mm/)).toBeTruthy();
    expect(screen.getByText(/같은 1991–2020 ERA5 평년/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(onChange).toHaveBeenCalledWith({ cities: ['athens', 'shanghai'] });
  });

  it('changes both energy regions to the selected common year, preserving null and zero distinctions', async () => {
    const explorerConfig = { ...config('energy', energyFiles), defaultSelection: { year: 1980 } };
    render(<StatefulExplorer config={explorerConfig} />);
    expect(await screen.findByText(/1980년 에너지원별 총에너지 공급 비중/)).toBeTruthy();
    expect(screen.getByText('원자료 결측')).toBeTruthy();
    const range = screen.getByRole('slider', { name: '에너지 비교 연도' });
    fireEvent.change(range, { target: { value: '45' } });
    expect(screen.getByRole('slider', { name: '에너지 비교 연도' }).value).toBe('45');
    expect(screen.getAllByText(/2025년은 산정 기준 변경/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: /에너지원별 총에너지 공급 비중 선 그래프/ }).length).toBe(2);
    expect(document.querySelectorAll('svg title').length).toBeGreaterThan(0);
    expect([...document.querySelectorAll('svg title')].some((item) => /2025년 별도 산정 점/.test(item.textContent))).toBe(true);
    expect(screen.getByRole('table', { name: /2025년 에너지원별 총에너지 공급 비중.*직접 비교할 수 없음/ })).toBeTruthy();
  });

  it('selects only shared WPP years and shows both populations in the same unit', async () => {
    render(<StatefulExplorer config={{ ...config('population', populationFiles), defaultSelection: { year: 2024 } }} />);
    const yearSelect = await screen.findByRole('combobox', { name: '인구 피라미드 기준연도' });
    expect([...yearSelect.options].map((option) => Number(option.value))).toEqual([1990, 2000, 2010, 2020, 2024]);
    fireEvent.change(yearSelect, { target: { value: '1990' } });
    expect(screen.getByRole('table', { name: /1990년 같은 단위/ })).toBeTruthy();
    expect(screen.getByText(/1950–2023년은 추계·역사 자료/)).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['연령', '대한민국 남성', '대한민국 여성', '우간다 남성', '우간다 여성']);
  });

  it('offers only intersecting euro adoption dates and links the selected date to the current-member table', async () => {
    const onChange = vi.fn();
    render(<TemporalExplorer config={config('euro', euroFiles)} value={{ year: 2023 }} onChange={onChange} />);
    const select = await screen.findByRole('combobox', { name: '유로 도입 비교 연도' });
    expect([...select.options].map((option) => Number(option.value))).toEqual(Array.from({ length: 24 }, (_, index) => 2002 + index));
    expect(screen.getByText(/2020년 기준 고정 27개국/)).toBeTruthy();
    fireEvent.change(select, { target: { value: '2014' } });
    expect(onChange).toHaveBeenCalledWith({ year: 2014 });
  });

  it('renders the original book configs with source units intact', async () => {
    const climate = actualStepConfig('02-01', 3, 'd2');
    const climateView = render(<StatefulExplorer config={climate} />);
    expect(await screen.findByText(/기온 0–30°C, 월 강수량 0–300mm/)).toBeTruthy();
    climateView.unmount();

    const energy = actualStepConfig('04-01', 1, 'd2');
    const energyView = render(<StatefulExplorer config={energy} />);
    expect(await screen.findByRole('slider', { name: '에너지 비교 연도' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: '에너지 비교 연도' }).value).toBe('44');
    energyView.unmount();

    const euro = actualStepConfig('01-02', 3, 'd3');
    render(<StatefulExplorer config={euro} />);
    expect(await screen.findByRole('combobox', { name: '유로 도입 비교 연도' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '유로 도입 비교 연도' }).value).toBe('2025');
  });
});
