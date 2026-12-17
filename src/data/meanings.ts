import type { AspectId, BodyId } from '../astro/types';

/**
 * The interpretation "atoms". Every explanation in the app is composed from these.
 * ~50 entries total; relationships are computed, not stored.
 * Later: swap/extend with hand-written planet-in-sign / planet-in-house paragraphs (see interpret.ts `overrides`).
 */

export type Element = 'Fire' | 'Earth' | 'Air' | 'Water';
export type Modality = 'Cardinal' | 'Fixed' | 'Mutable';

export interface SignInfo {
  name: string; glyph: string; element: Element; modality: Modality;
  ruler: BodyId; coRuler?: BodyId;
  keywords: string; style: string; description: string;
  /** what motivates it, and how it looks at its best and at its worst */
  drive: string; best: string; worst: string;
  /** the sign's symbol, and a one-line metaphor for it */
  symbol: string; metaphor: string;
}

export const SIGNS: SignInfo[] = [
  { name: 'Aries', drive: 'starting things and going first', best: 'courage, enthusiasm, directness, initiative', worst: 'impatience, a quick temper, leaving things unfinished', symbol: 'The Ram', metaphor: 'The ram charges head-first with its horns leading. Aries is the first push of spring, the start of the zodiac.', glyph: '♈', element: 'Fire', modality: 'Cardinal', ruler: 'Mars', keywords: 'initiative, courage, speed', style: 'boldly and directly, wanting to go first', description: 'Aries is the spark at the start of the zodiac. It acts before it deliberates, prefers a clear fight to a slow fog, and gets bored once the thing is no longer new.' },
  { name: 'Taurus', drive: 'security and comfort that can be touched', best: 'patience, loyalty, dependability, a feel for pleasure', worst: 'stubbornness, possessiveness, resisting change, overindulging', symbol: 'The Bull', metaphor: 'The bull grazes contentedly for hours, and then nothing on earth can move it. This is strength at rest, rooted in its pasture.', glyph: '♉', element: 'Earth', modality: 'Fixed', ruler: 'Venus', keywords: 'steadiness, comfort, the senses', style: 'slowly and steadily, through the body and what can be held', description: 'Taurus builds things that last and enjoys them once they exist. It moves at its own pace, is very hard to push, and trusts what it can touch, taste and own.' },
  { name: 'Gemini', drive: 'swapping ideas and making connections', best: 'wit, curiosity, adaptability, sociability', worst: 'restlessness, scattered focus, keeping feelings at a distance', symbol: 'The Twins', metaphor: 'Two minds in one conversation. There is always a second point of view, and a sibling to argue it with.', glyph: '♊', element: 'Air', modality: 'Mutable', ruler: 'Mercury', keywords: 'curiosity, talk, variety', style: 'curiously and quickly, by talking, asking and switching tracks', description: 'Gemini collects information and connections. It thinks out loud, wants two of everything, and loses interest the moment a subject stops moving.' },
  { name: 'Cancer', drive: 'emotional security and belonging', best: 'care, loyalty, intuition, hospitality', worst: 'moodiness, defensiveness, withdrawing, holding on to old hurts', symbol: 'The Crab', metaphor: 'A hard shell around a soft body. The crab carries its home on its back and sidesteps a confrontation instead of meeting it head-on.', glyph: '♋', element: 'Water', modality: 'Cardinal', ruler: 'Moon', keywords: 'care, memory, belonging', style: 'protectively and through feeling, looking for what is safe and familiar', description: 'Cancer is the shell and what lives inside it. It remembers everything, looks after the people it claims, and withdraws sideways when it feels unsafe.' },
  { name: 'Leo', drive: 'expressing itself and being appreciated', best: 'warmth, generosity, loyalty, dignity', worst: 'bossiness, needing praise, drama when slighted, stubbornness', symbol: 'The Lion', metaphor: 'The lion rules by presence alone, sunbathes without apology, and fiercely guards the pride.', glyph: '♌', element: 'Fire', modality: 'Fixed', ruler: 'Sun', keywords: 'pride, play, generosity', style: 'warmly and visibly, with heart and a sense of occasion', description: 'Leo is the performer with a big heart. It creates for the joy of it, wants an audience, and is loyal to whoever claps.' },
  { name: 'Virgo', drive: 'doing things well and being useful', best: 'a sharp eye, reliability, helpfulness, practical skill', worst: 'worry, perfectionism, self-criticism, missing the big picture', symbol: 'The Maiden', metaphor: 'She holds a sheaf of wheat at harvest time. Virgo\'s work is sorting grain from chaff, keeping what\'s useful and discarding the rest.', glyph: '♍', element: 'Earth', modality: 'Mutable', ruler: 'Mercury', keywords: 'skill, analysis, service', style: 'carefully and precisely, by improving and fixing details', description: 'Virgo notices what is wrong and wants to fix it. It is useful, modest and quietly critical, of itself most of all.' },
  { name: 'Libra', drive: 'balance, harmony and fairness', best: 'diplomacy, charm, kindness, seeing every side', worst: 'indecision, people-pleasing, avoiding a clear stand', symbol: 'The Scales', metaphor: 'The only zodiac symbol that isn\'t a living creature: a tool for weighing one side against the other until they balance.', glyph: '♎', element: 'Air', modality: 'Cardinal', ruler: 'Venus', keywords: 'balance, partnership, taste', style: 'diplomatically and through other people, with an eye for fairness and beauty', description: 'Libra looks for the balance point between people. It has strong taste, hates ugliness and conflict, and finds itself through relationship.' },
  { name: 'Scorpio', drive: 'depth, real power and transformation', best: 'perception, determination, loyalty, staying power', worst: 'suspicion, possessiveness, secrecy, holding grudges', symbol: 'The Scorpion', metaphor: 'Quiet, armoured, with a sting in its tail. Older traditions also give Scorpio the eagle and the phoenix, which burns down and rises again.', glyph: '♏', element: 'Water', modality: 'Fixed', ruler: 'Mars', coRuler: 'Pluto', keywords: 'depth, intensity, control', style: 'intensely and privately, all or nothing', description: 'Scorpio goes underneath. It wants the real story, bonds completely or not at all, and keeps its own secrets well.' },
  { name: 'Sagittarius', drive: 'freedom, exploration and a bigger meaning', best: 'optimism, honesty, humour, adventurousness', worst: 'restlessness, overpromising, bolting from routine', symbol: 'The Archer', metaphor: 'A centaur, half human and half horse, drawing a bow at something far over the horizon and galloping after it.', glyph: '♐', element: 'Fire', modality: 'Mutable', ruler: 'Jupiter', keywords: 'freedom, belief, adventure', style: 'expansively and honestly, aiming for the horizon', description: 'Sagittarius wants meaning and room to roam. It is frank to the point of tactlessness, optimistic, and allergic to being fenced in.' },
  { name: 'Capricorn', drive: 'achieving something lasting and earning respect', best: 'discipline, patience, responsibility, resourcefulness', worst: 'reserve, worry, self-criticism, coming across as cold', symbol: 'The Sea-Goat', metaphor: 'A goat climbs the mountain one sure foothold at a time. Its fish tail remembers the sea it came from.', glyph: '♑', element: 'Earth', modality: 'Cardinal', ruler: 'Saturn', keywords: 'ambition, structure, endurance', style: 'carefully and ambitiously, building for the long term', description: 'Capricorn climbs. It respects effort, rules and results, takes responsibility early, and often gets softer with age.' },
  { name: 'Aquarius', drive: 'progress, equality and a vision for everyone', best: 'inventiveness, independence, tolerance, wit', worst: 'aloofness, fixed opinions, pushing ideas on others', symbol: 'The Water Bearer', metaphor: 'Pouring water out for everyone. Despite the name, Aquarius is an air sign: what it pours out is ideas.', glyph: '♒', element: 'Air', modality: 'Fixed', ruler: 'Saturn', coRuler: 'Uranus', keywords: 'independence, community, ideas', style: 'unconventionally and from a step back, for the group or the future', description: 'Aquarius thinks in systems and groups. It is friendly but detached, stubborn about its principles, and happiest being slightly odd.' },
  { name: 'Pisces', drive: 'connection to something larger than itself', best: 'compassion, intuition, imagination, artistry', worst: 'escapism, indecision, self-pity, avoiding practical details', symbol: 'The Two Fish', metaphor: 'Two fish tied together, swimming in opposite directions: fantasy and reality, always pulling both ways.', glyph: '♓', element: 'Water', modality: 'Mutable', ruler: 'Jupiter', coRuler: 'Neptune', keywords: 'imagination, empathy, surrender', style: 'softly and intuitively, led by feeling and imagination', description: 'Pisces is the ocean at the end of the zodiac. It absorbs moods, imagines vividly, and struggles to tell where it ends and everyone else begins.' },
];

