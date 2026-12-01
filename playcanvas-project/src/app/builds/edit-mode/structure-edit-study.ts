import type { ContainerResource, Material, StandardMaterial } from 'playcanvas';
import { BLEND_NORMAL, Entity, Ray, Vec3 } from 'playcanvas';

import { rampAndConeEditStudy } from '../reference/provenance.json';
import editModePatterns from '../reference/fortnite-43.11/build-edit-mode-patterns-43.11.json';
import { cornerTransitionRecords, sideCorners } from '../reference/ramp-edit-evidence.json';
import { manualEditWoodPreview } from '../wood/provenance.json';

import { footprintCenterDepth, getEditGridPlacement } from './edit-grid-placement';
import type { EditInput } from './edit-input';

const stairs = rampAndConeEditStudy.ramp;
const sourcePatterns = editModePatterns.patterns.ramp;
const pulse = manualEditWoodPreview.Android.nativeActorVisibility.shaderOutput;
const quarterTurn = [2, 0, 3, 1];
const reflectX = [1, 0, 3, 2];
type RampName = keyof typeof sourcePatterns;

function permute(ranks: number[], indices: number[]) {
    const next = Array<number>(ranks.length);
    ranks.forEach((rank, index) => (next[indices[index]] = rank));
    return next;
}

function getMeshes(entity: Entity) {
    return entity.findComponents('render').flatMap((component) => component.meshInstances);
}

