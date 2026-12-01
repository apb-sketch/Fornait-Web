export const golfClubSwingSoundTime = 0.099297196;

const swingSamples = [
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_01.wav',
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_02.wav',
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_03.wav',
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_04.wav',
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_05.wav',
    'audio/pickaxe/Athena_Pickaxe_GolfClub_Swing_06.wav'
] as const;

export function createPickaxeSwingAudio() {
    const sounds = swingSamples.map((path) => {
        const sound = new Audio(`${import.meta.env.BASE_URL}${path}`);
        sound.preload = 'auto';
        sound.volume = 0.3;
        return sound;
    });
    return {
        play() {
            const next = Math.floor(Math.random() * sounds.length);
            const sound = sounds[next]!;
            sound.pause();
            sound.currentTime = 0;
            void sound.play().catch(() => undefined);
        },
        destroy() {
            for (const sound of sounds) {
                sound.pause();
                sound.removeAttribute('src');
                sound.load();
            }
        }
    };
}
