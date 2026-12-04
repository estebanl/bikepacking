"""Small geometry helpers shared by the MCP server and build_routes.py. Points are (lng, lat)."""
import math

R_KM = 6371.0088


def haversine_km(a, b):
    lng1, lat1, lng2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * R_KM * math.asin(min(1.0, math.sqrt(h)))


def _rdp_keep(pts, eps_km):
    """Ramer-Douglas-Peucker on a local equirectangular projection. Returns kept indexes."""
    n = len(pts)
    if n < 3:
        return list(range(n))
    lat0 = math.radians(sum(p[1] for p in pts) / n)
    kx, ky = 111.32 * math.cos(lat0), 110.57
    xy = [(p[0] * kx, p[1] * ky) for p in pts]
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        (x1, y1), (x2, y2) = xy[i], xy[j]
        dx, dy = x2 - x1, y2 - y1
        norm = math.hypot(dx, dy)
        best, idx = -1.0, -1
        for k in range(i + 1, j):
            x, y = xy[k]
            d = abs(dy * (x - x1) - dx * (y - y1)) / norm if norm else math.hypot(x - x1, y - y1)
            if d > best:
                best, idx = d, k
        if idx > 0 and best > eps_km:
            keep[idx] = True
            stack.append((i, idx))
            stack.append((idx, j))
    return [k for k in range(n) if keep[k]]


def simplify(pts, max_points):
    """Simplify a track to at most max_points points, keeping its shape. Returns [[lng, lat], ...]."""
    pts = [tuple(p[:2]) for p in pts]
    max_points = max(2, int(max_points))
    if len(pts) <= max_points:
        return [list(p) for p in pts]
    eps = 0.005
    while True:
        idx = _rdp_keep(pts, eps)
        if len(idx) <= max_points:
            return [list(pts[k]) for k in idx]
        eps *= 1.6


def bbox(pts):
    return [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]
