# Sakeni site

The model uses the OpenStreetMap outline of the Sakeni podium (way 1385786420, building=construction) at Vazha-Pshavela Ave 25. The avenue runs along its south side.

- Origin: the area centroid of the outline, 41.727351, 44.760325.
- The tower is turned 7.5° (`ROT`), so its long side follows the outline (bearing 82.5°) along the avenue. It stands 5.5 m south of the middle of the podium, on the avenue side.
- The floor plate is drawn from the public biograpi.ge floor drawings (`scripts/build-sakeni-data.py`), projected from their axonometric view (axes 28° and 128°) onto plan axes and scaled by the published apartment areas: about 61.7 × 22.4 m.
- The podium (floors -1 to 7: commercial, parking and offices) fills the OSM outline up to +36.26 m, where floor 8 starts. Residential floors run 3.30 m apart up to floor 35; the penthouse level (36–37) is drawn as the roof.
- The site pad is the outline buffered by 4 m.

Context (buildings, roads, green, rail, amenities) is an Overpass extract:

```
[out:json][timeout:90];
(
  way(around:720,41.72738,44.76033)[building];
  way(around:720,41.72738,44.76033)[highway];
  way(around:720,41.72738,44.76033)[leisure];
  way(around:720,41.72738,44.76033)[landuse];
  way(around:720,41.72738,44.76033)[natural];
  way(around:720,41.72738,44.76033)[railway];
  node(around:900,41.72738,44.76033)[amenity];
  node(around:900,41.72738,44.76033)[shop];
  node(around:900,41.72738,44.76033)[railway=station];
  node(around:900,41.72738,44.76033)[highway=bus_stop];
  node(around:900,41.72738,44.76033)[public_transport];
  way(around:900,41.72738,44.76033)[amenity];
);
out geom;
```

`scripts/prep-sakeni-context.py` turns it into `public/data/context.json`.
