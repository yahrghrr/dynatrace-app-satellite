import { geoEquirectangular, geoGraticule10, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { FeatureCollection, Geometry, Position } from "geojson";

const MALAYSIA_ID = "458";

type Countries = Topology<{ countries: GeometryCollection }>;

let topoPromise: Promise<Countries> | null = null;
function loadTopo(): Promise<Countries> {
  topoPromise ??= import("world-atlas/countries-50m.json").then((m) => m.default as unknown as Countries);
  return topoPromise;
}

export interface Outlines {
  /** Every coastline and border, as polylines of [lon, lat]. */
  world: Position[][];
  /** Malaysia's outline, as polylines of [lon, lat]. */
  malaysia: Position[][];
}

/** Vector outlines, drawn as lines on the sphere so they stay crisp at any zoom. */
export async function buildOutlines(): Promise<Outlines> {
  const topo = await loadTopo();
  const world = mesh(topo, topo.objects.countries);
  const my: GeometryCollection = {
    type: "GeometryCollection",
    geometries: topo.objects.countries.geometries.filter((g) => String(g.id) === MALAYSIA_ID),
  };
  const malaysia = mesh(topo, my);
  return { world: world.coordinates, malaysia: malaysia.coordinates };
}

/**
 * Paints the Earth texture: a dark ocean, land as a dot matrix, and Malaysia as a solid,
 * lightly tinted shape so it reads clearly when zoomed in.
 */
export async function buildEarthCanvas(width = 4096): Promise<HTMLCanvasElement> {
  const topo = await loadTopo();
  const height = width / 2;
  const countries = feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry>;
  const malaysia = countries.features.filter((f) => String(f.id) === MALAYSIA_ID);

  const projection = geoEquirectangular()
    .translate([width / 2, height / 2])
    .scale(width / (2 * Math.PI));

  // Land mask (white = land, green = Malaysia)
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const mctx = mask.getContext("2d", { willReadFrequently: true })!;
  const mpath = geoPath(projection, mctx);
  mctx.fillStyle = "#fff";
  mctx.beginPath();
  mpath(countries);
  mctx.fill();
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

  ctx.fillStyle = "#070a10";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(150,170,200,0.06)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  path(geoGraticule10());
  ctx.stroke();

  // Land dots (Malaysia skipped: it is filled solid below)
  const step = width / 640;
  const r = step * 0.36;
  ctx.fillStyle = "rgba(170,185,205,0.72)";
  for (let y = step / 2; y < height; y += step) {
    const lat = 90 - (y / height) * 180;
    const stretch = 1 / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const sx = step * stretch;
    for (let x = (y / step) % 2 ? sx / 2 : 0; x < width; x += sx) {
      const i = (Math.floor(y) * width + Math.floor(x)) * 4;
      if (maskData[i + 1] < 128 || maskData[i] < 128) continue;
      ctx.beginPath();
      ctx.ellipse(x, y, r * stretch, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Malaysia: solid tint
  ctx.fillStyle = "rgba(106,159,216,0.38)";
  ctx.beginPath();
  for (const f of malaysia) path(f);
  ctx.fill();

  return canvas;
}
