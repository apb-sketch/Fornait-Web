import { Quat, Vec3 } from 'playcanvas';

export type Transform = { position: Vec3; rotation: Quat; scale: Vec3 };
export type Pose = Transform[];
export type BlendMode = 'override' | 'local-additive' | 'mesh-additive';
export type PoseSpace = 'local' | 'mesh';

const WEIGHT_THRESHOLD = 1e-5;
const identity = new Quat();

export function createPose(size: number): Pose {
    return Array.from({ length: size }, () => ({
        position: new Vec3(),
        rotation: new Quat(),
        scale: new Vec3(1, 1, 1)
    }));
}

export function copyPose(to: Pose, from: Pose) {
    for (let i = 0; i < to.length; i++) {
        to[i].position.copy(from[i].position);
        to[i].rotation.copy(from[i].rotation);
        to[i].scale.copy(from[i].scale);
    }
}

function nlerp(out: Quat, a: Quat, b: Quat, weight: number) {
    const sign = a.dot(b) < 0 ? -1 : 1;
    const from = 1 - weight;
    const to = weight * sign;
    return out
        .set(a.x * from + b.x * to, a.y * from + b.y * to, a.z * from + b.z * to, a.w * from + b.w * to)
        .normalize();
}

export function crossfade(out: Pose, from: Pose, to: Pose, weight: number) {
    for (let i = 0; i < out.length; i++) {
        out[i].position.lerp(from[i].position, to[i].position, weight);
        nlerp(out[i].rotation, from[i].rotation, to[i].rotation, weight);
        out[i].scale.lerp(from[i].scale, to[i].scale, weight);
    }
}

export function branchWeights(parents: readonly number[], branches: [number, number][]) {
    const weights = new Float64Array(parents.length);
    const distances = new Int32Array(parents.length);
    for (const [root, depth] of branches) {
        distances.fill(-1);
        distances[root] = 0;
        for (let i = root; i < parents.length; i++) {
            const parent = parents[i];
            if (i !== root && parent >= 0 && distances[parent] >= 0) distances[i] = distances[parent] + 1;
            if (distances[i] >= 0) {
                weights[i] = Math.min(1, Math.max(0, weights[i] + (distances[i] + 1) / (depth || 1)));
            }
        }
    }
    return weights;
}

function safeRatio(numerator: number, denominator: number) {
    return Math.abs(denominator) > 1e-8 ? numerator / denominator : 0;
}

export function createPoseMixer(parents: readonly number[]) {
    const baseMesh = createPose(parents.length);
    const targetMesh = createPose(parents.length);
    const referenceMesh = createPose(parents.length);
    const resultMesh = createPose(parents.length);
    const inverse = new Quat();
    const delta = new Quat();
    const translation = new Vec3();

    function toMesh(out: Pose, local: Pose, rotation: boolean, scale: boolean) {
        for (let i = 0; i < out.length; i++) {
            const parent = parents[i];
            if (parent < 0) {
                if (rotation) out[i].rotation.copy(local[i].rotation);
                if (scale) out[i].scale.copy(local[i].scale);
            } else {
                if (rotation) out[i].rotation.mul2(out[parent].rotation, local[i].rotation);
                if (scale) out[i].scale.mul2(out[parent].scale, local[i].scale);
            }
        }
    }

    return function mix(
        out: Pose,
        base: Pose,
        target: Pose,
        weights: Float64Array,
        mode: BlendMode,
        rotationSpace: PoseSpace,
        scaleSpace: PoseSpace,
        reference: Pose
    ) {
        const additive = mode !== 'override';
        const meshRotation = mode === 'mesh-additive' || (!additive && rotationSpace === 'mesh');
        const meshScale = !additive && scaleSpace === 'mesh';
        if (meshRotation || meshScale) {
            toMesh(baseMesh, base, meshRotation, meshScale);
            toMesh(targetMesh, target, meshRotation, meshScale);
            if (additive) toMesh(referenceMesh, reference, true, false);
        }
        for (let i = 0; i < out.length; i++) {
            const parent = parents[i];
            const a = base[i];
            const b = target[i];
            const ref = reference[i];
            const dst = out[i];
            const aRot = meshRotation ? baseMesh[i].rotation : a.rotation;
            const bRot = meshRotation ? targetMesh[i].rotation : b.rotation;
            const dstRot = meshRotation ? resultMesh[i].rotation : dst.rotation;
            const weight = weights[i] <= WEIGHT_THRESHOLD ? 0 : weights[i] >= 1 - WEIGHT_THRESHOLD ? 1 : weights[i];
            if (additive) {
                const refRot = meshRotation ? referenceMesh[i].rotation : ref.rotation;
                delta.mul2(bRot, inverse.copy(refRot).invert());
                nlerp(delta, identity, delta, weight);
                dstRot.mul2(delta, aRot).normalize();
                dst.position.copy(a.position).add(translation.sub2(b.position, ref.position).mulScalar(weight));
                dst.scale.set(
                    a.scale.x * (1 + (safeRatio(b.scale.x, ref.scale.x) - 1) * weight),
                    a.scale.y * (1 + (safeRatio(b.scale.y, ref.scale.y) - 1) * weight),
                    a.scale.z * (1 + (safeRatio(b.scale.z, ref.scale.z) - 1) * weight)
                );
            } else {
                nlerp(dstRot, aRot, bRot, weight);
                dst.position.lerp(a.position, b.position, weight);
                if (meshScale) {
                    resultMesh[i].scale.lerp(baseMesh[i].scale, targetMesh[i].scale, weight);
                } else {
                    dst.scale.lerp(a.scale, b.scale, weight);
                }
            }
            if (meshRotation) {
                if (parent < 0) dst.rotation.copy(dstRot);
                else dst.rotation.mul2(inverse.copy(resultMesh[parent].rotation).invert(), dstRot).normalize();
            }
            if (meshScale) {
                const scale = resultMesh[i].scale;
                if (parent < 0) {
                    dst.scale.copy(scale);
                } else {
                    const parentScale = resultMesh[parent].scale;
                    dst.scale.set(
                        safeRatio(scale.x, parentScale.x),
                        safeRatio(scale.y, parentScale.y),
                        safeRatio(scale.z, parentScale.z)
                    );
                }
            }
        }
    };
}
