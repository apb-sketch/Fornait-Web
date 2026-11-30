import type { ContainerResource, Material, StandardMaterial } from 'playcanvas';
import { BLEND_NORMAL, Entity, Ray, Vec3 } from 'playcanvas';

import { patterns as floorPatterns } from '../reference/floor-edit-patterns.json';
import { extendedBuildResearch, rampAndConeEditStudy } from '../reference/provenance.json';
import { manualEditWoodPreview } from '../wood/provenance.json';

import { footprintCenterDepth, getEditGridPlacement } from './edit-grid-placement';
import type { EditInput } from './edit-input';

const roof = rampAndConeEditStudy.cone;
const conePatterns = Object.entries(extendedBuildResearch.woodVariants.cone).map(
    ([name, variant]) => [name, variant.tileDataPcAndAndroid] as const
);
const floorEditPatterns = Object.entries(floorPatterns).map(
    ([name, variant]) =>
        [name, 'TileData' in variant.serializedProperties ? variant.serializedProperties.TileData : []] as const
);
const pulse = manualEditWoodPreview.Android.nativeActorVisibility.shaderOutput;
const meanOpacity = (pulse.alphaMinimum + pulse.alphaMaximum) / 2;
const opacityAmplitude = (pulse.alphaMaximum - pulse.alphaMinimum) / 2;
// Native row-major tile order in the GLB footprint. Positive PlayCanvas yaw turns toward -Z.
const rotatedIndex = [2, 0, 3, 1];

function rotateMask(mask: number): number {
    return rotatedIndex.reduce((next, to, from) => next | (((mask >> from) & 1) << to), 0);
}

function renderMeshes(entity: Entity) {
    return entity.findComponents('render').flatMap((component) => component.meshInstances);
}

