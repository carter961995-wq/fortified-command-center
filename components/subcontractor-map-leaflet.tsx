"use client";

import { Fragment, useEffect } from "react";
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import { milesToMeters } from "../src/lib/subcontractors/geo";
import type { SubcontractorMapPin, WorkOrderMapPin } from "../lib/subcontractor-pins";

const STREET_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const SATELLITE_TILES = "https://{s}.google.com/vt/lyrs=s&hl=en&x={x}&y={y}&z={z}&scale=2";
const LABEL_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

const DEFAULT_CENTER: [number, number] = [32.6, -90.2];
const MAP_SIZE = { width: "100%", height: "560px" } as const;

function statusColor(status: string) {
  const value = status.toLowerCase();
  if (value === "blocked") return "#ef4444";
  if (value === "probation" || value === "inactive") return "#f59e0b";
  return value === "active" ? "#10b981" : "#64748b";
}

function pinViewKey(subPins: SubcontractorMapPin[], jobPins: WorkOrderMapPin[]) {
  return [
    ...subPins.map((pin) => `${pin.id}:${pin.lat}:${pin.lng}`),
    ...jobPins.map((pin) => `${pin.id}:${pin.lat}:${pin.lng}`),
  ].join("|");
}

function SyncMapSize() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    const sync = () => {
      if (container.isConnected && map.getPane("mapPane")) map.invalidateSize({ animate: false });
    };

    sync();
    const frame = window.requestAnimationFrame(sync);
    const timeouts = [80, 250, 600, 1200].map((ms) => window.setTimeout(sync, ms));
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(container);
    window.addEventListener("resize", sync);

    return () => {
      window.cancelAnimationFrame(frame);
      timeouts.forEach((handle) => window.clearTimeout(handle));
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [map]);

  return null;
}

function FitPins({
  subPins,
  jobPins,
  selectedId,
}: {
  subPins: SubcontractorMapPin[];
  jobPins: WorkOrderMapPin[];
  selectedId?: string;
}) {
  const map = useMap();
  const viewKey = pinViewKey(subPins, jobPins);

  useEffect(() => {
    const selected = subPins.find((pin) => pin.id === selectedId);
    if (selected) {
      map.flyTo([selected.lat, selected.lng], Math.max(map.getZoom(), 8), { duration: 0.6 });
      return;
    }

    const points = [
      ...subPins.map((pin) => [pin.lat, pin.lng] as [number, number]),
      ...jobPins.map((pin) => [pin.lat, pin.lng] as [number, number]),
    ];
    if (points.length === 0) {
      map.setView(DEFAULT_CENTER, 5, { animate: false });
      return;
    }
    if (points.length === 1) {
      map.setView(points[0], 8, { animate: false });
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 8, animate: false });
  }, [jobPins, map, selectedId, subPins, viewKey]);

  return null;
}

export default function SubcontractorMapLeaflet({
  subcontractors,
  workOrders,
  selectedId,
  selectedJobId,
  satellite,
  onSelectSubcontractor,
  onSelectWorkOrder,
}: {
  subcontractors: SubcontractorMapPin[];
  workOrders: WorkOrderMapPin[];
  selectedId?: string;
  selectedJobId?: string;
  satellite: boolean;
  onSelectSubcontractor: (pin: SubcontractorMapPin) => void;
  onSelectWorkOrder: (pin: WorkOrderMapPin) => void;
}) {
  return (
    <MapContainer
      key={satellite ? "satellite" : "street"}
      center={DEFAULT_CENTER}
      zoom={6}
      minZoom={4}
      maxZoom={22}
      scrollWheelZoom
      className="subcontractor-leaflet-map h-[560px] w-full"
      style={MAP_SIZE}
    >
      <TileLayer
        attribution={
          satellite
            ? "Imagery &copy; Google"
            : "Tiles &copy; Esri — Esri, TomTom, Garmin, FAO, NOAA, USGS"
        }
        url={satellite ? SATELLITE_TILES : STREET_TILES}
        {...(satellite ? { subdomains: ["mt0", "mt1", "mt2", "mt3"] as string[] } : {})}
        maxNativeZoom={satellite ? 22 : 19}
        maxZoom={22}
        keepBuffer={6}
        updateWhenZooming={false}
      />
      {satellite ? <TileLayer url={LABEL_TILES} pane="overlayPane" /> : null}
      <SyncMapSize />
      <FitPins subPins={subcontractors} jobPins={workOrders} selectedId={selectedId} />

      {subcontractors.map((pin) => {
        const selected = pin.id === selectedId;
        const color = selected ? "#38bdf8" : statusColor(pin.status);
        return (
          <Fragment key={pin.id}>
            {pin.hasRecordedCoordinates && pin.serviceRadius !== null ? <Circle
              center={[pin.lat, pin.lng]}
              radius={milesToMeters(pin.serviceRadius)}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: selected ? 0.16 : 0.08,
                weight: selected ? 2 : 1,
              }}
            /> : null}
            <CircleMarker
              center={[pin.lat, pin.lng]}
              radius={selected ? 11 : 8}
              eventHandlers={{ click: () => onSelectSubcontractor(pin) }}
              pathOptions={{
                color: "#ffffff",
                fillColor: color,
                fillOpacity: 1,
                weight: 2,
              }}
            >
              <Popup>
                <div className="min-w-52 space-y-1 text-slate-900">
                  <p className="text-sm font-black">{pin.companyName}</p>
                  <p className="text-xs">
                    {pin.city}, {pin.state}{pin.serviceRadius !== null ? ` · ${pin.serviceRadius} mi listed radius` : ""}
                  </p>
                  <p className="text-xs">{pin.trades.join(", ") || "Trade TBD"}</p>
                  <button
                    type="button"
                    className="mt-2 w-full rounded bg-slate-950 px-2 py-1 text-xs font-bold text-white"
                    onClick={() => onSelectSubcontractor(pin)}
                  >
                    Open crew card
                  </button>
                </div>
              </Popup>
            </CircleMarker>
          </Fragment>
        );
      })}

      {workOrders.map((pin) => (
        <CircleMarker
          key={pin.id}
          center={[pin.lat, pin.lng]}
          radius={pin.id === selectedJobId ? 10 : 6}
          eventHandlers={{ click: () => onSelectWorkOrder(pin) }}
          pathOptions={{
            color: "#ffffff",
            fillColor: pin.id === selectedJobId ? "#a78bfa" : pin.subcontractorId ? "#38bdf8" : "#f97316",
            fillOpacity: 1,
            weight: 2,
          }}
        >
          <Popup>
            <div className="min-w-52 space-y-1 text-slate-900">
              <p className="text-xs font-bold uppercase tracking-wide text-orange-600">Job site</p>
              <p className="text-sm font-black">{pin.title}</p>
              <p className="text-xs">
                {pin.customerName} · {pin.locationName}
              </p>
              <p className="text-xs">
                {pin.city}, {pin.state} · {pin.status}
              </p>
              <button type="button" className="mt-2 w-full rounded bg-slate-950 px-2 py-1 text-xs font-bold text-white" onClick={() => onSelectWorkOrder(pin)}>Show coverage matches</button>
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
