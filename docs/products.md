# Изображения витрины

Для учебной витрины каждую позицию сняли виртуально отдельным запросом к встроенному генератору изображений ImageGen. Упаковки иллюстративные. Состав, вес, объём и цена единицы продажи заданы в [каталоге](../src/db/products.ts).

| Файл | Единица продажи |
|---|---|
| [Масло Sunny Gold](../public/products/oil.webp) | Ящик из 12 бутылок |
| [Яйца](../public/products/eggs.webp) | Десяток, 10 яиц |
| [Рис](../public/products/rice.webp) | Упаковка из 6 пачек |
| [Мука](../public/products/flour.webp) | Упаковка из 5 пакетов |
| [Сахар](../public/products/sugar.webp) | Упаковка из 10 пакетов |
| [Макароны](../public/products/pasta.webp) | Коробка из 12 пачек |
| [Сгущённое молоко](../public/products/milk.webp) | Ящик из 12 банок |
| [Чай](../public/products/tea.webp) | Коробка из 10 пачек |

Для статичной версии первого экрана подготовлена [иллюстрация погрузки](../public/brand/delivery.webp). Все изображения локальные. При преобразовании в WebP использованы sharp, качество 86 и вписывание без обрезки. Формат карточек 800 × 534, иллюстрации 1664 × 936.

## Запросы

Каждый запрос для карточки состоит из общей части и одной строки Subject со следующей строки. Ниже приведены исходные тексты.

```text
Use case: product-mockup. One beautiful high-end studio ecommerce photograph for a wholesale grocery catalogue in Yakutia. Single sellable multipack as described below. Landscape 3:2 composition. Seamless true white background and white matte floor with no horizon, no vignette. Large softbox above left, bright diffused fill, short delicate realistic grey contact shadow falling right. Premium saturated colours and precise natural textures; entire product razor sharp, 85mm lens from a slightly elevated three-quarter frontal angle, front face dominant with right side visible. Centred product occupies circa 75 percent of frame width, maximum 82 percent height; leave clear white margins all around. No crop, no loose ingredients, no decorations, no hands, no watermark, no signage, no logos, no text except specified label.
```

### oil.webp

```text
Subject: Twelve clear 1 litre fluted PET bottles of bright golden-yellow sunflower oil with sunny yellow caps packed upright in a single shallow natural light kraft corrugated carton tray, exactly FOUR across, THREE rows deep. Front of tray only one quarter bottle height to reveal vibrant labels: white and rich forest green with one big yellow sunflower, legible dark green lettering "Sunny Gold" on two lines. Simple small dark green sunflower motif printed on kraft tray. Beautiful glowing oil highlights.
```

### eggs.webp

```text
Subject: One open natural light-grey moulded pulp ten-egg carton, lid folded up and slightly back. Exactly TEN warm brown eggs, two regular rows of FIVE, no more. Authentic speckled eggshells in warm caramel to sandy beige tones, fine fibrous carton detail. Entire carton including lid and eggs fully visible, unbranded, no label, no writing.
```

### rice.webp

```text
Subject: One compact six-pack of upright clear cellophane brick bags of pearly white long grain rice, exactly THREE across and TWO deep, bundled by a neatly transparent shrink-wrap sleeve. Beautiful deep teal and white paper bands, minimalist single gold rice sprig on each, bold legible Cyrillic "РИС". Clearly visible individual rice grains in transparent top and bottom portions. No box.
```

### flour.webp

```text
Subject: One pack of FIVE premium white paper flour bags standing upright, carefully arranged three in front, two slightly higher behind, held together with a discreet clear film band. Crisp folded paper tops, bold warm ochre-yellow lower half with fine wheat sheaf illustrations; the white upper half reads "МУКА" in strong navy Cyrillic. No box, no loose flour.
```

### sugar.webp

```text
Subject: A single rectangular multipack of exactly TEN upright white paper packets of granulated sugar, five packets across and two rows deep. Neat folded creases and bright sky blue sugar cube print with bold deep blue Cyrillic "САХАР", wrapped as one block in glossy clear film, tops visible. No box.
```

### pasta.webp

```text
Subject: One shallow open rectangular kraft cardboard display box containing twelve clear upright cellophane packets of golden dry ridged penne pasta, 4 across 3 deep. Warm vermilion red paper bands with simple cream wheat illustration, transparent windows revealing real pasta tubes. Bright red crimped packet tops, front lip of carton low, no writing.
```

### milk.webp

```text
Subject: One shallow open kraft cardboard tray holding twelve cylindrical metal cans of sweetened condensed milk in a 4 by 3 array, silver tops with concentric rings, classic blue and white geometric diamond pattern wrapping each can with prominent Cyrillic "Сгущёнка" in dark blue. Front of tray is low enough to see can labels. Slightly more elevated view to see twelve tops.
```

### tea.webp

```text
Subject: A single open shallow natural kraft display box of exactly ten premium small rectangular black tea paperboard cartons standing upright, five across and two deep. Deep emerald green cartons printed with delicate etched tea leaf botanicals and gold foil borders. Clearly legible cream Cyrillic "ЧАЙ" on each, no other text. Carton lip is low so lettering shows.
```

### delivery.webp

```text
Use case: stylized-concept. Wide landscape 16:9 hero artwork for a premium Arctic cargo delivery service in northern Yakutia. Create a beautiful miniature animated-film style 3D scene with the care of a handcrafted scale model and subtly faceted forms, an advertising illustration, no interface. Place a large friendly and capable vivid cobalt-blue medium-duty cab-over box truck in three-quarter view, facing towards the left and slightly towards viewer, parked in powder snow. Truck occupies most of the composition from 20% to 80% width, bottom near 80% height. Detailed chunky treaded black tires, real axles, blue cab with charcoal windshield and silver mirrors, warm amber roof marker lights, headlights on, silver-white enclosed cargo box with blue trim and a simple blue double mountain graphic. At the truck's rear on the right an open loading platform, a small orange pallet trolley and neatly stacked kraft cardboard shipping boxes tied with orange tape. Background: endless pristine snow with curving tire tracks, distant layered jagged snow-capped blue mountains, scattered spruce trees heavy with white snow, a small rustic timber depot with lit golden windows at right distance. Clear pale icy blue sky, low winter sun from upper left, beautiful soft directional shadows in cornflower blue, highlights glinting on snow. Bright modern high-key palette with deep confident blues, clean whites, a few orange accents. Polished tactile, cinematic yet uncluttered, satisfying volumes, clearly silhouetted truck and boxes stand out against scenery. A soft white snowy haze into the extreme left edge and bottom edge to blend naturally into a pale webpage. Full bleed edge to edge, no frame, NO lettering, no numbers, no labels, no signposts, no humans, no watermarks, no text anywhere.
```
