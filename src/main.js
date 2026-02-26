import { startWebcam } from './webcam.js';
import { initHandTracking } from './handSigns.js';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let width, height;
let particles = [];
const NUM_PARTICLES = 2500;
let currentMode = 'AUTO';
let isAuto = true;
let isHandControl = true;
let autoInterval = null;

// UI Elements
const label = document.getElementById('gesture-label');
const handToggle = document.getElementById('hand-control-toggle');
const confidenceBar = document.getElementById('confidence-bar-fill');

// 3D Projection Constants
const FOV = 250;
const VIEW_DISTANCE = 500;
let sceneAngleX = 0;
let sceneAngleY = 0;

// Particle Class
class Particle {
    constructor() {
        this.x = (Math.random() - 0.5) * width;
        this.y = (Math.random() - 0.5) * height;
        this.z = (Math.random() - 0.5) * 500;

        this.tx = this.x;
        this.ty = this.y;
        this.tz = this.z;

        this.vx = 0;
        this.vy = 0;
        this.vz = 0;

        this.color = Math.random() > 0.5 ? '#00f3ff' : '#bc13fe';
        this.baseSize = Math.random() * 2 + 1;
        this.friction = 0.94;
        this.ease = 0.05 + Math.random() * 0.05;
    }

    update() {
        // Move towards target in 3D space
        const dx = this.tx - this.x;
        const dy = this.ty - this.y;
        const dz = this.tz - this.z;

        this.vx += dx * this.ease * 0.1;
        this.vy += dy * this.ease * 0.1;
        this.vz += dz * this.ease * 0.1;

        this.vx *= this.friction;
        this.vy *= this.friction;
        this.vz *= this.friction;

        this.x += this.vx;
        this.y += this.vy;
        this.z += this.vz;

        // Organic floating noise
        const time = Date.now() * 0.001;
        this.x += Math.sin(time + this.y * 0.005) * 0.3;
        this.y += Math.cos(time + this.x * 0.005) * 0.3;
        this.z += Math.sin(time + this.z * 0.005) * 0.3;
    }

    draw(ctx, angleX, angleY) {
        // 1. Rotate point in 3D space
        // Rotate around Y
        let x1 = this.x * Math.cos(angleY) - this.z * Math.sin(angleY);
        let z1 = this.z * Math.cos(angleY) + this.x * Math.sin(angleY);

        // Rotate around X
        let y1 = this.y * Math.cos(angleX) - z1 * Math.sin(angleX);
        let z2 = z1 * Math.cos(angleX) + this.y * Math.sin(angleX);

        // 2. Project to 2D
        // Move camera back
        let maxDepth = VIEW_DISTANCE * 2;
        let dist = VIEW_DISTANCE + z2;

        if (dist <= 0) return; // Behind camera

        let scale = FOV / dist;
        let x2d = x1 * scale + width / 2;
        let y2d = y1 * scale + height / 2;

        // Size attenuation
        let size = this.baseSize * scale;

        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(x2d, y2d, Math.max(0.1, size), 0, Math.PI * 2);
        ctx.fill();
    }
}

// Initialization
function init() {
    resize();
    window.addEventListener('resize', resize);

    // Create pool
    for (let i = 0; i < NUM_PARTICLES; i++) {
        particles.push(new Particle());
    }

    // Hand Control setup
    handToggle.addEventListener('change', (e) => {
        isHandControl = e.target.checked;
        if (!isHandControl) {
            startAutoCycle();
        }
    });

    // Keyboard Fallback
    window.addEventListener('keydown', (e) => {
        isAuto = false;
        clearInterval(autoInterval);

        if (e.key === '0') startAutoCycle();
        if (e.key === '1') setMode('LOVE');
        if (e.key === '2') setMode('GALAXY');
        if (e.key === '3') setMode('BLOB');
        if (e.key === '4') setMode('SPIRAL');
        if (e.key === '5') setMode('RING');

        updateLabel();
    });

    // Mouse listener for manual rotation interaction (optional subtle effect)
    window.addEventListener('mousemove', (e) => {
        // normalize -0.5 to 0.5
        let mx = (e.clientX / width) - 0.5;
        let my = (e.clientY / height) - 0.5;
        // Target angle based on mouse
        // sceneAngleY = mx * 0.5;
        // sceneAngleX = -my * 0.5;
    });

    // Start Webcam & Tracking
    // Wait for load to ensure MediaPipe is ready
}

window.addEventListener('load', () => {
    const video = document.getElementById('webcam');
    startWebcam(video).then(() => {
        console.log("Webcam started");
        initHandTracking(video, handleGesture);
    });
    init();
    setMode('LOVE');
    loop();
});


function handleGesture(gesture, stability) {
    if (!isHandControl) return;

    if (stability) {
        confidenceBar.style.width = `${stability * 100}%`;
    }

    if (gesture && gesture !== currentMode && gesture !== 'AUTO') {
        // Stop auto cycle if user interacts
        if (isAuto) {
            isAuto = false;
            clearInterval(autoInterval);
        }
        setMode(gesture);
    }
}

function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
    if (currentMode) setMode(currentMode); // Recalculate targets
}

