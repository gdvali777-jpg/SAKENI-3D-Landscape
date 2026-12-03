# Render frame

The `?view=render` view shows one still, `hero`: the aerial photomontage over Vazha-Pshavela Ave (Exterior / 2025.08.04_Sakeni_Renders / montage_1_final_v2, 1920 × 1079). It has an SVG band for each residential floor (8–35) and is a stop-frame, not a 360° turn.

The tower is seen from above and to the side, so the floor lines slope. `frame.edges.SK` gives three edges measured on the balcony slab tops: the left edge (x 958), the near corner (x 1000) and the right edge (x 1228 to 1213). Each runs from the slab under the penthouse level (top of floor 35) to the slab under floor 8. Each floor is the band between the same fractions along all three edges, spaced with `floorK` -0.17: upper floors are nearer the camera, so they are a little taller. The bands follow the slabs to within about 1 px.

A click picks the band whose own shape holds the point (`floorAtPoint` in `src/render-view.js`), so the sloped bands open the right floor. Each band is green for the share of available apartments on that floor and red for the rest (`src/floor-match.js`).

To add a frame, put the WebP under `public/renders/`, measure the slab tops on each edge, and check the bands against the render at 1440, 768 and 390 px wide.
