import type { Entity } from 'playcanvas';
import { Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';

import { createSprintEnergy } from './sprint-energy';
import vitals from './vitals-reference.json';

const RUN_SPEED = vitals.locomotion.runSpeedCmPerSec / 100;
const BACKWARD_SPEED_MULTIPLIER = vitals.locomotion.speedBackwardsMultiplier;
const SPRINT_SPEED = vitals.locomotion.sprintSpeedCmPerSec / 100;
const JUMP_SPEED = vitals.locomotion.jumpZVelocityCmPerSec / 100;
const GRAVITY = Math.abs(vitals.gravity.zCmPerSecSquared) / 100;
const JUMP_BUFFER_SECONDS = 0.1;
const GROUND_PROBE = 0.004;

export type AirMotion = 'grounded' | 'rising' | 'falling';

export function createPlayerMovement(player: Entity, collisions: BuildCollisions) {
    const horizontalVelocity = new Vec3();
    const displacement = new Vec3();
    const sprint = createSprintEnergy();
    let verticalSpeed = 0;
    let grounded = true;
    let jumpBuffer = 0;

    const face = (yaw: number) => player.setEulerAngles(0, yaw - 180, 0);

    function moveStep(dt: number) {
        displacement.copy(horizontalVelocity).mulScalar(dt);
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

    function move(x: number, z: number, yaw: number, dt: number, sprinting = false) {
        if (dt <= 0) return false;
        const jumped = grounded && jumpBuffer > 0;
        const secondsSprinting = sprint.step(sprinting, grounded, jumped, dt);
        if (jumped) {
            grounded = false;
            verticalSpeed = JUMP_SPEED;
            jumpBuffer = 0;
        }
        jumpBuffer = Math.max(0, jumpBuffer - dt);
        const radians = (yaw * Math.PI) / 180;
        const sin = Math.sin(radians);
        const cos = Math.cos(radians);
        horizontalVelocity.set(x * cos - z * sin, 0, -x * sin - z * cos);
        if (x !== 0 || z !== 0) {
            const speed = (RUN_SPEED + ((SPRINT_SPEED - RUN_SPEED) * secondsSprinting) / dt) *
                (z < 0 ? BACKWARD_SPEED_MULTIPLIER : 1);
            horizontalVelocity.normalize().mulScalar(speed);
        }

        // Test the ascent and descent separately when a frame spans the apex.
        const timeToApex = verticalSpeed / GRAVITY;
        if (timeToApex > 0 && timeToApex < dt) {
            const movedUp = moveStep(timeToApex);
            verticalSpeed = 0;
            const movedDown = moveStep(dt - timeToApex);
            return movedUp || movedDown;
        }
        return moveStep(dt);
    }

    function jump() {
        jumpBuffer = JUMP_BUFFER_SECONDS;
    }

    const airMotion = (): AirMotion => (grounded ? 'grounded' : verticalSpeed > 0 ? 'rising' : 'falling');

    return {
        face,
        move,
        jump,
        airMotion,
        sprintEnergy: sprint.energy,
        recoverSprint: (dt: number) => sprint.step(false, grounded, false, dt)
    };
}
