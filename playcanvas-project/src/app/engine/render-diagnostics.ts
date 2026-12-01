import type { AppBase } from 'playcanvas';

/** Adds opt-in render-loop diagnostics without changing the normal game HUD. */
export function createRenderDiagnostics(app: AppBase, canvas: HTMLCanvasElement): void {
    if (new URLSearchParams(window.location.search).get('renderDiagnostics') !== '1') return;

    const panel = document.createElement('section');
    panel.dataset.renderDiagnostics = 'true';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Render diagnostics. Frame events do not prove visible canvas changes.');
    Object.assign(panel.style, {
        position: 'fixed',
        right: '8px',
        bottom: '8px',
        zIndex: '2147483647',
        margin: '0',
        padding: '8px 10px',
        color: '#eaf2ff',
        background: 'rgba(7, 12, 24, 0.88)',
        border: '1px solid rgba(151, 185, 225, 0.55)',
        borderRadius: '4px',
        font: '12px/1.45 monospace',
        whiteSpace: 'pre',
        pointerEvents: 'none'
    });

    const captureButton = document.createElement('button');
    captureButton.type = 'button';
    captureButton.textContent = 'Copiar diagnóstico';
    captureButton.setAttribute('aria-label', 'Copiar una captura JSON del diagnóstico de render');
    Object.assign(captureButton.style, {
        position: 'absolute',
        top: '5px',
        right: '7px',
        padding: '2px 6px',
        color: '#eaf2ff',
        background: '#182b42',
        border: '1px solid rgba(151, 185, 225, 0.7)',
        borderRadius: '3px',
        font: '11px/1.4 monospace',
        cursor: 'pointer',
        pointerEvents: 'auto'
    });

    const output = document.createElement('pre');
    output.setAttribute('aria-live', 'off');
    Object.assign(output.style, { margin: '26px 0 0', padding: '0', font: 'inherit', whiteSpace: 'pre' });

    const fallback = document.createElement('textarea');
    fallback.setAttribute('aria-label', 'Diagnóstico JSON para copiar manualmente');
    fallback.rows = 8;
    fallback.hidden = true;
    Object.assign(fallback.style, {
        display: 'none',
        width: 'min(440px, calc(100vw - 36px))',
        marginTop: '8px',
        boxSizing: 'border-box',
        color: '#111827',
        background: '#f8fafc',
        font: '11px/1.4 monospace',
        whiteSpace: 'pre',
        pointerEvents: 'auto'
    });
    panel.append(captureButton, output, fallback);
    document.body.appendChild(panel);

    let rafCallbacks = 0;
    let frameUpdates = 0;
    let frameRenders = 0;
    let postRenders = 0;
    let maxRafGapInInterval = 0;
    let maxRafGapOverall = 0;
    let mouseMoveEvents = 0;
    let totalMouseMovementX = 0;
    let totalMouseMovementY = 0;
    let lastMouseMoveAt: string | undefined;
    const startedAt = performance.now();
    let lastRafTime: number | undefined;
    let contextLost = false;
    let contextRestored = false;
    let pointerLockRequestError: { at: string; target: string; message: string } | undefined;
    let rafHandle = 0;
    let captureLabelTimer = 0;

    const onFrameUpdate = () => frameUpdates++;
    const onFrameRender = () => frameRenders++;
    const onPostRender = () => postRenders++;
    const onPointerLockChange = () => updatePanel();
    const onPointerLockRequestError = (event: Event) => {
        const detail = (event as CustomEvent<{ target?: string; message?: string }>).detail;
        pointerLockRequestError = {
            at: new Date().toISOString(),
            target: detail?.target ?? 'unknown',
            message: detail?.message ?? 'Pointer Lock request rejected'
        };
        updatePanel();
    };
    const onMouseMove = (event: MouseEvent) => {
        mouseMoveEvents++;
        totalMouseMovementX += event.movementX;
        totalMouseMovementY += event.movementY;
        lastMouseMoveAt = new Date().toISOString();
    };
    const onContextLost = () => {
        contextLost = true;
        updatePanel();
    };
    const onContextRestored = () => {
        contextRestored = true;
        updatePanel();
    };
    const onVisibilityChange = () => updatePanel();

    const watchRaf = (time: number) => {
        rafCallbacks++;
        if (lastRafTime !== undefined) {
            const gap = time - lastRafTime;
            maxRafGapInInterval = Math.max(maxRafGapInInterval, gap);
            maxRafGapOverall = Math.max(maxRafGapOverall, gap);
        }
        lastRafTime = time;
        rafHandle = requestAnimationFrame(watchRaf);
    };

    const renderPanel = (resetRafGap: boolean) => {
        const locked = document.pointerLockElement;
        const lockTarget = locked ? locked.id || locked.tagName.toLowerCase() : 'none';
        output.textContent = [
            `RAF ${rafCallbacks} | update ${frameUpdates} | framerender ${frameRenders} | postrender ${postRenders}`,
            `lock ${lockTarget} | page ${document.visibilityState} | WebGL lost ${contextLost} restored ${contextRestored}`,
            `canvas ${canvas.width}x${canvas.height} | DPR ${window.devicePixelRatio} | max RAF gap ${maxRafGapInInterval.toFixed(1)} ms`,
            `mousemove ${mouseMoveEvents} | total delta ${totalMouseMovementX}, ${totalMouseMovementY}`,
            `pointer lock request error ${pointerLockRequestError ? `${pointerLockRequestError.target}: ${pointerLockRequestError.message}` : 'none'}`
        ].join('\n');
        if (resetRafGap) maxRafGapInInterval = 0;
    };
    const updatePanel = () => renderPanel(false);
    const createSnapshot = () => {
        const locked = document.pointerLockElement;
        return {
            capturedAt: new Date().toISOString(),
            pagePath: window.location.pathname,
            browserUserAgent: navigator.userAgent,
            pageVisibility: document.visibilityState,
            pointerLock: {
                active: locked !== null,
                target: locked ? locked.id || locked.tagName.toLowerCase() : 'none',
                mouseMoveEvents,
                totalMovementX: totalMouseMovementX,
                totalMovementY: totalMouseMovementY,
                lastMouseMoveAt: lastMouseMoveAt ?? null
            },
            pointerLockRequestError: pointerLockRequestError ?? null,
            webgl: { contextLost, contextRestored },
            canvas: {
                width: canvas.width,
                height: canvas.height,
                devicePixelRatio: window.devicePixelRatio
            },
            frameProgress: {
                runtimeMs: Math.round(performance.now() - startedAt),
                rafCallbacks,
                frameUpdates,
                frameRenders,
                postRenders,
                maxRafGapSinceLastSampleMs: Number(maxRafGapInInterval.toFixed(1)),
                maxRafGapOverallMs: Number(maxRafGapOverall.toFixed(1))
            },
            visibleCanvasPixelChangesMeasured: false
        };
    };
    const copySnapshot = async () => {
        const snapshot = JSON.stringify(createSnapshot(), null, 2);
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
            await navigator.clipboard.writeText(snapshot);
            captureButton.textContent = 'Copiado';
        } catch {
            fallback.hidden = false;
            fallback.style.display = 'block';
            fallback.value = snapshot;
            fallback.focus();
            fallback.select();
            captureButton.textContent = 'Copia manual';
        }
        window.clearTimeout(captureLabelTimer);
        captureLabelTimer = window.setTimeout(() => {
            captureButton.textContent = 'Copiar diagnóstico';
        }, 1800);
    };

    app.on('frameupdate', onFrameUpdate);
    app.on('framerender', onFrameRender);
    app.on('postrender', onPostRender);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('game:pointerlock-request-error', onPointerLockRequestError);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('visibilitychange', onVisibilityChange);
    captureButton.addEventListener('click', copySnapshot);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    rafHandle = requestAnimationFrame(watchRaf);
    const interval = window.setInterval(() => renderPanel(true), 500);
    updatePanel();

    app.once('destroy', () => {
        app.off('frameupdate', onFrameUpdate);
        app.off('framerender', onFrameRender);
        app.off('postrender', onPostRender);
        document.removeEventListener('pointerlockchange', onPointerLockChange);
        window.removeEventListener('game:pointerlock-request-error', onPointerLockRequestError);
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        captureButton.removeEventListener('click', copySnapshot);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        cancelAnimationFrame(rafHandle);
        window.clearInterval(interval);
        window.clearTimeout(captureLabelTimer);
        panel.remove();
    });
}
