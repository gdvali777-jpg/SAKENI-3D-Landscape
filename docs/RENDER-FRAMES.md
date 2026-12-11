# Render frame

The `?view=render` view shows one still, `hero`: render.ge street render 01 (Exterior / 2024.05.15_Renders by render.ge / 01.jpg, 3306 × 4998 source, served at 2000 × 3024). It has an SVG band for each residential floor (8–35) and is a stop-frame, not a 360° turn.

The tower is seen face on, so the floor lines are level. `frame.edges.SK` gives the left edge (x 810) and the right edge (x 1690), each running from the slab under the penthouse level (y 619, top of floor 35) to the bottom of floor 8 (y 2090). The 28 floors are evenly spaced (`floorK` 0), about 52 px apart, and the bands follow the slab tops to within a few pixels.

A click picks the band whose own shape holds the point (`floorAtPoint` in `src/render-view.js`), so the bands open the right floor. Each band is green for the share of available apartments on that floor and red for the rest (`src/floor-match.js`).

To add a frame, put the WebP under `public/renders/`, measure the slab tops on each edge, and check the bands against the render at 1440, 768 and 390 px wide.
