// Every medium on the bench, in the order shown.
import { watercolour } from '../media/watercolour.js';
import { watercolourPinned } from '../media/watercolour-pinned.js';
import { inkwash } from '../media/inkwash.js';
import { inkwashExact } from '../media/inkwash-exact.js';
import { oil, acrylic } from '../media/oil.js';
import { knife } from '../media/knife.js';
import { brushline } from '../media/brushline.js';
import { pencil, charcoal, pastel, pastelstick } from '../media/dry.js';
import { ballpoint } from '../media/ballpoint.js';
import { relief } from '../media/relief.js';

export const MEDIA = [watercolour, watercolourPinned, inkwash, inkwashExact, oil, acrylic, knife, brushline, pencil, charcoal, pastel, pastelstick, ballpoint, relief];
export const FAMILIES = { paint: 'Wet paint', draw: 'Dry and pen', craft: 'Surface' };
