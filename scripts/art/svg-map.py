"""Build the lightweight, projected SVG scheme from the local Natural Earth data."""

import json
import math
from pathlib import Path

GEO = Path("public/geo")
LAYERS = ("land", "sakha", "tributaries", "water")
TOLERANCE_SQUARED = 0.02 ** 2


def project(point):
    x, latitude = point
    clamped = max(-85, min(85, latitude))
    return x, -math.degrees(math.asinh(math.tan(math.radians(clamped))))


def simplify(points):
    """Ramer–Douglas–Peucker in projected degrees, preserving endpoints."""
    if len(points) <= 2:
        return points
    ax, ay = points[0]
    bx, by = points[-1]
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    high, pivot = 0, 0
    for index, (x, y) in enumerate(points[1:-1], 1):
        pos = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / length)) if length else 0
        offset = (x - ax - pos * dx) ** 2 + (y - ay - pos * dy) ** 2
        if offset > high:
            high, pivot = offset, index
    if high > TOLERANCE_SQUARED:
        return simplify(points[:pivot + 1])[:-1] + simplify(points[pivot:])
    return [points[0], points[-1]]


def number(value):
    return f"{value:.3f}".rstrip("0").rstrip(".")


def path(lines, closed):
    output = []
    for line in lines:
        points = [project(point) for point in line]
        selected = simplify(points)
        if closed and len(selected) < 4:
            selected = points
        output.append("M" + " ".join(f"{number(x)},{number(y)}" for x, y in selected))
    return "".join(output)


data = json.loads((GEO / "sakha.json").read_text(encoding="utf-8"))
shapes = "".join(f'<path id="{key}" d="{path(data[key], key in ("land", "sakha"))}"/>' for key in LAYERS)
(GEO / "sakha-schematic.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg"><defs>{shapes}</defs></svg>\n', encoding="utf-8",
)
