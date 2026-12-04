#!/usr/bin/env python3
"""Build the planned-route catalog the MCP server serves (worker/routes/).

Reads every GPX file under gpx/ and writes:
  worker/routes/index.json   one summary row per route (no tracks)
  worker/routes/<id>.json    summary + waypoints + a simplified track

Run it from anywhere after adding or changing a GPX file, and commit the output:
  python3 heatmap-azure/build_routes.py
Standard library only.
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GPX_DIR = os.path.join(ROOT, "gpx")
OUT_DIR = os.path.join(HERE, "worker", "routes")
TRACK_POINTS = 1500          # stored track size; get_route simplifies further on request
CLIMB_HYSTERESIS_M = 5       # ignore elevation wiggles smaller than this

sys.path.insert(0, os.path.join(HERE, "worker"))
from geo import haversine_km, simplify  # noqa: E402


def _text(el, tag, ns):
    child = el.find(f"g:{tag}", ns)
    return child.text.strip() if child is not None and child.text else None


def parse(path):
    tree = ET.parse(path)
    root = tree.getroot()
    ns = {"g": root.tag.split("}")[0].strip("{")} if root.tag.startswith("{") else {"g": ""}
    meta = root.find("g:metadata", ns)
    name = _text(meta, "name", ns) if meta is not None else None
    link = None
    if meta is not None:
        l = meta.find("g:link", ns)
        link = l.get("href") if l is not None else None
    if not name:
        trk = root.find("g:trk", ns)
        name = _text(trk, "name", ns) if trk is not None else None
    pts, eles = [], []
    for tp in root.iter(f"{{{ns['g']}}}trkpt" if ns["g"] else "trkpt"):
        pts.append((round(float(tp.get("lon")), 6), round(float(tp.get("lat")), 6)))
        e = tp.find("g:ele", ns)
        eles.append(float(e.text) if e is not None and e.text else None)
    wpts = []
    for w in root.findall("g:wpt", ns):
        wpts.append({k: v for k, v in {
            "name": _text(w, "name", ns), "type": _text(w, "type", ns), "note": _text(w, "desc", ns),
            "lat": round(float(w.get("lat")), 6), "lng": round(float(w.get("lon")), 6),
        }.items() if v is not None})
    return name, link, pts, eles, wpts


def climb(eles):
    gain = loss = 0.0
    ref = None
    for e in eles:
        if e is None:
            continue
        if ref is None:
            ref = e
        elif e - ref >= CLIMB_HYSTERESIS_M:
            gain += e - ref
            ref = e
        elif ref - e >= CLIMB_HYSTERESIS_M:
            loss += ref - e
            ref = e
    known = [e for e in eles if e is not None]
    return (round(gain), round(loss), round(min(known)) if known else None, round(max(known)) if known else None)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    index = []
    written = set()
    for dirpath, _, files in sorted(os.walk(GPX_DIR)):
        for f in sorted(files):
            if not f.endswith(".gpx"):
                continue
            path = os.path.join(dirpath, f)
            rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
            rid = f[:-4]
            if not re.fullmatch(r"[a-z0-9_]{1,64}", rid) or rid == "index":
                sys.exit(f"{rel}: GPX file names must be lowercase snake_case (a-z, 0-9, _) to become route ids")
            if f"{rid}.json" in written:
                sys.exit(f"{rel}: route id {rid!r} is used by another GPX file; rename one of them")
            region = os.path.relpath(dirpath, GPX_DIR).replace(os.sep, "/")
            name, link, pts, eles, wpts = parse(path)
            km = sum(haversine_km(a, b) for a, b in zip(pts, pts[1:]))
            gain, loss, lo, hi = climb(eles)
            summary = {
                "id": rid,
                "name": name or rid.replace("_", " ").title(),
                "region": region,
                "distance_km": round(km, 1) if pts else None,
                "elevation_gain_m": gain if pts else None,
                "elevation_loss_m": loss if pts else None,
                "min_elevation_m": lo,
                "max_elevation_m": hi,
                "track_points": len(pts),
                "waypoints": len(wpts),
                "start": {"lat": pts[0][1], "lng": pts[0][0]} if pts else None,
                "end": {"lat": pts[-1][1], "lng": pts[-1][0]} if pts else None,
                "bbox": ([min(p[0] for p in pts), min(p[1] for p in pts),
                          max(p[0] for p in pts), max(p[1] for p in pts)] if pts else None),
                "gpx_path": rel,
                "map_page": f"routes/{rid}.html" if os.path.exists(os.path.join(ROOT, "routes", f"{rid}.html")) else None,
                "source_url": link,
            }
            summary = {k: v for k, v in summary.items() if v is not None}
            index.append(summary)
            detail = dict(summary, waypoint_list=wpts, track=simplify(pts, TRACK_POINTS))
            with open(os.path.join(OUT_DIR, f"{rid}.json"), "w") as out:
                json.dump(detail, out, separators=(",", ":"))
            written.add(f"{rid}.json")
    with open(os.path.join(OUT_DIR, "index.json"), "w") as out:
        json.dump(index, out, indent=1)
    written.add("index.json")
    for stale in set(os.listdir(OUT_DIR)) - written:
        if stale.endswith(".json"):
            os.remove(os.path.join(OUT_DIR, stale))
    print(f"wrote {len(index)} routes to {os.path.relpath(OUT_DIR, ROOT)}")


if __name__ == "__main__":
    main()
