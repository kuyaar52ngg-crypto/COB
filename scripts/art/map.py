"""Extract the local basemap from Natural Earth (see docs/assets.md)."""
import json
from pathlib import Path

folder = Path('.local/scenes')
layers = {'land': [], 'sakha': [], 'water': [], 'tributaries': []}


def features(name):
    return json.loads((folder / (name + '.json')).read_text())['features']


def simplified(line):
    points = []
    for x, y in line:
        pos = [round(x, 3), round(y, 3)]
        if not points or abs(x-points[-1][0]) + abs(y-points[-1][1]) > .04:
            points.append(pos)
    if line and line[0] == line[-1] and points[-1] != points[0]:
        points.append(points[0])
    return points


for feature in features('regions'):
    code = feature['properties']['iso_3166_2']
    if code not in ['RU-SA', 'RU-KYA', 'RU-CHU', 'RU-MAG', 'RU-IRK', 'RU-KHA',
                    'RU-AMU', 'RU-ZAB', 'RU-BU', 'RU-KAM']:
        continue
    geometry = feature['geometry']
    polygons = geometry['coordinates']
    if geometry['type'] == 'Polygon':
        polygons = [polygons]
    for polygon in polygons:
        ring = simplified(polygon[0])
        if len(ring) >= 4 and max(p[0] for p in ring) > 84:
            layers['sakha' if code == 'RU-SA' else 'land'].append(ring)

for feature in features('rivers'):
    geometry = feature['geometry']
    lines = geometry['coordinates']
    if geometry['type'] == 'LineString':
        lines = [lines]
    for line in lines:
        river = simplified([(x, y) for x, y in line if 92 < x < 174 and 53 < y < 79]) if line else []
        if len(river) > 1:
            layers['water' if feature['properties']['scalerank'] < 5 else 'tributaries'].append(river)

Path('public/geo/sakha.json').write_text(json.dumps(layers, separators=(',', ':')))