export interface PointInfo {
  name: string; glyph: string; keywords: string;
  /** noun phrase used in synthesis: "your drive" */
  noun: string;
  description: string;
  /** what this point does to a planet it aspects, with {x} for that planet: "slows, tests and gives structure to {x}" */
  acts: string;
  /** synastry, the other person's side: how their planet may feel when this one acts on it ("held to account") */
  felt: string;
  /** synastry, this person's side: the role they may be cast in ("the one who sets the limits") */
  role: string;
}

export const POINTS: Record<BodyId, PointInfo> = {
  Sun: { name: 'Sun', glyph: '☉', keywords: 'identity, will, vitality, purpose', noun: 'your core identity', description: 'The Sun is your conscious self and the centre of the chart: your will, your vitality and the person you are working to become. Where the Moon reacts, the Sun chooses. At its best it is warm and self-assured; under strain it turns proud or self-centred.', acts: 'puts {x} in the spotlight and ties it to identity', felt: 'seen, warmed and lit up', role: 'the one who shines a light' },
  Moon: { name: 'Moon', glyph: '☽', keywords: 'needs, feelings, habits, security', noun: 'your emotional needs', description: 'The Moon is your emotional core: what you need to feel safe, the habits you fall back on, and how you react before you think. It shows how you comfort yourself and where you feel at home. Its shadow is moodiness and old reactions that no longer fit.', acts: 'makes {x} emotional and reactive, tied to comfort and mood', felt: 'cared for, or caught up in their moods', role: 'the one who nurtures, and reacts' },
  Mercury: { name: 'Mercury', glyph: '☿', keywords: 'mind, speech, learning, curiosity', noun: 'your mind and voice', description: 'Mercury is the mind at work: how you take information apart, sort it and put it back together in words. It shows how you learn, talk and think, and where your nervous energy goes. Its shadow is worry, nit-picking and indecision.', acts: 'makes {x} want to talk, think and swap ideas', felt: 'talked to, questioned and figured out', role: 'the one who talks it through' },
  Venus: { name: 'Venus', glyph: '♀', keywords: 'love, pleasure, values, beauty', noun: 'your love nature', description: 'Venus is what you value and what you find beautiful: how you attract, attach and enjoy. It judges by feeling, not logic, and shows how you give and receive appreciation, money and pleasure included. Its shadow is vanity and overindulgence.', acts: 'softens {x} and makes it charming and pleasure-seeking', felt: 'appreciated, softened and enjoyed', role: 'the one who charms and smooths things over' },
  Mars: { name: 'Mars', glyph: '♂', keywords: 'drive, desire, assertion, anger', noun: 'your drive and desire', description: 'Mars is how you go after what you want: raw drive that acts before it reflects. It shows what gets you moving, how you fight and what makes you angry, and it carries physical and sexual desire. Its shadow is impatience, aggression and acting rashly.', acts: 'energises {x} and makes it assertive and quick to act', felt: 'stirred up, energised or provoked', role: 'the one who pushes and makes the first move' },
  Jupiter: { name: 'Jupiter', glyph: '♃', keywords: 'growth, faith, generosity, luck', noun: 'your growth and luck', description: 'Jupiter expands whatever it touches. It shows where you are generous, hopeful and willing to trust, and where you look for meaning, learning and opportunity. Its shadow is excess: blind optimism, overindulgence, promising more than you can carry.', acts: 'expands and encourages {x}, sometimes past its limits', felt: 'encouraged, enlarged and believed in', role: 'the generous one, the encourager' },
  Saturn: { name: 'Saturn', glyph: '♄', keywords: 'structure, limits, responsibility, time', noun: 'your discipline and your fears', description: 'Saturn is where life asks you to grow up. It brings limits, delays and responsibility, along with the authority figures and inner critic that go with them. In exchange it gives structure, realism and mastery that lasts.', acts: 'slows and tests {x}, giving it definition and limits', felt: 'held to account, tested or slowed down', role: 'the responsible one, the one who sets limits' },
  Uranus: { name: 'Uranus', glyph: '♅', keywords: 'originality, freedom, change, rebellion', noun: 'your need for freedom and change', description: 'Uranus is the urge to break the mould. It shows where you want freedom, see things from a fresh angle and push for change, often with flashes of insight. Its sign is shared by your whole generation. Its shadow is rebellion without a cause and an erratic, restless streak.', acts: 'makes {x} independent, original and a little unpredictable', felt: 'shaken up, surprised and set free', role: 'the wildcard who unsettles things' },
  Neptune: { name: 'Neptune', glyph: '♆', keywords: 'dreams, intuition, compassion, illusion', noun: 'your dreams and ideals', description: 'Neptune dissolves boundaries. It brings inspiration, imagination, spirituality and compassion, and a longing for something beyond everyday life. Its shadow is illusion: confusion, escapism, self-deception and disappointment when ideals meet reality.', acts: 'makes {x} dreamier, more sensitive and idealistic, and easier to disillusion', felt: 'enchanted, idealised, or confused', role: 'the dreamy, hard-to-pin-down one' },
  Pluto: { name: 'Pluto', glyph: '♇', keywords: 'power, depth, transformation, the hidden', noun: 'your power and transformation', description: 'Pluto is death and rebirth. It points to hidden drives and the deeper truths you are compelled to dig up, and to where life remakes you, whether you co-operate or not. Its shadow is the urge to control, obsession and destructiveness.', acts: 'makes {x} intense and probing, with an edge of obsession and power', felt: 'intensely drawn in, sometimes controlled', role: 'the intense, powerful one' },
  NorthNode: { name: 'North Node', glyph: '☊', keywords: 'growth direction, the unfamiliar', noun: 'your direction of growth', description: 'The North Node is the direction you are pulled toward. It is unfamiliar and a little uncomfortable, and that discomfort is where you grow.', acts: 'pulls {x} toward growth and the unfamiliar', felt: 'pulled toward something new', role: 'a guide toward growth' },
  SouthNode: { name: 'South Node', glyph: '☋', keywords: 'comfort zone, old skills', noun: 'your comfort zone', description: 'The South Node is what comes naturally, almost too naturally. These are skills you already have and habits you can hide in.', acts: 'ties {x} to old habits and easy comfort', felt: 'comfortable and familiar, as if known before', role: 'someone strangely familiar' },
  Lilith: { name: 'Black Moon Lilith', glyph: '⚸', keywords: 'the untamed, the rejected, raw desire', noun: 'your untamed, refusing side', description: 'Lilith (the mean lunar apogee) marks the part of you that refuses to be domesticated: desire, rage and autonomy that others may have tried to shame.', acts: 'makes {x} defiant, raw and hard to tame', felt: 'provoked into something raw and honest', role: 'the provocateur' },
  ASC: { name: 'Ascendant', glyph: 'AC', keywords: 'self-presentation, the body, first impressions', noun: 'your outward manner', description: 'The Ascendant is the sign rising in the east at your birth. It is your front door: your manner, your body, and the first impression you make.', acts: 'brings {x} to the surface, into how you come across', felt: 'noticed straight away', role: 'the one who is seen first' },
  DC: { name: 'Descendant', glyph: 'DC', keywords: 'partners, close one-to-one relationships, what you seek in others', noun: 'your partnerships', description: 'The Descendant sits opposite the Ascendant, setting in the west at your birth. It describes the people you pair up with, and the qualities you look for in others, often the ones you show least yourself.', acts: 'draws {x} into your close relationships', felt: 'met as an equal, sought out as a partner', role: 'the partner, the other half' },
  IC: { name: 'Imum Coeli', glyph: 'IC', keywords: 'home, roots, family, private life', noun: 'your roots', description: 'The Imum Coeli (IC) is the lowest point of the chart, opposite the Midheaven. It describes your roots, your home and family, and the private self you return to when no one is watching.', acts: 'roots {x} in your home and private life', felt: 'at home, part of the family', role: 'the one who feels like home' },
  MC: { name: 'Midheaven', glyph: 'MC', keywords: 'career, reputation, public life', noun: 'your public direction', description: 'The Midheaven is the highest point of the chart. It describes your public role, your career, and what you want to be known for.', acts: 'makes {x} public, part of your reputation', felt: 'seen in public, in their ambitions', role: 'the public face' },
};

