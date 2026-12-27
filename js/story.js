// 3:17 — The Last Local
// All story text for the game. Original fiction: Bhairavpur Junction,
// Kabir, Anaya and Signalman Harilal are invented. Any resemblance to a
// real station, railway or person is coincidence.

export const STORY = {
  title: "3:17 — The Last Local",
  tagline: "Some trains are late. This one is ten years late.",

  // Written for spoken narration (v1.1): short sentences, hard stops,
  // pauses the voice can lean on. Displayed as subtitles while spoken.
  intro: [
    "Bhairavpur Junction. Rain. No announcements. No people.\nOnly a clock... that has not moved in ten years.",
    "My name is Kabir. Ten years ago, my sister Anaya\ntook the last local home. The train never arrived.\nNeither did she.",
    "The police searched the tracks.\nThe railway searched its files.\nEveryone stopped searching. I did not.",
    "Tonight, a letter came. No stamp. No name.\nOne line, in a child's handwriting:\n\"Bhaiya... I am still waiting.\"",
    "So I have come back to the station they closed.\nTo the platform where I last saw her wave.\nThe Signalman is still on duty. He has never left.",
    "The clock says 3:17.\nIt has said 3:17 for ten years.\nTonight... it is waiting for me.",
  ],

  objectives: {
    wake: "Wake up. Look around the platform.",
    board: "Read the departure board.",
    ironKey: "Find the iron key in the waiting room.",
    office: "Unlock the stationmaster's office.",
    logbook: "Read the log book on the desk.",
    fuse: "Find a fuse in the parcel godown. Stay quiet.",
    insertFuse: "Put the fuse in the office fuse box.",
    cabin: "Go to the signal cabin. The lock has power now.",
    levers: "Set the points. Three levers, in the right order.",
    train: "The train is coming. Reach the platform.",
    choice: "Board the train — or burn the log in the waiting-room stove.",
  },

  notes: [
    {
      id: "page-1",
      title: "Station Log — Page 1",
      body: "Twelve years on this platform and I still love her at night. The last local comes through the rain with all her windows lit, and for one minute Bhairavpur is not forgotten. My duty is simple: lamp, points, signal, log. Old stationmaster told me one rule when I joined. If a voice calls your name from an empty platform, do not answer. I laughed then. I write it here now so I remember that I laughed. — Harilal, Signalman",
    },
    {
      id: "page-2",
      title: "Station Log — Page 2",
      body: "Rain for nine days. The river is up to the bridge pillars and the bridge sings when a goods train crosses. I have written three letters asking for repair. No reply. The schoolgirl Anaya waved at me again today from the local, as she always does. She calls me Signal Uncle. Her brother Kabir runs beside the train until the platform ends. Good children. God keep them off this line in the monsoon. The bridge will not hold much longer. — H.",
    },
    {
      id: "page-3",
      title: "Station Log — Page 3",
      body: "3:10 in the morning. I heard the bridge go before I saw it — a sound like the earth clearing its throat. Then the local came round the bend, full of sleeping people, and my red lamp was only a small red moon in the rain. She could not stop in time. I ran onto the track and I prayed out loud, to anyone listening. Something in the fog listened. It asked what I would give to hold the train. I said: anything. — H.",
    },
    {
      id: "page-4",
      title: "Station Log — Page 4",
      body: "It held her. The train stopped between the bend and the bridge, between one minute and the next, and the station clock stopped with it: 3:17. I set the points three, one, seven — the hour she left — so the line remembers the way back. The passengers sleep and do not age. But Anaya was awake. She saw me through the glass and called my name, so the station kept her as its surety. She is not dead. She is kept. — H.",
    },
    {
      id: "page-5",
      title: "Station Log — Page 5",
      body: "I tried to leave in the first month. Every road brought me back to this platform. I tried to burn one page of this log and the lamp burned my hand without flame. So I write instead. Eight pages, eight locks. The station took my wife's face from me last winter; I keep her name written on my wrist. At night Anaya knocks on the train window from inside the fog. Three knocks. I knock back twice. It is our language now. — H.",
    },
    {
      id: "page-6",
      title: "Station Log — Page 6",
      body: "Years pass outside. Here, only the rain changes. Kabir stopped coming to the fence. I was glad. Then I was sorry. My coat is heavier every year and my lamp will not go out, even in daylight that never comes. Hear this warning, whoever reads: do not board that train in ignorance. A passenger who does not know the truth simply sleeps, and wakes on this bench, and begins again. The station collects the ones who do not know. — H.",
    },
    {
      id: "page-7",
      title: "Station Log — Page 7",
      body: "I am becoming part of the platform. Soon there will be no Harilal, only the Signalman, and then no one will remember the bargain at all. There are two doors left. Carry this whole log aboard, all eight pages, and the train may finally arrive — the debt is known, and known debts can end. Or burn the log in the waiting-room stove. Fire breaks the bargain and frees Anaya at once, but the one who burns it takes my lamp, and my place. — H.",
    },
    {
      id: "page-8",
      title: "Station Log — Page 8",
      body: "Kabir, if you are reading this, she was right. For ten years Anaya has sat awake in that held train, saying her brother will come. She is not a ghost. She is a girl who has waited one long night, and she forgives me, which I do not deserve. Read every page. Then board, call her name, and take her into the morning. Do not burn this book for us. We have had enough of other people paying. — Harilal",
    },
  ],

  documents: {
    departureBoard: {
      title: "Departure Board",
      body: `BHAIRAVPUR JUNCTION — DEPARTURES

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
      body: `The last page is dated ten years ago. The handwriting starts neat and ends in a scrawl.

"Power failed at 3:09. Fuse blown in the office box. Spare fuses kept in the parcel godown.

3:17 — Last local due. Signalman Harilal on duty. Bridge reported unsafe. God forgive us, we ran her anyway.

3:17 —

3:17 —

3:17 —"

The rest of the book is the same time, written again and again, until the ink runs out.`,
    },
    waitingRoomPoster: {
      title: "Waiting Room Poster",
      body: `A faded poster, curling off the wall. A painted train runs through green hills toward a rising sun.

"SEE YOUR COUNTRY BY RAIL!
Clean stations. Safe journeys.
Every passenger reaches home."

Someone has scratched out the word "Every" with a nail. Under it, in pencil, one word:

"Almost."`,
    },
    teaStallMenu: {
      title: "Tea Stall — Price List",
      body: `SHARMA TEA STALL — PLATFORM No. 1
(Est. 1974. Prices as painted, ten years ago.)

Cutting chai ............ ₹5
Full chai ............... ₹8
Bun maska ............... ₹10
Samosa (2 pc) ........... ₹12
Boiled egg .............. ₹6
Biscuit packet .......... ₹5

At the bottom, in fresh chalk that should not be fresh:
"signalman saab — chai is kept hot. no charge. ever."`,
    },
    officeNotice: {
      title: "Office Notice",
      body: `NOTICE — ALL STAFF

1. The parcel godown key hangs by the office door. Return it after use.
2. Spare fuses are stored in the godown, top shelf.
3. The signal cabin lock is electric. No power, no entry.
4. Staff are reminded: the last local is not to be signalled through in heavy rain until the bridge is repaired.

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

  announcements: [
    "Attention, passengers. The last local is running ten years late. The inconvenience is regretted.",
    "Passengers are requested to remain seated. Passengers are requested to remain seated. Passengers are requested to remain—",
    "The train now arriving at platform one is the train that never arrived. Please mind the gap.",
    "Attention. A girl is waiting for her brother. Will Kabir please come to the train. Will Kabir please come to the train.",
    "Lost property will be kept at this station forever. Lost passengers will be kept at this station forever.",
    "We thank you for travelling with us. You will not be reaching your destination. You will be reaching your destination.",
  ],

  whispers: [
    "Bhaiya… is that you?",
    "Don't answer the platform. It knows your name now.",
    "Three knocks means I am awake. Knock back twice.",
    "The lamp man is not angry. He is only tired.",
    "I counted the rain for ten years. I lost count.",
    "Read all the pages, bhaiya. Then call me.",
    "If you sleep on the train, you will wake on the bench.",
    "It is still 3:17. It is always 3:17. Come and finish it.",
  ],

  endings: {
    dawn: {
      title: "DAWN",
      body: [
        "You step onto the train with all eight pages in your hands, and you say her name the way you said it across the platform when you were both children. The carriage lights flicker. Somewhere ahead, brakes sigh. The held minute finally lets go.",
        "Anaya is sitting by the window, exactly as she was, her school bag on her knees. Ten years fall off her face all at once and she starts to cry — not from fear, but because the rain has stopped and she can hear birds. \"You took long,\" she says. \"I know,\" you say. \"I am sorry. Hold my hand.\"",
        "The train crosses the bridge that is whole again in the first grey light, and behind you the station clock shudders, ticks once, and moves to 3:18. On the platform, an old man with a lamp lifts his hand. Then the mist takes Bhairavpur, gently, like a page being turned.",
        "She will need time. So will you. Some nights you will both wake at 3:17 and listen for a train. But the sun comes up now. Every morning, it comes up. That is enough to begin.",
      ],
    },
    passenger: {
      title: "PASSENGER",
      body: [
        "You board without the whole truth, and the train accepts you the way deep water accepts a stone. The seat is warm. The window is fogged. A girl's voice, very far away, says your name once — and then the rhythm of the wheels smooths it away.",
        "You sleep better than you have slept in ten years. That is the worst part. There is no pain here, no hunger, no morning. Only the rain on the roof and a clock somewhere that never needs winding.",
        "You wake on the platform bench. Rain. No announcements. No people. The departure board says the last local is on time. You do not remember why your hands are shaking. You only know you have to read the board.",
        "It is 3:17. It has been 3:17 for ten years. Tonight, it is waiting for you.",
      ],
    },
    signalman: {
      title: "SIGNALMAN",
      body: [
        "The log burns blue at the edges, then gold. Each page gives up its writing like a held breath. In the waiting room, the stove roars once — and somewhere beyond the bend, a train that was held for ten years finally rolls forward, gathers speed, and is gone into the dark with all its sleeping passengers.",
        "Anaya walks out of the mist onto the platform, free, blinking, alive. She runs to you. You hold her for exactly as long as the bargain allows, and you tell her the only things that matter: go home, tell Ma, do not come back to this station. Not for me. Never for me.",
        "Then the lamp is in your hand. It is heavier than it looks. Harilal stands beside you a moment, an old man at last, and whispers, \"Thank you,\" before the rain takes him somewhere kind.",
        "The clock still says 3:17. But now the platform has a keeper who chose to be here, and a girl is running home through the wet streets, and that is not nothing. That is, in fact, everything. You lift the lamp. You walk the platform. You wait for whoever comes next.",
      ],
    },
    caught: {
      title: "THE LAMP FINDS YOU",
      body: [
        "The lamp swings round. The light is red, and it is close, and there is no face above the coat — only the idea of a face, remembered wrong.",
        "\"Do not answer,\" the Signalman says, in a voice like gravel under a boot. \"Do not run on my platform.\"",
        "The rain stops. The clock does not. You wake on the bench, and it is 3:17, and you will have to be quieter this time.",
      ],
    },
    collapse: {
      title: "THE MIND GIVES WAY",
      body: [
        "The whispers stop being whispers. The platform tilts. Every poster is Anaya's face and every announcement is your name, and the rain is coming up through the ground.",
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
    "All sound is procedural — generated live with WebAudio, no audio files",
    "Narration is spoken live by your device's voice (v1.1) — toggle it in Settings",
    "Bhairavpur Junction, Kabir, Anaya and Harilal are fictional.",
    "This is an original work. No real railway, station or person is depicted.",
    "Thank you for playing. Mind the gap.",
  ],

  howToPlay: [
    "Goal: restore power, set the signal levers, and call in the last local — then choose how the night ends.",
    "Find all 8 pages of the station log. What you know decides what the train does to you.",
    "Watch your sanity and your torch battery. Chai flasks calm you; spare batteries keep the dark back.",
    "The Signalman walks the platform. Crouch, stay out of his lamplight, or hide in an almirah until he passes.",
    "Listen. The announcements lie. The whispers do not.",
  ],
};
