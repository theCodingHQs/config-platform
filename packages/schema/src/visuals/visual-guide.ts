/**
 * Visuals described in words for the Studio assistant: the theme colours a drawing should use and
 * the ready-made parts. The colours themselves are CSS (the web app's tokens.css) and the parts are
 * drawn by React components (the web app's shapes), so tests in the web app check these lists
 * against both.
 */

/** Colours drawings use as var(--vis-<name>); they follow light and dark mode, raw colours don't */
export const VIS_COLOR_TOKENS = {
  steel: 'metal, frames, neutral outlines',
  blue: 'accent blue',
  green: 'accent green',
  yellow: 'accent yellow',
  orange: 'accent orange',
  red: 'accent red',
  purple: 'accent purple',
  grey: 'secondary text and muted parts',
  dark: 'dark outlines, indicators',
  white: 'light surfaces (turns grey-white in dark mode)',
  shade: 'shadows and darkening, mixed in with color-mix',
  light: 'pure white highlight, gradient tops',
  floor: 'the canvas behind page drawings',
  'floor-line': 'grid lines and plate outlines',
  zone: 'floor areas',
  belt: 'conveyor belts',
  'belt-mark': 'marks on belts',
  item: 'goods on conveyors',
  liquid: 'liquids',
  glass: 'glass and screens',
  on: 'status running / good',
  idle: 'status idle / warning (amber)',
  off: 'status off / no data (grey)',
  alarm: 'status alarm / stopped (red)',
  label: 'text',
  'label-bg': 'panel and card fill behind text',
} as const;

/** Tokens the editor uses for itself; drawings shouldn't */
export const VIS_EDITOR_TOKENS = ['select', 'guide'] as const;

export interface PartGuide {
  /** What it is and how it sits */
  about: string;
  /** Each property the part has, with units, range and default */
  props: Record<string, string>;
}

const status = 'running | idle | stopped | alarm | off (default running = green); map other words with pick()';
const swatch = (def: string) => `colour name: steel, blue, green, yellow, orange, red, purple, grey, dark or white (default ${def})`;

/**
 * Ready-made parts (nodes of kind "preset", ref = the type). All but label and value are drawn
 * as isometric boxes and cylinders, so they belong in isometric drawings. Sizes are in floor tiles
 * (one tile is 64 × 32 px on screen, one height unit 36 px). x, y is the back corner of the
 * footprint; "turned" (true/false) lays the length down-left instead of down-right.
 */
export const PART_GUIDE: Record<string, PartGuide> = {
  conveyor: {
    about: 'A belt conveyor; goods move along it while running.',
    props: { length: 'tiles, 1–30 (4)', width: 'tiles, 0.5–3 (1)', height: 'height units, 0.2–3 (0.6)', running: 'true/false (true)', speed: 'about tiles per second, 0–5 (1)', items: 'show goods (true)', reverse: 'run backwards (false)', color: swatch('steel') },
  },
  machine: {
    about: 'A machine box with a status lamp and an optional name plate above; alarm blinks.',
    props: { status, label: 'name plate text ("" = none)', width: 'length in tiles, 0.5–10 (2)', depth: 'tiles (1.5)', height: 'height units, 0.3–6 (1.4)', color: swatch('blue'), light: 'show the lamp (true)' },
  },
  'robot-arm': {
    about: 'A robot arm on a 1 × 1 tile base that swings while running.',
    props: { running: 'true/false (true)', cycle: 'seconds per swing, 0.5–30 (3)', reach: '0.6–3 (1.2)', color: swatch('orange') },
  },
  fan: {
    about: 'A fan that turns while running.',
    props: { running: 'true/false (true)', speed: 'turns per second, 0–10 (1)', size: '0.5–4 (1.2)', color: swatch('grey') },
  },
  tank: {
    about: 'A round tank whose liquid shows a level; turns red below alarmBelow. Footprint 2 × radius.',
    props: { level: 'percent, 0–100 (60)', radius: 'tiles, 0.3–4 (0.8)', height: 'height units, 0.5–8 (2.2)', liquid: swatch('blue'), showLevel: 'show the percentage (true)', alarmBelow: 'percent; below it the liquid turns red (0 = never)' },
  },
  pipe: {
    about: 'A straight pipe, raised on legs; liquid flows while flowing. Join turned copies for a route.',
    props: { flowing: 'true/false', speed: 'flow speed (1)', reverse: 'flow backwards', length: 'tiles, 0.5–40 (4)', elevation: 'height units, 0–6 (0.6); legs show above 0.15', liquid: swatch('blue'), color: swatch('steel') },
  },
  'signal-tower': {
    about: 'A stack of red, amber and green lamps.',
    props: { green: 'lit (true)', amber: 'lit (false)', red: 'lit (false)', blink: 'lit lamps blink (false)', height: 'height units, 0.8–4 (1.6)' },
  },
  label: {
    about: 'A text plate; flat, so it suits both flat and isometric drawings. Its bottom-left sits at x, y.',
    props: { text: 'the text ("Label")', size: 'sm | md | lg (11, 14, 20 px)', plate: 'draw the plate behind (true)' },
  },
  value: {
    about: 'A panel with a title and a value; flat, 52 px tall, sitting above y. Numbers get thousands separators.',
    props: { title: 'the title ("Speed")', value: 'the value shown ("—")', unit: 'unit after the value', decimals: '0–4 (1); can\'t be bound', tone: 'default | good | warning | alarm (colours its side bar)' },
  },
  zone: {
    about: 'A floor area with a label; put zones first in the node list so they lie under everything.',
    props: { length: 'tiles, 1–60 (6)', width: 'tiles, 1–60 (4)', color: swatch('blue'), label: 'its name', highlight: 'pulses when true' },
  },
  box: {
    about: 'A plain box (pallet, cabinet, wall).',
    props: { length: 'tiles, 0.1–40', width: 'tiles, 0.1–40', height: 'height units, 0.05–10', color: swatch('grey') },
  },
};
