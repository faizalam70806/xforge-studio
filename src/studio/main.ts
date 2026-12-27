import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css';
import '../style.css';
import './studio.css';
import { addIcons } from '../ui/dom.ts';
import { Studio } from './app.ts';

// Drawn for this project on a grid of 16 by 16, like the others.
addIcons({
  type: 'M2.4 4.200h7 M5.900 4.200v8 M10 8.600h3.800 M11.900 8.600v3.800',
  field: 'M2.400 5h11.200v6H2.400z M5 8h3.600',
  group: 'M2.400 2.800h4.800v4.400H2.400z M8.800 8.800h4.800v4.400H8.800z M9 5h4.400 M2.600 11h4.400',
  key: 'M5.200 7.800a2.900 2.900 0 1 0 0 5.800a2.900 2.900 0 0 0 0-5.800 M7.300 8.700l6-6 M11 5l2 2',
  relation: 'M2 3.200h4.600v3.600H2z M9.400 9.200H14v3.600H9.400z M4.300 6.800v4.200h5.100',
  element: 'M3.400 8h.01 M6.400 8h7',
  method: 'M8 2.200l5 2.800v6L8 13.800L3 11V5z M8 8l5-3 M8 8L3 5 M8 8v5.800',
  back: 'M13 8H3.600 M7.400 3.800L3.200 8l4.200 4.200',
  next: 'M3 8h9.400 M8.600 3.800L12.800 8l-4.200 4.200',
  event: 'M9 1.800L3.800 9h3.600L6.800 14.200L12.200 7H8.400z',
});

void Studio.start(document.getElementById('studio')!);