export interface HouseInfo { n: number; name: string; keywords: string; arena: string; description: string }

export const HOUSES: HouseInfo[] = [
  { n: 1, name: 'First house', keywords: 'self, body, appearance', arena: 'in how you present yourself and move through the world', description: 'The 1st house is you, up front: your body, your style, your instinctive approach to new situations.' },
  { n: 2, name: 'Second house', keywords: 'money, possessions, self-worth', arena: 'in money, possessions and your sense of worth', description: 'The 2nd house is what you own and earn, and what you believe you are worth.' },
  { n: 3, name: 'Third house', keywords: 'communication, siblings, neighbourhood', arena: 'in everyday talk, learning, siblings and your local world', description: 'The 3rd house is the daily chatter of life: messages, short trips, siblings, early schooling.' },
  { n: 4, name: 'Fourth house', keywords: 'home, family, roots', arena: 'at home, in family and in your private foundations', description: 'The 4th house is where you come from: home, parents, ancestry, and your emotional base.' },
  { n: 5, name: 'Fifth house', keywords: 'creativity, romance, play', arena: 'in creativity, romance, pleasure and play', description: 'The 5th house is joy: art, flirting, hobbies, children, anything you do purely because you love it.' },
  { n: 6, name: 'Sixth house', keywords: 'work, routine, health', arena: 'in daily routines, work and the care of your body', description: 'The 6th house is the daily grind and the craft: your job, habits, health, pets, and service.' },
  { n: 7, name: 'Seventh house', keywords: 'partners, marriage, open rivals', arena: 'in close partnerships and one-to-one relationships', description: 'The 7th house is the other: partners, spouses, business partners, and the qualities you look for in them.' },
  { n: 8, name: 'Eighth house', keywords: 'intimacy, shared resources, transformation', arena: 'in intimacy, shared money and deep transformation', description: 'The 8th house is merging: sex, trust, debt and inheritance, crisis, and the taboo.' },
  { n: 9, name: 'Ninth house', keywords: 'beliefs, travel, higher learning', arena: 'in beliefs, long journeys and higher learning', description: 'The 9th house is the big picture: philosophy, religion, foreign places, publishing, and university.' },
  { n: 10, name: 'Tenth house', keywords: 'career, status, reputation', arena: 'in your career and public reputation', description: 'The 10th house is your public life: vocation, ambition, authority, and how the world sees you.' },
  { n: 11, name: 'Eleventh house', keywords: 'friends, community, hopes', arena: 'among friends, groups and shared hopes', description: 'The 11th house is your people: friends, communities, causes, and your hopes for the future.' },
  { n: 12, name: 'Twelfth house', keywords: 'solitude, the unconscious, retreat', arena: 'in solitude, dreams and what stays hidden', description: 'The 12th house is behind the curtain: the unconscious, retreat, spirituality, secrets, and self-undoing.' },
];

