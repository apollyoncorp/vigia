# Design

Fire lookouts find a fire with a ring marked in degrees: they aim, and read direction and distance. Vigia does the same around your city. The ring is the one bold thing on the screen; everything around it stays quiet.

## Rules

1. Orange exists only where there is fire. Never on a button, a link or the logo.
2. The answer comes in words before the map: "2 hot spots within 100 km of Barretos".
3. Each kind of data has its own shape, not only its own color.
4. The age of the data is always on the screen.
5. One main button per screen. Its text says what it does.

## Colors

| Token | Dark | Light | Use |
|---|---|---|---|
| background | `#0a0b10` | `#ffffff` | Page |
| surface | `#10121a` | `#f4f4f2` | Bars, code |
| highlight | `#1c1f2b` | `#e6e6e2` | Hover |
| land | `#151823` | `#ecece8` | Map |
| ink | `#e8e2d6` | `#0a0b10` | Text and main button |
| ink, soft | `#aaa69d` | `#55565c` | Supporting text |
| fire | `#f2703a` | `#c2410c` | Fire, nothing else |
| tremor | `#8fb8de` | `#2b6390` | Earthquakes, focus ring |
| weather | `#e3c65b` | `#7a5c00` | Weather warnings |

Text keeps a contrast of at least 4.5:1 in both themes.

## Map marks

| Data | Mark |
|---|---|
| Fire | 7 px square, one per satellite detection |
| Earthquake | Circle that grows with the magnitude, dot in the middle |
| Weather warning | Outline along the limits of the warning, over a very faint tone |
| Search radius | Ring with a tick every 5 degrees, dotted ring at half the radius |
| Selected item | Line from the center to the ring, through the item, with distance and side |

What falls outside the ring is dimmed.

The tone of a warning is one flat color, so warnings that cover the same place never add up. It fades into the land on the way in and is gone at street level. The warning picked on the list is a little stronger and has a thicker outline.

## Map base

- Brazil, the states and the municipalities are the IBGE boundaries, in the land color.
- Rivers, roads, streets and their names come from OpenStreetMap, and appear only when the person gets close.
- Water is neutral, never blue, and darker than the land in both themes. Blue is the color of earthquakes.
- The credit to OpenFreeMap, OpenMapTiles and OpenStreetMap stays visible on the map.

## Type, space and controls

- Geist, regular and semibold. Geist Mono only for code.
- Sizes: 46 page title, 34 answer (30 on a phone), 22 section, 16 text, 14 supporting text.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64. Corner radius: 4.
- Buttons are 44 px tall, 36 px when compact. Fields are 48 px tall with 16 px text.
- The main button is the ink color, so it is light on dark and dark on light.
- Two columns from 860 px up: a 400 px list and the map. Below that, one column with the map in the middle.

## States every screen needs

Loading, nothing found, partial data (with the warning that hot spots may be missing), late data (with its age), source down with no data kept, and an error in a field with an example of the right value.
