import { useEffect } from 'react';
import { defaultFocus, SCENE_ORDER, SCENES, subjectsFor } from '../data/scenes';
import { useApp } from '../state';
import { isFauna } from '../data/fauna';

/** Establish the habitat, then cut to the animals before moving along the timeline. */
export function TourDriver() {
  const tour = useApp((s) => s.tour);
  const scene = useApp((s) => s.scene);
  useEffect(() => {
    if (!tour) return;
    const species = subjectsFor(SCENES[scene]);
    const cutaway = scene === 'marsh' ? 'gar' : scene === 'morning' ? 'turtle' : scene === 'forest' ? 'azhdarchid' : scene === 'dusk' ? 'alligator' : undefined;
    const timers: number[] = [];
    if (species.length) {
      timers.push(window.setTimeout(() => {
        const { focus } = useApp.getState();
        const shot = focus === 'anzu' ? 'head' : isFauna(focus) ? 'wide' : scene === 'morning' ? 'feet' : scene === 'forest' ? 'head' : 'wide';
        useApp.setState({ shot, follow: true });
      }, 6500));
      timers.push(window.setTimeout(() => {
        const { focus } = useApp.getState();
        const next = cutaway && focus !== cutaway && species.includes(cutaway)
          ? cutaway : species[(species.indexOf(focus) + 1) % species.length];
        useApp.setState({ shot: 'portrait', focus: next });
      }, 15000));
    }
    timers.push(window.setTimeout(() => {
      const next = SCENE_ORDER[(SCENE_ORDER.indexOf(scene) + 1) % SCENE_ORDER.length];
      useApp.getState().setScene(next, defaultFocus(next));
    }, species.length ? 28000 : 16000));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [tour, scene]);
  return null;
}
