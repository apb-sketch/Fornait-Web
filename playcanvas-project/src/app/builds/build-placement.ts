import type { AppBase } from 'playcanvas';
import { Entity, Vec3 } from 'playcanvas';

import { bindings } from '../mechanics/keys/defaults';

import type { BuildCollisions } from './build-collisions';
import type { EditInput } from './edit-mode/edit-input';

export const baseBuildMesh = { wall: 'Solid', ramp: 'StairW', cone: 'RoofC', floor: 'Floor' } as const;
export type BuildKind = keyof typeof baseBuildMesh;

const targetBuild = '++Fortnite+Release-43.11-CL-60803671-Windows';
const buildKinds = Object.keys(baseBuildMesh) as BuildKind[];

export type VerifiedBuildGrid = {
    sourceBuild: string;
    stepCmXyz: readonly [number, number, number];
};

export function enableBuildPlacement(
    app: AppBase,
    camera: Entity,
    player: Entity,
    isPlayerMode: () => boolean,
    collisions: BuildCollisions,
    input: EditInput,
    createEditor: (kind: BuildKind, root: Entity) => void,
    enterBuildMode: () => void,
    grid: VerifiedBuildGrid | undefined
) {
    if (!grid || grid.sourceBuild !== targetBuild || grid.stepCmXyz.some((step) => !Number.isFinite(step) || step <= 0))
        return;
    const [width, depth, levelHeight] = grid.stepCmXyz.map((cm) => cm / 100);

    const canvas = app.graphicsDevice.canvas;
    const structures = new Entity('player-builds');
    app.root.addChild(structures);
    const occupied = new Set<string>();
    const direction = new Vec3();
    const focus = new Vec3();
    const playerPosition = new Vec3();
    let selectedKind: BuildKind | undefined;

    function place(kind: BuildKind) {
        direction.copy(camera.forward);
        playerPosition.copy(player.getPosition());
        const yaw = Math.round((Math.atan2(-direction.x, -direction.z) * 2) / Math.PI);
        const alongX = yaw % 2 !== 0;
        const sign = Math.sign(alongX ? direction.x : direction.z);
        const tile = alongX ? width : depth;
        const guideDistance = kind === 'wall' ? tile / 2 : tile;
        const reach = 2 * Math.max(width, depth);
        const cameraPosition = camera.getPosition();
        const hit = collisions.cast(cameraPosition, direction, reach + cameraPosition.distance(playerPosition));
        if (hit && hit.position.distance(playerPosition) <= reach) {
            focus.copy(hit.position);
        } else {
            const horizontal = Math.hypot(direction.x, direction.z);
            const distance = Math.min(reach, guideDistance / horizontal);
            focus.copy(direction).mulScalar(distance).add(playerPosition);
        }

        const level = Math.max(0, Math.round((focus.y - collisions.groundSurface) / levelHeight));
        const y = collisions.groundSurface + level * levelHeight;
        // Integer coordinates count half tiles. Adjacent cells give a shared edge the same key.
        let x = Math.round(focus.x / width) * 2;
        let z = Math.round(focus.z / depth) * 2;
        if (kind === 'wall') {
            if (alongX) x = Math.round(focus.x / width - sign * 0.5) * 2 + sign;
            else z = Math.round(focus.z / depth - sign * 0.5) * 2 + sign;
        }
        const slot = kind === 'wall' ? 'wall' : kind === 'floor' ? 'floor' : 'slope';
        const key = `${slot}:${x}:${level}:${z}`;
        if (occupied.has(key)) return;

        // A horizontal GLB has its asset origin on the edge at local Z = 0 and spans to +depth.
        const root = new Entity('placed-' + kind);
        root.setLocalEulerAngles(0, yaw * 90, 0);
        const center = new Vec3((x * width) / 2, y, (z * depth) / 2);
        if (kind !== 'wall') center.addScaled(root.forward, depth / 2);
        root.setPosition(center);
        if (collisions.overlapsPlayer([{ node: root, name: baseBuildMesh[kind] }])) {
            root.destroy();
            return;
        }
        structures.addChild(root);
        createEditor(kind, root);
        occupied.add(key);
    }

    function onKey(event: KeyboardEvent) {
        const kind = buildKinds.find((kind) => bindings[kind] === event.code);
        if (
            !kind ||
            event.defaultPrevented ||
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey ||
            !input.captured() ||
            !isPlayerMode() ||
            input.busy()
        )
            return;
        event.preventDefault();
        enterBuildMode();
        selectedKind = kind;
    }

    function onPlace(event: MouseEvent) {
        if (
            event.button !== 0 ||
            !selectedKind ||
            event.defaultPrevented ||
            !input.captured() ||
            !isPlayerMode() ||
            input.busy()
        )
            return;
        event.preventDefault();
        place(selectedKind);
    }

    window.addEventListener('keydown', onKey);
    canvas.addEventListener('mousedown', onPlace);
    app.once('destroy', () => {
        window.removeEventListener('keydown', onKey);
        canvas.removeEventListener('mousedown', onPlace);
    });
}
