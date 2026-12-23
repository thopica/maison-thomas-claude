# Maison Thomas catalogue format (v1)

Photo work delivers into one folder: `catalogue.json` plus `pieces/` and `looks/`.
The website copies from there. Partial deliveries are fine; add pieces as they are ready.

```json
{
  "sample": false,
  "pieces": [{
    "id": "knit01",
    "slot": "knit",
    "type": "crewneck",
    "name": "Grey lambswool crewneck",
    "colors": [{"name": "Heather grey", "hex": "#9b9c9e"}],
    "pattern": "solid",
    "material": "Lambswool",
    "seasons": ["autumn", "winter"],
    "warmth": 3,
    "formality": 3,
    "rain": false,
    "note": "One or two sentences on what it is and how it sits.",
    "images": {"cutout": "pieces/knit01.webp", "worn": "looks/knit01-worn.jpg", "detail": "pieces/knit01-detail.jpg"}
  }],
  "looks": [{
    "pieces": ["tee01", "knit01", "jean01", "snkr01"],
    "image": "looks/look01.jpg",
    "spots": {"knit01": [48, 34], "jean01": [47, 66]}
  }]
}
```

- `id`: lowercase letters and digits only, no hyphens, never reused. It is part of public links.
- `slot`: base (tee, shirt, polo) | knit (sweater, hoodie, cardigan) | outer | bottom | shoes | extra (cap, scarf, belt).
- `type`: tee, shirt, polo, crewneck, quarterzip, hoodie, cardigan, blazer, coat, jacket, bomber, puffer, jeans, chinos, trousers, shorts, joggers, sneaker, runner, loafer, boot, dress shoe, cap, scarf, belt. Another word is fine.
- `colors`: main color first, measured from the corrected photo. `pattern`: solid, stripe, check, graphic, texture.
- `warmth`: 1 (thin tee) to 5 (winter coat). `formality`: 1 (gym) to 5 (suit). Leave `material` out if it can't be seen or read from a label.
- `cutout` (required): transparent WebP or PNG, 1200x1500, piece upright, centered, filling about 90% of the canvas. Shoes: the pair. No baked shadow.
- `worn` and look images: JPEG, 4:5 portrait, 1600x2000. `spots` are percent from left and top of the image.
- sRGB, no EXIF or location data, no HEIC or AVIF, under 600 KB each where possible.
- Everything in this file is public. No sizes, prices paid, or purchase details unless thomas asks.

## Worn layers

`"figure": {"base": "figure/base.jpg", "size": [1600, 2000], "spots": {"base": [x, y], ...}, "layers": {"shirt01": {"image": "figure/shirt01.webp", "open": "figure/shirt01-open.webp"}}}`

Every layer has the size of the base and is already in place. Order from the bottom: base, shoes, bottom, base top, open shirt, outer. A full picture in `looks` wins; a look with a missing layer is laid out flat. `stylist/sync.py` makes the small copies.
