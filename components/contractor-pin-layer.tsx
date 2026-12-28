"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Circle, CircleMarker, Marker, Polygon, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { statePolygons } from "../lib/contractor-geography";
import { coveragePreview, spreadPinTargets } from "../lib/subcontractor-map-coverage";
import type { SubcontractorMapPin, WorkOrderMapPin } from "../lib/subcontractor-pins";
import { milesToMeters } from "../src/lib/subcontractors/geo";

type Pin = SubcontractorMapPin;
type Target = { pin: Pin; position: L.LatLng; moved: boolean };

function statusColor(status: string) {
  const value = status.toLowerCase();
  if (value === "blocked") return "#c23434";
  if (value === "probation" || value === "inactive") return "#a95900";
  return value === "active" ? "#047857" : "#475569";
}

function CrewMarker({ target, selected, preview, select }: {
  target: Target;
  selected: boolean;
  preview: (id?: string) => void;
  select: (pin: Pin) => void;
}) {
  const { pin, position } = target;
  const marker = useRef<L.Marker>(null);
  const color = selected ? "#0369a1" : statusColor(pin.status);
  const icon = useMemo(() => L.divIcon({
    className: "crew-pin",
    iconSize: [30, 32],
    iconAnchor: [15, 31],
    // Only fixed palette values are inserted into the icon. Text is set separately.
    html: `<span aria-hidden="true" style="background:${color}"></span>`,
  }), [color]);

  useEffect(() => {
    const node = marker.current?.getElement();
    if (!node) return;
    node.setAttribute("aria-label", [pin.companyName, pin.locationLabel, coveragePreview(pin).description, pin.status].join(". "));
    const focus = () => preview(pin.id);
    const blur = () => preview();
    const activate = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        select(pin);
      }
    };
    node.addEventListener("focus", focus);
    node.addEventListener("blur", blur);
    node.addEventListener("keydown", activate);
    return () => {
      node.removeEventListener("focus", focus);
      node.removeEventListener("blur", blur);
      node.removeEventListener("keydown", activate);
    };
  }, [icon, pin, preview, select]);

  return <Marker ref={marker} position={position} icon={icon} zIndexOffset={selected ? 900 : 0}
    eventHandlers={{
      mouseover: () => preview(pin.id),
      mouseout: () => preview(),
      click: () => { preview(); select(pin); },
    }}
  />;
}

function CoverageBubble({ target }: { target: Target }) {
  const map = useMap();
  const { pin, position } = target;
  const coverage = coveragePreview(pin);
  const center = L.latLng(pin.lat, pin.lng);
  const states = pin.serviceStates.length || !pin.historicalState ? pin.serviceStates : [pin.historicalState];
  const path = { color: "#0369a1", weight: 2, fillColor: "#0ea5e9", fillOpacity: 0.21 };
  // Clamp the card to the visible map. It never intercepts the pointer, so the
  // active marker stays stable while the user moves across its coverage.
  const anchor = map.latLngToContainerPoint(position);
  const size = map.getSize();
  const width = Math.min(250, size.x - 16);
  const left = Math.max(8, Math.min(size.x - width - 8, anchor.x - width / 2));
  const vertical = anchor.y > 205 ? { bottom: size.y - anchor.y + 38 } : { top: anchor.y + 9 };
  const inView = anchor.x >= 0 && anchor.x <= size.x && anchor.y >= 0 && anchor.y <= size.y;
  return (
    <>
      {coverage.radius !== null
        ? <Circle className="crew-coverage" center={center} radius={milesToMeters(coverage.radius)} interactive={false}
            pathOptions={{ ...path, dashArray: pin.locationKind === "city" ? "5 4" : undefined }} />
        : states.map(state => statePolygons[state] &&
          <Polygon className="crew-coverage" key={state} positions={statePolygons[state]} interactive={false}
            pathOptions={{ ...path, dashArray: "5 4", fillOpacity: 0.12 }} />)}
      {coverage.radius === null && !states.length && (
        <CircleMarker className="crew-location-halo" center={center} radius={26} interactive={false}
          pathOptions={{ color: "#475569", weight: 1.5, dashArray: "4 4", fillOpacity: 0.1 }} />
      )}
      {inView && createPortal(
        <div className="crew-coverage-card" role="tooltip" style={{ left, width, ...vertical }}>
          <strong className="block text-sm">{pin.companyName}</strong>
          <div className="text-slate-300">{pin.locationLabel}</div>
          <div className="my-1 font-bold text-sky-200">{coverage.description}</div>
          <div>{pin.trades.join(", ") || "Trade unverified"} · {pin.status}{pin.tradeHint && ` · ${pin.tradeHint}`}</div>
        </div>,
        map.getContainer()
      )}
    </>
  );
}

export function ContractorPinLayer({ pins, jobs, selectedId, onSelect, onClear }: {
  pins: Pin[];
  jobs: WorkOrderMapPin[];
  selectedId?: string;
  onSelect: (pin: Pin) => void;
  onClear: () => void;
}) {
  const [hoverId, setHoverId] = useState<string>();
  const instance = useMap();
  const [zoom, setZoom] = useState(instance.getZoom());
  const [viewport, setViewport] = useState(() => instance.getSize());
  const [, refresh] = useState(0);
  const clear = () => { setHoverId(undefined); onClear(); };
  const map = useMapEvents({
    resize: event => setViewport(event.newSize),
    zoomend: event => setZoom(event.target.getZoom()),
    move: () => refresh(value => value + 1),
    click: clear,
    keydown: event => { if (event.originalEvent.key === "Escape") clear(); },
  });

  const targets = useMemo(() => {
    const project = (pin: Pin | WorkOrderMapPin) => map.project([pin.lat, pin.lng], zoom).round();
    const anchors = pins.map(project);
    const points = spreadPinTargets(anchors, jobs.map(project), viewport);
    return pins.map((pin, i) => {
      const point = points[i];
      const moved = !anchors[i].equals(L.point(point.x, point.y));
      return { pin, moved, position: moved ? map.unproject([point.x, point.y], zoom) : L.latLng(pin.lat, pin.lng) };
    });
  }, [map, zoom, pins, jobs, viewport]);

  const active = targets.find(({ pin }) => pin.id === hoverId) ?? targets.find(({ pin }) => pin.id === selectedId);
  return (
    <>
      {active && <CoverageBubble target={active} />}
      {targets.map(target => (
        <Fragment key={target.pin.id}>
          {target.moved && <Polyline positions={[[target.pin.lat, target.pin.lng], target.position]}
            interactive={false} pathOptions={{ color: active === target ? "#0284c7" : "#475569", opacity: 0.75, weight: active === target ? 2.5 : 1 }} />}
          <CrewMarker target={target} selected={selectedId === target.pin.id} preview={setHoverId} select={onSelect} />
        </Fragment>
      ))}
    </>
  );
}
