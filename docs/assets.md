# Карта и сцена погрузки

## География

- Берега и границы взяты из [Natural Earth Admin 1, масштаб 1:50 млн](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_1_states_provinces.geojson), реки из [Natural Earth Rivers, 1:10 млн](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_rivers_lake_centerlines.geojson). Оба набора находятся [в общественном достоянии](https://www.naturalearthdata.com/about/terms-of-use/). Границы и русла упрощены для схемы. Чтобы пересобрать public/geo/sakha.json, сохраните исходные GeoJSON в .local/scenes/regions.json и .local/scenes/rivers.json и запустите `python scripts/art/map.py`, затем `python scripts/art/svg-map.py` для обновления базовой SVG-схемы.
- Координаты Якутска ([2013159](https://www.geonames.org/2013159/)) и 34 районных центров из [GeoNames](https://www.geonames.org/export/) округлены до тысячных долей градуса. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Идентификаторы центров приведены в src/db/directions.ts.
- Линия соединяет точки условно. Положение машины зависит только от этапа заявки. Плитки, внешние шрифты и службы геолокации не используются. [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) распространяется по BSD-3-Clause. На открытии видна лёгкая SVG-схема из тех же данных, с выбором направления и зумом. На подходящем широком экране MapLibre может подгрузиться только после взаимодействия с картой. Без WebGL и при сбое SVG остаётся доступной.

## Погрузка

Грузовик, подъёмник, коробки, деревья и снежная площадка созданы для «Северного рейса» процедурно, без сторонних моделей и текстур. Для файлов truck.glb, boxes.glb и loading-*.webp в public/models действует [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.ru). Для повторной генерации запустите из корня проекта `blender -b --factory-startup -P scripts/art/models.py` в Blender 5.3.

Число коробок в кузове иллюстрирует большую долю занятой вместимости по массе или объёму. В 3D доступно 16 мест, статичные превью показывают ближайшую сверху ступень из 0, 1, 4, 8, 12 и 16. Коробка на подъёмнике в расчёт не входит. Точные значения приведены под изображением.
