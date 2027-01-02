# Solitary: story and module contract

Tone: Rodney is dry, warm, short sentences, British spelling. Never an em dash. Physics stays honest. Nothing cosmic or mystical: the life here is native, small, strange and real.
Motion always has a cause: no random timers or noise driving a body, a creature or a machine.
Livery: NASA and United States, navy #1b2c5c, red #99202c, white #e6e3da. Plain lettering and our own patch, never the official NASA insignia or logotype.
The rule for play: **every chore has an exploration shortcut**. Curiosity is the fastest way to survive.

## What happened (canon)
- The first crew (Lindqvist, Anand and two others) built Cairn Station and went home years ago.
- Cairn Two landed on Sol 0 with four people: Commander Mateo Ruiz, pilot Ingrid Halvorsen, Dr Amara Okafor, and Rodney, engineer (suit 04).
- Sol 140. Ruiz's appendix burst and turned to sepsis. Only the surgery in orbit could save him. Their ascent ship, the *Heron*, had lost a propellant tank to the winter: it could lift three people, not four. Ruiz had to be on it. Okafor had to keep him alive. Halvorsen had to fly it. "That left me. It was not brave. It was subtraction." Ruiz lived. They are on their way home.
- The next ship, *Wayfarer* (Adeyemi, Ferreira, Haddad, Brandt, Soto), was already on its way. It brings Rodney company and, in time, a way home. 86 sols alone, minus the 72 already done.
- Flight rule: on Sol 224 Wayfarer either brakes and stays or swings past. If nobody at Cairn answers, it goes home. Next chance: 26 months.
- Sol 212, afternoon. Something the size of a van comes apart eleven kilometres up. The mast falls (no radio), the panels scatter, the hab is holed, Rodney is knocked flat with a torn glove. One large piece, the Splinter, comes down east of the station.
- The Splinter cracked the ground. Something in the crack is alive. It came up from below, it did not fall from the sky.
- That night: three knocks through the floor. Rodney calls whatever it is the downstairs neighbour.
- Firing the first crew's ground sounder at Little Bowl gets an answer: three knocks, and the bowl floor slumps and opens. The Hollow: a cave, warm, wet with brine, full of light. The Neighbour lives there. It answers rhythms.

## Places (x east, z south, metres)
Station 0,0. Heron launch stage 170,70. Splinter 250,-110. Old rover 576,314. Sounder 579,444. Hole in the bowl floor 690,470. Lanterns: see SIGNALS in js/lore.js.
The Hollow is a separate space directly below the bowl, around (730, -300, 480): x and z stay inside the play radius, y is about -300.

## Modules and owners
| file | owner | what |
|---|---|---|
| js/intro.js + the opening inside js/setpieces.js | intro | prologue, opening, title |
| js/hollow.js | hollow | the hole, the cave, drifters, slow glass, the Neighbour |
| js/life.js | life | surface species: threads, lanterns, skimmers |
| js/explore.js, controller.js, ui*.js, css | explore | listener pulse, jet pack, signals on compass and map, field notes, HUD |
| js/tasks.js | tasks | one gesture recipe per kind of job: clip pieces, tool, contact beats. controller.js turns and steps Rodney into place, then plays it |
| js/flags.js | flags | the US flags round the station: one cloth, a ring of instanced ones, all moved by `G.env.wind` |
| js/sites.js, js/companion.js | sites | Heron stage, Splinter crater, Grandad the old rover |
| js/audio.js | audio | every new sound |
| js/missions.js, story.js, lore.js, inventory.js, survival.js, main.js | lead | flow, words, balance |

Each module exports `create<Name>(G)` returning an object stored at `G.<name>` with `update(dt)` (dt is 0 when paused) and optionally `warm({compile, upload})`. A module must never throw if another one is missing: use `G.x?.y?.()`.

### Shared state and helpers
- `G.missions.state.flags` (read only for modules): `listener, jet, splinter, knocked, holeOpen, hollowSeen, answered, grandad, told`. `G.missions.state.life` = array of species ids recorded.
- `G.missions.reached(id)` true once that mission has begun. `G.missions.LORE` = everything in lore.js.
- `G.missions.sync` events: modules should derive their visuals from flags every half second or on `missionsReset`, `restored`, `story`, because saves and rewinds can move state backwards.
- Interactables go in `G.interactables` as `{id, pos: Vector3, radius, label: () => string|'' , hold: seconds or fn, anim, enabled: () => bool, onUse(it)}`.

### Events (emit -> who listens)
| event | data | from -> to |
|---|---|---|
| `specimen` | `{id: speciesId, pos}` | life, hollow -> missions (records, field notes, caption) |
| `listen` | `{pos}` | explore -> life, hollow, missions: the listener was fired |
| `signal` | `{id, state: 'heard'|'found'}` | explore -> missions |
| `hollow` | `{phase: 'open'|'enter'|'exit'|'answered'}` | hollow -> missions, audio |
| `site` | `{id: 'heron'|'splinter'|..., part}` | sites -> missions |
| `grandad` | `{state: 'awake'}` | companion -> missions |
| `story` | `{flag}` | missions -> everyone: a flag changed |

### Module APIs
- `G.explore`: `signals` (array, see lore.js SIGNALS for the shape), `addSignal(s)`, `pulse()`, `jet: {fuel: 0..1, on: bool}`, `heard: Set`.
- `G.hollow`: `active` bool, `enter()`, `exit()`, `height(x, z)`, `hole: {x, z}`, `canAnswer()`.
- `G.life`: `nearest(speciesId, pos)`.
- `G.companion`: `awake, pos, mode: 'tend'|'follow', toggle()`.
- `G.groundOverride(x, z, yRef)`: when set and it returns a number, the player stands on that instead of the terrain. Hollow sets it while active and clears it on exit.

### Sound names (audio owner provides, others may call at once: unknown names are ignored)
play: `knock` (one deep knock through the ground), `listen_ping`, `listen_back` (opts.rate for pitch), `collapse`, `thread`, `lantern_open`, `lantern_close`, `skimmer`, `drifter`, `glass` (opts.rate), `neigh_0..neigh_2` (three answering tones, low mid high), `neigh_happy`, `specimen`, `jet_start`, `jet_empty`, `servo_hello` (Grandad), `voice` (a short burst of muffled radio speech, opts.len).
loop: `jet`, `hollow_air`, `drip`, `servo`, `launch`. moods: `wonder`, `hollow`, `farewell`.