export function createEditableRamp(
    camera: Entity,
    ramp: Entity,
    input: EditInput,
    assets: {
        models: ReadonlyMap<string, ContainerResource>;
        wood: StandardMaterial;
        corner: ContainerResource;
        arrow: ContainerResource;
        blue: Material;
        gray: Material;
        arrowBlue: Material;
        arrowGray: Material;
        sideBlue: Material;
        sideGray: Material;
    }
): void {
    const base = ramp.children[0] as Entity;
    const grid = new Entity('ramp-edit-grid');
    grid.enabled = false;
    ramp.addChild(grid);
    const { dimension, height, columnStep, rowStep } = getEditGridPlacement('ramp');
    const corners = Array.from({ length: dimension ** 2 }, (_, index) => {
        const tile = assets.corner.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        tile.name = 'ramp-edit-corner-' + (index + 1);
        tile.setLocalPosition(
            ((index % dimension) - 0.5) * columnStep,
            height,
            footprintCenterDepth + (Math.floor(index / dimension) - 0.5) * rowStep
        );
        grid.addChild(tile);
        return getMeshes(tile);
    });
    const sides = stairs.indicators.map(([x, y], index) => {
        const tile = assets.arrow.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        tile.name = 'ramp-edit-arrow-' + (index + 1);
        tile.setLocalPosition(x / 100, height, y / 100);
        grid.addChild(tile);
        return { tile, meshes: getMeshes(tile), yaw: -stairs.indicatorYaw[index] };
    });

    const modelByName = new Map<RampName, Entity>();
    for (const name of Object.keys(sourcePatterns) as RampName[]) {
        const model =
            name === 'StairW' ? base : assets.models.get(name)?.instantiateRenderEntity({ castShadows: false });
        if (!model) throw new Error('Missing gallery ramp model: ' + name);
        model.name = 'ramp-model-' + name;
        modelByName.set(name, model);
    }
    const modelPivot = new Entity('ramp-model-pivot');
    modelPivot.setLocalPosition(0, 0, footprintCenterDepth);
    ramp.addChild(modelPivot);
    for (const model of modelByName.values()) {
        model.reparent(modelPivot);
        model.setLocalPosition(0, 0, -footprintCenterDepth);
        model.enabled = false;
    }
    type Pattern = { name: RampName; ranks: number[]; turn: number; mirrored: boolean };
    const matches = new Map<string, Pattern>();
    for (const mirrored of [false, true]) {
        for (const name of modelByName.keys()) {
            const original = sourcePatterns[name].tileData;
            let ranks = mirrored ? permute(original, reflectX) : original;
            for (let turn = 0; turn < 4; turn++) {
                const key = ranks.join();
                if (!matches.has(key)) matches.set(key, { name, ranks, turn, mirrored });
                ranks = permute(ranks, quarterTurn);
            }
        }
    }

    const preview = assets.wood.clone();
    preview.name = 'Ramp edit pulse';
    preview.blendType = BLEND_NORMAL;
    preview.depthWrite = false;
    const mean = (pulse.alphaMinimum + pulse.alphaMaximum) / 2;
    const amplitude = (pulse.alphaMaximum - pulse.alphaMinimum) / 2;
    preview.opacity = mean;
    preview.update();

    const ray = new Ray();
    const hit = new Vec3();
    const candidates = [...corners, ...sides.map(({ meshes }) => meshes)];
    const straight = matches.get(sourcePatterns.StairW.tileData.join())!;

    function straightForOrientation(pattern: Pattern): Pattern {
        if (pattern.name === 'StairW') return pattern;
        const source = sourcePatterns.StairW.tileData;
        let oriented = pattern.mirrored ? permute([...source], reflectX) : [...source];
        for (let turn = 0; turn < pattern.turn; turn++) oriented = permute(oriented, quarterTurn);
        return { name: 'StairW', ranks: oriented, turn: pattern.turn, mirrored: pattern.mirrored };
    }

    let committed = straight;
    let visible = base;
    let ranks = committed.ranks;
    let tail = -1;
    let sideStart = -1;
    let editing = false;
    let dragging = false;
    let startedAt = 0;

    function showModel(pattern: Pattern) {
        const model = modelByName.get(pattern.name)!;
        if (visible !== model) visible.enabled = false;
        visible = model;
        modelPivot.setLocalEulerAngles(0, pattern.turn * 90, 0);
        visible.setLocalScale(pattern.mirrored ? -1 : 1, 1, 1);
        visible.enabled = true;
        for (const mesh of getMeshes(visible)) mesh.material = editing ? preview : assets.wood;
    }

    function showGrid() {
        corners.forEach((meshes, index) => {
            for (const mesh of meshes) mesh.material = ranks[index] > 0 ? assets.blue : assets.gray;
        });
        sideCorners.forEach(([a, b], index) => {
            const side = sides[index];
            const earlier = ranks[a] < ranks[b] ? a : b;
            const later = earlier === a ? b : a;
            const connected = ranks[earlier] > 0 && ranks[later] === ranks[earlier] + 1;
            const continuationFrom = sideStart < 0 ? tail : ranks[earlier] === 0 && ranks[later] > 0 ? later : -1;
            const nextCorner = a === continuationFrom ? b : a;
            const continuation = (a === continuationFrom || b === continuationFrom) && ranks[nextCorner] === 0;
            let halfTurn = 0;
            let material;
            if (connected || continuation) {
                const [sideIndex, flip, mirrorFlip] = connected
                    ? cornerTransitionRecords[earlier][later]
                    : cornerTransitionRecords[continuationFrom][nextCorner];
                if (sideIndex !== index) throw new Error('Ramp transition does not match side');
                // The saved actor can reverse a linked arrow. New connections always use the drag direction.
                const mirroredLink = connected && ranks === committed.ranks && committed.mirrored;
                halfTurn = flip ^ (mirroredLink ? mirrorFlip : 0);
                material = connected ? assets.arrowBlue : assets.arrowGray;
            } else {
                material = ranks[a] > 0 && ranks[a] === ranks[b] ? assets.sideBlue : assets.sideGray;
            }
            side.tile.setLocalEulerAngles(0, side.yaw + halfTurn * 180, 0);
            for (const mesh of side.meshes) mesh.material = material;
        });
    }

    function aim() {
        ray.origin.copy(camera.getPosition());
        ray.direction.copy(camera.forward);
    }

    function pickTile() {
        aim();
        let index = -1;
        let nearest = Infinity;
        candidates.forEach((meshes, candidate) => {
            for (const mesh of meshes) {
                if (!mesh.aabb.intersectsRay(ray, hit)) continue;
                const distance = ray.origin.distanceSq(hit);
                if (distance >= nearest) continue;
                nearest = distance;
                index = candidate;
            }
        });
        return index;
    }

    function continueDrag() {
        const index = pickTile();
        if (index < 0) return;
        if (sideStart >= 0) {
            const side = index - corners.length;
            if (side !== (sideStart + 2) % sides.length || ranks.includes(2)) return;
            for (const corner of sideCorners[side]) ranks[corner] = 2;
        } else {
            if (index >= corners.length || ranks[index] > 0 || cornerTransitionRecords[tail][index][0] < 0) return;
            ranks[index] = ranks[tail] + 1;
            tail = index;
        }
        showGrid();
        showModel(matches.get(ranks.join()) ?? committed);
    }

    function volume(pattern: Pattern) {
        return [{ node: visible, name: pattern.name }];
    }

    function finish(pattern = committed) {
        editing = false;
        dragging = false;
        grid.enabled = false;
        showModel(pattern);
        if (pattern !== committed && input.commit(ramp, volume(pattern))) committed = pattern;
        if (pattern !== committed) showModel(committed);
        input.close();
    }

    function begin() {
        editing = true;
        startedAt = performance.now();
        ranks = committed.ranks;
        tail = -1;
        sideStart = -1;
        const highest = Math.max(...ranks);
        if (ranks.filter((rank) => rank === highest).length === 1) tail = ranks.indexOf(highest);
        grid.enabled = true;
        showGrid();
        showModel(committed);
    }

    function down() {
        const index = pickTile();
        if (index < 0) return;
        ranks = corners.map(() => 0);
        sideStart = index >= corners.length ? index - corners.length : -1;
        tail = sideStart < 0 ? index : -1;
        for (const corner of sideStart < 0 ? [index] : sideCorners[sideStart]) ranks[corner] = 1;
        dragging = true;
        showGrid();
        showModel(committed);
    }

    function up() {
        if (!dragging) return;
        continueDrag();
        dragging = false;
        const pattern = matches.get(ranks.join());
        if (pattern) finish(pattern);
    }

    const update = () => {
        if (dragging) continueDrag();
        const t = (performance.now() - startedAt) / 1000;
        preview.opacity = mean + amplitude * Math.sin((t / pulse.periodSeconds) * 2 * Math.PI + pulse.phaseRadians);
        preview.update();
    };

    showGrid();
    showModel(committed);
    input.register(
        ramp,
        { begin, cancel: () => finish(), reset: () => finish(straightForOrientation(committed)), down, up, update },
        volume(committed)
    );
    ramp.once('destroy', () => preview.destroy());
}
