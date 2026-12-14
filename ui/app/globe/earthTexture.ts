import { geoEquirectangular, geoGraticule10, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { FeatureCollection, Geometry } from "geojson";

const MALAYSIA_ID = "458";

/**
 * Paints a stylised "dot-matrix" Earth onto a canvas: deep-space ocean, land rendered as
 * glowing dots, faint borders and graticule, and Malaysia highlighted.
 */
export async function buildEarthCanvas(width = 4096): Promise<HTMLCanvasElement> {
  const topo = (await import("world-atlas/countries-50m.json")).default as unknown as Topology<{
    countries: GeometryCollection;
  }>;
  const height = width / 2;
  const countries = feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry>;
  const borders = mesh(topo, topo.objects.countries, (a, b) => a !== b);
  const malaysia = countries.features.filter((f) => String(f.id) === MALAYSIA_ID);

  const projection = geoEquirectangular()
    .translate([width / 2, height / 2])
    .scale(width / (2 * Math.PI));

  // Land mask
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const mctx = mask.getContext("2d", { willReadFrequently: true })!;
  const mpath = geoPath(projection, mctx);
  mctx.fillStyle = "#fff";
  mctx.beginPath();
  mpath(countries);
  mctx.fill();
  // Malaysia marked in red channel only = 0 so we can tell it apart
  mctx.fillStyle = "#0f0";
  mctx.beginPath();
  for (const f of malaysia) mpath(f);
  mctx.fill();
  const maskData = mctx.getImageData(0, 0, width, height).data;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const path = geoPath(projection, ctx);

  // Ocean
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#020815");
  grad.addColorStop(0.5, "#05172f");
  grad.addColorStop(1, "#020815");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Graticule
  ctx.strokeStyle = "rgba(60,140,255,0.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  path(geoGraticule10());
  ctx.stroke();

  // Faint land fill underneath dots
  ctx.fillStyle = "rgba(20,70,120,0.35)";
  ctx.beginPath();
  path(countries);
  ctx.fill();

  // Dots
  const step = width / 512;
  const r = step * 0.34;
  for (let y = step / 2; y < height; y += step) {
    const lat = 90 - (y / height) * 180;
    const stretch = 1 / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const sx = step * stretch;
    for (let x = (y / step) % 2 ? sx / 2 : 0; x < width; x += sx) {
      const i = (Math.floor(y) * width + Math.floor(x)) * 4;
      const red = maskData[i];
      const green = maskData[i + 1];
      if (green < 128) continue;
      const isMy = red < 128;
      ctx.fillStyle = isMy ? "rgba(185,140,255,0.8)" : "rgba(70,210,255,0.85)";
      ctx.beginPath();
      ctx.ellipse(x, y, r * stretch, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Borders
  ctx.strokeStyle = "rgba(120,220,255,0.35)";
  ctx.lineWidth = width / 4096;
  ctx.beginPath();
  path(borders);
  ctx.stroke();

  // Malaysia outline glow
  ctx.save();
  ctx.shadowColor = "rgba(170,110,255,0.9)";
  ctx.shadowBlur = width / 512;
  ctx.strokeStyle = "rgba(210,170,255,0.9)";
  ctx.lineWidth = width / 2400;
  ctx.beginPath();
  for (const f of malaysia) path(f);
  ctx.stroke();
  ctx.restore();

  return canvas;
}
