# Planet and sky textures

[INOVE, Solar System Scope](https://www.solarsystemscope.com/textures/) provides these textures under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The filenames here omit the original resolution prefix.

| Source texture | File |
| --- | --- |
| Saturn, 2K | `saturn.jpg` |
| Saturn ring color and opacity, 2K | `saturn_ring_alpha.png` |
| Mars, 2K | `mars.jpg` |
| Earth day, 2K | `earth_daymap.jpg` |
| Earth night, 2K | `earth_nightmap.jpg` |
| Earth specular, 2K | `earth_specular_map.tif` |
| Earth clouds, 2K | `earth_clouds.jpg` |
| Moon, 2K | `moon.jpg` |
| Sun, 2K | `sun.jpg` |
| Stars and Milky Way, 8K | `stars_milky_way.jpg` |

The build extracts ring samples, reduces the sky to a luminance map, packs color, surface masks, clouds and lights into texture channels, and renders the miniature Saturn used at launch. The app reprojects, recolors, lights and animates the maps. Orbital scale, motion and lighting are artistic interpretations. Textures are also credited under Home → Search → Credits.

## Lunar elevations

[`ldem_4_uint.tif`](https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/ldem_4_uint.tif) is a separate NASA dataset from the NASA Scientific Visualization Studio, [CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/), Ernie Wright (USRA), Noah Petro (NASA/GSFC), and the Lunar Reconnaissance Orbiter LOLA team. See [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).

The build converts the 1440 × 720 unsigned elevation grid from half-meter units to 80-meter steps. The renderer computes a slope in local tangent space, samples nearby heights along the light direction and exaggerates the relief for small screens. This visualization is illustrative.

## Simulated detail

The build generates a repeatable 512 × 512 texture of crater rims, ejecta and fine surface slopes in `Regolith.kt`. At close range the shader blends three projections over Mars and the Moon. This detail, the moving dust and the aurora are artistic simulations.
