import vitals from './vitals-reference.json';

const config = vitals.sprint;

export function createSprintEnergy() {
    let energy = config.maxEnergy;
    let rechargeDelay = 0;
    let active = false;
    let depleted = false;
    let timeAirborne = 0;

    function recharge(dt: number) {
        const timeCharging = Math.max(0, dt - rechargeDelay);
        rechargeDelay = Math.max(0, rechargeDelay - dt);
        energy = Math.min(config.maxEnergy, energy + timeCharging * config.rechargePerSecond);
    }

    function step(requested: boolean, grounded: boolean, jumped: boolean, dt: number) {
        if (!requested) depleted = false;
        const canStart = grounded && !depleted && energy >= config.minEnergyToStart;
        if (!requested || (!active && !canStart)) {
            active = false;
            timeAirborne = 0;
            recharge(dt);
            return 0;
        }

        if (jumped) energy = Math.max(0, energy - config.costOnJump);
        const airborne = !grounded || jumped;
        if (!airborne) timeAirborne = 0;
        const energyUsePaused = airborne && config.pauseEnergyUseOnFalling;
        const timeUntilFallCancel = airborne
            ? Math.max(0, config.fallingGraceSeconds - timeAirborne)
            : dt;
        const timeUntilEnergyDepletion = energyUsePaused
            ? dt
            : energy / config.costPerSecond;
        const sprintTime = energy > 0 ? Math.min(dt, timeUntilFallCancel, timeUntilEnergyDepletion) : 0;
        if (airborne) timeAirborne += sprintTime;
        if (!energyUsePaused) energy = Math.max(0, energy - sprintTime * config.costPerSecond);
        if ((sprintTime > 0 && !energyUsePaused) || jumped) {
            rechargeDelay = config.rechargeDelaySeconds;
        }
        depleted = energy <= 0;
        active = !depleted && (!airborne || timeAirborne < config.fallingGraceSeconds);
        if (energyUsePaused) {
            if (!config.stopEnergyRegenerationOnPaused) recharge(dt);
        } else if (!active) {
            recharge(dt - sprintTime);
        }
        return sprintTime;
    }

    return { step, energy: () => energy };
}
