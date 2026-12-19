import { arenaSource } from './arena.js';

// Mannersons har lägenheter i Linköping, Norrköping och Motala; bara Linköping tas med.
export default arenaSource({
  id: 'mannersons',
  name: 'Mannersons Fastigheter',
  base: 'https://minasidor.mannersons.se',
  howToApply: 'Intresseanmälan hos Mannersons',
  defaultCity: 'okänd', // kräver att orten står utskriven, så att Norrköping/Motala inte smiter med
});
