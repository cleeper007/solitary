// The thing underneath: species, signals and what Rodney writes about them. Data only.
export const SPECIES = [
  { id: 'thread', name: 'Threads', tag: 'the first ones', where: 'In the crack under the Splinter', hint: 'Something in the new crater is holding on to the warmth.',
    say: 'That is not frost. Frost does not lean towards you.',
    text: 'Filaments as fine as hair, growing out of a crack that is one sol old. They bend towards heat: the Splinter, my lamp, my glove. I held my hand still for a minute and they reached it. I have a degree and two certificates and what I wrote in the log was "hello".' },
  { id: 'lantern', name: 'Lanterns', tag: 'dusk only', where: 'Sheltered ground, after sunset', hint: 'They open after sunset. Walk, do not run, and turn the lamp off.',
    say: 'Oh, you beauties. All right. No sudden moves.',
    text: 'Stalks the height of my knee that stay buried by day and come up at dusk. Each one opens a hood and glows, a cold blue green, for as long as nobody stamps about. Light shuts them. Footsteps shut them. I think they feed on the evening frost. I think I have walked over a hundred of them.' },
  { id: 'skimmer', name: 'Skimmers', tag: 'quick', where: 'The ripples, at night', hint: 'Small, flat and fast. They come to a lamp if it stays still.',
    say: 'Something just ran over my boot. Something with an opinion about it.',
    text: 'The size of my palm, flat as a plate, riding the ripples on a fringe of hairs. They keep to the lee side out of the wind. Run at them and they scatter. Stand still with a lamp on and they come and sit in the light like cats.' },
  { id: 'drifter', name: 'Drifters', tag: 'in the Hollow', where: 'The air of the Hollow', hint: 'They follow a lamp.',
    say: 'They float. In this. Of course they do, it is warm and thick down here.',
    text: 'Bladders of something like wet silk, full of warm gas, each with one light in it. The air in the Hollow is thick enough to carry them. They follow a lamp, slowly, and when there are enough of them you could read by it.' },
  { id: 'glass', name: 'Slow glass', tag: 'in the Hollow', where: 'The floor of the Hollow', hint: 'It rings when you walk on it.',
    say: 'The floor is singing. I would like it noted that the floor is singing.',
    text: 'It looks like mineral and it is not. Flat plates, clear as ice, that light up under a boot and pass the light along to their neighbours. Walk in a straight line and it arrives on the far side before you do. I think it is how the whole cave talks to itself.' },
  { id: 'neighbour', name: 'The Neighbour', tag: 'downstairs', where: 'The far end of the Hollow', hint: 'It likes to be answered.',
    say: 'So it was you.',
    text: 'I do not know if it is one thing or a great many things that agree with each other. It is as big as the hab and older than the lake. It knocks, and it waits, and when you knock back it changes the pattern to see if you were listening. I have been alone for seventy odd sols. It may have been alone for three billion years. We got on.' },
];

// kind: life | salvage | place. x, z in metres. need: flag or mission that has to be reached before it makes a sound. r: metres at which it counts as found.
export const SIGNALS = [
  { id: 'splinter', kind: 'life', name: 'The Splinter', x: 250, z: -110, need: 'knock', r: 16, range: 420 },
  { id: 'heron', kind: 'salvage', name: 'Heron launch stage', x: 170, z: 70, need: 'knock', r: 14, range: 320 },
  { id: 'lanterns_0', kind: 'life', name: 'Lanterns by the ripples', x: -48, z: -88, need: 'knock', r: 14, range: 300 },
  { id: 'lanterns_1', kind: 'life', name: 'Lanterns under the delta front', x: -262, z: -64, need: 'knock', r: 14, range: 300 },
  { id: 'lanterns_2', kind: 'life', name: 'Lanterns on the long spur', x: 540, z: -915, need: 'knock', r: 16, range: 420 },
  { id: 'skimmers_0', kind: 'life', name: 'Skimmers on the ripples', x: -70, z: -52, need: 'knock', r: 18, range: 300 },
  { id: 'grandad', kind: 'salvage', name: 'The old rover', x: 576, z: 314, need: 'knock', r: 12, range: 420 },
  { id: 'hole', kind: 'life', name: 'The hole in Little Bowl', x: 690, z: 470, need: 'holeOpen', r: 14, range: 900 },
];

// short things read or found at the sites. key -> [title, text]
export const PAGES = {
  left: ['How I came to be alone', 'People will ask. Sol 140: Ruiz went grey at breakfast and by supper he had a burst appendix and a fever of forty. The only surgery that could help was in orbit. The Heron was our way up, and the Heron had lost a tank to the winter. Halvorsen did the sums three times. It could lift three of us. Ruiz was the patient. Okafor was the doctor. Halvorsen was the only one who could fly it. That left me. It was not brave. It was subtraction.'],
  heron: ['The Heron\'s feet', 'The bottom half of the ship stays behind when the top half goes. It is still standing where they left it, with their bootprints going up to the ladder and only mine coming back. I had not been out here since. I told myself it was the distance. It is a hundred and eighty metres.'],
  ruiz: ['Ruiz\'s card, taped inside the hatch', '"Rodney. They tell me I was not making sense, so here it is in writing. Take the thruster pack, we cannot carry it. Eat my chocolate. Do not be noble about the chocolate. We will keep a chair for you. M.R."'],
  splinter: ['The Splinter', 'The big piece came down here. Iron, mostly, still warm the next morning, standing in a hole it made itself. It punched through the dry crust and cracked whatever is under it. There is a smell on the glove sampler. Salt. Water.'],
  knock: ['Three in the morning', 'Three knocks. Evenly spaced, through the floor, up the legs of the bunk. Pipes do not do that. Ice does not do that. I lay there and counted for the next one like a child after lightning. I have been alone for seventy three sols and I know every noise this station makes.'],
  answer: ['It knocked back', 'I fired a hammer blow into the bottom of Little Bowl and the ground returned the echo, as it should. Then it returned three more that were not mine. Then the floor of the bowl fell in. I am choosing to take that as an invitation.'],
  below: ['Downstairs', 'There is a room under Mars. It is warm, it is wet, and everybody in it is glowing. I said hello, because somebody has to go first. It took a while to say it back. I had it wrong about being the only one home.'],
  grandad: ['Grandad', 'Two cells and a firm word, and the old rover lifted its head and looked at me. It has been asleep since before I left school. It checked its wheels one at a time. Then it drove past me, in the direction of the work, as if I were late. I have called it Grandad.'],
  told: ['What I told them', 'Five people are about to land on this. They have a right to know who lives here, and so does whoever lives here. Haddad did not say anything for a whole minute. It was not the delay.'],
  kept: ['What I did not tell them', 'I have not said anything on the radio. Radio is for everyone, and this is somebody\'s home. I will take them down one at a time, lamps off, and introduce them properly.'],
};
