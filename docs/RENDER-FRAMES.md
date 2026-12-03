# Render frame

The `?view=render` view shows one still, `hero` (render.ge 01, May 2024, the frontal street view of the Vazha-Pshavela Ave facade), with an SVG band for each residential floor (8–35). It is a stop-frame, not a 360° turn.

The viewer reads `public/data/render-frames.json`: `floorMin` 8, `floorMax` 35, one frame with the tower polygon in image pixels (1600 × 2419). The polygon runs from the slab under the penthouse level (y 495) to the bottom of floor 8 (y 1672). Floor bands are spaced evenly between them. Each band is filled green for the share of available apartments on that floor and red for the rest (`src/floor-match.js`).

To add a frame, put the WebP under `public/renders/`, add an entry with the tower corners for the new camera, and check the bands against the render at 1440, 768 and 390 px wide.
