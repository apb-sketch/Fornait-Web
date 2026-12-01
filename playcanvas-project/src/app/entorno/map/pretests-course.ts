import type { AppBase } from 'playcanvas';
import { calculateNormals, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas';

import type { BuildCollisions, BuildVolume } from '../../builds/build-collisions';
import type { EditInput } from '../../builds/edit-mode/edit-input';

const boxVertices = [
    [-0.5, -0.5, -0.5],
    [-0.5, -0.5, 0.5],
    [-0.5, 0.5, -0.5],
    [-0.5, 0.5, 0.5],
    [0.5, -0.5, -0.5],
    [0.5, -0.5, 0.5],
    [0.5, 0.5, -0.5],
    [0.5, 0.5, 0.5]
] as const;

const rampVertices = [
    [-1.5, 0, 0],
    [1.5, 0, 0],
    [1.5, 0, -4],
    [-1.5, 0, -4],
    [-1.5, 1.2, -4],
    [1.5, 1.2, -4]
] as const;

const courseHalfWidth = 9;
const courseBack = 4;
const courseFarEnd = -32;
const qaCourseOffsetX = -40;

export function createPretestsCourse(app: AppBase, player: Entity, collisions: BuildCollisions, input: EditInput) {
    const course = new Entity('pretests-course');
    // Local QA staging offset keeps the course clear of the shared build gallery at the origin.
    course.setPosition(qaCourseOffsetX, collisions.groundSurface, 0);
    app.root.addChild(course);
    player.setPosition(course.getPosition());

    const createMaterial = (color: string) => {
        const material = new StandardMaterial();
        material.diffuse.fromString(color);
        material.gloss = 0.12;
        material.update();
        app.once('destroy', () => material.destroy());
        return material;
    };
    const concrete = createMaterial('#62747a');
    const route = createMaterial('#328d88');
    const alert = createMaterial('#cd803a');
    const marking = createMaterial('#e4cf8e');

    function box(
        parent: Entity,
        name: string,
        center: readonly [number, number, number],
        size: readonly [number, number, number],
        material: StandardMaterial
    ) {
        const node = new Entity(name);
        node.setLocalPosition(...center);
        node.setLocalScale(...size);
        node.addComponent('render', { type: 'box', material, castShadows: true });
        parent.addChild(node);
        return node;
    }

    function obstacle(
        name: string,
        center: readonly [number, number, number],
        size: readonly [number, number, number],
        material: StandardMaterial
    ) {
        const node = box(course, name, center, size, material);
        collisions.replace(node, [{ node, vertices: boxVertices }]);
    }

    box(course, 'pretests-start-line', [0, 0.027, -1.5], [3, 0.01, 0.08], marking);
    obstacle('pretests-wall-left', [-2, 1.1, -4.5], [0.35, 2.2, 3.5], concrete);
    obstacle('pretests-wall-right', [2, 1.1, -4.5], [0.35, 2.2, 3.5], concrete);

    const ramp = new Entity('pretests-ramp');
    ramp.setLocalPosition(0, 0, -7);
    course.addChild(ramp);
    // Duplicate triangle vertices so the slope and its sides keep flat normals.
    const triangles = [0, 1, 5, 0, 5, 4, 0, 3, 2, 0, 2, 1, 0, 4, 3, 1, 2, 5, 3, 4, 5, 3, 5, 2];
    const positions = triangles.flatMap((index) => rampVertices[index]!);
    const indices = triangles.map((_, index) => index);
    const rampMesh = new Mesh(app.graphicsDevice);
    rampMesh.setPositions(positions);
    rampMesh.setNormals(calculateNormals(positions, indices));
    rampMesh.setIndices(indices);
    rampMesh.update();
    ramp.addComponent('render', { meshInstances: [new MeshInstance(rampMesh, route, ramp)], castShadows: true });
    collisions.replace(ramp, [{ node: ramp, vertices: rampVertices }]);
    obstacle('pretests-platform', [0, 0.6, -12.25], [3, 1.2, 2.5], route);

    obstacle('pretests-low-ceiling', [0, 1.95, -16.5], [3, 0.3, 2.4], alert);
    obstacle('pretests-ceiling-post-left', [-1.4, 0.9, -16.5], [0.2, 1.8, 2.4], concrete);
    obstacle('pretests-ceiling-post-right', [1.4, 0.9, -16.5], [0.2, 1.8, 2.4], concrete);

    const gate = new Entity('pretests-edit-gate');
    gate.setLocalPosition(0, 0, -21);
    course.addChild(gate);
    const frame: BuildVolume[] = [
        box(gate, 'pretests-gate-left', [-1.45, 1.3, 0], [1.5, 2.6, 0.4], concrete),
        box(gate, 'pretests-gate-right', [1.45, 1.3, 0], [1.5, 2.6, 0.4], concrete),
        box(gate, 'pretests-gate-lintel', [0, 2.3, 0], [1.4, 0.6, 0.4], concrete)
    ].map((node) => ({ node, vertices: boxVertices }));
    const panel = box(gate, 'pretests-gate-panel', [0, 1, 0], [1.4, 2, 0.32], alert);
    const closed = [...frame, { node: panel, vertices: boxVertices }];
    const marker = box(gate, 'pretests-gate-edit-indicator', [0, 2.3, 0.211], [0.8, 0.12, 0.02], marking);
    marker.enabled = false;

    function closeEditor() {
        marker.enabled = false;
        input.close();
    }

    function setGateOpen(open: boolean) {
        if (input.commit(gate, open ? frame : closed)) panel.enabled = !open;
        closeEditor();
    }

    input.register(
        gate,
        {
            begin() {
                marker.enabled = true;
            },
            cancel: closeEditor,
            reset: () => setGateOpen(false),
            down() {
                // The edit input tracks the press until release.
            },
            up: () => setGateOpen(panel.enabled),
            update() {
                // The fixture updates only when the edit is committed.
            }
        },
        closed
    );

    box(course, 'pretests-pickaxe-zone', [-5, 0.027, -22], [3, 0.01, 3], route);
    obstacle('pretests-pickaxe-object', [-5, 0.65, -22.5], [1, 1.3, 1], concrete);
    obstacle('pretests-strike-occluder', [-4.25, 0.76, -22.5], [0.18, 1.52, 1.5], concrete);
    box(course, 'pretests-target-lane', [5, 0.027, -23], [2.5, 0.01, 5], marking);
    obstacle('pretests-occlusion-wall', [5, 1.2, -25], [1.45, 2.4, 0.3], concrete);
    obstacle('pretests-target', [5, 1, -28], [1.6, 2, 0.3], alert);
    box(course, 'pretests-target-mark', [5, 1.4, -27.84], [0.38, 0.38, 0.018], marking);

    const courseLength = courseBack - courseFarEnd;
    const courseCenter = (courseBack + courseFarEnd) / 2;
    const crossLine = [2 * courseHalfWidth, 0.018, 0.1] as const;
    const sideLine = [0.1, 0.018, courseLength] as const;
    box(course, 'pretests-boundary-back', [0, 0.04, courseBack], crossLine, alert);
    box(course, 'pretests-boundary-front', [0, 0.04, courseFarEnd], crossLine, alert);
    box(course, 'pretests-boundary-left', [-courseHalfWidth, 0.04, courseCenter], sideLine, alert);
    // Keep the east edge open to the shared, source-backed build gallery.

    let restarting = false;
    const restart = () => {
        if (restarting) return;
        restarting = true;
        // Recreate all scene state, including the registered colliders, at the current URL.
        window.location.reload();
    };
    const recoverOutsideCourse = () => {
        const { x, y, z } = player.getPosition();
        const origin = course.getPosition();
        const localX = x - origin.x;
        const localZ = z - origin.z;
        const outsideCourseAlongX = Math.abs(localX) > courseHalfWidth;
        const outsideCourseAlongZ = localZ > courseBack || localZ < courseFarEnd;
        if ((!outsideCourseAlongX && outsideCourseAlongZ) || y < collisions.groundSurface - 2) {
            restart();
        }
    };
    app.on('update', recoverOutsideCourse);
    app.once('destroy', () => app.off('update', recoverOutsideCourse));
    return restart;
}
