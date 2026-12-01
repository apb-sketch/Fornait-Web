import type { AppBase, Asset, AnimTrack, ContainerResource, Entity } from 'playcanvas';

import { bindings } from '../mechanics/keys/defaults';

import type { attachAnimationLayers } from './animation-pack';
import type { AnimationInputs } from './layer-graph';
import { getJogTransitionOffset, getMovementAnimationName, getPackJogCycle, movementStates } from './movement/movement';
import type { JogCycleMarkers, MovementState } from './movement/movement';
import { createPickaxeSwingAudio, golfClubSwingSoundTime } from './pickaxe-swing-audio';

const POV_PREFIX = 'pov-';
// Speed used for the viewer's original jog-cycle measurements.
const JOG_REFERENCE_SPEED = 4;

function findTrack(resource: ContainerResource, name: string, index?: number): AnimTrack {
    const animations = resource.animations as Asset<'animation', AnimTrack>[];
    const animation = index === undefined ? animations.find((clip) => clip.resource?.name === name) : animations[index];
    if (!animation?.resource) {
        throw new Error(
            `Animation "${name}" was not found. Available clips: ${resource.animations.map((asset) => asset.name).join(', ')}`
        );
    }
    return animation.resource;
}

export function createCharacterAnimationController(
    app: AppBase,
    character: Entity,
    characterResource: ContainerResource,
    danceResource: ContainerResource,
    equipment: () => AnimationInputs['equipment'],
    consumePrimaryFire: () => boolean,
    isPlayerMode: () => boolean,
    layers?: ReturnType<typeof attachAnimationLayers>
) {
    character.addComponent('anim', { activate: true });
    const animation = character.anim;
    if (!animation) throw new Error('Could not create the character animation component');

    const povStates = new Map<MovementState, string>();
    const povMarkers: JogCycleMarkers = {};
    for (const state of movementStates) {
        animation.assignAnimation(state, findTrack(characterResource, state), undefined, 1, true);
        const track = layers?.getLocomotionTrack(state);
        if (!track) continue;
        const povState = POV_PREFIX + state;
        animation.assignAnimation(povState, track, undefined, 1, true);
        povStates.set(state, povState);
        if (state !== 'idle') {
            const cycle = getPackJogCycle(state, track.name, track.duration);
            if (cycle) povMarkers[state] = cycle;
        }
    }
    animation.assignAnimation('Dance', findTrack(danceResource, 'dance', 0), undefined, 1, false);
    const layer = animation.baseLayer;
    if (!layer) throw new Error('The character animation layer was not created');

    let nextLocomotion: MovementState = 'idle';
    const getBaseState = () => (isPlayerMode() ? (povStates.get(nextLocomotion) ?? nextLocomotion) : nextLocomotion);
    layer.play(getBaseState());

    let air: AnimationInputs['air'] = 'grounded';
    const swingAudio = createPickaxeSwingAudio();
    const queuedSwingAudio: number[] = [];
    const setLocomotion = (x: number, z: number, nextAir: AnimationInputs['air'], speed: number) => {
        air = nextAir;
        nextLocomotion = getMovementAnimationName(x, z);
        const current = layer.activeState;
        const next = getBaseState();
        animation.speed =
            isPlayerMode() && nextLocomotion !== 'idle' && (air === 'grounded' || air === 'landed')
                ? speed / JOG_REFERENCE_SPEED
                : 1;
        if (current === next || (current === 'Dance' && nextLocomotion === 'idle')) return;
        const currentIsPov = current.startsWith(POV_PREFIX);
        const nextIsPov = next.startsWith(POV_PREFIX);
        const offset =
            currentIsPov === nextIsPov
                ? getJogTransitionOffset(
                      currentIsPov ? current.slice(POV_PREFIX.length) : current,
                      nextLocomotion,
                      layer.activeStateCurrentTime,
                      currentIsPov ? povMarkers : undefined
                  )
                : undefined;
        layer.transition(next, 0.12, offset);
    };

    const playDance = () => {
        animation.speed = 1;
        if (layer.activeState === 'Dance') {
            layer.activeStateCurrentTime = 0;
        } else {
            layer.transition('Dance', 0.16);
        }
    };
    const keydown = (event: KeyboardEvent) => {
        if (
            event.code !== bindings.dance ||
            event.defaultPrevented ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            event.repeat ||
            document.body.classList.contains('settings-open')
        )
            return;
        event.preventDefault();
        playDance();
    };
    const update = (dt: number) => {
        const primaryFire = consumePrimaryFire();
        if (primaryFire) queuedSwingAudio.push(0);
        if (queuedSwingAudio.length > 0) {
            if (!isPlayerMode() || equipment() !== 'pickaxe' || document.body.classList.contains('settings-open')) {
                queuedSwingAudio.length = 0;
            } else {
                for (let index = 0; index < queuedSwingAudio.length; ) {
                    const nextTime = queuedSwingAudio[index]! + dt;
                    if (queuedSwingAudio[index]! < golfClubSwingSoundTime && nextTime >= golfClubSwingSoundTime) {
                        swingAudio.play();
                        queuedSwingAudio.splice(index, 1);
                    } else {
                        queuedSwingAudio[index] = nextTime;
                        index++;
                    }
                }
            }
        }
        if (layer.activeState === 'Dance' && layer.activeStateCurrentTime >= layer.activeStateDuration) {
            layer.transition(getBaseState(), 0.16);
        }
        layers?.update(
            {
                equipment: equipment(),
                locomotion: nextLocomotion,
                air,
                attack: primaryFire ? 'primary' : 'idle'
            },
            dt,
            !isPlayerMode() || layer.activeState === 'Dance'
        );
    };

    window.addEventListener('keydown', keydown);
    app.on('update', update);
    app.once('destroy', () => {
        window.removeEventListener('keydown', keydown);
        app.off('update', update);
        swingAudio.destroy();
    });

    return { setLocomotion, playDance };
}
