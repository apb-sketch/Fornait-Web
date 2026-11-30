import type { AppBase, Entity } from 'playcanvas';
import { Vec3 } from 'playcanvas';

import type { BuildCollisions } from '../builds/build-collisions';
import { bindings } from '../mechanics/keys/defaults';
import { createPlayerMovement } from '../player/movement';
import type { AirMotion } from '../player/movement';

import cameraSource from './reference/Athena_PlayerCameraModeBase.json';

export type CameraMode = 'free' | 'player';

const movementActions = ['forward', 'left', 'backward', 'right'] as const;

const MOVE_SPEED = 4;
const MOUSE_SENSITIVITY = 0.15;
const cameraDefaults = cameraSource[0].Properties!;
const PLAYER_CAMERA_DISTANCE = -cameraDefaults.CameraSpaceForwardDistance / 100;
const PLAYER_CAMERA_SHOULDER = cameraDefaults.ViewTargetSpaceViewOffset.SamplePoints[0].ViewOffset.Y / 100;
const PLAYER_CAMERA_HEIGHT = 1.3;

export function enableCameraMovement(
    app: AppBase,
    camera: Entity,
    player: Entity,
    canvas: HTMLCanvasElement,
    collisions: BuildCollisions,
    setMovement: (x: number, z: number, air: AirMotion | 'landed') => void
) {
    const held = new Set<string>();
    const direction = new Vec3();
    const position = new Vec3();
    const movePlayer = createPlayerMovement(player, collisions);
    let previousAir = movePlayer.airMotion();
    function reportMovement(x: number, z: number) {
        const air = movePlayer.airMotion();
        setMovement(x, z, air === 'grounded' && previousAir !== 'grounded' ? 'landed' : air);
        previousAir = air;
    }
    let mouseSpeed = MOUSE_SENSITIVITY;
    let mode: CameraMode = 'free';
    let yaw = 0;
    let pitch = -7;
    let playerYaw = 0;
    let playerPitch = 0;
    const cameraComponent = camera.camera!;
    const ground = app.root.findByName('ground');
    const freeFov = cameraComponent.fov;
    const freeHorizontalFov = cameraComponent.horizontalFov;

    const placePlayerCamera = () => {
        movePlayer.face(yaw);
        camera.setEulerAngles(pitch, yaw, 0);
        const forward = camera.forward;
        const right = camera.right;
        const playerPosition = player.getPosition();
        const pivotY = playerPosition.y + PLAYER_CAMERA_HEIGHT;
        let distance = PLAYER_CAMERA_DISTANCE;
        if (ground && forward.y > 0) {
            // Shorten the orbit before the viewer's floor clips the camera.
            const heightAboveFloor = pivotY - ground.getPosition().y - cameraComponent.nearClip;
            distance = Math.min(distance, Math.max(0, heightAboveFloor / forward.y));
        }
        camera.setPosition(
            playerPosition.x - forward.x * distance + right.x * PLAYER_CAMERA_SHOULDER,
            pivotY - forward.y * distance,
            playerPosition.z - forward.z * distance + right.z * PLAYER_CAMERA_SHOULDER
        );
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
        if (movementActions.some((action) => bindings[action] === event.code)) {
            event.preventDefault();
            held.add(event.code);
        }
    };
    const up = (event: KeyboardEvent) => held.delete(event.code);
    const clear = () => held.clear();
    const capturePointer = async () => {
        if (document.body.classList.contains('settings-open') || document.pointerLockElement === canvas) return;
        try {
            await canvas.requestPointerLock();
        } catch {
            // Some embedded browsers reject pointer lock. WASD can still work.
        }
    };
    const look = (event: MouseEvent) => {
        if (document.pointerLockElement !== canvas) return;
        yaw -= event.movementX * mouseSpeed;
        pitch = Math.max(-75, Math.min(60, pitch - event.movementY * mouseSpeed));
        if (mode === 'player') placePlayerCamera();
        else camera.setEulerAngles(pitch, yaw, 0);
    };
    const move = (dt: number) => {
        if (document.body.classList.contains('settings-open')) {
            held.clear();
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

        const moving = movePlayer.move(moveX, moveZ, yaw, dt);
        reportMovement(moving ? moveX : 0, moving ? moveZ : 0);
        placePlayerCamera();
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
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        app.off('update', move);
    });

    const setMouseSensitivity = (percent: number) => {
        mouseSpeed = (MOUSE_SENSITIVITY * percent) / 100;
    };
    return { setMode, capturePointer, setMouseSensitivity, isPlayerMode: () => mode === 'player' };
}
