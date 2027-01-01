import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import type { ProjectMemberLocation } from '../../../models/project-detail.model';

const DEFAULT_CENTER: readonly [number, number] = [4.711, -74.0721]; // Bogotá fallback

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((segment) => segment.length > 0);
  if (parts.length === 0) {
    return 'FT';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

@Component({
  selector: 'app-leaflet-location-map',
  templateUrl: './leaflet-location-map.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LeafletLocationMapComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');

  readonly mode = input<'picker' | 'team'>('picker');
  readonly latitude = input<number | null>(null);
  readonly longitude = input<number | null>(null);
  readonly projectName = input<string>('Proyecto');
  readonly teamLocations = input<readonly ProjectMemberLocation[]>([]);
  readonly disabled = input<boolean>(false);
  readonly heightClass = input<string>('h-64');

  readonly coordinatesChange = output<{ readonly latitude: number; readonly longitude: number }>();

  private map: L.Map | null = null;
  private projectMarker: L.Marker | null = null;
  private readonly teamLayer = L.layerGroup();

  constructor() {
    afterNextRender(() => {
      this.initializeMap();
      this.syncMarkers();
    });

    effect(() => {
      // Track reactive inputs
      void this.mode();
      void this.latitude();
      void this.longitude();
      void this.projectName();
      void this.teamLocations();
      void this.disabled();
      if (this.map) {
        this.syncMarkers();
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.map) {
        try {
          this.map.remove();
        } catch {
          // Ignore teardown errors in synthetic DOM environments
        }
        this.map = null;
      }
    });
  }

  private initializeMap(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container || this.map) {
      return;
    }

    try {
      const lat = this.latitude();
      const lng = this.longitude();
      const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
      const center: L.LatLngExpression = hasCoords ? [lat, lng] : [DEFAULT_CENTER[0], DEFAULT_CENTER[1]];

      const map = L.map(container, {
        center,
        zoom: hasCoords ? 15 : 6,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      this.teamLayer.addTo(map);

      map.on('click', (event: L.LeafletMouseEvent) => {
        if (this.mode() !== 'picker' || this.disabled()) {
          return;
        }
        const nextLat = Number(event.latlng.lat.toFixed(6));
        const nextLng = Number(event.latlng.lng.toFixed(6));
        this.placeProjectMarker(nextLat, nextLng);
        this.coordinatesChange.emit({ latitude: nextLat, longitude: nextLng });
      });

      this.map = map;
      setTimeout(() => map.invalidateSize(), 120);
    } catch {
      this.map = null;
    }
  }

  private syncMarkers(): void {
    const map = this.map;
    if (!map) {
      return;
    }

    const lat = this.latitude();
    const lng = this.longitude();
    const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

    if (hasCoords) {
      this.placeProjectMarker(lat, lng);
    } else if (this.projectMarker) {
      this.projectMarker.remove();
      this.projectMarker = null;
    }

    this.teamLayer.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];
    if (hasCoords) {
      boundsPoints.push([lat, lng]);
    }

    if (this.mode() === 'team') {
      for (const member of this.teamLocations()) {
        if (!Number.isFinite(member.latitude) || !Number.isFinite(member.longitude)) {
          continue;
        }
        const isSup = member.role === 'SUPERVISOR';
        const icon = L.divIcon({
          className: '',
          html: `<div class="ft-map-member-pin ${isSup ? 'ft-map-member-pin--sup' : ''}">${escapeHtml(extractInitials(member.fullName))}</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });
        const accuracyText =
          member.accuracy !== null ? ` · ±${member.accuracy} m` : '';
        const roleLabel = isSup ? 'Supervisor' : 'Técnico';
        const marker = L.marker([member.latitude, member.longitude], { icon }).bindPopup(
          `<div><strong>${escapeHtml(member.fullName)}</strong><br/><span>${escapeHtml(roleLabel)}${escapeHtml(accuracyText)}</span><br/><span style="color:#94a3b8">${escapeHtml(formatDateTime(member.recordedAt))}</span></div>`,
        );
        marker.addTo(this.teamLayer);
        boundsPoints.push([member.latitude, member.longitude]);
      }

      if (boundsPoints.length > 1) {
        try {
          map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 16 });
        } catch {
          // Ignore fitBounds issues on hidden/zero-size containers
        }
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 15);
      }
    } else if (hasCoords) {
      map.setView([lat, lng], Math.max(map.getZoom(), 15));
    }
  }

  private placeProjectMarker(lat: number, lng: number): void {
    const map = this.map;
    if (!map) {
      return;
    }

    const draggable = this.mode() === 'picker' && !this.disabled();
    const icon = L.divIcon({
      className: '',
      html: `<div class="ft-map-project-pin">P</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });

    if (this.projectMarker) {
      this.projectMarker.setLatLng([lat, lng]);
      if (draggable) {
        this.projectMarker.dragging?.enable();
      } else {
        this.projectMarker.dragging?.disable();
      }
      return;
    }

    const marker = L.marker([lat, lng], {
      icon,
      draggable,
    }).addTo(map);

    marker.bindPopup(`<strong>${escapeHtml(this.projectName())}</strong>`);
    marker.on('dragend', () => {
      if (this.mode() !== 'picker' || this.disabled()) {
        return;
      }
      const pos = marker.getLatLng();
      this.coordinatesChange.emit({
        latitude: Number(pos.lat.toFixed(6)),
        longitude: Number(pos.lng.toFixed(6)),
      });
    });

    this.projectMarker = marker;
  }
}
