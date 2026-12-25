# personal-website

My website: https://siddammanur.vercel.app/

![The top of the page: a short intro on the left, wired to a drawing of a chip on the right](docs/screenshot.png)

It's plain HTML, CSS and JavaScript, and Vercel runs no build step. Vercel publishes `site/` as it is and nothing else. The settings are in `vercel.json`.

## The parts you can play with

**The chip.** The traces are routed on a 20px grid, and no two of them share a grid point. On a wide screen, six wires run from my bullets to blocks on the chip. If you turn the sound on, there's a quiet hum, and each wire has a soft low note that swells while you point at it. The trace nearest the pointer lights up. Links show a small label saying where they go.

**The frame field.** Every spot has four directions, a quarter turn apart. The numbered points are where the grid can't line up: three heavy lines meet at a 3, and five at a 5. Bending energy adds up the square of how fast the directions turn across the plane, leaving out a small disc around each point. It works out to a sum over pairs of points, so a 3 and a 5 attract, and two of the same kind repel. "optimize it" runs gradient descent on that sum, with a minimum distance so the points don't cancel out. It settles in a nearby low spot, which isn't always the lowest one.

**Things I mod.** Six objects that come apart, shown in 3D with three.js, which only loads once that section is close. Five are models made in Blender. The minecraft one is copies of a single cube, and changing the version moves the same cubes into a new shape. In 1.8.9, click a fighter to land a big hit. In 1.12, the zombies turn toward your pointer.

## Run it

```sh
npm start        # http://localhost:8080
```

That needs npm and Python 3. The tests need a few packages as well:

```sh
npm install
npx playwright install
npm test
```

GitHub runs the same tests on every push to `main`.

## Change it

- **Text:** `site/index.html`, including the notes for each object and the labels on links. Part names have to match the ones in `site/js/bench/models.js`. The parts listed there as mods turn gold on the drawing. Button labels that change are in `site/js/chip/view.js` and `site/js/field/view.js`, and the names on the chip are in `site/js/chip/layout.js`.
- **3D models:** `models/` holds the Blender files and the scripts that made them. After editing a `.blend`, export it with `blender -b models/mouse.blend --python models/scripts/export.py -- 2.3`. The last number is the model's opening angle, from `site/js/bench/models.js`. The minecraft blocks and how they move are in `site/js/bench/`: `fight.js` for 1.8.9, `horde.js` for 1.12 and `worlds.js` for 1.21. After changing them, run `npm run stills` to redraw the pictures for browsers without WebGL.
- **Colors and type sizes:** `site/css/tokens.css`. Colors drawn on the canvases are in `site/js/`: the chip's blocks in `chip/layout.js`, the minecraft blocks in `bench/fight.js`, `bench/horde.js` and `bench/worlds.js`, and the rest in the scripts that draw them.
- **three.js:** `npm run three` bundles the parts listed in `tools/three-parts.js` into `site/js/vendor/three.js`.
- **The cursor:** `npm run cursors` redraws it from the shapes in `tools/make-cursors.js`. `site/css/cursors.css` says where each one is used.
- **The site's address:** `npm run address -- https://example.com` changes it in `site/index.html`, `site/sitemap.xml`, `site/robots.txt` and this file.
- **Fonts:** browsers keep font files for a year, so give a changed font a new file name, and update it in `site/index.html`, `site/css/site.css` and `site/css/404.css`.

## Credits

[three.js](https://threejs.org) draws the 3D models, under the MIT license. The code is under the [MIT license](LICENSE). The font is [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk), under the [SIL Open Font License](site/fonts/OFL.txt).
