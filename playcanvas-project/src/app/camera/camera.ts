import type { AppBase, Entity } from 'playcanvas';
import { Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';
import { bindings } from '../mechanics/keys/defaults';
import { createPlayerMovement } from '../player/movement';
import type { AirMotion } from '../player/movement';

import cameraSource from './reference/Athena_PlayerCameraModeBase.json';
import creativeCameraSource from './reference/Athena_PlayerCameraModeCreative.json';
import meleeCameraSource from './reference/Athena_PlayerCameraModeMelee.json';
import playerCameraAnchor from './reference/Athena_PlayerPawnCameraAnchor.json';

export type CameraMode = 'free' | 'player';
export type PlayerCameraProfile = 'creative' | 'melee';

const movementActions = ['forward', 'left', 'backward', 'right'] as const;

const MOVE_SPEED = 4;
// Fortnite 43.11 DefaultInput.ini sets MouseX and MouseY sensitivity to 0.07.
// The local 50% default maps to that source input-axis baseline.
const DEFAULT_MOUSE_AXIS_SENSITIVITY = 0.07;
const DEFAULT_SETTINGS_SENSITIVITY = 50;
const cameraDefaults = cameraSource[0].Properties!;
const creativeCameraDefaults = creativeCameraSource[0].Properties!;
const meleeCameraDefaults = meleeCameraSource.properties;
const PLAYER_ROOT_TO_FEET = playerCameraAnchor.localMapping.cameraAnchorOffsetLocalUpMetres;
const playerViewTargetOffsets = {
    creative: creativeCameraDefaults.ViewTargetSpaceViewOffset.SamplePoints[0].ViewOffset,
    melee: meleeCameraDefaults.ViewTargetSpaceViewOffset.SamplePoints[0].ViewOffset
};
const playerViewTargetOffsetInterpSpeeds = {
    creative: creativeCameraDefaults.ViewTargetSpaceViewOffsetInterpSpeed,
    melee: meleeCameraDefaults.ViewTargetSpaceViewOffsetInterpSpeed
};
const PLAYER_CAMERA_DISTANCE = -cameraDefaults.CameraSpaceForwardDistance / 100;

// Match Unreal's distance-scaled FInterpTo using the speed on each source camera profile.
const interpTo = (current: number, target: number, deltaTime: number, speed: number) => {
    if (speed <= 0) return target;
    const distance = target - current;
    if (distance * distance < 1e-8) return target;
    return current + distance * Math.max(0, Math.min(deltaTime * speed, 1));
};

export function enableCameraMovement(
    app: AppBase,
    camera: Entity,
    player: Entity,
    canvas: HTMLCanvasElement,
    collisions: BuildCollisions,
    setMovement: (x: number, z: number, air: AirMotion | 'landed', speed: number) => void
) {
    const held = new Set<string>();
    const direction = new Vec3();
    const position = new Vec3();
    const cameraPivot = new Vec3();
    const cameraOffset = new Vec3();
    const viewTargetOffset = new Vec3(
        playerViewTargetOffsets.creative.X,
        playerViewTargetOffsets.creative.Y,
        playerViewTargetOffsets.creative.Z
    );
    const movePlayer = createPlayerMovement(player, collisions);
    let previousAir = movePlayer.airMotion();
    function reportMovement(x: number, z: number, speed = 0) {
        const air = movePlayer.airMotion();
        setMovement(x, z, air === 'grounded' && previousAir !== 'grounded' ? 'landed' : air, speed);
        previousAir = air;
    }
    let mouseSpeedX = DEFAULT_MOUSE_AXIS_SENSITIVITY;
    let mouseSpeedY = DEFAULT_MOUSE_AXIS_SENSITIVITY;
    let mode: CameraMode = 'free';
    let yaw = 0;
    let pitch = -7;
    let playerYaw = 0;
    let playerPitch = 0;
    let playerCameraProfile: PlayerCameraProfile = 'creative';
    const cameraComponent = camera.camera!;
    const freeFov = cameraComponent.fov;
    const freeHorizontalFov = cameraComponent.horizontalFov;
    const pointerLockTarget = document.body;

    const placePlayerCamera = (dt = 0) => {
        const targetOffset = playerViewTargetOffsets[playerCameraProfile];
        const interpSpeed = playerViewTargetOffsetInterpSpeeds[playerCameraProfile];
        viewTargetOffset.set(
            interpTo(viewTargetOffset.x, targetOffset.X, dt, interpSpeed.X),
            interpTo(viewTargetOffset.y, targetOffset.Y, dt, interpSpeed.Y),
            interpTo(viewTargetOffset.z, targetOffset.Z, dt, interpSpeed.Z)
        );
        movePlayer.face(yaw);
        camera.setEulerAngles(pitch, yaw, 0);
        cameraPivot.copy(player.getPosition());
        // The local player origin is at the feet; Fortnite's pawn root is the capsule center.
        cameraPivot.y += PLAYER_ROOT_TO_FEET;
        cameraPivot.addScaled(player.forward, viewTargetOffset.x / 100);
        cameraPivot.y += viewTargetOffset.z / 100;
        cameraOffset
            .copy(camera.forward)
            .mulScalar(-PLAYER_CAMERA_DISTANCE)
            .addScaled(camera.right, viewTargetOffset.y / 100);

        // Enclose the near-plane corners while sweeping the full shoulder offset.
        const { nearClip, aspectRatio, fov, horizontalFov } = cameraComponent;
        const halfField = nearClip * Math.tan((fov * Math.PI) / 360);
        const otherHalf = horizontalFov ? halfField / aspectRatio : halfField * aspectRatio;
        const fraction = collisions.cameraTravelFraction(
            cameraPivot,
            cameraOffset,
            Math.hypot(nearClip, halfField, otherHalf)
        );
        camera.setPosition(cameraOffset.mulScalar(fraction).add(cameraPivot));
    };

    const setMode = (nextMode: CameraMode) => {
        if (nextMode === mode) return;
        if (mode === 'player') {
            playerYaw = yaw;
            playerPitch = pitch;
        }
        mode = nextMode;
        held.clear();
        cameraComponent.horizontalFov = mode === 'player' || freeHorizontalFov;
        cameraComponent.fov = mode === 'player' ? cameraDefaults.FOV : freeFov;
        if (mode === 'player') {
            yaw = playerYaw;
            pitch = playerPitch;
            placePlayerCamera();
        }
    };

    const setPlayerCameraProfile = (profile: PlayerCameraProfile) => {
        if (profile === playerCameraProfile) return;
        playerCameraProfile = profile;
        if (mode === 'player') placePlayerCamera();
    };

    const down = (event: KeyboardEvent) => {
        if (
            event.defaultPrevented ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            document.body.classList.contains('settings-open')
        )
            return;
        if (mode === 'player' && event.code === bindings.jump) {
            event.preventDefault();
            if (!event.repeat) movePlayer.jump();
            return;
        }
        if (
            movementActions.some((action) => bindings[action] === event.code) ||
            (mode === 'player' && bindings.sprint === event.code)
        ) {
            event.preventDefault();
            held.add(event.code);
        }
    };
    const up = (event: KeyboardEvent) => held.delete(event.code);
    const clear = () => held.clear();
    const capturePointer = () => {
        if (
            document.body.classList.contains('settings-open') ||
            document.pointerLockElement === pointerLockTarget ||
            document.pointerLockElement === canvas
        )
            return;
        try {
            // Lock the page surface rather than the WebGL canvas. Some embedded
            // Chromium hosts stop presenting a locked canvas while its mouse
            // movement events continue to arrive.
            void pointerLockTarget.requestPointerLock().catch((error: unknown) => {
                // Some embedded browsers reject pointer lock. Keep movement available and
                // expose the rejection to the opt-in render diagnostic panel.
                const message = error instanceof Error ? error.message : String(error);
                window.dispatchEvent(
                    new CustomEvent('game:pointerlock-request-error', {
                        detail: { target: pointerLockTarget.id || pointerLockTarget.tagName.toLowerCase(), message }
                    })
                );
            });
        } catch {
            // Some embedded browsers reject pointer lock. WASD can still work.
        }
    };
    const look = (event: MouseEvent) => {
        if (document.pointerLockElement !== pointerLockTarget && document.pointerLockElement !== canvas) return;
        yaw -= event.movementX * mouseSpeedX;
        pitch = Math.max(-75, Math.min(60, pitch - event.movementY * mouseSpeedY));
        // Player mode performs its near-plane collision sweep in the app update
        // loop. Do not run that physics query once per mouse event as well.
        if (mode !== 'player') camera.setEulerAngles(pitch, yaw, 0);
    };
    const move = (dt: number) => {
        if (document.body.classList.contains('settings-open')) {
            held.clear();
            movePlayer.recoverSprint(dt);
            reportMovement(0, 0);
            return;
        }

        const moveX = Number(held.has(bindings.right)) - Number(held.has(bindings.left));
        const moveZ = Number(held.has(bindings.forward)) - Number(held.has(bindings.backward));
        direction.set(0, 0, 0);
        if (mode === 'free') {
            movePlayer.move(0, 0, yaw, dt);
            reportMovement(0, 0);
            if (held.has(bindings.forward)) direction.add(camera.forward);
            if (held.has(bindings.backward)) direction.sub(camera.forward);
            if (held.has(bindings.right)) direction.add(camera.right);
            if (held.has(bindings.left)) direction.sub(camera.right);
            if (direction.lengthSq() > 0) {
                position.copy(camera.getPosition()).add(direction.normalize().mulScalar(MOVE_SPEED * dt));
                camera.setPosition(position);
            }
            return;
        }

        const sprinting = moveZ > 0 && held.has(bindings.sprint);
        const { x, z } = player.getPosition();
        const moving = movePlayer.move(moveX, moveZ, yaw, dt, sprinting);
        const nextPosition = player.getPosition();
        const speed = moving ? Math.hypot(nextPosition.x - x, nextPosition.z - z) / dt : 0;
        reportMovement(moving ? moveX : 0, moving ? moveZ : 0, speed);
        placePlayerCamera(dt);
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    canvas.addEventListener('click', capturePointer);
    document.addEventListener('mousemove', look);
    app.on('update', move);
    app.once('destroy', () => {
        window.removeEventListener('keydown', down);
        window.removeEventListener('keyup', up);
        window.removeEventListener('blur', clear);
        canvas.removeEventListener('click', capturePointer);
        document.removeEventListener('mousemove', look);
        if (document.pointerLockElement === pointerLockTarget || document.pointerLockElement === canvas) {
            document.exitPointerLock();
        }
        app.off('update', move);
    });

    const setMouseSensitivity = (horizontal: number, vertical: number) => {
        mouseSpeedX = (DEFAULT_MOUSE_AXIS_SENSITIVITY * horizontal) / DEFAULT_SETTINGS_SENSITIVITY;
        mouseSpeedY = (DEFAULT_MOUSE_AXIS_SENSITIVITY * vertical) / DEFAULT_SETTINGS_SENSITIVITY;
    };
    return {
        setMode,
        setPlayerCameraProfile,
        capturePointer,
        setMouseSensitivity,
        isPlayerMode: () => mode === 'player',
        sprintEnergy: movePlayer.sprintEnergy
    };
}
