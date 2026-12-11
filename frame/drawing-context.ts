import { createContext, useContext } from 'react';

import type { DrawingContext } from '../types';

export const DrawingReactContext = createContext<DrawingContext | null>(null);

export function useDrawing(): DrawingContext {
  const ctx = useContext(DrawingReactContext);
  if (!ctx) {
    throw new Error('useDrawing must be used inside a DeviceFrame');
  }
  return ctx;
}

/**
 * True inside the screen a sheet is drawn over.
 *
 * A sheet passes its parent's drawing as `behind`, and that drawing carries
 * its own regions — Settings has seven. Under the sheet's record they would
 * be undeclared, and the board would fail the sheet for the ground's
 * callouts. Inside the ground a `Callout` is a plain box: the ground is
 * context, not the screen under review.
 */
export const GroundContext = createContext(false);

export function useIsGround(): boolean {
  return useContext(GroundContext);
}