export interface AspectInfo { name: string; glyph: string; nature: string; connector: string; description: string }

export const ASPECT_INFO: Record<AspectId, AspectInfo> = {
  conjunction: { name: 'Conjunction', glyph: '☌', nature: 'fusing', connector: 'are fused together and act as one', description: 'Two points sitting together (0°). Their energies blend and amplify each other. You can rarely feel one without the other.' },
  opposition: { name: 'Opposition', glyph: '☍', nature: 'polarising', connector: 'pull from opposite ends and need balancing', description: 'Two points facing each other across the chart (180°). This is a tug of war that usually shows up through other people, and it asks for balance, not a winner.' },
  trine: { name: 'Trine', glyph: '△', nature: 'flowing', connector: 'flow together easily', description: 'Two points a third of the circle apart (120°), usually in the same element. A natural talent that works without effort, sometimes so easily it is taken for granted.' },
  square: { name: 'Square', glyph: '□', nature: 'challenging', connector: 'grind against each other', description: 'Two points at right angles (90°). This is friction and frustration, and also the engine of growth. Squares make you do things.' },
  sextile: { name: 'Sextile', glyph: '⚹', nature: 'supportive', connector: 'support each other when you make the effort', description: 'Two points 60° apart, in compatible elements. An opportunity that pays off once you act on it.' },
  quincunx: { name: 'Quincunx', glyph: '⚻', nature: 'adjusting', connector: 'misunderstand each other and need constant adjusting', description: 'Two points 150° apart, in signs that share nothing. It feels awkward and itchy, and it keeps asking you to adjust.' },
  semisextile: { name: 'Semi-sextile', glyph: '⚺', nature: 'subtle', connector: 'rub along as neighbours', description: 'A mild 30° link between neighbouring signs. There is subtle tension, and the two learn from each other.' },
  semisquare: { name: 'Semi-square', glyph: '∠', nature: 'irritating', connector: 'irritate each other', description: 'A 45° minor friction: low-level, persistent annoyance that pushes you to act.' },
  sesquiquadrate: { name: 'Sesquiquadrate', glyph: '⚼', nature: 'agitating', connector: 'agitate each other', description: 'A 135° minor friction: like a square, quieter but restless.' },
  quintile: { name: 'Quintile', glyph: 'Q', nature: 'creative', connector: 'combine into a creative talent', description: 'A 72° aspect linked to talent, style and creative skill.' },
};

