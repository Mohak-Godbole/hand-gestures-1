/**
 * Initializes the webcam stream.
 * @param {HTMLVideoElement} videoElement
 * @returns {Promise<void>}
 */
export async function startWebcam(videoElement) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Browser API navigator.mediaDevices.getUserMedia not available');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
        video: {
            width: 320,
            height: 240,
            frameRate: { ideal: 30 }
        },
        audio: false
    });

    videoElement.srcObject = stream;

    return new Promise((resolve) => {
        videoElement.onloadedmetadata = () => {
            videoElement.play();
            resolve();
        };
    });
}
