# Solitary

Third-person Mars survival game that runs in the browser, built with three.js. You are a lone station caretaker in Jezero Crater: repair, explore, drive a rover, grow food and raise the incoming ship.

## Run locally

The game uses ES modules, so serve it over HTTP instead of opening `index.html` directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Credits

- [three.js](https://threejs.org) (MIT, see `vendor/THREE-LICENSE.txt`)
- Terrain from HiRISE and CTX orbital data
- Fonts: B612 and Literata (SIL Open Font License)
