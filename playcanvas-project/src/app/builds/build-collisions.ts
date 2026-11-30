import RAPIER from '@dimforge/rapier3d-compat';
import type { AppBase, Entity } from 'playcanvas';
import { Vec3 } from 'playcanvas';

import capsuleSource from '../player/collision-reference.json';

import { getCollisionHulls } from './edit-mode/collision-study';
import { extendedBuildResearch } from './reference/provenance.json';

export type BuildVolume = { node: Entity; name: string };

const capsuleHalfHeight = capsuleSource.capsuleHalfHeightCm / 100;
const capsuleRadius = capsuleSource.capsuleRadiusCm / 100;
const contactOffset = 0.002;
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const [, cellDepth, levelHeight] = extendedBuildResearch.androidPieceGrid.stepCmXyz;

export async function createBuildCollisions(app: AppBase, player: Entity, groundSurface: number) {
    await RAPIER.init();
    const world = new RAPIER.World(Vec3.ZERO);
    const ground = world.createCollider(
        new RAPIER.ColliderDesc(new RAPIER.HalfSpace(Vec3.UP)).setTranslation(0, groundSurface, 0)
    );
    const character = world.createCollider(
        RAPIER.ColliderDesc.capsule(capsuleHalfHeight - capsuleRadius, capsuleRadius)
    );
    const controller = world.createCharacterController(contactOffset);
    // Clear the cooked 16 cm entry lip and the ramp rise across one capsule radius.
    const rampStep = 0.16 + (levelHeight / cellDepth) * capsuleRadius + 2 * contactOffset;
    controller.enableAutostep(rampStep, capsuleRadius, false);
    const byPiece = new Map<Entity, RAPIER.Collider[]>();
    const byHandle = new Map<number, Entity>();
    const point = new Vec3();
    const center = new Vec3();
    const feet = new Vec3();
    let dirty = true;

    function characterCenter() {
        const { x, y, z } = player.getPosition();
        return center.set(x, y + capsuleHalfHeight, z);
    }

    function buildShapes(volumes: readonly BuildVolume[]) {
        return volumes.flatMap(({ node, name }) => {
            const origin = node.getPosition();
            const matrix = node.getWorldTransform();
            const hulls = getCollisionHulls(name);
            if (!hulls) throw new Error('Missing cooked build collision: ' + name);
            return hulls.map(({ vertices }) => {
                const points = new Float32Array(vertices.length * 3);
                vertices.forEach(([x, y, z], i) => {
                    matrix.transformPoint(point.set(x / 100, z / 100, y / 100), point).sub(origin);
                    points.set([point.x, point.y, point.z], i * 3);
                });
                const shape = RAPIER.ColliderDesc.convexHull(points);
                if (!shape) throw new Error('Invalid convex build collision: ' + name);
                return shape.setTranslation(origin.x, origin.y, origin.z);
            });
        });
    }

    function intersectsPlayer(shapes: readonly RAPIER.ColliderDesc[]) {
        const playerCenter = characterCenter();
        return shapes.some(({ shape, translation }) => {
            const contact = shape.contactShape(translation, rotation, character.shape, playerCenter, rotation, 0);
            return contact !== null && contact.distance < -contactOffset;
        });
    }

    function replace(piece: Entity, volumes: readonly BuildVolume[], checkPlayer = false) {
        const shapes = buildShapes(volumes);
        if (checkPlayer && intersectsPlayer(shapes)) return false;
        for (const collider of byPiece.get(piece) ?? []) {
            byHandle.delete(collider.handle);
            world.removeCollider(collider, false);
        }
        const colliders = shapes.map((shape) => {
            const collider = world.createCollider(shape);
            byHandle.set(collider.handle, piece);
            return collider;
        });
        byPiece.set(piece, colliders);
        dirty = true;
        return true;
    }

    function refreshQueries() {
        if (!dirty) return;
        world.step();
        dirty = false;
    }

    function cast(origin: Vec3, direction: Vec3, reach: number) {
        refreshQueries();
        const ray = new RAPIER.Ray(origin, direction);
        const hit = world.castRay(ray, reach, true, undefined, undefined, character);
        if (!hit) return undefined;
        return {
            piece: byHandle.get(hit.collider.handle),
            position: new Vec3().copy(origin).addScaled(direction, hit.timeOfImpact)
        };
    }

    function move(displacement: Vec3) {
        refreshQueries();
        character.setTranslation(characterCenter());
        controller.computeColliderMovement(character, displacement);
        const movement = controller.computedMovement();
        feet.copy(player.getPosition()).add(point.set(movement.x, movement.y, movement.z));
        let grounded = controller.computedGrounded();
        if (displacement.y <= 0 && feet.y <= groundSurface + contactOffset) {
            feet.y = groundSurface + contactOffset;
            grounded = true;
        } else if (displacement.y <= 0 && grounded) {
            // Rapier can stop at different distances from the half-space depending on the frame step.
            for (let i = 0; i < controller.numComputedCollisions(); i++) {
                if (controller.computedCollision(i)?.collider?.handle !== ground.handle) continue;
                feet.y = groundSurface + contactOffset;
                break;
            }
        }
        const verticalTravel = feet.y - player.getPosition().y;
        player.setPosition(feet);
        // Ignore contact corrections smaller than the controller's own separation margin.
        const horizontalRequest = Math.hypot(displacement.x, displacement.z);
        const progress = movement.x * displacement.x + movement.z * displacement.z;
        return {
            grounded,
            y: verticalTravel,
            movedHorizontally: progress > contactOffset * horizontalRequest
        };
    }

    app.once('destroy', () => world.free());
    return {
        cast,
        move,
        replace,
        overlapsPlayer: (volumes: readonly BuildVolume[]) => intersectsPlayer(buildShapes(volumes)),
        groundSurface
    };
}

export type BuildCollisions = Awaited<ReturnType<typeof createBuildCollisions>>;
