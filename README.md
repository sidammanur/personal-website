# personal-website

My website: https://sidammanur.github.io/personal-website/

![The top of the page: a short intro on the left, wired to a drawing of a chip on the right](docs/screenshot.png)

It's plain HTML, CSS and JavaScript, and there's no build step. Everything in `site/` gets published as it is.

## The parts you can play with

**The chip.** The traces are routed on a 20px grid, and no two of them share a grid point. On a wide screen, six wires run from my bullets to blocks on the chip. If you turn the sound on, each wire plays one string of a guitar in standard tuning.

**The frame field.** Every spot has four directions, a quarter turn apart. The numbered points are where the grid can't line up: three heavy lines meet at a 3, and five at a 5. Bending energy adds up the square of how fast the directions turn across the plane, leaving out a small disc around each point. It works out to a sum over pairs of points, so a 3 and a 5 attract, and two of the same kind repel. "optimize it" runs gradient descent on that sum, with a minimum distance so the points don't cancel out. It settles in a nearby low spot, which isn't always the lowest one.

**Things I mod.** Six objects that come apart. Each one is a stack of extruded outlines, sorted from far to near and drawn on a 2D canvas.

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

## Change it

- **Text:** `site/index.html`, including the notes for each object. Part names have to match the ones in `site/js/bench/models.js`. Button labels that change are in `site/js/chip/view.js` and `site/js/field/view.js`, and the names on the chip are in `site/js/chip/layout.js`.
- **Colors and type sizes:** `site/css/tokens.css`. Colors drawn on the canvases are in `site/js/`: the chip's blocks in `chip/layout.js`, the objects in `bench/models.js`, and the rest in the scripts that draw them.
- **The site's address:** the canonical link, social image tag and structured data in `site/index.html`, plus `site/404.html`, `site/sitemap.xml` and `site/robots.txt`.

## Credits

The font is [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk), under the [SIL Open Font License](site/fonts/OFL.txt).
