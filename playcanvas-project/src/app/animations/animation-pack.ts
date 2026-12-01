import type { AnimTrack, AppBase, Asset, ContainerResource, GraphNode } from 'playcanvas';
import { AnimSnapshot, Entity } from 'playcanvas';

import { createLayerGraph, parsePack } from './layer-graph';
import type { AnimationInputs, Layer, PickaxeAttachment } from './layer-graph';
import type { MovementState } from './movement/movement';
import { branchWeights, copyPose, createPose, createPoseMixer, crossfade } from './pose-layer';
import type { Pose, Transform } from './pose-layer';

type LoadedClip = { track: AnimTrack; reference?: { clip: string; time: number } };
type LoadedPack = {
    clips: Map<string, LoadedClip>;
    layers: Layer[];
    locomotion?: Record<MovementState, string>;
    pickaxe?: PickaxeAttachment & { resource?: ContainerResource };
};

const DEFAULT_PACK = 'animations/character.json';

function animationUrl(value: string, against: string, extension: string): URL {
    const url = new URL(value, against);
    if (url.origin !== window.location.origin || !url.pathname.toLowerCase().endsWith(extension)) {
        throw new Error(`Animation pack requires a same-origin ${extension} URL: ${url.href}`);
    }
    return url;
}

export async function loadAnimationPack(
    loadContainer: (name: string, url: string) => Promise<ContainerResource>
): Promise<LoadedPack | undefined> {
    const override = new URLSearchParams(window.location.search).get('animationPack');
    const url = animationUrl(override ?? DEFAULT_PACK, window.location.href, '.json');
    const response = await fetch(url, { redirect: 'error', headers: { Accept: 'application/json' } });
    // A static server may return the viewer HTML for an uninstalled default pack.
    if (override === null && (response.status === 404 || response.headers.get('Content-Type')?.includes('text/html'))) {
        return;
    }
    if (!response.ok) throw new Error(`Could not load animation pack: HTTP ${response.status}`);
    const pack = parsePack(await response.json());
    const pickaxe = pack.pickaxe;
    const pickaxeResource =
        pickaxe &&
        loadContainer('held pickaxe', animationUrl(pickaxe.file, url.href, '.glb').href).catch((error: unknown) => {
            console.error('Could not load held pickaxe', error);
            return undefined;
        });
    const files = new Map<string, Promise<ContainerResource>>();
    const clips = await Promise.all(
        Object.entries(pack.clips).map(async ([name, clip]) => {
            const file = animationUrl(clip.file, url.href, '.glb').href;
            if (!files.has(file)) files.set(file, loadContainer(name, file));
            const resource = await files.get(file)!;
            const matches = (resource.animations as Asset<'animation', AnimTrack>[])
                .map((asset) => asset.resource)
                .filter((track): track is AnimTrack => track?.name === clip.animation);
            const [track] = matches;
            if (matches.length !== 1 || !track)
                throw new Error(`Expected one animation named ${clip.animation} in ${file}`);
            return [name, { track, reference: clip.reference }] as const;
        })
    );
    return {
        clips: new Map(clips),
        layers: pack.layers,
        locomotion: pack.locomotion,
        pickaxe: pickaxe && { ...pickaxe, resource: await pickaxeResource }
    };
}

type Channel = keyof Transform;
const channels: Record<string, Channel> = { localPosition: 'position', localRotation: 'rotation', localScale: 'scale' };

function bindSampler(track: AnimTrack, resolve: (path: string[]) => number) {
    const writes = track.curves.flatMap((curve, index) => {
        return curve.paths.flatMap(({ entityPath, component, propertyPath }) => {
            const channel = channels[propertyPath[0]];
            if (component !== 'graph' || propertyPath.length !== 1 || !Object.hasOwn(channels, propertyPath[0]))
                return [];
            return [{ index, joint: resolve(entityPath), channel }];
        });
    });
    if (!writes.length) throw new Error(`No skeletal transform curves in ${track.name}`);
    const snapshot = new AnimSnapshot(track);
    return (time: number, out: Pose, fallback: Pose) => {
        copyPose(out, fallback);
        if (snapshot._time !== time) track.eval(time, snapshot);
        for (const { index, joint, channel } of writes) {
            const value = snapshot._results[index];
            if (channel === 'rotation') out[joint].rotation.set(value[0], value[1], value[2], value[3]).normalize();
            else out[joint][channel].set(value[0], value[1], value[2]);
        }
    };
}

function collectRig(root: Entity, socket?: Entity) {
    const bones = new Set<GraphNode>(socket ? [socket] : []);
    for (const render of root.findComponents('render')) {
        for (const mesh of render.meshInstances) {
            for (const joint of mesh.skinInstance?.bones ?? []) {
                for (let node: GraphNode | null = joint; node && node !== root; node = node.parent) bones.add(node);
            }
        }
    }
    const joints: GraphNode[] = [];
    const parents: number[] = [];
    const paths = new Map<string, number>();
    const names = new Map<string, number>();
    function walk(node: GraphNode, path: string[], parent: number) {
        if (!bones.has(node)) return;
        const index = joints.push(node) - 1;
        parents.push(parent);
        const key = JSON.stringify(path);
        paths.set(key, paths.has(key) ? -1 : index);
        names.set(node.name, names.has(node.name) ? -1 : index);
        for (const child of node.children) walk(child, [...path, child.name], index);
    }
    for (const child of root.children) walk(child, [child.name], -1);
    if (!joints.length) throw new Error('Animation layers require a skinned rig');
    return { joints, parents, paths, names };
}