export function createHorizontalEditor(
    camera: Entity,
    stand: Entity,
    kind: 'cone' | 'floor',
    input: EditInput,
    assets: {
        models: ReadonlyMap<string, ContainerResource>;
        tile: ContainerResource;
        wood: StandardMaterial;
        blue: Material;
        selected: Material;
    }
): void {
    const grid = new Entity(kind + '-edit-grid');
    grid.enabled = false;
    stand.addChild(grid);
    const { dimension, scale, columnStep, rowStep, height: tileY } = getEditGridPlacement(kind);
    const cells = Array.from({ length: dimension ** 2 }, (_, index) => {
        const tile = assets.tile.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        tile.name = kind + '-edit-cell-' + (index + 1);
        const column = index % dimension;
        const row = Math.floor(index / dimension);
        tile.setLocalPosition((column - 0.5) * columnStep, tileY, footprintCenterDepth + (row - 0.5) * rowStep);
        tile.setLocalScale(scale, scale, scale);
        grid.addChild(tile);
        const meshes = renderMeshes(tile);
        for (const mesh of meshes) mesh.material = assets.blue;
        return { tile, meshes };
    });
    const pulseMaterial = assets.wood.clone();
    pulseMaterial.name = kind + ' edit pulse';
    pulseMaterial.blendType = BLEND_NORMAL;
    pulseMaterial.depthWrite = false;
    pulseMaterial.opacity = meanOpacity;
    pulseMaterial.update();

    const base = stand.children.find((child) => child !== grid) as Entity;
    const patterns = new Map<number, { piece: Entity; pivot: Entity; turn: number; name: string }>();
    const variants = kind === 'cone' ? conePatterns : floorEditPatterns;
    const baseName = kind === 'cone' ? 'RoofC' : 'Floor';
    const selectedSourceState = kind === 'cone' ? 'BTV_Active' : 'BTV_Inactive';
    for (const [name, states] of variants) {
        const pivot = new Entity(kind + '-pivot-' + name);
        pivot.setLocalPosition(0, 0, footprintCenterDepth);
        stand.addChild(pivot);
        const piece =
            name === baseName ? base : assets.models.get(name)?.instantiateRenderEntity({ castShadows: false });
        if (!piece) throw new Error('Missing gallery model: ' + name);
        piece.name = kind + '-model-' + name;
        piece.reparent(pivot);
        piece.setLocalPosition(0, 0, -footprintCenterDepth);
        pivot.enabled = false;
        let mask = states.reduce((value, state, index) => value | (Number(state === selectedSourceState) << index), 0);
        for (let turn = 0; turn < 4; turn++) {
            if (!patterns.has(mask)) patterns.set(mask, { piece, pivot, turn, name });
            mask = rotateMask(mask);
        }
    }

    const ray = new Ray();
    const hit = new Vec3();
    let visible = patterns.get(0)!;
    let committed = 0;
    let selection = 0;
    let editing = false;
    let dragging = false;
    let selectDrag: boolean | undefined;
    let startedAt = 0;

    function show() {
        const next = patterns.get(selection) ?? patterns.get(committed)!;
        visible.pivot.enabled = false;
        visible = next;
        next.pivot.setLocalEulerAngles(0, next.turn * 90, 0);
        next.pivot.enabled = true;
        for (const mesh of renderMeshes(next.piece)) mesh.material = editing ? pulseMaterial : assets.wood;
        if (!editing) return;
        cells.forEach(({ meshes }, index) => {
            const material = selection & (1 << index) ? assets.selected : assets.blue;
            for (const mesh of meshes) mesh.material = material;
        });
    }

    function aim() {
        ray.origin.copy(camera.getPosition());
        ray.direction.copy(camera.forward);
    }

    function selectAimedCell() {
        aim();
        let nearest = Infinity;
        let index = -1;
        cells.forEach(({ meshes }, cell) => {
            for (const mesh of meshes) {
                if (!mesh.aabb.intersectsRay(ray, hit)) continue;
                const distance = ray.origin.distanceSq(hit);
                if (distance >= nearest) continue;
                nearest = distance;
                index = cell;
            }
        });
        if (index < 0) return;
        const bit = 1 << index;
        const active = Boolean(selection & bit);
        selectDrag ??= !active;
        if (active === selectDrag) return;
        selection ^= bit;
        show();
    }

    function volume() {
        return [{ node: visible.piece, name: visible.name }];
    }

    function finish(mask = committed) {
        selection = mask;
        editing = false;
        dragging = false;
        grid.enabled = false;
        show();
        if (mask !== committed && input.commit(stand, volume())) committed = mask;
        if (selection !== committed) {
            selection = committed;
            show();
        }
        input.close();
    }

    function begin() {
        editing = true;
        startedAt = performance.now();
        grid.enabled = true;
        if (kind === 'cone')
            cells.forEach(({ tile }, index) => {
                const { x, z } = tile.getLocalPosition();
                tile.setLocalPosition(x, tileY + (selection & (1 << index) ? roof.alternateElevationCm / 100 : 0), z);
            });
        show();
    }

    const update = (dt: number) => {
        if (dragging) selectAimedCell();
        const fraction = Math.min(dt * roof.selectionInterpolation.speedPerSecond, 1);
        if (kind === 'cone')
            cells.forEach(({ tile }, index) => {
                const { x, y, z } = tile.getLocalPosition();
                const target = tileY + (selection & (1 << index) ? roof.alternateElevationCm / 100 : 0);
                const delta = target - y;
                const next =
                    delta * delta < roof.selectionInterpolation.snapDistanceSquaredCm / 10_000
                        ? target
                        : y + delta * fraction;
                if (next !== y) tile.setLocalPosition(x, next, z);
            });
        const seconds = (performance.now() - startedAt) / 1000;
        pulseMaterial.opacity =
            meanOpacity +
            opacityAmplitude * Math.sin((seconds / pulse.periodSeconds) * 2 * Math.PI + pulse.phaseRadians);
        pulseMaterial.update();
    };
    show();
    input.register(
        stand,
        {
            begin,
            cancel: () => finish(),
            reset: () => finish(0),
            down() {
                dragging = true;
                selectDrag = undefined;
                selectAimedCell();
            },
            up() {
                if (!dragging) return;
                selectAimedCell();
                finish(patterns.has(selection) ? selection : committed);
            },
            update
        },
        volume()
    );
    stand.once('destroy', () => pulseMaterial.destroy());
}
