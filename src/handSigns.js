// Basic gesture detection logic
// We assume MediaPipe Hands is loaded globally via CDN

let hands;
let camera;
let lastGesture = 'AUTO';
let gestureHistory = [];
const HISTORY_SIZE = 8;
const STABILITY_THRESHOLD = 5; // More responsive
const COOLDOWN_MS = 800;
let lastSwitchTime = 0;

// Callback for when a stable gesture is detected
let onGestureChangeCallback = null;

export async function initHandTracking(videoElement, onGestureChange) {
    onGestureChangeCallback = onGestureChange;

    hands = new window.Hands({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6
    });

    hands.onResults(onResults);

    // Use MediaPipe Camera Utils to drive the loop
    camera = new window.Camera(videoElement, {
        onFrame: async () => {
            await hands.send({ image: videoElement });
        },
        width: 320,
        height: 240
    });

    camera.start();
}

function onResults(results) {
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        console.log("Hand detected"); // Debug log
        const landmarks = results.multiHandLandmarks[0];
        const rawGesture = classifyGesture(landmarks);
        updateGesture(rawGesture);
        drawDebug(results); // Optional: Draw to output canvas if needed
    } else {
        // specific case for no hand? maybe keep last or go to custom 'NONE'
        // For now, if no hand, we might want to revert to AUTO eventually, handled by main loop cooldowns
    }
}

function classifyGesture(landmarks) {
    // Landmarks: 0=wrist, 4=thumb_tip, 8=index_tip, 12=mid_tip, 16=ring_tip, 20=pinky_tip
    // Finger states: Extended if TIP is higher (smaller Y) than PIP (knuckle)
    // Note: Y increases downwards in MediaPipe

    const fingerTips = [8, 12, 16, 20];
    const fingerPips = [6, 10, 14, 18]; // PIP joints

    let fingersUp = 0;

    // Check Index, Middle, Ring, Pinky
    // We assume hand is roughly upright. If hand is inverted, this fails. 
    // Ideally we check distance from wrist, but Y check is simple and robust for standard poses.
    for (let i = 0; i < 4; i++) {
        if (landmarks[fingerTips[i]].y < landmarks[fingerPips[i]].y) {
            fingersUp++;
        }
    }

    // Thumb check (independent)
    // Thumb is up if tip is above MCP (joint 2)
    const thumbUp = landmarks[4].y < landmarks[2].y;

    // Total fingers extended (including thumb)
    const totalExtended = fingersUp + (thumbUp ? 1 : 0);

    // Specific Finger States
    const indexUp = landmarks[8].y < landmarks[6].y;
    const middleUp = landmarks[12].y < landmarks[10].y;
    const ringUp = landmarks[16].y < landmarks[14].y;
    const pinkyUp = landmarks[20].y < landmarks[18].y;

    // --- Classification Rules ---

    // 1. FIST: near 0 fingers up
    if (totalExtended === 0 || (totalExtended === 1 && thumbUp)) { // Tolerate thumb up slightly for fist
        return 'BLOB'; // Mapped to Fist
    }

    // 2. OPEN PALM: All 5 up
    if (totalExtended === 5 || (fingersUp === 4)) {
        return 'LOVE'; // Mapped to Palm
    }

    // 3. PEACE: Index + Middle only
    if (indexUp && middleUp && !ringUp && !pinkyUp) {
        return 'GALAXY'; // Mapped to V Sign
    }

    // 4. OK SIGN: Index tip touching Thumb tip
    // Distance check
    const dThumbIndex = distance(landmarks[4], landmarks[8]);
    const dIndexRef = distance(landmarks[0], landmarks[5]); // Reference scale (wrist to index MCP)

    // If thumb and index are close (threshold roughly 0.3 of hand size)
    if (dThumbIndex < dIndexRef * 0.4) {
        return 'RING'; // Mapped to OK
    }

    // 5. THUMBS UP
    // Thumb up, others curled.
    if (thumbUp && !indexUp && !middleUp && !ringUp && !pinkyUp) {
        return 'SPIRAL'; // Mapped to Thumbs Up
    }

    return lastGesture; // Hold if ambiguous
}

function distance(p1, p2) {
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
}

function updateGesture(newGesture) {
    const now = Date.now();

    // Add to history
    gestureHistory.push(newGesture);
    if (gestureHistory.length > HISTORY_SIZE) {
        gestureHistory.shift();
    }

    // Count occurrences
    const counts = {};
    let maxCount = 0;
    let mostFrequent = null;

    for (const g of gestureHistory) {
        counts[g] = (counts[g] || 0) + 1;
        if (counts[g] > maxCount) {
            maxCount = counts[g];
            mostFrequent = g;
        }
    }

    // Stability check
    if (lastGesture !== mostFrequent && maxCount >= STABILITY_THRESHOLD) {
        // Check cooldown
        if (now - lastSwitchTime > COOLDOWN_MS) {
            lastGesture = mostFrequent;
            lastSwitchTime = now;

            if (onGestureChangeCallback) {
                // Return confidence/stability?
                const stability = maxCount / HISTORY_SIZE;
                onGestureChangeCallback(lastGesture, stability);
            }
        }
    } else if (lastGesture === mostFrequent) {
        // Just update confidence display if needed
        if (onGestureChangeCallback) {
            const stability = maxCount / HISTORY_SIZE;
            // We can throttle this to avoid spamming main loop if it's just stability update
            // But main loop runs on animation frame anyway.
        }
    }
}

// Optional debug drawing to the small canvas
function drawDebug(results) {
    const canvas = document.getElementById('output_canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Match video size
    canvas.width = 320;
    canvas.height = 240;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height); // Video is already behind

    if (results.multiHandLandmarks) {
        for (const landmarks of results.multiHandLandmarks) {
            window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS,
                { color: '#00f3ff', lineWidth: 2 });
            window.drawLandmarks(ctx, landmarks, { color: '#bc13fe', lineWidth: 1, radius: 2 });
        }
    }
    ctx.restore();
}