export function attachAnimationLayers(app: AppBase, root: Entity, authoredRootName: string, pack: LoadedPack) {
    const attachment = pack.pickaxe;
    const socket = attachment && new Entity(attachment.node);
    if (attachment && socket) {
        const candidates = root.find((node) => node.name === attachment.parent);
        if (candidates.length !== 1) throw new Error(`Missing or ambiguous equipment parent: ${attachment.parent}`);
        candidates[0].addChild(socket);
    }
    const { joints, parents, paths, names } = collectRig(root, socket);
    function requireJoint(bone: string) {
        const index = names.get(bone);
        if (index === undefined || index < 0) throw new Error(`Missing or ambiguous animation mask bone: ${bone}`);
        return index;
    }
    const bindPose = createPose(joints.length);
    function readPose(pose: Pose) {
        joints.forEach((joint, i) => {
            pose[i].position.copy(joint.getLocalPosition());
            pose[i].rotation.copy(joint.getLocalRotation());
            pose[i].scale.copy(joint.getLocalScale());
        });
    }
    function writePose(pose: Pose) {
        joints.forEach((joint, i) => {
            joint.setLocalPosition(pose[i].position);
            joint.setLocalRotation(pose[i].rotation);
            joint.setLocalScale(pose[i].scale);
        });
    }
    readPose(bindPose);
    const durations = new Map<string, number>();
    const samplers = new Map<string, ReturnType<typeof bindSampler>>();
    const references = new Map<string, Pose>();
    for (const [name, { track }] of pack.clips) {
        if (!Number.isFinite(track.duration) || track.duration < 0) throw new Error(`Invalid clip duration: ${name}`);
        durations.set(name, track.duration);
        samplers.set(
            name,
            bindSampler(track, (path) => {
                // A single-node glTF scene can become the viewer's renamed "body" entity.
                const relative = path[0] === authoredRootName ? path.slice(1) : path;
                const index = paths.get(JSON.stringify(path)) ?? paths.get(JSON.stringify(relative));
                if (index === undefined || index < 0) throw new Error(`Clip ${name} cannot bind to ${path.join('/')}`);
                return index;
            })
        );
    }
    for (const [name, { reference }] of pack.clips) {
        if (!reference) continue;
        if (reference.time > durations.get(reference.clip)!) throw new Error(`Reference is outside the clip: ${name}`);
        const pose = createPose(joints.length);
        samplers.get(reference.clip)!(reference.time, pose, bindPose);
        references.set(name, pose);
    }
    const layers = pack.layers.map((layer) => {
        let weights = new Float64Array(joints.length);
        if (!layer.mask) weights.fill(1);
        else if ('branches' in layer.mask)
            weights = branchWeights(
                parents,
                layer.mask.branches.map(({ bone, depth }) => [requireJoint(bone), depth])
            );
        else for (const [bone, weight] of Object.entries(layer.mask.weights)) weights[requireJoint(bone)] = weight;
        return { layer, weights, graph: createLayerGraph(layer, durations) };
    });
    const base = createPose(joints.length);
    const pose = createPose(joints.length);
    const combined = createPose(joints.length);
    const target = createPose(joints.length);
    const result = createPose(joints.length);
    const mix = createPoseMixer(parents);
    const pickaxe = attachment?.resource?.instantiateRenderEntity();
    if (socket && pickaxe) {
        pickaxe.name = 'held-golf-pickaxe';
        pickaxe.enabled = false;
        socket.addChild(pickaxe);
    }
    let applied = false;

    function restore() {
        if (!applied) return;
        writePose(base);
        applied = false;
    }
    // Restore the preceding frame before the PlayCanvas animation system samples the base layer.
    app.systems.on('update', restore);
    app.systems.on('toolsUpdate', restore);
    root.once('destroy', () => {
        app.systems.off('update', restore);
        app.systems.off('toolsUpdate', restore);
    });

    return {
        getLocomotionTrack(state: MovementState) {
            return pack.locomotion && pack.clips.get(pack.locomotion[state])?.track;
        },
        update(inputs: AnimationInputs, dt: number, suspended: boolean) {
            restore();
            if (suspended) {
                if (pickaxe) pickaxe.enabled = false;
                for (const { graph } of layers) graph.reset();
                return;
            }
            let showPickaxe = false;
            for (const { layer, weights, graph } of layers) {
                const contributions = graph.update(inputs, dt);
                if (
                    pickaxe &&
                    attachment &&
                    inputs.equipment === 'pickaxe' &&
                    contributions.some(({ playback }) => {
                        const clip = layer.states[playback.state].clip;
                        return (
                            clip === attachment.hold ||
                            (clip !== undefined && (attachment.attacks?.includes(clip) ?? false)) ||
                            (clip === attachment.draw && playback.time >= attachment.hideSeconds)
                        );
                    })
                )
                    showPickaxe = true;
                if (!contributions.some(({ playback }) => layer.states[playback.state].clip)) continue;
                if (!applied) {
                    readPose(base);
                    copyPose(pose, base);
                    applied = true;
                }
                let weightSoFar = 0;
                for (const { playback, weight } of contributions) {
                    const name = layer.states[playback.state].clip;
                    let sample = pose;
                    if (name) {
                        const reference = references.get(name) ?? bindPose;
                        samplers.get(name)!(playback.time, target, layer.mode === 'override' ? pose : reference);
                        mix(
                            result,
                            pose,
                            target,
                            weights,
                            layer.mode,
                            layer.rotationSpace ?? 'local',
                            layer.scaleSpace ?? 'local',
                            reference
                        );
                        sample = result;
                    }
                    if (weightSoFar === 0) copyPose(combined, sample);
                    else crossfade(combined, combined, sample, weight / (weightSoFar + weight));
                    weightSoFar += weight;
                }
                copyPose(pose, combined);
            }
            if (applied) writePose(pose);
            if (pickaxe) pickaxe.enabled = showPickaxe;
        }
    };
}