/** Traditional dignities (+ modern rulers for outer planets). */
export const DIGNITY: Partial<Record<BodyId, { domicile: number[]; exalt?: number; detriment: number[]; fall?: number }>> = {
  Sun: { domicile: [4], exalt: 0, detriment: [10], fall: 6 },
  Moon: { domicile: [3], exalt: 1, detriment: [9], fall: 7 },
  Mercury: { domicile: [2, 5], exalt: 5, detriment: [8, 11], fall: 11 },
  Venus: { domicile: [1, 6], exalt: 11, detriment: [7, 0], fall: 5 },
  Mars: { domicile: [0, 7], exalt: 9, detriment: [6, 1], fall: 3 },
  Jupiter: { domicile: [8, 11], exalt: 3, detriment: [2, 5], fall: 9 },
  Saturn: { domicile: [9, 10], exalt: 6, detriment: [3, 4], fall: 0 },
  Uranus: { domicile: [10], detriment: [4] },
  Neptune: { domicile: [11], detriment: [5] },
  Pluto: { domicile: [7], detriment: [1] },
};

export const ELEMENT_FEEL: Record<Element, string> = {
  Fire: 'fire (spirited, active, inspired)',
  Earth: 'earth (practical, grounded, sensual)',
  Air: 'air (mental, social, detached)',
  Water: 'water (emotional, intuitive, absorbing)',
};

