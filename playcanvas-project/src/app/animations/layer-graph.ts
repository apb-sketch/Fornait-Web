import type { EquipmentMode } from '../player/equipment-mode';
import type { AirMotion } from '../player/movement';

import { movementStates } from './movement/movement';
import type { MovementState } from './movement/movement';
import type { BlendMode, PoseSpace } from './pose-layer';

export type AirPhase = AirMotion | 'landed';
export type AnimationInputs = {
    equipment: ReturnType<EquipmentMode['current']>;
    locomotion: MovementState;
    air: AirPhase;
    attack: 'idle' | 'primary';
};

type Clip = { file: string; animation: string; reference?: { clip: string; time: number } };
type State = { clip?: string; loop?: boolean; speed?: number };
type Transition = {
    from: string;
    to: string;
    seconds: number;
    when?: Partial<AnimationInputs>;
    afterClip?: boolean;
    easing?: 'linear' | 'smoothstep';
};

export type Layer = {
    name: string;
    mode: BlendMode;
    rotationSpace?: PoseSpace;
    scaleSpace?: PoseSpace;
    mask?: { branches: { bone: string; depth: number }[] } | { weights: Record<string, number> };
    initial: string;
    states: Record<string, State>;
    transitions: Transition[];
};

export type PickaxeAttachment = {
    file: string;
    parent: string;
    node: string;
    draw: string;
    hold: string;
    hideSeconds: number;
    attacks?: string[];
};
type Pack = {
    version: 1;
    clips: Record<string, Clip>;
    layers: Layer[];
    locomotion?: Record<MovementState, string>;
    pickaxe?: PickaxeAttachment;
};
const inputValues: Record<keyof AnimationInputs, readonly string[]> = {
    equipment: ['none', 'build', 'edit', 'pickaxe', 'pulse', 'striker'],
    locomotion: movementStates,
    air: ['grounded', 'rising', 'falling', 'landed'],
    attack: ['idle', 'primary']
};

