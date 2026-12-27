<div align="center">

<img src="./assets/            artwork + narration MP3s
banner.svg" alt="3:17 — The Last Local" width="100%">

# 3:17 — The Last Local

**A first-person psychological horror game that runs entirely in your browser.**
No download. No install. Just headphones, a dark room, and a train that should not exist.

### ▶ [Play it live](https://jarvuuy-max.github.io/317-the-last-local/)

![Genre](https://img.shields.io/badge/genre-psychological%20horror-7a2e1d)
![Platform](https://img.shields.io/badge/platform-browser%20%2B%20mobile-1d3b2a)
![Engine](https://img.shields.io/badge/engine-Three.js%20r160-0a0d0b)
![License](https://img.shields.io/badge/license-MIT-d8c9a3)

</div>

---

## The story

Ten years ago, Kabir's sister **Anaya** boarded the last local train home.
The train never arrived. No wreck was found. No bodies. The station clock
at **Bhairavpur Junction** stopped at **3:17**, and it has not moved since.

Tonight, Kabir has come back to the abandoned station to find out what
happened to her. The departure board still lists one train as **ON TIME**.
The tea stall still keeps a cup hot for the signalman. And somewhere down
the dark platform, a tall man with a lamp is still doing his rounds.

Restore the station's power. Set the points. Call the train in.
Then choose what you are willing to pay to leave.

- **3 endings** — decided by what you found, and what you choose at the end
- **8 pages** of the station log hide the truth (collect them all… if you dare)
- **~20–40 minutes** per playthrough, with checkpoints and save/continue

## How it plays

You are unarmed. Your only tools are a torch with a dying battery, your
own two feet, and the dark itself.

- **He hears running. He sees light.** Crouch in the dark with your torch
  off and stay still — or hide inside a steel almirah and listen to his
  steps go past.
- **Mind (sanity)** drains in darkness and when he is near. Hot chai helps.
  If it empties, so do you.
- **The Signalman** patrols, stalks, searches and chases — with
  line-of-sight and noise awareness. His lamp turns red when he has you.
- Flickering sodium lamps, monsoon rain, a PA system that should be dead,
  and a fully **procedural soundscape** — every drip, drone, whisper and
  train horn is synthesized live with WebAudio. There are no audio files.

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | `W` `A` `S` `D` | Left virtual joystick |
| Look | Mouse (pointer lock) | Drag right side of screen |
| Interact | `E` | USE button |
| Flashlight | `F` | TORCH button |
| Sprint | `Shift` | RUN toggle |
| Crouch / hide | `C` or `Ctrl` | CROUCH toggle |
| Pause | `Esc` / `P` | ❚❚ button |

Difficulty: **Story / Standard / Nightmare**. Settings include graphics
quality (with auto-scaling), sensitivity, volume, subtitles, invert-Y and
a **reduced-flashing** mode for photosensitivity.

> ⚠️ Contains flashing lights, sudden sounds and jump scares.
> Headphones strongly recommended.

## Run it locally

It's a static site with zero build step. Any static server works:

```bash
git clone https://github.com/jarvuuy-max/317-the-last-local.git
cd 317-the-last-local
python3 -m http.server 8000
# open http://localhost:8000
```

## How it's built

| Piece | Approach |
| --- | --- |
| Rendering | [Three.js](https://threejs.org) r160 (vendored, no CDN), dynamic flashlight shadows, exponential fog, rain particles, film grain + vignette |
| Textures | 100% procedural — every wall, poster, signboard and the departure board is painted on canvas at load |
| Audio | 100% procedural WebAudio — ambience, heartbeat, whispers, PA announcements, the train |
| World | Hand-built station: booking hall, waiting room, station master's office, parcel godown, signal cabin, foot overbridge, water tower |
| AI | State-machine antagonist: dormant → patrol → stalk → chase → search, with sight + noise models |
| Save | `localStorage` checkpoints, settings persistence |
| Deploy | GitHub Pages via GitHub Actions ([workflow](.github/workflows/pages.yml)) |

```
index.html          shell + HUD/menus DOM
css/style.css       cinematic UI, grain, letterbox, touch controls
js/main.js          engine: world, player, AI, objectives, endings
js/story.js         all writing: intro, log pages, documents, endings
js/audio.js         procedural WebAudio sound design
js/textures.js      procedural canvas textures & signboards
js/entity.js        the Signalman (model + animation)
js/ui.js            menus, HUD, settings, mobile controls
js/three.module.js  vendored Three.js r160 (MIT)
```

## Status

**v2.0 — complete and playable start to finish**, all three endings included.
Built in one night as a surprise. Bug reports and ending theories welcome
in Issues — please mark spoilers.

### What's new in v2.0

- **Photoreal station** — real photo PBR textures (CC0 Poly Haven scans +
  framed real Indian station photographs: Howrah, Darjeeling, Hyderabad
  Deccan, Bandra via Wikimedia Commons), wet reflective platform, moonlight
  shadows, Hindi-first signage, cables, debris and dust.
- **The Signalman, terrifying** — near-silhouette elongated figure, void
  face under the cap, statue-still while watched, repositions unseen,
  proximity dread (heartbeat, vignette, FOV pulse, whispers).
- **Tighter story** — hook and Anaya's stakes in the first line, intro cut
  from ~64s to ~40s, escalating objectives, sharper log pages and endings,
  narration re-recorded in sync (same Indian English voice).
- Structure informed by research into P.T., Visage, MADiSON, Amnesia,
  Granny, Slender and itch.io horror.

### What's new in v1.2

- Narration is now **pre-recorded Indian English** shipped with the game
  (`assets/narration/`) — the same deep Indian voice at a normal pace on
  every device, no dependence on your browser's built-in voices.

### What's new in v1.1.1

- Narration now speaks in **Indian English** (en-IN voice preferred) at a **normal storytelling pace** — creepiness comes from the drone/rain/bell layering, not slow speech.

### What's new in v1.1
- **Creepy intro narration** — a deep, slow voice reads the opening (and the
  endings) over drone, rain, a distant bell and a heartbeat. Toggle in
  Settings → Narration voice; subtitles always on.
- **Living station grounds** — wet earth, ballast and puddles with real sheen,
  114 trees, bushes, grass and creepers, hand-carts and trolleys with spoked
  wheels, fences, telegraph poles and wires, village lights, hills, moon and
  ground fog around Bhairavpur Junction.
- **The Signalman, rebuilt** — peaked station-master cap, tattered coat with
  brass buttons, elongated arms, swinging signal lamp, glowing hollow eyes.
  No veil. No mercy.

## Credits

A game by **Yuvii** ([@jarvuuy-max](https://github.com/jarvuuy-max)).
Bhairavpur Junction, its staff and its last local are fictional.
Any resemblance to a station you have waited at, at 3:17 in the morning,
is entirely the point.

MIT licensed — see [LICENSE](LICENSE). Three.js is MIT licensed by its authors.
