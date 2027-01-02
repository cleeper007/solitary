# Solitary

Third-person Mars survival game that runs in the browser, built with three.js.

You are Rodney. Seventy two sols ago the last ship off Mars could lift three people and there were four of you. Five more are on their way, something has just blown up in the sky, and the radio is dead. Get the station talking again before they fly past. Also, something under the ground has started knocking.

## Out there

- **Listener** (`Q`): fire it, stand still, and hear what answers. New signals show up on the map until you go and look.
- **Jet pack**: waiting at the launch site your crew left from. Hold `Space` in the air.
- **Six living things** to find and record in your field notes (`N`). Some only come out at night, and most of them do not like lamps or running.
- **The old rover**: still out there. It needs two battery cells and a friend.

`L` lamps, `F` wrist computer, `M` map, `R` rover, `H` for every other control.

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
