# Maison Thomas

A personal wardrobe presented like a menswear store, with a stylist that builds outfits from it.

**Live:** https://maison-thomas-claude.vercel.app

## Run it on your computer

```
python3 -m http.server 8000
```

Open http://localhost:8000. There is no build step, no account and no API key.

## Layout

- `index.html`, `css/`: the pages and their look.
- `js/stylist.js`: judges outfits by color, contrast, layers, texture, shape, dress code and weather.
- `js/app.js`: draws the pages. `js/local.js`: device storage, free-text requests and live weather.
- `js/draw.js`: draws garments that have no photo.
- `data/catalogue.json`: the pieces, the lookbook and the looks that have a picture.
- `pieces/`, `looks/`: finished pictures. `figure/`: one photo of Thomas and a transparent layer per piece, stacked for any combination.
- `stylist/`: notes per piece, the lookbook, and `sync.py`, which copies new pictures into the site.

## What is stored where

Bookmarks and wear history stay in the visitor's own browser. Open `#mine` on your own device to switch on wear history, wardrobe gaps and picture requests there. "Use the weather where I am" sends a position rounded to about 10 km to [Open-Meteo](https://open-meteo.com/).

The stylist's rules and their published sources are listed in [stylist/SOURCES.md](stylist/SOURCES.md).

## Hosting

Vercel serves the files as they are: `vercel.json` skips the install and build steps.
