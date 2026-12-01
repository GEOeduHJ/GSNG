import shelterIdentities from './shelter-identities.json';

export const ACTUAL_GIS_SOURCE_VERSION = 'natural-earth-v5.1.2-airports-v5.0.0-2026-11-27';

function normalized(value) {
  return String(value ?? '').normalize('NFC').trim().toLocaleLowerCase('ko-KR');
}

/** Stable identity based on the displayed source attributes, independent of array order and GeoJSON feature IDs. */
export function actualFeatureKey(kind, featureOrProperties) {
  const properties = featureOrProperties?.properties ?? featureOrProperties ?? {};
  const name = normalized(properties.name);
  if (!name || !['city', 'airport'].includes(kind)) return '';
  const identity = kind === 'city'
    ? `${name}|${normalized(properties.country)}`
    : `${name}|${normalized(properties.iata)}|${normalized(properties.location)}`;
  return `actual-${kind}:${encodeURIComponent(identity)}`;
}

export function isVerifiedActualSelection(activity, kind) {
  const selectionId = activity?.[`selected${kind === 'city' ? 'City' : 'Airport'}`];
  const attributes = activity?.[kind === 'city' ? 'cityAttributes' : 'airportAttributes'];
  const verification = activity?.verifiedSelections?.[kind];
  return Boolean(selectionId)
    && verification?.sourceVersion === ACTUAL_GIS_SOURCE_VERSION
    && verification.key === selectionId
    && actualFeatureKey(kind, attributes) === selectionId;
}

export const SHELTER_RADIUS_SOURCE_VERSION = 'daejeon-seogu-shelters-2026-01-21-bus-stops-2025-04-24';
export const CURRENT_SHELTER_KEYS = new Set(shelterIdentities.map((identity) => `seogu-shelter:${encodeURIComponent(identity)}`));

export function shelterFeatureKey(featureOrProperties) {
  const properties = featureOrProperties?.properties ?? featureOrProperties ?? {};
  const name = normalized(properties.name);
  const category = normalized(properties.category);
  if (!name || !category) return '';
  return `seogu-shelter:${encodeURIComponent(`${name}|${category}`)}`;
}

export function isVerifiedShelterRadiusAnalysis(activity) {
  const key = shelterFeatureKey(activity?.selectedShelter);
  return activity?.distanceSourceVersion === SHELTER_RADIUS_SOURCE_VERSION
    && Boolean(key)
    && CURRENT_SHELTER_KEYS.has(key)
    && activity.selectedShelterId === key;
}