function object(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

function finite(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function check(valid: unknown, context: string): asserts valid {
    if (!valid) throw new Error(`Invalid animation pack: ${context}`);
}

export function parsePack(value: unknown): Pack {
    check(
        object(value) && value.version === 1 && object(value.clips) && Array.isArray(value.layers),
        'expected version 1, clips and layers'
    );
    const { clips, layers } = value;
    if (value.locomotion !== undefined) {
        const states = value.locomotion;
        check(
            object(states) &&
                Object.keys(states).length === movementStates.length &&
                movementStates.every(
                    (state) =>
                        Object.hasOwn(states, state) && text(states[state]) && Object.hasOwn(clips, states[state])
                ),
            'locomotion requires idle and all eight directional clips'
        );
    }
    if (value.pickaxe !== undefined) {
        const prop = value.pickaxe;
        check(
            object(prop) &&
                text(prop.file) &&
                text(prop.parent) &&
                text(prop.node) &&
                text(prop.draw) &&
                Object.hasOwn(clips, prop.draw) &&
                text(prop.hold) &&
                Object.hasOwn(clips, prop.hold) &&
                (prop.attacks === undefined ||
                    (Array.isArray(prop.attacks) &&
                        prop.attacks.every((name: unknown) => text(name) && Object.hasOwn(clips, name)))) &&
                finite(prop.hideSeconds) &&
                prop.hideSeconds >= 0,
            'pickaxe asset, attachment and clip timing'
        );
    }
    for (const [name, clip] of Object.entries(clips)) {
        check(
            text(name) && object(clip) && text(clip.file) && text(clip.animation),
            `clip ${name} needs file and animation`
        );
        const ref = clip.reference;
        if (ref !== undefined) {
            check(
                object(ref) && text(ref.clip) && Object.hasOwn(clips, ref.clip) && finite(ref.time) && ref.time >= 0,
                `reference for ${name}`
            );
        }
    }
    const layerNames = new Set();
    for (const layer of layers as unknown[]) {
        check(object(layer) && text(layer.name) && !layerNames.has(layer.name), 'layers require unique names');
        layerNames.add(layer.name);
        const label = layer.name;
        check(
            layer.mode === 'override' || layer.mode === 'local-additive' || layer.mode === 'mesh-additive',
            `${label}: blend mode`
        );
        for (const space of [layer.rotationSpace, layer.scaleSpace]) {
            check(space === undefined || space === 'local' || space === 'mesh', `${label}: blend space`);
        }
        check(
            layer.mode === 'override' || (layer.rotationSpace === undefined && layer.scaleSpace === undefined),
            `${label}: the additive mode selects its own spaces`
        );
        if (layer.mask !== undefined) {
            const mask = layer.mask;
            check(
                object(mask) && Object.hasOwn(mask, 'branches') !== Object.hasOwn(mask, 'weights'),
                `${label}: expected one bone mask`
            );
            if ('branches' in mask) {
                check(
                    Array.isArray(mask.branches) &&
                        mask.branches.every(
                            (entry: unknown) =>
                                object(entry) &&
                                text(entry.bone) &&
                                finite(entry.depth) &&
                                Number.isInteger(entry.depth)
                        ),
                    `${label}: branch mask`
                );
            } else {
                check(
                    object(mask.weights) &&
                        Object.values(mask.weights).every((weight) => finite(weight) && weight >= 0 && weight <= 1),
                    `${label}: explicit mask weights`
                );
            }
        }
        check(
            object(layer.states) && text(layer.initial) && Object.hasOwn(layer.states, layer.initial),
            `${label}: initial state`
        );
        const { states } = layer;
        for (const [stateName, state] of Object.entries(states)) {
            check(
                text(stateName) &&
                    stateName !== '*' &&
                    object(state) &&
                    (state.clip === undefined || (text(state.clip) && Object.hasOwn(clips, state.clip))),
                `${label}: state ${stateName}`
            );
            check(state.speed === undefined || (finite(state.speed) && state.speed > 0), `${label}: state speed`);
            check(state.loop === undefined || typeof state.loop === 'boolean', `${label}: loop flag`);
            if (layer.mode !== 'override' && typeof state.clip === 'string') {
                const clip = clips[state.clip];
                check(
                    object(clip) && clip.reference !== undefined,
                    `${label}: additive state ${stateName} needs a reference pose`
                );
            }
        }
        check(Array.isArray(layer.transitions), `${label}: transitions`);
        for (const rule of layer.transitions as unknown[]) {
            check(
                object(rule) &&
                    text(rule.from) &&
                    (rule.from === '*' || Object.hasOwn(states, rule.from)) &&
                    text(rule.to) &&
                    Object.hasOwn(states, rule.to),
                `${label}: transition endpoints`
            );
            check(finite(rule.seconds) && rule.seconds >= 0, `${label}: transition duration`);
            check(
                rule.easing === undefined || rule.easing === 'linear' || rule.easing === 'smoothstep',
                `${label}: easing`
            );
            check(rule.afterClip === undefined || typeof rule.afterClip === 'boolean', `${label}: afterClip flag`);
            if (rule.afterClip) {
                const from = states[rule.from];
                check(
                    rule.from !== '*' && object(from) && from.clip !== undefined && !from.loop,
                    `${label}: afterClip requires a non-looping source clip`
                );
            }
            if (rule.when !== undefined) {
                check(object(rule.when), `${label}: transition conditions`);
                for (const [key, parameter] of Object.entries(rule.when)) {
                    check(
                        Object.hasOwn(inputValues, key) &&
                            text(parameter) &&
                            inputValues[key as keyof AnimationInputs].includes(parameter),
                        `${label}: input ${key}`
                    );
                }
            }
        }
    }
    return value as Pack;
}

type Playback = { state: string; time: number };
type Contribution = { playback: Playback; weight: number };

export function createLayerGraph(layer: Layer, durations: ReadonlyMap<string, number>) {
    let active: Playback = { state: layer.initial, time: 0 };
    let transition: { sources: Contribution[]; elapsed: number; rule: Transition } | undefined;

    const contributors = (): Contribution[] => {
        if (!transition) return [{ playback: active, weight: 1 }];
        const linear = transition.elapsed / transition.rule.seconds;
        const weight = transition.rule.easing === 'smoothstep' ? linear * linear * (3 - 2 * linear) : linear;
        return [
            ...transition.sources.map((source) => ({
                playback: source.playback,
                weight: source.weight * (1 - weight)
            })),
            { playback: active, weight }
        ].filter((source) => source.weight > 0);
    };

    function advance(playback: Playback, dt: number) {
        const state = layer.states[playback.state];
        if (!state.clip) return;
        const duration = durations.get(state.clip)!;
        const time = playback.time + dt * (state.speed ?? 1);
        playback.time = state.loop && duration > 0 ? time % duration : Math.min(time, duration);
    }

    return {
        reset() {
            active = { state: layer.initial, time: 0 };
            transition = undefined;
        },
        update(inputs: AnimationInputs, dt: number): Contribution[] {
            advance(active, dt);
            if (transition) {
                transition.elapsed += dt;
                for (const { playback } of transition.sources) advance(playback, dt);
                if (transition.elapsed >= transition.rule.seconds) transition = undefined;
            }
            const rule = layer.transitions.find((rule) => {
                if (rule.to === active.state || (rule.from !== '*' && rule.from !== active.state)) return false;
                if (rule.afterClip && active.time < durations.get(layer.states[active.state].clip!)!) return false;
                return Object.entries(rule.when ?? {}).every(
                    ([key, value]) => inputs[key as keyof AnimationInputs] === value
                );
            });
            if (rule) {
                const sources = contributors().filter(({ weight }) => weight >= 1e-5);
                transition = rule.seconds > 0 && sources.length ? { sources, elapsed: 0, rule } : undefined;
                active = { state: rule.to, time: 0 };
            }
            return contributors();
        }
    };
}
