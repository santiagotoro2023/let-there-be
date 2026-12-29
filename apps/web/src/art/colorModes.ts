import { modeLrgb, modeOklab, modeOklch, modeRgb, useMode } from 'culori/fn'

/* culori knows thirty colour spaces. Loading only the four that are used here saves a third of it.
   They have to be known before anything is calculated, so this file is imported first. */

/* eslint-disable react-hooks/rules-of-hooks -- culori's `useMode` is no hook */
useMode(modeRgb)
useMode(modeLrgb)
useMode(modeOklab)
export const oklch = useMode(modeOklch)
/* eslint-enable react-hooks/rules-of-hooks */
