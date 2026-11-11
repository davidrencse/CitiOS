'use client';

import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { Activity, Layers, Box, Circle, Hammer } from 'lucide-react';
import 'mapbox-gl/dist/mapbox-gl.css';
import { createThreeImpactLayer, pointsFromLayers } from './threeImpactLayer';
import { useConnectionSettings } from '../hooks/useConnectionSettings';

interface DynamicSimulationMapProps {
  city: string;
  simulationData: any;
  messages: any[];
  simulationId: string | null;
  onDemolitionComplete?: () => void;
  is3D?: boolean;
  onToggle3D?: () => void;
  mapVisualization?: any;
}

export function DynamicSimulationMap({ city, simulationData, messages, simulationId, is3D: externalIs3D, onToggle3D, mapVisualization }: DynamicSimulationMapProps) {
  const { mapbox_token: MAPBOX_TOKEN, openSettings } = useConnectionSettings();
  const threeLayer = useRef<ReturnType<typeof createThreeImpactLayer> | null>(null);
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const constructionMarkers = useRef<mapboxgl.Marker[]>([]);
  const policyMakerMarker = useRef<mapboxgl.Marker | null>(null);
  const [publicSentiment, setPublicSentiment] = useState<any[]>([]);
  const [internalIs3D, setInternalIs3D] = useState(true);
  const is3D = externalIs3D !== undefined ? externalIs3D : internalIs3D;
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapStyle, setHeatmapStyle] = useState<'concentric' | 'radius'>('concentric');
  const [buildingOpacity, setBuildingOpacity] = useState(1);
  const demolitionIntervalRef = useRef<any>(null);

  // Initialize map
  useEffect(() => {
    if (typeof window === 'undefined') return; // Only run on client side
    if (!MAPBOX_TOKEN || !mapContainer.current || map.current) return;

    try {
      mapboxgl.accessToken = MAPBOX_TOKEN;

      // Set worker URL for Next.js
      (mapboxgl as any).workerClass = null;

      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/dark-v11',  // DARK - Full control over buildings!
        center: [-73.9857, 40.7484], // Midtown Manhattan, NYC
        zoom: 14.6,
        pitch: 20,
        bearing: 0,
        antialias: true,
      });

      console.log('Mapbox map initialized:', map.current);
    } catch (error) {
      console.error('Failed to initialize Mapbox:', error);
      setMapLoaded(true); // Show error state instead of loading forever
      return;
    }

    map.current.on('error', (e: any) => {
      console.error('Mapbox error:', e);
    });

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.current.addControl(new mapboxgl.FullscreenControl(), 'top-right');

    // Keep any open popup's width in step with zoom (registered once)
    map.current.on('zoom', () => {
      const activePopup = document.querySelector('.mapboxgl-popup') as HTMLElement;
      if (activePopup) {
        const currentZoom = map.current?.getZoom() || 13;
        const zoomFactor = Math.max(0.7, Math.min(1.1, currentZoom / 13));
        activePopup.style.maxWidth = `${Math.round(280 * zoomFactor)}px`;
      }
    });

    map.current.on('load', () => {
      console.log('Mapbox map loaded successfully');
      setMapLoaded(true);

      if (!map.current) return;

      // Atmosphere: depth fog + horizon blend (WebGL)
      map.current.setFog({
        range: [0.8, 9],
        color: '#0b0b0c',
        'high-color': '#1c1c1f',
        'horizon-blend': 0.08,
        'space-color': '#050505',
        'star-intensity': 0,
      } as any);

      // Directional light so extrusions read as volumes
      map.current.setLight({ anchor: 'map', color: '#ffffff', intensity: 0.35, position: [1.4, 210, 40] } as any);

      // Add custom 3D buildings layer that WE CAN CONTROL
      map.current.addLayer({
        'id': '3d-buildings',
        'source': 'composite',
        'source-layer': 'building',
        'filter': ['==', 'extrude', 'true'],
        'type': 'fill-extrusion',
        'minzoom': 13,
        'paint': {
          // Taller buildings lighter: reads skyline depth in monochrome
          'fill-extrusion-color': [
            'interpolate', ['linear'], ['get', 'height'],
            0, '#3f3f46',
            40, '#71717a',
            120, '#a1a1aa',
            250, '#e4e4e7'
          ],
          'fill-extrusion-ambient-occlusion-intensity': 0.4,
          'fill-extrusion-ambient-occlusion-radius': 4,
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13, 0,
            14.2,
            ['get', 'height']
          ],
          'fill-extrusion-base': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13, 0,
            14.2,
            ['get', 'min_height']
          ],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true
        }
      });

      // three.js impact beacons share the map's WebGL context + depth buffer
      threeLayer.current = createThreeImpactLayer();
      map.current.addLayer(threeLayer.current.layer);

      // Intro: settle from overhead into the 3D working view
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      map.current.easeTo({
        zoom: 15,
        pitch: 62,
        bearing: -20,
        duration: reduce ? 0 : 3200,
        easing: (t) => 1 - Math.pow(1 - t, 3),
      });
    });

    return () => {
      if (demolitionIntervalRef.current) {
        clearInterval(demolitionIntervalRef.current);
        demolitionIntervalRef.current = null;
      }
      constructionMarkers.current.forEach(m => m.remove());
      constructionMarkers.current = [];
      policyMakerMarker.current?.remove();
      policyMakerMarker.current = null;
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
      threeLayer.current = null;
      setMapLoaded(false);
    };
  }, [MAPBOX_TOKEN]);

  // Geocode and fly to city
  useEffect(() => {
    if (!map.current || !city || !mapLoaded) return;

    fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(city)}.json?access_token=${MAPBOX_TOKEN}&limit=1`
    )
      .then((res) => res.json())
      .then((data) => {
        if (data.features && data.features.length > 0) {
          const [lng, lat] = data.features[0].center;
          map.current?.flyTo({
            center: [lng, lat],
            zoom: 15,
            pitch: 70,
            bearing: -17.6,
            duration: 2000,
          });
        }
      })
      .catch(console.error);
  }, [city, mapLoaded, MAPBOX_TOKEN]);

  // RENDER BACKEND MAP LAYERS from Mapbox Agent
  useEffect(() => {
    if (!map.current || !mapLoaded || !mapVisualization?.layers) return;

    console.log(' Rendering backend map layers:', Object.keys(mapVisualization.layers));

    // Frame every location when the policy is spread across the city; keep the
    // close 3D settle when it sits in one neighborhood
    const bbox = mapVisualization.bbox;
    const spread = Array.isArray(bbox) && bbox.length === 4 ? Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) : 0;
    if (spread > 0.08) {
      map.current.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], {
        padding: 60,
        pitch: 45,
        bearing: -17.6,
        duration: 2000,
      });
    } else if (mapVisualization.center) {
      map.current.flyTo({
        center: mapVisualization.center,
        zoom: Math.max(mapVisualization.zoom || 15, 14.8),
        pitch: 70,
        bearing: -17.6,
        duration: 2000,
      });
    }

    // Remove existing backend layers (including sublayers) if they exist,
    // otherwise re-adding sources/layers below fails silently
    const SUBLAYER_SUFFIXES = ['-glow', '-label', '-outline', ''];
    const removeBackendLayer = (m: mapboxgl.Map, layerId: string) => {
      SUBLAYER_SUFFIXES.forEach(suffix => {
        const id = `backend-${layerId}${suffix}`;
        if (m.getLayer(id)) {
          m.removeLayer(id);
        }
      });
      if (m.getSource(`backend-${layerId}`)) {
        m.removeSource(`backend-${layerId}`);
      }
    };

    const layerIds = Object.keys(mapVisualization.layers);
    layerIds.forEach(layerId => removeBackendLayer(map.current!, layerId));

    // Add all layers from backend
    Object.entries(mapVisualization.layers).forEach(([layerId, layerData]: [string, any]) => {
      if (!layerData || !layerData.features) {
        console.warn(` Skipping layer ${layerId}: no features`);
        return;
      }

      const sourceId = `backend-${layerId}`;
      const mapLayerId = `backend-${layerId}`;

      // Add source
      map.current!.addSource(sourceId, {
        type: 'geojson',
        data: layerData
      });

      // Determine layer type and styling based on geometry type
      const firstFeature = layerData.features[0];
      if (!firstFeature) return;

      const geometryType = firstFeature.geometry.type;

      if (geometryType === 'Point') {
        // Render as circles or heatmap
        if (layerId.includes('heatmap')) {
          // Heatmap layer - MORE VISIBLE
          map.current!.addLayer({
            id: mapLayerId,
            type: 'heatmap',
            source: sourceId,
            paint: {
              'heatmap-weight': [
                'interpolate',
                ['linear'],
                ['get', 'weight'],
                0, 0,
                1, 1
              ],
              'heatmap-intensity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                0, 1,
                15, 3
              ],
              'heatmap-color': [
                'interpolate',
                ['linear'],
                ['heatmap-density'],
                0, 'rgba(33,102,172,0)',
                0.2, 'rgb(103,169,207)',
                0.4, 'rgb(209,229,240)',
                0.6, 'rgb(253,219,199)',
                0.8, 'rgb(239,138,98)',
                1, 'rgb(178,24,43)'
              ],
              'heatmap-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                0, 20,
                15, 50
              ],
              'heatmap-opacity': 0.9
            }
          });
        } else {
          // Point markers - MUCH MORE VISIBLE
          map.current!.addLayer({
            id: mapLayerId,
            type: 'circle',
            source: sourceId,
            paint: {
              'circle-radius': layerId.includes('marker') ? 12 : 10,
              'circle-color': [
                'case',
                ['has', 'color'],
                ['get', 'color'],
                '#3b82f6'  // Default blue
              ],
              'circle-opacity': 0.95,
              'circle-stroke-width': 3,
              'circle-stroke-color': '#ffffff',
              'circle-blur': 0.15
            }
          });

          // Add labels for markers
          if (layerId.includes('marker')) {
            map.current!.addLayer({
              id: `${mapLayerId}-label`,
              type: 'symbol',
              source: sourceId,
              layout: {
                'text-field': ['get', 'label'],
                'text-size': 12,
                'text-offset': [0, 1.5],
                'text-anchor': 'top'
              },
              paint: {
                'text-color': '#ffffff',
                'text-halo-color': '#000000',
                'text-halo-width': 1
              }
            });
          }
        }
      } else if (geometryType === 'Polygon') {
        // Render as fill - MORE VISIBLE
        map.current!.addLayer({
          id: mapLayerId,
          type: 'fill',
          source: sourceId,
          paint: {
            'fill-color': [
              'case',
              ['has', 'color'],
              ['get', 'color'],
              '#3b82f6'  // Default blue
            ],
            'fill-opacity': [
              'case',
              ['has', 'opacity'],
              ['get', 'opacity'],
              0.5  // Increased default opacity
            ],
            'fill-outline-color': '#ffffff'
          }
        });

        // Add outline - THICKER AND MORE VISIBLE
        map.current!.addLayer({
          id: `${mapLayerId}-outline`,
          type: 'line',
          source: sourceId,
          paint: {
            'line-color': [
              'case',
              ['has', 'color'],
              ['get', 'color'],
              '#3b82f6'
            ],
            'line-width': 3,
            'line-opacity': 1,
            'line-blur': 0.5
          }
        });

        // Add labels for zones
        if (layerId.includes('zone') || layerId.includes('impact')) {
          map.current!.addLayer({
            id: `${mapLayerId}-label`,
            type: 'symbol',
            source: sourceId,
            layout: {
              'text-field': ['get', 'label'],
              'text-size': 14,
              'text-anchor': 'center'
            },
            paint: {
              'text-color': '#ffffff',
              'text-halo-color': '#000000',
              'text-halo-width': 2
            }
          });
        }
      } else if (geometryType === 'LineString') {
        // Render as line - MORE VISIBLE
        map.current!.addLayer({
          id: mapLayerId,
          type: 'line',
          source: sourceId,
          paint: {
            'line-color': [
              'case',
              ['has', 'color'],
              ['get', 'color'],
              '#3b82f6'  // Default blue
            ],
            'line-width': 5,
            'line-opacity': 0.9,
            'line-blur': 1
          }
        });

        // Add glow effect for roads
        if (layerId.includes('road') || layerId.includes('route')) {
          map.current!.addLayer({
            id: `${mapLayerId}-glow`,
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': [
                'case',
                ['has', 'color'],
                ['get', 'color'],
                '#3b82f6'
              ],
              'line-width': 8,
              'line-opacity': 0.3,
              'line-blur': 4
            }
          });
        }
      }

      console.log(`Added layer: ${layerId} (${layerData.features.length} features)`);
    });

    console.log(`Rendered ${Object.keys(mapVisualization.layers).length} layers on map`);

    // CREATE CLICKABLE CIRCLES FOR EACH ZONE/MARKER (instead of auto-popups)
    const clickableMarkers: mapboxgl.Marker[] = [];
    const popupDataMap = new Map<mapboxgl.Marker, any>(); // Store popup data for each marker

    Object.entries(mapVisualization.layers).forEach(([layerId, layerData]: [string, any]) => {
      if (!layerData?.features) return;

      // Only create clickable circles for zones and markers (not heatmaps or roads)
      const isZoneOrMarker = layerId.includes('zone') || 
                             layerId.includes('marker') || 
                             layerId.includes('impact') || 
                             layerId.includes('affordability') || 
                             layerId.includes('zoning') ||
                             layerId.includes('construction') ||
                             layerId.includes('infrastructure');

      if (!isZoneOrMarker) return;

      layerData.features.forEach((feature: any, index: number) => {
        const props = feature.properties;
        if (!props.explanation && !props.citation) return; // Skip if no data

        // Calculate center point for polygon zones
        let coordinates: [number, number];
        if (feature.geometry.type === 'Polygon') {
          // Get centroid of polygon
          const coords = feature.geometry.coordinates[0];
          const lngs = coords.map((c: number[]) => c[0]);
          const lats = coords.map((c: number[]) => c[1]);
          coordinates = [
            lngs.reduce((a: number, b: number) => a + b, 0) / lngs.length,
            lats.reduce((a: number, b: number) => a + b, 0) / lats.length
          ];
        } else if (feature.geometry.type === 'Point') {
          coordinates = feature.geometry.coordinates as [number, number];
        } else {
          return; // Skip non-polygon/non-point features
        }

        // Create clickable circle element
        const circleEl = document.createElement('div');
        circleEl.className = 'clickable-info-circle';
        circleEl.innerHTML = `
          <div style="
            width: 24px;
            height: 24px;
            background: radial-gradient(circle, #3b82f6 0%, #2563eb 100%);
            border: 3px solid #fff;
            border-radius: 50%;
            cursor: pointer;
            box-shadow: 0 2px 8px rgba(0,0,0,0.4), 0 0 0 2px rgba(59,130,246,0.3);
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: bold;
            color: white;
          ">i</div>
        `;

        // Add hover effect
        circleEl.addEventListener('mouseenter', () => {
          const inner = circleEl.querySelector('div') as HTMLElement;
          if (inner) {
            inner.style.transform = 'scale(1.3)';
            inner.style.boxShadow = '0 4px 16px rgba(59,130,246,0.6), 0 0 0 4px rgba(59,130,246,0.2)';
          }
        });
        circleEl.addEventListener('mouseleave', () => {
          const inner = circleEl.querySelector('div') as HTMLElement;
          if (inner) {
            inner.style.transform = 'scale(1)';
            inner.style.boxShadow = '0 2px 8px rgba(0,0,0,0.4), 0 0 0 2px rgba(59,130,246,0.3)';
          }
        });

        // Create marker
        const marker = new mapboxgl.Marker(circleEl)
          .setLngLat(coordinates)
          .addTo(map.current!);

        // Store popup data for this marker
        popupDataMap.set(marker, { props, coordinates, feature });

        // Add click handler
        circleEl.addEventListener('click', () => {
          // Close any existing popups first
          document.querySelectorAll('.mapboxgl-popup').forEach(popup => {
            (popup as any).remove?.();
          });

          const storedData = popupDataMap.get(marker);
          if (!storedData) return;

          const { props: storedProps, coordinates: storedCoords } = storedData;

          // Build popup HTML using Mapbox native structure with futuristic classes
          const popupHTML = `
            <h3 class="futuristic-popup-title">
              ${storedProps.label || storedProps.location || 'Policy Indicator'}
            </h3>
            ${(() => {
              // Helper to escape HTML
              const escapeHtml = (text: string) => {
                return text
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/"/g, '&quot;')
                  .replace(/'/g, '&#039;');
              };
              
              // Helper to create collapsible section
              const createCollapsibleSection = (id: string, label: string, icon: string, content: string, type: string) => {
                const isLong = content.length > 200;
                const uniqueId = `popup-${id}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
                
                if (!isLong) {
                  return `
                    <div class="futuristic-popup-section ${type}">
                      <div class="futuristic-popup-label ${type}">
                        <span>${icon}</span> ${label}
                      </div>
                      <div class="futuristic-popup-text">
                        ${escapeHtml(content)}
                      </div>
                    </div>
                  `;
                }
                
                return `
                  <div class="futuristic-popup-section ${type}">
                    <div class="futuristic-popup-label ${type}">
                      <span>${icon}</span> ${label}
                      <button class="futuristic-popup-toggle" onclick="
                        const content = document.getElementById('${uniqueId}-content');
                        const button = document.getElementById('${uniqueId}-button');
                        if (content.style.maxHeight === 'none' || content.style.maxHeight === '') {
                          content.style.maxHeight = '120px';
                          content.style.overflow = 'hidden';
                          button.textContent = '▼ Show More';
                        } else {
                          content.style.maxHeight = 'none';
                          content.style.overflow = 'visible';
                          button.textContent = '▲ Show Less';
                        }
                      " id="${uniqueId}-button">▼ Show More</button>
                    </div>
                    <div class="futuristic-popup-text collapsible-content" id="${uniqueId}-content" style="max-height: 120px; overflow: hidden; transition: max-height 0.3s ease;">
                      ${escapeHtml(content)}
                    </div>
                  </div>
                `;
              };
              
              return (storedProps.explanation ? createCollapsibleSection('explanation', 'EXPLANATION', '', storedProps.explanation, 'explanation') : '') +
                     (storedProps.citation ? createCollapsibleSection('citation', 'POLICY DOCUMENT CITATION', '', storedProps.citation, 'citation') : '');
            })()}
            ${storedProps.timeline ? `
              <div class="futuristic-popup-section timeline">
                <div class="futuristic-popup-label timeline">
                  <span>⏱️</span> IMPLEMENTATION TIMELINE
                </div>
                <div class="futuristic-popup-text" style="color: #fde68a; font-weight: 600;">
                  ${storedProps.timeline}
                </div>
              </div>
            ` : ''}
            ${storedProps.units ? `
              <div class="futuristic-popup-section units">
                <div class="futuristic-popup-label units">
                  <span></span> HOUSING UNITS
                </div>
                <div class="futuristic-popup-text" style="font-size: 20px; font-weight: 800; color: #10b981; letter-spacing: -0.5px;">
                  ${storedProps.units}
                </div>
              </div>
            ` : ''}
            ${storedProps.location ? `
              <div class="futuristic-popup-footer">
                Location: <span style="color: #d1d5db; font-weight: 600;">${storedProps.location}</span>
              </div>
            ` : ''}
          `;

          // Create Mapbox native popup with futuristic styling
          const popup = new mapboxgl.Popup({
            closeButton: true,
            closeOnClick: true,
            maxWidth: '320px',
            className: 'futuristic-popup',
            anchor: 'bottom',
            offset: [0, -10]
          })
            .setLngLat(storedCoords)
            .setHTML(popupHTML)
            .addTo(map.current!);
        });

        clickableMarkers.push(marker);
      });
    });

    // ADD CLICK HANDLERS FOR POPUPS with explanations and citations
    // (tracked so the cleanup below can unregister them)
    const layerListeners: { layerId: string; click: any; enter: any; leave: any }[] = [];
    Object.keys(mapVisualization.layers).forEach(layerId => {
      const mapLayerId = `backend-${layerId}`;

      // Add click handler for this layer
      const onLayerClick = (e: any) => {
        if (!e.features || e.features.length === 0) return;

        const feature = e.features[0];
        const props = feature.properties;

        // Helper function to escape HTML
        const escapeHtml = (text: string) => {
          return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
        };

        // Helper function to create collapsible section
        const createCollapsibleSection = (id: string, label: string, icon: string, content: string, type: string) => {
          const isLong = content.length > 200; // Show dropdown if text is longer than 200 chars
          const uniqueId = `popup-${id}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          
          if (!isLong) {
            // Short text - no dropdown needed
            return `
              <div class="futuristic-popup-section ${type}">
                <div class="futuristic-popup-label ${type}">
                  <span>${icon}</span> ${label}
                </div>
                <div class="futuristic-popup-text">
                  ${escapeHtml(content)}
                </div>
              </div>
            `;
          }
          
          // Long text - add collapsible dropdown
          return `
            <div class="futuristic-popup-section ${type}">
              <div class="futuristic-popup-label ${type}">
                <span>${icon}</span> ${label}
                <button class="futuristic-popup-toggle" onclick="
                  const content = document.getElementById('${uniqueId}-content');
                  const button = document.getElementById('${uniqueId}-button');
                  if (content.style.maxHeight === 'none' || content.style.maxHeight === '') {
                    content.style.maxHeight = '120px';
                    content.style.overflow = 'hidden';
                    button.textContent = '▼ Show More';
                  } else {
                    content.style.maxHeight = 'none';
                    content.style.overflow = 'visible';
                    button.textContent = '▲ Show Less';
                  }
                " id="${uniqueId}-button">▼ Show More</button>
              </div>
              <div class="futuristic-popup-text collapsible-content" id="${uniqueId}-content" style="max-height: 120px; overflow: hidden; transition: max-height 0.3s ease;">
                ${escapeHtml(content)}
              </div>
            </div>
          `;
        };

        // Build popup HTML using Mapbox native structure with futuristic classes
        const popupHTML = `
          <h3 class="futuristic-popup-title">
            ${props.label || props.location || 'Policy Indicator'}
          </h3>
          ${props.explanation ? createCollapsibleSection('explanation', 'EXPLANATION', '', props.explanation, 'explanation') : ''}
          ${props.citation ? createCollapsibleSection('citation', 'POLICY DOCUMENT CITATION', '', props.citation, 'citation') : ''}
          ${props.timeline ? `
            <div class="futuristic-popup-section timeline">
              <div class="futuristic-popup-label timeline">
                <span>⏱️</span> IMPLEMENTATION TIMELINE
              </div>
              <div class="futuristic-popup-text" style="color: #fde68a; font-weight: 600;">
                ${props.timeline}
              </div>
            </div>
          ` : ''}
          ${props.units ? `
            <div class="futuristic-popup-section units">
              <div class="futuristic-popup-label units">
                <span></span> HOUSING UNITS
              </div>
              <div class="futuristic-popup-text" style="font-size: 20px; font-weight: 800; color: #10b981; letter-spacing: -0.5px;">
                ${props.units}
              </div>
            </div>
          ` : ''}
          ${props.location ? `
            <div class="futuristic-popup-footer">
              Location: <span style="color: #d1d5db; font-weight: 600;">${props.location}</span>
            </div>
          ` : ''}
        `;

        // Create Mapbox native popup with futuristic styling
        const popup = new mapboxgl.Popup({
          closeButton: true,
          closeOnClick: true,
          maxWidth: '320px',
          className: 'futuristic-popup',
          anchor: 'bottom',
          offset: [0, -10]
        })
          .setLngLat(e.lngLat)
          .setHTML(popupHTML)
          .addTo(map.current!);
      };

      // Change cursor on hover
      const onLayerEnter = () => {
        if (map.current) {
          map.current.getCanvas().style.cursor = 'pointer';
        }
      };

      const onLayerLeave = () => {
        if (map.current) {
          map.current.getCanvas().style.cursor = '';
        }
      };

      map.current!.on('click', mapLayerId, onLayerClick);
      map.current!.on('mouseenter', mapLayerId, onLayerEnter);
      map.current!.on('mouseleave', mapLayerId, onLayerLeave);
      layerListeners.push({ layerId: mapLayerId, click: onLayerClick, enter: onLayerEnter, leave: onLayerLeave });
    });

    // Cleanup: without this, markers, handlers and layers pile up on every
    // visualization update and panning gets slower over time
    return () => {
      clickableMarkers.forEach(m => m.remove());
      const m = map.current;
      if (!m) return;
      layerListeners.forEach(({ layerId, click, enter, leave }) => {
        m.off('click', layerId, click);
        m.off('mouseenter', layerId, enter);
        m.off('mouseleave', layerId, leave);
      });
      layerIds.forEach(layerId => removeBackendLayer(m, layerId));
    };
  }, [mapVisualization, mapLoaded]);

  // Feed policy features to the three.js beacon layer
  useEffect(() => {
    if (!mapLoaded || !threeLayer.current) return;
    threeLayer.current.setPoints(pointsFromLayers(mapVisualization?.layers));
  }, [mapVisualization, mapLoaded]);

  // DYNAMIC SIMULATION EFFECTS
  useEffect(() => {
    if (!map.current || !mapLoaded || !simulationData?.metrics) return;

    const center = map.current.getCenter();

    // Remove old markers
    constructionMarkers.current.forEach(m => m.remove());
    constructionMarkers.current = [];

    // Parse policy actions from messages
    const policyActions = messages
      .filter(m => m.channel === `simulation:${simulationId}`)
      .filter(m => m.data.message?.includes('Action') || m.data.message?.includes('policy'))
      .map(m => m.data.message);

    // 1. ADD NEW BUILDING CONSTRUCTION SITES
    if (simulationData.metrics.changes?.housingAffordability?.percentage > 0) {
      const numNewBuildings = Math.floor(Math.abs(simulationData.metrics.changes.housingAffordability.percentage) / 2);
      const newMarkers: mapboxgl.Marker[] = [];

      for (let i = 0; i < Math.min(numNewBuildings, 10); i++) {
        // Random position near city center
        const offsetLng = (Math.random() - 0.5) * 0.02;
        const offsetLat = (Math.random() - 0.5) * 0.02;

        const el = document.createElement('div');
        el.innerHTML = `
          <div class="h-3 w-3 rounded-full border-2 border-zinc-950 bg-zinc-100 shadow-[0_0_0_4px_rgba(244,244,245,0.2)]"></div>
        `;

        const popup = new mapboxgl.Popup({ offset: 25, closeButton: false }).setHTML(`
          <div class="p-3 bg-black/90 rounded-lg border border-green-500/50">
            <h4 class="font-bold text-green-400 mb-1">New Housing Development</h4>
            <p class="text-white/80 text-sm">Affordable housing complex</p>
            <p class="text-green-300 text-xs mt-1">+${Math.floor(Math.random() * 200 + 50)} units</p>
          </div>
        `);

        const marker = new mapboxgl.Marker(el)
          .setLngLat([center.lng + offsetLng, center.lat + offsetLat])
          .setPopup(popup)
          .addTo(map.current!);

        newMarkers.push(marker);

        // Show popup briefly then hide
        setTimeout(() => marker.togglePopup(), 500 + i * 200);
        setTimeout(() => marker.togglePopup(), 3000 + i * 200);
      }

      constructionMarkers.current.push(...newMarkers);
    }

    // 2. SHOW DEMOLITION SITES (if housing decreased)
    if (simulationData.metrics.changes?.housingAffordability?.percentage < -5) {
      const numDemolitions = Math.floor(Math.abs(simulationData.metrics.changes.housingAffordability.percentage) / 5);
      const newMarkers: mapboxgl.Marker[] = [];

      for (let i = 0; i < Math.min(numDemolitions, 5); i++) {
        const offsetLng = (Math.random() - 0.5) * 0.02;
        const offsetLat = (Math.random() - 0.5) * 0.02;

        const el = document.createElement('div');
        el.innerHTML = `
          <div class="h-3 w-3 rounded-full border-2 border-zinc-950 bg-red-400 shadow-[0_0_0_4px_rgba(248,113,113,0.25)]"></div>
        `;

        const popup = new mapboxgl.Popup({ offset: 25, closeButton: false }).setHTML(`
          <div class="p-3 bg-black/90 rounded-lg border border-red-500/50">
            <h4 class="font-bold text-red-400 mb-1">Demolition Zone</h4>
            <p class="text-white/80 text-sm">Old building removal</p>
          </div>
        `);

        const marker = new mapboxgl.Marker(el)
          .setLngLat([center.lng + offsetLng, center.lat + offsetLat])
          .setPopup(popup)
          .addTo(map.current!);

        newMarkers.push(marker);
      }

      constructionMarkers.current.push(...newMarkers);
    }

    // 3. ADD NEW ROAD CONSTRUCTION
    if (simulationData.metrics.changes?.trafficFlow?.percentage > 5) {
      // Add glowing new road overlay
      if (map.current.getSource('new-roads')) {
        map.current.removeLayer('new-roads-glow');
        map.current.removeLayer('new-roads');
        map.current.removeSource('new-roads');
      }

      map.current.addSource('new-roads', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: [
                  [center.lng - 0.01, center.lat - 0.01],
                  [center.lng + 0.01, center.lat + 0.01]
                ]
              },
              properties: { type: 'new' }
            }
          ]
        }
      });

      map.current.addLayer({
        id: 'new-roads-glow',
        type: 'line',
        source: 'new-roads',
        paint: {
          'line-width': 12,
          'line-color': '#3b82f6',
          'line-blur': 8,
          'line-opacity': 0.6
        }
      });

      map.current.addLayer({
        id: 'new-roads',
        type: 'line',
        source: 'new-roads',
        paint: {
          'line-width': 4,
          'line-color': '#60a5fa',
          'line-dasharray': [2, 2]
        }
      });
    }

    // 4. PUBLIC SENTIMENT MARKERS
    // Fabricated sentiment markers removed: no source data backs them.
    const sentiments: { emoji: string; text: string; position: string; color: string }[] = [];

    if (simulationData.metrics.changes) {
      const markers: mapboxgl.Marker[] = [];

      sentiments.slice(0, 5).forEach((sentiment, i) => {
        const offsetLng = (Math.random() - 0.5) * 0.03;
        const offsetLat = (Math.random() - 0.5) * 0.03;

        const el = document.createElement('div');
        el.innerHTML = `
          <div class="relative group cursor-pointer">
            <div class="absolute -inset-1 bg-${sentiment.color}-500 rounded-full hidden opacity-40"></div>
            <div class="relative w-10 h-10 bg-white/90  rounded-full flex items-center justify-center shadow-xl text-xl border-2 border-${sentiment.color}-400 hover:scale-125 transition-transform">
              ${sentiment.emoji}
            </div>
          </div>
        `;

        const popup = new mapboxgl.Popup({ offset: 15, closeButton: false }).setHTML(`
          <div class="p-2 bg-black/95 rounded-lg border border-white/20">
            <p class="text-white text-sm">${sentiment.text}</p>
          </div>
        `);

        const marker = new mapboxgl.Marker(el)
          .setLngLat([center.lng + offsetLng, center.lat + offsetLat])
          .setPopup(popup)
          .addTo(map.current!);

        markers.push(marker);

        // Auto-show popup briefly
        setTimeout(() => marker.togglePopup(), 1000 + i * 500);
        setTimeout(() => marker.togglePopup(), 4000 + i * 500);
      });

      constructionMarkers.current.push(...markers);
    }

  }, [simulationData, mapLoaded, simulationId]);

  // Toggle 3D/2D view
  const toggle3D = () => {
    if (!map.current) return;
    
    if (onToggle3D) {
      onToggle3D();
    } else {
      if (is3D) {
        // Switch to 2D
        map.current.easeTo({
          pitch: 0,
          bearing: 0,
          duration: 1000
        });
      } else {
        // Switch to 3D
        map.current.easeTo({
          pitch: 70,
          bearing: -17,
          duration: 1000
        });
      }
      setInternalIs3D(!is3D);
    }
  };

  // Sync map view when is3D prop changes
  useEffect(() => {
    if (!map.current || !mapLoaded || externalIs3D === undefined) return;
    
    if (externalIs3D) {
      map.current.easeTo({
        pitch: 70,
        bearing: -17,
        duration: 1000
      });
    } else {
      map.current.easeTo({
        pitch: 0,
        bearing: 0,
        duration: 1000
      });
    }
  }, [externalIs3D, mapLoaded]);

  // STUNNING HEATMAP OVERLAYS - AI-DRIVEN IMPACT ZONES
  useEffect(() => {
    if (!map.current || !mapLoaded || !simulationData?.metrics || !showHeatmap) return;

    const center = map.current.getCenter();
    
    // Remove existing heatmap layers (ids must match the ones added below)
    ['heatmap-0', 'heatmap-1', 'heatmap-2', 'heatmap-3', 'heatmap-filled'].forEach(id => {
      if (map.current?.getLayer(id)) {
        map.current?.removeLayer(id);
      }
    });
    policyMakerMarker.current?.remove();
    policyMakerMarker.current = null;

    if (map.current?.getSource('heatmap-source')) {
      map.current?.removeSource('heatmap-source');
    }

    // Create concentric heatmap zones based on policy impact
    const changes = simulationData.metrics.changes || {};
    const avgImpact = Object.values(changes).reduce((sum: number, c: any) => sum + Math.abs(c.percentage || 0), 0) / Object.keys(changes).length;

    // Determine colors based on overall impact
    const isPositive = Object.values(changes).filter((c: any) => (c.percentage || 0) > 0).length > Object.values(changes).length / 2;
    
    const colors = isPositive 
      ? ['#22c55e', '#84cc16', '#fbbf24', '#fb923c']  // Green to orange (positive)
      : ['#ef4444', '#f97316', '#fbbf24', '#84cc16']; // Red to yellow (negative)

    // Create multiple impact zones (like ripples)
    const zones = [
      { radius: 2000, opacity: 0.15, color: colors[0], label: 'Core Impact Zone' },
      { radius: 1500, opacity: 0.25, color: colors[1], label: 'Primary Zone' },
      { radius: 1000, opacity: 0.35, color: colors[2], label: 'Secondary Zone' },
      { radius: 500, opacity: 0.45, color: colors[3], label: 'Direct Impact' },
    ];

    map.current.addSource('heatmap-source', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: zones.map((zone, i) => ({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [center.lng, center.lat]
          },
          properties: {
            radius: zone.radius,
            color: zone.color,
            opacity: zone.opacity,
            label: zone.label
          }
        }))
      }
    });

    // Add heatmap layers based on style
    if (heatmapStyle === 'concentric') {
      // STYLE 1: Concentric circles (current)
      zones.reverse().forEach((zone, i) => {
        map.current!.addLayer({
          id: `heatmap-${i}`,
          type: 'circle',
          source: 'heatmap-source',
          filter: ['==', ['get', 'radius'], zone.radius],
          paint: {
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['zoom'],
              10, zone.radius / 20,
              16, zone.radius / 3,
              20, zone.radius
            ],
            'circle-color': zone.color,
            'circle-opacity': zone.opacity,
            'circle-blur': 1
          }
        });
      });
    } else {
      // STYLE 2: Filled radius heatmap (smooth gradient)
      map.current!.addLayer({
        id: 'heatmap-filled',
        type: 'heatmap',
        source: 'heatmap-source',
        paint: {
          // Heatmap intensity based on zoom
          'heatmap-intensity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10, 0.5,
            16, 1.5
          ],
          // Color ramp from blue to red
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0, 'rgba(0, 0, 255, 0)',
            0.2, colors[3],
            0.4, colors[2],
            0.6, colors[1],
            0.8, colors[0],
            1, colors[0]
          ],
          // Radius of each point
          'heatmap-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10, 50,
            16, 200
          ],
          // Opacity
          'heatmap-opacity': 0.7
        }
      });
    }

    // Add POLICY MAKER ATTRIBUTION ZONE (who made this policy)
    if (simulationData.policyMaker || simulationData.source) {
      const policyMaker = simulationData.policyMaker || 'City Council';
      
      const makerEl = document.createElement('div');
      makerEl.innerHTML = `
        <div class="rounded-md border border-zinc-700 bg-zinc-950/90 px-3 py-2 shadow-lg">
          <p class="text-[11px] text-zinc-400">Policy by</p>
          <p class="text-[13px] font-medium text-zinc-100">${policyMaker}</p>
        </div>
      `;

      policyMakerMarker.current = new mapboxgl.Marker(makerEl)
        .setLngLat([center.lng, center.lat + 0.01])
        .addTo(map.current!);
    }

  }, [simulationData, mapLoaded, showHeatmap, heatmapStyle]);

  // Trigger demolition when chat command received
  useEffect(() => {
    if (simulationData?.triggerDemolition) {
      demolishLandmarkTower();
    }
  }, [simulationData?.triggerDemolition]);

  // Zoom to specific location
  const zoomToLocation = (location: { lng: number; lat: number; zoom: number; label: string }) => {
    if (!map.current) return;
    
    map.current.flyTo({
      center: [location.lng, location.lat],
      zoom: location.zoom,
      pitch: 70,
      bearing: -17,
      duration: 2000,
      essential: true
    });

    // Add temporary marker at location
    const el = document.createElement('div');
    el.innerHTML = `
      <div class="relative animate-ping">
        <div class="w-16 h-16 bg-zinc-800 rounded-full opacity-75"></div>
      </div>
    `;

    const marker = new mapboxgl.Marker(el)
      .setLngLat([location.lng, location.lat])
      .addTo(map.current);

    // Remove after 3 seconds
    setTimeout(() => marker.remove(), 3000);
  };

  // DEMOLISH EMPIRE STATE BUILDING - Slow disappear animation
  const demolishLandmarkTower = () => {
    if (!map.current) return;

    // Empire State Building coordinates
    const landmarkCoords: [number, number] = [-73.9857, 40.7484];

    // Fly to the Empire State Building
    map.current.flyTo({
      center: landmarkCoords,
      zoom: 18,
      pitch: 70,
      bearing: 45,
      duration: 3000
    });

    // Add demolition marker
    const demolitionEl = document.createElement('div');
    demolitionEl.innerHTML = `
      <div class="h-4 w-4 rounded-full border-2 border-zinc-950 bg-red-500 shadow-[0_0_0_6px_rgba(239,68,68,0.25)]"></div>
    `;

    const popup = new mapboxgl.Popup({ offset: 25 }).setHTML(`
      <div class="p-4 bg-black/95 rounded-xl border border-red-500/50">
        <h4 class="font-bold text-red-400 text-lg mb-2">Empire State Building</h4>
        <p class="text-white/90 text-sm mb-2">Demolition in progress...</p>
        <div class="h-2 bg-black/60 rounded-full overflow-hidden">
          <div id="demo-progress" class="h-full bg-zinc-900 transition-all duration-500" style="width: 0%"></div>
        </div>
        <p class="text-red-300 text-xs mt-2">Building opacity decreasing...</p>
      </div>
    `);

    const demolitionMarker = new mapboxgl.Marker(demolitionEl)
      .setLngLat(landmarkCoords)
      .setPopup(popup)
      .addTo(map.current!);

    demolitionMarker.togglePopup();

    // Slowly reduce building opacity (10 second animation)
    let opacity = 1;
    let progress = 0;
    
    if (demolitionIntervalRef.current) {
      clearInterval(demolitionIntervalRef.current);
    }

    demolitionIntervalRef.current = setInterval(() => {
      opacity -= 0.05; // Reduce by 5% every 500ms
      progress += 5;

      if (opacity <= 0) {
        opacity = 0;
        clearInterval(demolitionIntervalRef.current);
        
        // Make buildings completely transparent at the end
        if (map.current?.getLayer('3d-buildings')) {
          map.current.setPaintProperty('3d-buildings', 'fill-extrusion-opacity', 0);
        }
        
        // Final explosion effect
        const explosionEl = document.createElement('div');
        explosionEl.innerHTML = `
          <div class="w-40 h-40 bg-red-500 rounded-full opacity-75 animate-ping"></div>
        `;
        const explosionMarker = new mapboxgl.Marker(explosionEl)
          .setLngLat(landmarkCoords)
          .addTo(map.current!);
        
        setTimeout(() => {
          explosionMarker.remove();
          demolitionMarker.remove();
          
          // Reset building opacity after explosion
          if (map.current?.getLayer('3d-buildings')) {
            map.current.setPaintProperty('3d-buildings', 'fill-extrusion-opacity', 0.8);
          }
          
          alert('Empire State Building demolished! Building removed from simulation.');
        }, 2000);
      }

      // ACTUALLY UPDATE BUILDING LAYER OPACITY IN REAL-TIME
      if (map.current?.getLayer('3d-buildings')) {
        // Reduce opacity of ALL buildings (makes Empire State Building disappear)
        map.current.setPaintProperty('3d-buildings', 'fill-extrusion-opacity', opacity * 0.8);
        
        // Also reduce height to make it "sink"
        const currentHeight = map.current.getPaintProperty('3d-buildings', 'fill-extrusion-height');
        if (currentHeight) {
          map.current.setPaintProperty('3d-buildings', 'fill-extrusion-height', [
            'interpolate',
            ['linear'],
            ['zoom'],
            15,
            0,
            15.05,
            ['*', ['get', 'height'], opacity] // Scale height by opacity
          ]);
        }
      }

      // Update progress bar
      const progressBar = document.getElementById('demo-progress');
      if (progressBar) {
        progressBar.style.width = `${progress}%`;
      }

    }, 500); // Update every 500ms for smooth animation
  };

  if (!MAPBOX_TOKEN) {
    return (
      <div className="flex items-center justify-center h-full bg-neutral-950">
        <div className="text-center p-8 bg-neutral-900 border border-neutral-700 rounded-lg text-neutral-100">
          <h3 className="text-xl font-medium mb-2">Connect your city map</h3>
          <p className="max-w-xs text-sm leading-6 text-neutral-400">Add a Mapbox public token to explore the city and its policy layers.</p>
          <button type="button" onClick={openSettings} className="mt-5 rounded-md bg-neutral-100 px-4 py-2.5 text-sm font-medium text-neutral-950 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-neutral-900">Open settings</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <div ref={mapContainer} className="absolute inset-0" style={{ width: '100%', height: '100%' }} />
      
      {/* Map tools - top left (Mapbox nav controls own top right) */}
      <div className="absolute top-4 left-4 z-20 flex gap-2" role="toolbar" aria-label="Map tools">
        <button onClick={toggle3D} aria-pressed={is3D} className={`inline-flex items-center gap-2 h-9 px-3 rounded-md border text-xs font-medium tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${is3D ? 'bg-white border-white text-neutral-950 hover:bg-neutral-200' : 'bg-neutral-950/85 border-neutral-700 text-neutral-200 hover:bg-neutral-800 hover:border-neutral-500'}`}>
          <Box className="w-3.5 h-3.5" /> {is3D ? '3D' : '2D'}
        </button>
        {simulationData && (
          <button onClick={() => setShowHeatmap(!showHeatmap)} aria-pressed={showHeatmap} className={`inline-flex items-center gap-2 h-9 px-3 rounded-md border text-xs font-medium tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${showHeatmap ? 'bg-white border-white text-neutral-950 hover:bg-neutral-200' : 'bg-neutral-950/85 border-neutral-700 text-neutral-200 hover:bg-neutral-800 hover:border-neutral-500'}`}>
            <Layers className="w-3.5 h-3.5" /> Impact
          </button>
        )}
        {simulationData && showHeatmap && (
          <button onClick={() => setHeatmapStyle(heatmapStyle === 'concentric' ? 'radius' : 'concentric')} className={`inline-flex items-center gap-2 h-9 px-3 rounded-md border text-xs font-medium tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 bg-neutral-950/85 border-neutral-700 text-neutral-200 hover:bg-neutral-800 hover:border-neutral-500`}>
            <Circle className="w-3.5 h-3.5" /> {heatmapStyle === 'concentric' ? 'Rings' : 'Gradient'}
          </button>
        )}
        <button onClick={demolishLandmarkTower} title="Scripted demo: remove Empire State Building" className={`inline-flex items-center gap-2 h-9 px-3 rounded-md border text-xs font-medium tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 bg-neutral-950/85 border-red-900 text-red-300 hover:bg-red-950 hover:border-red-700`}>
          <Hammer className="w-3.5 h-3.5" /> Demolish
        </button>
      </div>

      {/* REMOVED LEGEND - DECLUTTERED UI */}

      {/* Loading */}
      {!mapLoaded && (
        <div className="absolute inset-0 bg-black flex items-center justify-center">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-neutral-600 border-t-white rounded-full animate-spin mx-auto mb-3"></div>
            <p className="text-neutral-400 text-sm">Loading map…</p>
          </div>
        </div>
      )}
    </div>
  );
}

