/**
 * VOQEA basemap styles on OpenFreeMap vector tiles (OpenMapTiles schema).
 * Calm, desaturated geography so operational overlays carry the contrast.
 * Data © OpenMapTiles © OpenStreetMap contributors (ODbL).
 */
import type { StyleSpecification } from 'maplibre-gl'

export const OMT_URL = 'https://tiles.openfreemap.org/planet'
export const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'

interface Palette {
  bg: string
  land: string
  park: string
  water: string
  waterLine: string
  roadMajor: string
  roadMid: string
  roadMinor: string
  path: string
  rail: string
  building: string
  buildingTop: string
  label: string
  labelHalo: string
  placeLabel: string
}

const DARK: Palette = {
  bg: '#0B1016',
  land: '#0D1319',
  park: '#0E1A1A',
  water: '#0A1824',
  waterLine: '#10253A',
  roadMajor: '#232E3A',
  roadMid: '#1C2631',
  roadMinor: '#161F28',
  path: '#1A2430',
  rail: '#1A222B',
  building: '#121A22',
  buildingTop: '#18212B',
  label: '#66768A',
  labelHalo: '#0B1016',
  placeLabel: '#7F8DA0',
}

const LIGHT: Palette = {
  bg: '#E9E8E3',
  land: '#E6E5DF',
  park: '#DCE3DA',
  water: '#C9D5DB',
  waterLine: '#B7C6CE',
  roadMajor: '#FBFAF7',
  roadMid: '#F6F5F1',
  roadMinor: '#F1F0EB',
  path: '#EDEBE5',
  rail: '#D3D2CB',
  building: '#E2E1DB',
  buildingTop: '#ECEBE6',
  label: '#8A929B',
  labelHalo: '#ECEBE6',
  placeLabel: '#737C86',
}

export function buildStyle(theme: 'dark' | 'light'): StyleSpecification {
  const p = theme === 'dark' ? DARK : LIGHT
  const font = ['Noto Sans Regular']
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      omt: { type: 'vector', url: OMT_URL, attribution: ATTRIBUTION },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.bg } },
      {
        id: 'landcover',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]],
        paint: { 'fill-color': p.park, 'fill-opacity': 0.55 },
      },
      {
        id: 'park',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['park', 'cemetery', 'pitch', 'stadium', 'grass']]],
        paint: { 'fill-color': p.park, 'fill-opacity': 0.8 },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': p.water } },
      {
        id: 'waterway',
        type: 'line',
        source: 'omt',
        'source-layer': 'waterway',
        paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 17, 3] },
      },
      {
        id: 'road-path',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        minzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['path', 'pedestrian', 'track']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 18, 2.4], 'line-opacity': 0.9 },
      },
      {
        id: 'road-minor',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadMinor, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 0.4, 18, 7] },
      },
      {
        id: 'road-mid',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadMid, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 11, 0.6, 18, 13] },
      },
      {
        id: 'road-major',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadMajor, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, 0.8, 18, 18] },
      },
      {
        id: 'rail',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': p.rail, 'line-width': 1, 'line-dasharray': [3, 3] },
      },
      {
        id: 'building-flat',
        type: 'fill',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 13,
        maxzoom: 15,
        paint: { 'fill-color': p.building, 'fill-opacity': 0.8 },
      },
      {
        id: 'building-3d',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 14.5,
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, p.building, 60, p.buildingTop],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, ['coalesce', ['get', 'render_height'], 6]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': theme === 'dark' ? 0.82 : 0.6,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'street-label',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 15.2,
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'pedestrian']]],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
          'text-font': font,
          'text-size': 10.5,
          'text-letter-spacing': 0.04,
          'text-max-angle': 30,
        },
        paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place-label',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'place',
        maxzoom: 15,
        filter: ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood', 'city']]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
          'text-font': font,
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 12],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.12,
        },
        paint: { 'text-color': p.placeLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2, 'text-opacity': 0.75 },
      },
    ],
  }
}
