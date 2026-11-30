import type { Entity } from 'playcanvas';
import { Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';

const MOVE_SPEED = 4;
// Windows 43.10 Ch5CharacterAttributes and Engine.PhysicsSettings, converted to metres.
const JUMP_SPEED = 5.5;
const GRAVITY = 28;
const JUMP_BUFFER_SECONDS = 0.1;
const GROUND_PROBE = 0.004;

export type AirMotion = 'grounded' | 'rising' | 'falling';

export function createPlayerMovement(player: Entity, collisions: BuildCollisions) {
    const displacement = new Vec3();
    let verticalSpeed = 0;
    let grounded = true;
    let jumpBuffer = 0;

    const face = (yaw: number) => player.setEulerAngles(0, yaw - 180, 0);

    function move(x: number, z: number, yaw: number, dt: number) {
        if (dt <= 0) return false;
        if (grounded && jumpBuffer > 0) {
            grounded = false;
            verticalSpeed = JUMP_SPEED;
            jumpBuffer = 0;
        }
        jumpBuffer = Math.max(0, jumpBuffer - dt);
        const radians = (yaw * Math.PI) / 180;
        const sin = Math.sin(radians);
        const cos = Math.cos(radians);
        displacement.set(x * cos - z * sin, 0, -x * sin - z * cos);
        if (x !== 0 || z !== 0) displacement.normalize().mulScalar(MOVE_SPEED * dt);
        displacement.y = (verticalSpeed - 0.5 * GRAVITY * dt) * dt;
        if (grounded) displacement.y = Math.min(displacement.y, -GROUND_PROBE);
        const result = collisions.move(displacement);
        // A nearby floor can still be reported during the first upward step.
        const ascending = displacement.y > 0;
        grounded = !ascending && result.grounded;
        if (grounded || (ascending && result.y < displacement.y - 0.002)) verticalSpeed = 0;
        else verticalSpeed -= GRAVITY * dt;
        return result.movedHorizontally;
    }

    function jump() {
        jumpBuffer = JUMP_BUFFER_SECONDS;
    }

    const airMotion = (): AirMotion => (grounded ? 'grounded' : verticalSpeed > 0 ? 'rising' : 'falling');

    return { face, move, jump, airMotion };
}
