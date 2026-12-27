// 3:17 — The Last Local
// All story text for the game. Original fiction: Bhairavpur Junction,
// Kabir, Anaya and Signalman Harilal are invented. Any resemblance to a
// real station, railway or person is coincidence.
//
// v2.0 pacing pass: hook in the first line, Anaya's stakes inside the
// first card, intro cut 6 cards -> 4, every page/document/ending
// tightened. Scare structure across the run: quiet (board, key) ->
// sign (log book, whispers) -> threat (fuse sighting, power wakes him)
// -> chase (levers, train arrival) -> relief-or-price (the choice).
// Mid-game twist lives in log page 4: Anaya is awake, and kept.

export const STORY = {
  title: "3:17 — The Last Local",
  tagline: "Some trains are late. This one is ten years late.",

  // Written for spoken narration: short sentences, hard stops, pauses
  // the voice can lean on. Displayed as subtitles while spoken.
  // Card 1 = hook + stakes. Card 4 = threat. Nothing in between is
  // allowed to merely set the scene.
  intro: [
    "My sister Anaya boarded the last local ten years ago.\nThe train never arrived. Neither did she.\nTonight, she wrote to me.",
    "One line. No stamp. A child's hand:\n\"Bhaiya... I am still waiting.\"\nEveryone stopped searching. I did not.",
    "So I am back at Bhairavpur Junction. Closed. Empty.\nRain, and a clock stuck at 3:17 for ten years.",
    "Something here kept her. Something here kept the Signalman.\nTonight, it is waiting for me.",
  ],

  // One clear verb each, dread rising stage by stage: quiet errands
  // first, then the station — and he — wake up.
  objectives: {
    wake: "Get up. She is waiting somewhere in this station.",
    board: "Read the departure board. See what still runs here.",
    ironKey: "Find the iron key in the waiting room. You are not alone.",
    office: "Unlock the stationmaster's office. Quietly.",
    logbook: "Read the log book. Learn what happened at 3:17.",
    fuse: "Find a fuse in the parcel godown. Stay out of his lamplight.",
    insertFuse: "Put the fuse in the office box. Wake the station — and him.",
    cabin: "Reach the signal cabin. The lock has power now. So does he.",
    levers: "Set the three levers in the clock's order. He is coming.",
    train: "She is coming. Run — reach Platform 1.",
    choice: "Board with the truth, or burn the log. Choose before he does.",
  },

  // Eight pages, eight locks. Each opens on its sharpest fact; the
  // twist (page 4), the warning (page 6) and the two doors (page 7)
  // are the beats the whole run hangs on.
  notes: [
    {
      id: "page-1",
      title: "Station Log — Page 1",
      body: "If a voice calls your name from an empty platform, do not answer. The old stationmaster told me that when I joined. I laughed. Twelve years here, and I still love this place at night: lamp, points, signal, log, and the last local coming through the rain with every window lit. For one minute, Bhairavpur is not forgotten. I write the rule down now so I remember that I laughed. — Harilal, Signalman",
    },
    {
      id: "page-2",
      title: "Station Log — Page 2",
      body: "The bridge will not hold much longer. Nine days of rain, the river at the pillars, and the whole structure sings when a goods train crosses. Three letters asking for repair. No reply. Today Anaya waved from the local again, as always — she calls me Signal Uncle. Her brother Kabir runs beside the train until the platform ends. Good children. God keep them off this line in the monsoon. — H.",
    },
    {
      id: "page-3",
      title: "Station Log — Page 3",
      body: "3:10 in the morning. I heard the bridge go before I saw it — a sound like the earth clearing its throat. Then the local came round the bend, full of sleeping people, and my red lamp was only a small red moon in the rain. She could not stop in time. So I ran onto the track and prayed out loud, to anyone listening. Something in the fog listened. It asked what I would give to hold the train. I said: anything. — H.",
    },
    {
      id: "page-4",
      title: "Station Log — Page 4",
      body: "Anaya was awake. That is the part I cannot forgive. It held the train between the bend and the bridge, between one minute and the next, and the clock stopped with it: 3:17. I set the points three, one, seven — the hour she left — so the line remembers the way back. The passengers sleep and do not age. But Anaya saw me through the glass and called my name, so the station kept her as its surety. She is not dead. She is kept. — H.",
    },
    {
      id: "page-5",
      title: "Station Log — Page 5",
      body: "Eight pages, eight locks. Every road out of here brings me back to this platform. I tried to burn one page and the lamp burned my hand without flame, so I write instead. Last winter the station took my wife's face; I keep her name written on my wrist. At night Anaya knocks on the train window from inside the fog. Three knocks. I knock back twice. It is our language now. — H.",
    },
    {
      id: "page-6",
      title: "Station Log — Page 6",
      body: "Do not board that train in ignorance. Hear this, whoever reads: a passenger who does not know the truth simply sleeps, and wakes on this bench, and begins again. The station collects the ones who do not know. Years pass outside; here, only the rain changes. Kabir stopped coming to the fence. I was glad. Then I was sorry. My coat is heavier every year, and my lamp will not go out, even in daylight that never comes. — H.",
    },
    {
      id: "page-7",
      title: "Station Log — Page 7",
      body: "There are two doors left. Soon there will be no Harilal, only the Signalman, and no one will remember the bargain at all. So: carry this whole log aboard, all eight pages, and the train may finally arrive — the debt is known, and known debts can end. Or burn the log in the waiting-room stove. Fire breaks the bargain and frees Anaya at once, but whoever burns it takes my lamp, and my place. — H.",
    },
    {
      id: "page-8",
      title: "Station Log — Page 8",
      body: "Kabir, if you are reading this, she was right. For ten years Anaya has sat awake in that held train, saying her bhaiya will come. She is not a ghost. She is a girl who has waited one long night, and she forgives me, which I do not deserve. Read every page. Then board, call her name, and take her into the morning. Do not burn this book for us. We have had enough of other people paying. — Harilal",
    },
  ],

  documents: {
    departureBoard: {
      title: "Departure Board",
      body: `BHAIRAVPUR JUNCTION — PRASTHAN / DEPARTURES

05:40   MORNING PASSENGER ....... CANCELLED
07:15   CITY LOCAL .............. CANCELLED
11:30   MAIL EXPRESS ............ CANCELLED
16:05   AFTERNOON LOCAL ......... CANCELLED
21:50   NIGHT PASSENGER ......... CANCELLED
03:17   LAST LOCAL .............. ON TIME

Below, in chalk, in a child's handwriting:
"bhaiya the train is only waiting"`,
    },
    logBook: {
      title: "Stationmaster's Log Book",
      body: `The last page is dated ten years ago. Neat handwriting, then a scrawl.

"Power failed at 3:09. Fuse blown in the office box. Spares in the parcel godown.

3:17 — Last local due. Harilal on duty. Bridge unsafe. God forgive us, we ran her anyway.

3:17 —

3:17 —

3:17 —"

Then the same time, again and again, until the ink runs out.`,
    },
    waitingRoomPoster: {
      title: "Waiting Room Poster",
      body: `A faded poster, curling off the wall. A painted train runs through green hills toward a rising sun.

"RAIL SE DESH DEKHO — SEE YOUR COUNTRY BY RAIL!
Clean stations. Safe journeys.
Every passenger reaches home."

Someone has scratched out "Every" with a nail. Under it, in pencil, one word:

"Almost."`,
    },
    teaStallMenu: {
      title: "Tea Stall — Price List",
      body: `SHARMA TEA STALL — PLATFORM No. 1
(Est. 1974. Prices as painted, ten years ago.)

Cutting chai ............ ₹5
Adrak chai .............. ₹8
Bun maska ............... ₹10
Samosa (2 pc) ........... ₹12
Boiled egg .............. ₹6
Biscuit packet .......... ₹5

At the bottom, in fresh chalk that should not be fresh:
"signalman saab — chai garam rakhi hai. paise nahi. kabhi nahi."`,
    },
    officeNotice: {
      title: "Office Notice",
      body: `SUCHNA — NOTICE, ALL STAFF

1. Parcel godown key hangs by the office door. Return it after use.
2. Spare fuses: godown, top shelf.
3. Signal cabin lock is electric. No power, no entry.
4. The last local is NOT to be signalled through in heavy rain until the bridge is repaired.

Point 4 has been underlined so many times the paper has torn.`,
    },
    signalCabinChart: {
      title: "Signal Cabin — Lever Chart",
      body: `POINTS AND SIGNALS — BHAIRAVPUR

Lever 1 — Platform line
Lever 2 — Goods siding
Lever 3 — Main line, bridge side
Lever 4 — Shunting neck
Lever 5 — Home signal
Lever 6 — Starter signal
Lever 7 — Calling-on signal

Pencilled in the margin, in Harilal's hand:
"To call her in, set the road the way the clock remembers. Bridge side first. Then the platform. Then call her home."`,
    },
  },

  // The PA lies, and gets more personal as the night goes on.
  announcements: [
    "Attention, passengers. The last local is running ten years late. The inconvenience is regretted.",
    "Passengers are requested to remain seated. Remain seated. Remain—",
    "The train now arriving at platform one is the train that never arrived. Mind the gap.",
    "Attention. A girl is waiting for her brother. Will Kabir please come to the train. Will Kabir please come to the train.",
    "Lost property will be kept at this station forever. Lost passengers will be kept at this station forever.",
    "We thank you for travelling with us. You will not be reaching your destination. You will be reaching your destination.",
  ],

  // Anaya tells the truth, in the order a player needs it.
  whispers: [
    "Bhaiya… is that you?",
    "Don't answer the platform. It knows your name now.",
    "Three knocks means I am awake. Knock back twice.",
    "He keeps the fire. He keeps everything.",
    "I counted the rain for ten years. I lost count.",
    "Read all the pages, bhaiya. Then call me.",
    "If you sleep on the train, you will wake on the bench.",
    "It is still 3:17. It is always 3:17. Come and finish it.",
  ],

  // Same structure and paragraph counts as before (narration files map
  // 1:1); each ending now lands its last line and stops.
  endings: {
    dawn: {
      title: "DAWN",
      body: [
        "You board with all eight pages in your hands, and you say her name the way you said it across this platform when you were both children. The carriage lights flicker. Somewhere ahead, brakes sigh. The held minute lets go.",
        "Anaya sits by the window exactly as she was, school bag on her knees. Ten years fall off her face at once and she cries — not from fear, but because the rain has stopped and she can hear birds. \"You took long,\" she says. \"I know. Hold my hand.\"",
        "The train crosses a bridge that is whole again in the first grey light. Behind you, the station clock shudders, ticks once, and moves to 3:18. On the platform an old man with a lamp lifts his hand. Then the mist takes Bhairavpur, gently, like a page being turned.",
        "She will need time. So will you. Some nights you will both wake at 3:17 and listen for a train. But the sun comes up now. Every morning, it comes up.",
      ],
    },
    passenger: {
      title: "PASSENGER",
      body: [
        "You board without the whole truth, and the train accepts you the way deep water accepts a stone. The seat is warm. The window is fogged. A girl's voice, very far away, says your name once — then the rhythm of the wheels smooths it away.",
        "You sleep better than you have slept in ten years. That is the worst part. No pain here, no hunger, no morning. Only rain on the roof, and a clock that never needs winding.",
        "You wake on the platform bench. Rain. No announcements. No people. The board says the last local is on time. You do not remember why your hands are shaking. You only know you have to read the board.",
        "It is 3:17. It has been 3:17 for ten years. Tonight, it is waiting for you.",
      ],
    },
    signalman: {
      title: "SIGNALMAN",
      body: [
        "The log burns blue at the edges, then gold, each page giving up its writing like a held breath. The stove roars once — and beyond the bend, a train held for ten years rolls forward, gathers speed, and is gone into the dark with all its sleeping passengers.",
        "Anaya walks out of the mist free, blinking, alive, and runs to you. You hold her exactly as long as the bargain allows, and tell her the only things that matter: go home, tell Ma, do not come back to this station. Not for me. Never for me.",
        "Then the lamp is in your hand. It is heavier than it looks. Harilal stands beside you a moment, an old man at last, and whispers, \"Thank you,\" before the rain takes him somewhere kind.",
        "The clock still says 3:17. But a girl is running home through wet streets, and the platform has a keeper who chose to be here. You lift the lamp. You walk the platform. You wait for whoever comes next.",
      ],
    },
    caught: {
      title: "THE LAMP FINDS YOU",
      body: [
        "The lamp swings round. The light is red, and close, and there is no face above the coat — only the idea of a face, remembered wrong.",
        "\"Do not answer,\" the Signalman says, in a voice like gravel under a boot. \"Do not run on my platform.\"",
        "The rain stops. The clock does not. You wake on the bench, and it is 3:17, and you will have to be quieter this time.",
      ],
    },
    collapse: {
      title: "THE MIND GIVES WAY",
      body: [
        "The whispers stop being whispers. The platform tilts. Every poster is Anaya's face, every announcement is your name, and the rain is coming up through the ground.",
        "You sit down on the wet stone because standing has become a rumour. The last thing you see is a lamp, swinging gently, coming to collect what the station is owed.",
        "You wake on the bench. It is 3:17. Drink something warm. Breathe. Begin again — she is still waiting.",
      ],
    },
  },

  credits: [
    "3:17 — The Last Local",
    "A game by Yuvii",
    "Story, design and code built with Muse",
    "Rendered in the browser with Three.js",
    "Ambience is procedural — generated live with WebAudio",
    "Narration is pre-recorded Indian English (v2.0) — toggle it in Settings",
    "Station photographs: Howrah & Hyderabad Deccan by Pinakpani (CC BY-SA 4.0 / CC BY 4.0), Darjeeling by Ravi Dwivedi (CC BY-SA 4.0), Bandra CC0 — via Wikimedia Commons. Surface scans CC0 via Poly Haven.",
    "Bhairavpur Junction, Kabir, Anaya and Harilal are fictional.",
    "This is an original work. No real railway, station or person is depicted.",
    "Thank you for playing. Mind the gap.",
  ],

  howToPlay: [
    "Goal: restore power, set the signal levers, call in the last local — then choose how the night ends.",
    "Find all 8 pages of the station log. What you know decides what the train does to you.",
    "Watch your sanity and your torch. Chai calms you; batteries keep the dark back.",
    "The Signalman walks the platform. Crouch, stay out of his lamplight, or hide in an almirah until he passes.",
    "Listen. The announcements lie. The whispers do not.",
  ],
};
