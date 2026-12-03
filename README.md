# Sakeni by Biograpi Living

Interactive 3D site for Sakeni, in Saburtalo, Tbilisi, at Vazha-Pshavela Ave. N25, by Medical University metro.

- One tower, block code `SK`: floors 8–35, 386 apartments (biograpi.ge catalogue). Most floors have 14 apartments; on six floors (9, 10, 11, 15, 20, 25), plans 1 and 2 are one apartment, Mokvi, so those floors have 13.
- Floors -1 to 7 (commercial, parking and offices) are drawn as the podium only. Parking and the penthouse level (36–37) are not part of this site. Offices and commercial space are labels only.
- Languages: Georgian, English, and Russian

The site is meant for [https://sakeni.biograpi.ge/](https://sakeni.biograpi.ge/). `public/CNAME` is that domain. It replaces the earlier 360° site ([SAKENI-360](https://github.com/gdvali777-jpg/SAKENI-360)). The 360° button still shows that site's four drone panoramas (view1–view4) from `gdvali777-jpg.github.io/SAKENI-360/`.

Built from the Matiani site ([MATIANI-3D-Landscape](https://github.com/gdvali777-jpg/MATIANI-3D-Landscape)).

Sales phone: 0322 500 505 (`tel:+995322500505`). WhatsApp: [https://api.whatsapp.com/send?phone=995577353581](https://api.whatsapp.com/send?phone=995577353581).

## Run locally

```bash
npm ci
npm run dev
```

Vite uses `base: '/'`. Open [http://localhost:5173/](http://localhost:5173/). GTM loads only on sakeni.biograpi.ge.

## Deploy

Pushes to `main`, and manual runs from the Actions tab, build the site and upload `dist/` to GitHub Pages (`.github/workflows/pages.yml`). On the repository, **Settings → Pages → Source** is **GitHub Actions**.

## Data

| Output | Script | Source |
| --- | --- | --- |
| `public/data/apartments.json` | `scripts/build-sakeni-data.py` | biograpi.ge `/ka/sa/apartments` (status, list price, areas, floor drawings), snapshot 3 Dec 2026 21:55 |
| `public/data/context.json` | `scripts/prep-sakeni-context.py` | OpenStreetMap extract, 720 m around the podium (OSM way 1385786420) |
| `public/data/isometry-floors.json` | `scripts/prep-sakeni-isometry.py` | biograpi.ge block drawing |
| renders, lobby, pool, gym, plans, sales PDFs, finish options | `scripts/prep-sakeni-media.py` | SharePoint Design Development / 01. Sakeni / 10. Marketing, Sale & IT |

Run `build-sakeni-data.py` before `prep-sakeni-context.py` and `prep-sakeni-media.py`. Only rows with property type ბინა are used; parking and penthouse rows are skipped. Prices are stored only for available apartments. The source holds no client data.

What is approximate:

- Apartment outlines come from each floor's public drawing, an axonometric view. They are projected onto plan axes, fitted floor by floor to floor 8, and turned to the OSM podium outline. They show where each apartment is, not its surveyed shape.
- Which long side faces the avenue is inferred from the plan (the row of one-bedroom apartments, plans 4–9, faces Vazha-Pshavela Ave). The tower is placed on the avenue side of the podium (5.5 m off its middle), as on the isometric facade drawing.
- Floor levels: floor 36 is at +128.66 m (penthouse SA sheet); 3.30 m a floor below it puts floor 8 at +36.26 m. Ceilings are 3.00 m.
- The info card gives residential floors 8–36 and 384 apartments, and biograpi.ge gives 390 apartments and 7 penthouses. The catalogue lists 386 apartments on floors 8–35, so the site follows the catalogue.
- Mokvi has no 3D plan on SharePoint. Its 2D plan is the apartment sheet in Interior / Appartment Plans / 2024.09.26_Appartments.

## UI

Explorer: floor, then apartment. The apartment card shows the 2D/3D plan, area, type, status, a price only when the apartment is available, the official floor and apartment PDFs, and the two finish options (Halo, bright; Eclipse, dark). The project panel has the lobby, hallway, pool and gym renders, renders and the info-card facts, starting with location and amenities. There is no exterior film and no drone set.

The site opens on the 3D view of the tower with the floor list (`?view=block&tower=SK&block=SK`); a bare address is rewritten to it before boot, and a link that names its own view keeps it. The render view (`?view=render`) shows the aerial photomontage over Vazha-Pshavela Ave (2025.08.04, montage 1). Each floor band is green for the share of free apartments and red for the rest.

Deep links: `?view=floor&tower=SK&floor=24`, `?apt=SK-24-221`, `?lang=ka|en|ru`, `?view=3d`, `?light=night`.

## Tests

```bash
npm run test:data
npx playwright test --config=playwright.smoke.config.js
```
