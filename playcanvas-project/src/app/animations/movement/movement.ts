import ue54JogClips from './jog-cycle-markers-ue54.json';
import jogClips from './jog-cycle-markers.json';

type JogDirection = keyof typeof jogClips;
type JogCycle = (typeof jogClips)[JogDirection];

export type MovementState = JogDirection | 'idle';
export type JogCycleMarkers = Partial<Record<JogDirection, JogCycle>>;
export const movementStates: readonly MovementState[] = [...(Object.keys(jogClips) as JogDirection[]), 'idle'];

export function getPackJogCycle(state: MovementState, name: string, duration: number): JogCycle | undefined {
    if (state === 'idle') return;
    const clip = ue54JogClips[state];
    if (clip.animation === name && Math.fround(clip.duration) === duration) {
        return { duration, left: clip.left, right: clip.right };
    }
}

export function getMovementAnimationName(x: number, z: number): MovementState {
    if (z > 0) return x > 0 ? 'NE' : x < 0 ? 'NW' : 'N';
    if (z < 0) return x > 0 ? 'SE' : x < 0 ? 'SW' : 'S';
    return x > 0 ? 'E' : x < 0 ? 'W' : 'idle';
}

function cycleTime(time: number, duration: number) {
    return ((time % duration) + duration) % duration;
}

export function getJogTransitionOffset(
    current: string,
    next: MovementState,
    time: number,
    markers: JogCycleMarkers = jogClips
): number | undefined {
    if (!Object.hasOwn(jogClips, current) || next === 'idle') return undefined;
    const from = markers[current as JogDirection];
    const to = markers[next];
    if (!from || !to) return undefined;
    // Preserve progress between consecutive foot plants, including intervals that cross the loop seam.
    const leftToRight = cycleTime(from.right - from.left, from.duration);
    const sinceLeft = cycleTime(time - from.left, from.duration);
    const phase =
        sinceLeft < leftToRight ? sinceLeft / leftToRight : (sinceLeft - leftToRight) / (from.duration - leftToRight);
    const [start, end] = sinceLeft < leftToRight ? [to.left, to.right] : [to.right, to.left];
    return cycleTime(start + phase * cycleTime(end - start, to.duration), to.duration) / to.duration;
}
