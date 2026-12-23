"""Group outdoor activities that followed the same path in the same direction."""

import math

MAX_LENGTH_DIFFERENCE = 0.10
ALONG_M = 250.0  # how far apart two activities may be at the same share of the distance
ACROSS_M = 60.0  # how far a point may stray from the other path; covers GPS error
COVERAGE = 0.92

Point = tuple[float, float]


def to_meters(path: list[list[float]], origin: list[float]) -> list[Point]:
    scale = 111_320.0
    shrink = math.cos(math.radians(origin[0]))
    return [((p[1] - origin[1]) * scale * shrink, (p[0] - origin[0]) * scale) for p in path]


def distance_to_segment(p: Point, a: Point, b: Point) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = dx * dx + dy * dy
    share = 0.0
    if length:
        share = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length))
    return math.hypot(p[0] - a[0] - share * dx, p[1] - a[1] - share * dy)


def coverage(a: list[Point], b: list[Point]) -> float:
    """Share of path a that lies on path b."""
    sample = a[:: max(1, len(a) // 50)]
    segments = list(zip(b, b[1:], strict=False))
    near = sum(any(distance_to_segment(p, s, e) <= ACROSS_M for s, e in segments) for p in sample)
    return near / len(sample)


def same_route(a: dict, b: dict) -> bool:
    if a["sport"] != b["sport"]:
        return False
    if abs(a["distance_m"] / b["distance_m"] - 1) > MAX_LENGTH_DIFFERENCE:
        return False
    origin = b["path"][0]
    pa, pb = to_meters(a["path"], origin), to_meters(b["path"], origin)
    # Cheap, and it also tells a loop run clockwise from the same loop run the other way.
    tenth = max(1, (len(pa) - 1) // 10)
    if any(math.dist(x, y) > ALONG_M for x, y in zip(pa[::tenth], pb[::tenth], strict=True)):
        return False
    return coverage(pa, pb) >= COVERAGE and coverage(pb, pa) >= COVERAGE


def group(items: list[dict]) -> list[list[dict]]:
    """Each item joins the first group whose original it matches. Pass them oldest first."""
    groups: list[list[dict]] = []
    for item in items:
        home = next((g for g in groups if same_route(item, g[0])), None)
        if home:
            home.append(item)
        else:
            groups.append([item])
    return groups
