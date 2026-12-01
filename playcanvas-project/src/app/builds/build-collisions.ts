import RAPIER from '@dimforge/rapier3d-compat';
import type { AppBase, Entity } from 'playcanvas';
import { math, Vec3 } from 'playcanvas';

import type { MapGround } from '../entorno/map/map';
import capsuleSource from '../player/collision-reference.json';

import { getCollisionHulls } from './edit-mode/collision-study';
import buildPieceBounds from './reference/fortnite-43.11/build-piece-bounds.json';

type Vertex = readonly [number, number, number];
export type BuildVolume = { node: Entity; name: string } | { node: Entity; vertices: readonly Vertex[] };

const capsuleHalfHeight = capsuleSource.capsuleHalfHeightCm / 100;
const capsuleRadius = capsuleSource.capsuleRadiusCm / 100;
const contactOffset = 0.002;
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const ramp = buildPieceBounds.meshes.ramp;

export async function createBuildCollisions(
    app: AppBase,
    player: Entity,
    { halfX, halfZ, height: groundSurface }: MapGround
) {
    await RAPIER.init();
    const world = new RAPIER.World(Vec3.ZERO);
    const floorVertices = new Float32Array([-halfX, 0, -halfZ, -halfX, 0, halfZ, halfX, 0, halfZ, halfX, 0, -halfZ]);
    const ground = world.createCollider(
        RAPIER.ColliderDesc.trimesh(
            floorVertices,
            new Uint32Array([0, 1, 2, 0, 2, 3]),
            RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
        ).setTranslation(0, groundSurface, 0)
    );
    const playerLimitX = halfX - capsuleRadius - contactOffset;
    const playerLimitZ = halfZ - capsuleRadius - contactOffset;
    const character = world.createCollider(
        RAPIER.ColliderDesc.capsule(capsuleHalfHeight - capsuleRadius, capsuleRadius)
    );
    const cameraProbe = new RAPIER.Ball(1);
    const controller = world.createCharacterController(contactOffset);
    // Local Rapier adaptation: clear the source low rim and slope rise across one capsule radius.
    const rampStep =
        ramp.lowRimBelowAssetOriginCm / 100 + (ramp.slopeRiseCm / ramp.slopeRunCm) * capsuleRadius + 2 * contactOffset;
    controller.enableAutostep(rampStep, capsuleRadius, false);
    const byPiece = new Map<Entity, RAPIER.Collider[]>();
    const byHandle = new Map<number, Entity>();
    const point = new Vec3();
    const center = new Vec3();
    const feet = new Vec3();
    const boundedDisplacement = new Vec3();
    let dirty = true;

    function characterCenter() {
        const { x, y, z } = player.getPosition();
        return center.set(x, y + capsuleHalfHeight, z);
    }

    function buildShapes(volumes: readonly BuildVolume[]) {
        return volumes.flatMap((volume) => {
            const { node } = volume;
            const origin = node.getPosition();
            const matrix = node.getWorldTransform();
            const makeHull = (vertices: readonly (readonly number[])[], cooked = false) => {
                const points = new Float32Array(vertices.length * 3);
                vertices.forEach(([x, y, z], i) => {
                    if (cooked) point.set(x / 100, z / 100, y / 100);
                    else point.set(x, y, z);
                    matrix.transformPoint(point, point).sub(origin);
                    points.set([point.x, point.y, point.z], i * 3);
                });
                const shape = RAPIER.ColliderDesc.convexHull(points);
                if (!shape) throw new Error('Invalid convex build collision: ' + node.name);
                return shape.setTranslation(origin.x, origin.y, origin.z);
            };
            if ('vertices' in volume) return [makeHull(volume.vertices)];
            const hulls = getCollisionHulls(volume.name);
            if (!hulls) throw new Error('Missing cooked build collision: ' + volume.name);
            return hulls.map(({ vertices }) => makeHull(vertices, true));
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

    function cameraTravelFraction(origin: Vec3, offset: Vec3, radius: number) {
        refreshQueries();
        cameraProbe.radius = radius;
        const hit = world.castShape(
            origin,
            rotation,
            offset,
            cameraProbe,
            contactOffset,
            1,
            true,
            undefined,
            undefined,
            character
        );
        return hit?.time_of_impact ?? 1;
    }

    function move(displacement: Vec3) {
        refreshQueries();
        const start = player.getPosition();
        boundedDisplacement.set(
            math.clamp(start.x + displacement.x, -playerLimitX, playerLimitX) - start.x,
            displacement.y,
            math.clamp(start.z + displacement.z, -playerLimitZ, playerLimitZ) - start.z
        );
        character.setTranslation(characterCenter());
        controller.computeColliderMovement(character, boundedDisplacement);
        const movement = controller.computedMovement();
        feet.set(
            math.clamp(start.x + movement.x, -playerLimitX, playerLimitX),
            start.y + movement.y,
            math.clamp(start.z + movement.z, -playerLimitZ, playerLimitZ)
        );
        let grounded = controller.computedGrounded();
        if (displacement.y <= 0 && feet.y <= groundSurface + contactOffset) {
            feet.y = groundSurface + contactOffset;
            grounded = true;
        } else if (displacement.y <= 0 && grounded && movement.y <= 0) {
            // Rapier can stop at different distances from the ground depending on the frame step.
            // Preserve elevation gained when it also encounters a walkable slope.
            for (let i = 0; i < controller.numComputedCollisions(); i++) {
                if (controller.computedCollision(i)?.collider?.handle !== ground.handle) continue;
                feet.y = groundSurface + contactOffset;
                break;
            }
        }
        const verticalTravel = feet.y - start.y;
        // Ignore contact corrections smaller than the controller's own separation margin.
        const horizontalRequest = Math.hypot(displacement.x, displacement.z);
        const progress = (feet.x - start.x) * displacement.x + (feet.z - start.z) * displacement.z;
        player.setPosition(feet);
        return {
            grounded,
            y: verticalTravel,
            movedHorizontally: progress > contactOffset * horizontalRequest
        };
    }

    app.once('destroy', () => world.free());
    return {
        cast,
        cameraTravelFraction,
        move,
        replace,
        overlapsPlayer: (volumes: readonly BuildVolume[]) => intersectsPlayer(buildShapes(volumes)),
        groundSurface
    };
}

export type BuildCollisions = Awaited<ReturnType<typeof createBuildCollisions>>;