// generators
function getTargets(mode) {
    const targets = [];

    if (mode === 'LOVE') {
        // Text Rasterization
        const tCanvas = document.createElement('canvas');
        const tCtx = tCanvas.getContext('2d');
        tCanvas.width = width;
        tCanvas.height = height;

        let fontSize = Math.min(width, height) * 0.4;
        tCtx.font = `bold ${fontSize}px sans-serif`;
        tCtx.fillStyle = 'white';
        tCtx.textAlign = 'center';
        tCtx.textBaseline = 'middle';
        tCtx.fillText("LOVE", width / 2, height / 2);

        const data = tCtx.getImageData(0, 0, width, height).data;
        const step = 4; // Skip pixels for density control

        for (let y = 0; y < height; y += step) {
            for (let x = 0; x < width; x += step) {
                const alpha = data[(y * width + x) * 4 + 3];
                if (alpha > 128) {
                    if (Math.random() > 0.8) { // Don't take all pixels, stochastic sampling
                        targets.push({
                            x: x - width / 2,
                            y: y - height / 2,
                            z: (Math.random() - 0.5) * 50 // Slight thickness
                        });
                    }
                }
            }
        }
    }
    else if (mode === 'GALAXY') {
        for (let i = 0; i < NUM_PARTICLES; i++) {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.random() * 300; // Fixed scale for 3D
            // Spiral arms
            const arm = i % 3;
            const armAngle = angle + arm * (Math.PI * 2 / 3);
            const spiralOffset = r * 0.01;

            targets.push({
                x: Math.cos(armAngle + spiralOffset) * r * 1.5,
                y: (Math.random() - 0.5) * 20, // Flattened Y
                z: Math.sin(armAngle + spiralOffset) * r * 1.5
            });
        }
    }
    else if (mode === 'BLOB') {
        for (let i = 0; i < NUM_PARTICLES; i++) {
            // Random point in sphere
            const phi = Math.acos(-1 + (2 * Math.random()));
            const theta = Math.sqrt(NUM_PARTICLES * Math.PI) * phi;
            const r = 200 * (0.8 + Math.random() * 0.4);

            targets.push({
                x: r * Math.sin(phi) * Math.cos(theta),
                y: r * Math.sin(phi) * Math.sin(theta),
                z: r * Math.cos(phi)
            });
        }
    }
    else if (mode === 'SPIRAL') {
        for (let i = 0; i < NUM_PARTICLES; i++) {
            const t = i / NUM_PARTICLES; // 0 to 1
            const angle = t * 20 * Math.PI;
            const r = t * 300;
            const depth = (t - 0.5) * 600;

            targets.push({
                x: Math.cos(angle) * r,
                y: Math.sin(angle) * r,
                z: depth
            });
        }
    }
    else if (mode === 'RING') {
        const majorR = 250;
        const minorR = 80;

        for (let i = 0; i < NUM_PARTICLES; i++) {
            const u = Math.random() * Math.PI * 2;
            const v = Math.random() * Math.PI * 2;

            // Torus around Z axis? Let's do it lying flat on XZ plane
            const x = (majorR + minorR * Math.cos(v)) * Math.cos(u);
            const z = (majorR + minorR * Math.cos(v)) * Math.sin(u);
            const y = minorR * Math.sin(v);

            targets.push({ x, y, z });
        }
    }

    return targets;
}

function setMode(newMode) {
    if (newMode === currentMode) return;
    currentMode = newMode;
    updateLabel();

    const targets = getTargets(newMode);

    // Assign targets to particles
    // If targets < particles, wrapping
    // If targets > particles, we only fill up to particles.length (some text might be clipped but that's ok)

    // Randomize array indices to avoid structural artifacts during transition
    // Actually, linear assignment is often smoother visually for morphing.

    for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        let t;
        if (targets.length > 0) {
            t = targets[i % targets.length];
        } else {
            // fallback center
            t = { x: 0, y: 0, z: 0 };
        }

        p.tx = t.x;
        p.ty = t.y;
        p.tz = t.z;

        // Randomize ease slightly for organic delay
        p.ease = 0.05 + Math.random() * 0.05;
    }
}

function startAutoCycle() {
    isAuto = true;
    updateLabel();
    if (autoInterval) clearInterval(autoInterval);

    const modes = ['LOVE', 'GALAXY', 'BLOB', 'SPIRAL', 'RING'];
    let idx = modes.indexOf(currentMode);
    if (idx === -1) idx = 0;

    autoInterval = setInterval(() => {
        if (!isAuto) return;
        idx = (idx + 1) % modes.length;
        setMode(modes[idx]);
    }, 3000);
}

function updateLabel() {
    label.innerText = `GESTURE: ${isAuto ? 'AUTO' : currentMode.toUpperCase()}`;
    if (!isAuto) {
        label.style.borderLeftColor = 'var(--neon-purple)';
    } else {
        label.style.borderLeftColor = 'var(--neon-cyan)';
    }
}

function loop() {
    // Clear with trail effect
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(5, 5, 16, 0.4)'; // Slightly faster fade for 3D clarity
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'lighter'; // Additive blending for neon look

    // Rotation animation
    sceneAngleY += 0.003;
    sceneAngleX = Math.sin(Date.now() * 0.0005) * 0.2; // Gentle wobble

    particles.forEach(p => {
        p.update();
        p.draw(ctx, sceneAngleX, sceneAngleY);
    });

    requestAnimationFrame(loop);
}

// On load
// window.addEventListener('load', init);