/* ---------- Multi-planet patterns (our own words) ---------- */

export interface PatternInfo { name: string; symbol: string; description: string; focal?: string }

export const PATTERN_INFO: Record<import('../astro/patterns').PatternType, PatternInfo> = {
  stellium: { name: 'Stellium', symbol: '☌', description: 'Three or more planets crowded into one sign or one house. That style, or that area of life, becomes a centre of gravity: the planets amplify each other and compete for the same room.' },
  tsquare: { name: 'T-square', symbol: '⊤', description: 'Two planets in opposition, both squared by a third. The opposition is a standing tension, and the square to the apex turns it into action. It is restless and productive: a lot gets done here, not always calmly.', focal: 'the apex, where the pressure comes out' },
  grandtrine: { name: 'Grand trine', symbol: '△', description: 'Three planets each trine the other two, closing a triangle, usually in one element. Talent and ease flow around it. The risk is complacency, because nothing in it forces the talent to be used.' },
  grandcross: { name: 'Grand cross', symbol: '✚', description: 'Two oppositions locked together by four squares. Pressure comes from every side at once, so the person gets very good at handling it and may struggle to relax. Easing one corner tends to load another.' },
  yod: { name: 'Yod', symbol: 'Y', description: 'Two planets in a sextile, both quincunx a third: a long, narrow triangle pointing at the apex. Its theme feels like an odd, persistent calling that asks for adjustment and insight rather than force.', focal: 'the apex, the point the whole shape points at' },
  kite: { name: 'Kite', symbol: '◇', description: 'A grand trine with a fourth planet opposite one corner. The opposition gives the easy talent of the trine a direction and a reason to act, through the planet at the tail.', focal: 'the tail, which steers the kite' },
  mysticrectangle: { name: 'Mystic rectangle', symbol: '▭', description: 'Two oppositions joined by trines and sextiles into a rectangle. There is real tension in it, but the soft aspects give it built-in release valves, so it tends to resolve in practical ways.' },
  thorshammer: { name: "Thor's Hammer", symbol: '⚒', description: 'Two planets in a square, both sesquiquadrate a third: a minor-aspect shape, also called the Fist of God. The square builds pressure that has nowhere to go but the apex, so it tends to come out in bursts: sudden pushes to act rather than steady effort. Quieter than a T-square, and most astrologers only weigh it when the orbs are tight.', focal: 'the apex, where the pressure lands' },
  boomerang: { name: 'Boomerang', symbol: 'Y', description: 'A yod with a fourth point opposite its apex, semi-sextile both base planets. The yod\'s restless adjusting gets somewhere to land: what the apex works out comes back through the point opposite it, often through other people. A minor-aspect shape, so read it as a refinement of the yod rather than a headline.', focal: 'the apex, with the point opposite it as the release' },
};

export const MODALITY_PATTERN: Record<Modality, string> = {
  Cardinal: 'In cardinal signs it acts fast and starts things, sometimes rashly.',
  Fixed: 'In fixed signs it digs in and holds on: slow to start, very hard to stop.',
  Mutable: 'In mutable signs it shifts and scatters, trying one approach after another.',
};

export const ELEMENT_PATTERN: Record<Element, string> = {
  Fire: 'In fire, the ease is enthusiasm, confidence and creative spark.',
  Earth: 'In earth, the ease is practical skill, patience and good judgement about real things.',
  Air: 'In air, the ease is ideas, words and people skills.',
  Water: 'In water, the ease is emotional intuition and empathy.',
};
