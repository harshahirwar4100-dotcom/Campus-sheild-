// Real-time client-side face detection, biometric descriptor matching, and liveness verification.
// Uses MediaPipe FaceLandmarker when reachable (478 landmarks for EAR blink & yaw head-turn),
// and falls back transparently to canvas facial-region & optical-flow motion liveness if CDN models are blocked.

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export type FaceEngineMode = 'mediapipe' | 'optical_fallback';

export interface FaceDetectionFrame {
  faceDetected: boolean;
  confidence: number;
  mode: FaceEngineMode;
  box?: { x: number; y: number; width: number; height: number };
  earLeft?: number;
  earRight?: number;
  earAvg?: number;
  yaw?: number; // negative = turn left, positive = turn right
  pitch?: number;
  smileScore?: number; // 0..1
  motionDelta: number;
  antiSpoofScore: number; // 0..100 (higher = more likely live 3D face)
  isSpoofSuspected: boolean;
  dimLight: boolean;
  possibleMask: boolean;
  possibleGlasses: boolean;
  descriptor: number[] | null;
  qualityOk: boolean;
  qualityHint: string;
}

const DESCRIPTOR_GRID = 8; // 8x8 = 64-dim normalized luminance/gradient descriptor

let landmarkerInstance: FaceLandmarker | null = null;
let landmarkerInitPromise: Promise<FaceEngineMode> | null = null;
let activeMode: FaceEngineMode = 'optical_fallback';
let prevCenterSamples: Float32Array | null = null;

const offscreen = typeof document !== 'undefined' ? document.createElement('canvas') : null;

export function getActiveFaceEngineMode(): FaceEngineMode {
  return activeMode;
}

export async function initFaceEngine(): Promise<FaceEngineMode> {
  if (landmarkerInstance) return 'mediapipe';
  if (landmarkerInitPromise) return landmarkerInitPromise;

  landmarkerInitPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm',
      );
      landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
        outputFaceBlendshapes: true,
      });
      activeMode = 'mediapipe';
      return 'mediapipe';
    } catch {
      // Retry CPU delegate once before falling back
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm',
        );
        landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.55,
          minFacePresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: true,
        });
        activeMode = 'mediapipe';
        return 'mediapipe';
      } catch {
        activeMode = 'optical_fallback';
        return 'optical_fallback';
      }
    }
  })();

  return landmarkerInitPromise;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Compute Eye Aspect Ratio (EAR) from MediaPipe landmark indices
function computeEAR(
  landmarks: Array<{ x: number; y: number }>,
  indices: [number, number, number, number, number, number],
): number {
  const [p1, p2, p3, p4, p5, p6] = indices.map((i) => landmarks[i]);
  const v1 = dist(p2, p6);
  const v2 = dist(p3, p5);
  const h = dist(p1, p4) || 1e-6;
  return (v1 + v2) / (2.0 * h);
}

// Extract normalized 64-dim face crop luminance descriptor + optional geometric ratios
function extractDescriptorFromRegion(
  video: HTMLVideoElement,
  box: { x: number; y: number; width: number; height: number },
  geoFeatures: number[] = [],
): number[] {
  if (!offscreen) return [];
  offscreen.width = DESCRIPTOR_GRID;
  offscreen.height = DESCRIPTOR_GRID;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const sx = Math.max(0, box.x * vw);
  const sy = Math.max(0, box.y * vh);
  const sw = Math.max(16, Math.min(vw - sx, box.width * vw));
  const sh = Math.max(16, Math.min(vh - sy, box.height * vh));

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, DESCRIPTOR_GRID, DESCRIPTOR_GRID);
  const img = ctx.getImageData(0, 0, DESCRIPTOR_GRID, DESCRIPTOR_GRID).data;

  const luma: number[] = [];
  let sum = 0;
  for (let i = 0; i < img.length; i += 4) {
    const y = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
    luma.push(y);
    sum += y;
  }
  const mean = sum / luma.length;
  let sq = 0;
  for (const v of luma) sq += (v - mean) ** 2;
  const std = Math.sqrt(sq / luma.length) || 1;

  // Illumination-invariant z-normalized vector rounded for compact encrypted storage
  const vec = luma.map((v) => Number(((v - mean) / std).toFixed(4)));
  const geo = geoFeatures.map((g) => Number((g * 3.0).toFixed(4)));
  return [...vec, ...geo];
}

function computeCenterMotion(video: HTMLVideoElement): {
  motionDelta: number;
  brightnessOk: boolean;
  dimLight: boolean;
  meanBrightness: number;
  textureSharpness: number;
  lowerFaceVariance: number;
  eyeRegionGlare: number;
} {
  if (!offscreen) {
    return {
      motionDelta: 0,
      brightnessOk: true,
      dimLight: false,
      meanBrightness: 120,
      textureSharpness: 25,
      lowerFaceVariance: 20,
      eyeRegionGlare: 0,
    };
  }
  const sampleSize = 24;
  offscreen.width = sampleSize;
  offscreen.height = sampleSize;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      motionDelta: 0,
      brightnessOk: true,
      dimLight: false,
      meanBrightness: 120,
      textureSharpness: 25,
      lowerFaceVariance: 20,
      eyeRegionGlare: 0,
    };
  }

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const sx = vw * 0.28;
  const sy = vh * 0.16;
  const sw = vw * 0.44;
  const sh = vh * 0.68;

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sampleSize, sampleSize);
  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
  const curr = new Float32Array(sampleSize * sampleSize);
  let sum = 0;
  let eyeGlareCount = 0;
  let eyePixels = 0;
  const lowerVals: number[] = [];

  for (let y = 0; y < sampleSize; y++) {
    for (let x = 0; x < sampleSize; x++) {
      const p = y * sampleSize + x;
      const i = p * 4;
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      curr[p] = l;
      sum += l;
      if (y >= 6 && y <= 11 && x >= 5 && x <= 18) {
        eyePixels++;
        if (l > 235) eyeGlareCount++;
      }
      if (y >= 14 && y <= 21 && x >= 6 && x <= 17) {
        lowerVals.push(l);
      }
    }
  }
  const meanBrightness = sum / curr.length;

  // High-frequency edge energy (helps spot flat blurred printed photos & screen moiré)
  let lapSum = 0;
  for (let y = 1; y < sampleSize - 1; y++) {
    for (let x = 1; x < sampleSize - 1; x++) {
      const c = curr[y * sampleSize + x];
      const lap =
        Math.abs(
          4 * c -
            curr[(y - 1) * sampleSize + x] -
            curr[(y + 1) * sampleSize + x] -
            curr[y * sampleSize + (x - 1)] -
            curr[y * sampleSize + (x + 1)],
        );
      lapSum += lap;
    }
  }
  const textureSharpness = lapSum / ((sampleSize - 2) * (sampleSize - 2));

  const lowerMean = lowerVals.reduce((a, b) => a + b, 0) / Math.max(1, lowerVals.length);
  const lowerFaceVariance = Math.sqrt(
    lowerVals.reduce((a, b) => a + (b - lowerMean) ** 2, 0) / Math.max(1, lowerVals.length),
  );

  let diffSum = 0;
  if (prevCenterSamples && prevCenterSamples.length === curr.length) {
    for (let i = 0; i < curr.length; i++) {
      diffSum += Math.abs(curr[i] - prevCenterSamples[i]);
    }
  }
  const motionDelta = prevCenterSamples ? diffSum / curr.length : 0;
  prevCenterSamples = curr;

  return {
    motionDelta,
    brightnessOk: meanBrightness >= 42 && meanBrightness <= 232,
    dimLight: meanBrightness < 55,
    meanBrightness,
    textureSharpness,
    lowerFaceVariance,
    eyeRegionGlare: eyePixels > 0 ? eyeGlareCount / eyePixels : 0,
  };
}

export function resetFaceMotionTracker(): void {
  prevCenterSamples = null;
}

export function analyzeVideoFrame(
  video: HTMLVideoElement,
  timestampMs: number,
): FaceDetectionFrame {
  if (!video || video.readyState < 2 || video.videoWidth === 0) {
    return {
      faceDetected: false,
      confidence: 0,
      mode: activeMode,
      motionDelta: 0,
      antiSpoofScore: 0,
      isSpoofSuspected: false,
      dimLight: false,
      possibleMask: false,
      possibleGlasses: false,
      descriptor: null,
      qualityOk: false,
      qualityHint: 'Waiting for camera feed',
    };
  }

  const {
    motionDelta,
    brightnessOk,
    dimLight,
    textureSharpness,
    lowerFaceVariance,
    eyeRegionGlare,
  } = computeCenterMotion(video);

  // Heuristic anti-spoof texture/depth score (0..100)
  // Printed paper/low-detail flat photos tend to have very low sharpness (<10) or extreme screen moiré (>130)
  const sharpnessOk = textureSharpness >= 10 && textureSharpness <= 135;
  const microMotionOk = motionDelta >= 0.4;
  const antiSpoofScore = Math.max(
    10,
    Math.min(
      99,
      Math.round(
        (sharpnessOk ? 52 : 22) +
          (microMotionOk ? 24 : 8) +
          (eyeRegionGlare < 0.25 ? 14 : 4) +
          (brightnessOk ? 9 : 0),
      ),
    ),
  );
  const isSpoofSuspected = antiSpoofScore < 42 || textureSharpness > 145;
  const possibleMask = lowerFaceVariance < 14 && brightnessOk;
  const possibleGlasses = eyeRegionGlare > 0.22;

  if (landmarkerInstance && activeMode === 'mediapipe') {
    try {
      const result = landmarkerInstance.detectForVideo(video, timestampMs);
      const landmarks = result.faceLandmarks?.[0];
      if (!landmarks || landmarks.length < 400) {
        return {
          faceDetected: false,
          confidence: 0,
          mode: 'mediapipe',
          motionDelta,
          antiSpoofScore,
          isSpoofSuspected,
          dimLight,
          possibleMask,
          possibleGlasses,
          descriptor: null,
          qualityOk: false,
          qualityHint: dimLight
            ? 'Move to better light'
            : possibleMask
              ? 'Please remove face mask briefly'
              : 'Center your face inside the frame',
        };
      }

      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const lm of landmarks) {
        if (lm.x < minX) minX = lm.x;
        if (lm.y < minY) minY = lm.y;
        if (lm.x > maxX) maxX = lm.x;
        if (lm.y > maxY) maxY = lm.y;
      }

      const box = {
        x: Math.max(0, minX),
        y: Math.max(0, minY),
        width: Math.min(1, maxX - minX),
        height: Math.min(1, maxY - minY),
      };

      const earLeft = computeEAR(landmarks, [33, 160, 158, 133, 153, 144]);
      const earRight = computeEAR(landmarks, [362, 385, 387, 263, 373, 380]);
      const earAvg = (earLeft + earRight) / 2;

      // Also use blendshape eyeBlink scores if available for sharper blink detection
      const cats = result.faceBlendshapes?.[0]?.categories || [];
      const blinkL = cats.find((c) => c.categoryName === 'eyeBlinkLeft')?.score ?? 0;
      const blinkR = cats.find((c) => c.categoryName === 'eyeBlinkRight')?.score ?? 0;
      const effectiveEar = Math.min(earAvg, Math.max(0.08, 0.32 * (1 - (blinkL + blinkR) / 2)));

      // Head yaw estimate via nose tip relative to left/right cheeks
      const nose = landmarks[1];
      const leftCheek = landmarks[234];
      const rightCheek = landmarks[454];
      const cheekSpan = Math.max(0.01, rightCheek.x - leftCheek.x);
      const yaw = ((nose.x - leftCheek.x) / cheekSpan - 0.5) * 2; // roughly -1 to +1

      const forehead = landmarks[10];
      const chin = landmarks[152];
      const faceH = Math.max(0.01, chin.y - forehead.y);
      const pitch = ((nose.y - forehead.y) / faceH - 0.55) * 2;

      // Normalized geometry ratio vector for biometric matching
      const eyeOuterSpan = dist(landmarks[33], landmarks[263]) / faceH;
      const eyeInnerSpan = dist(landmarks[133], landmarks[362]) / faceH;
      const mouthWidth = dist(landmarks[61], landmarks[291]) / faceH;
      const noseWidth = dist(landmarks[129], landmarks[358]) / faceH;
      const jawRatio = cheekSpan / faceH;
      const geoFeatures = [eyeOuterSpan, eyeInnerSpan, mouthWidth, noseWidth, jawRatio];

      // Smile score from blendshapes or mouth width ratio
      const smileL = cats.find((c) => c.categoryName === 'mouthSmileLeft')?.score ?? 0;
      const smileR = cats.find((c) => c.categoryName === 'mouthSmileRight')?.score ?? 0;
      const blendSmile = (smileL + smileR) / 2;
      const geoSmile = Math.max(0, Math.min(1, (mouthWidth - 0.28) * 4));
      const smileScore = Math.max(blendSmile, geoSmile);

      const centered =
        Math.abs(box.x + box.width / 2 - 0.5) < 0.25 &&
        Math.abs(box.y + box.height / 2 - 0.5) < 0.28;
      const sizeOk = box.height >= 0.22 && box.height <= 0.88;
      const qualityOk = brightnessOk && centered && sizeOk && !possibleMask;

      let qualityHint = 'Face locked. Ready to verify';
      if (dimLight) qualityHint = 'Move to better light';
      else if (!brightnessOk) qualityHint = 'Avoid harsh backlight on your face';
      else if (possibleMask) qualityHint = 'Remove mask for accurate scan';
      else if (possibleGlasses) qualityHint = 'Tilt slightly to reduce glasses glare';
      else if (!sizeOk) qualityHint = box.height < 0.22 ? 'Move closer to the camera' : 'Step slightly back';
      else if (!centered) qualityHint = 'Align face within the guide oval';

      const descriptor = extractDescriptorFromRegion(video, box, geoFeatures);

      return {
        faceDetected: true,
        confidence: qualityOk ? 0.94 : 0.72,
        mode: 'mediapipe',
        box,
        earLeft,
        earRight,
        earAvg: effectiveEar,
        yaw,
        pitch,
        smileScore,
        motionDelta,
        antiSpoofScore,
        isSpoofSuspected,
        dimLight,
        possibleMask,
        possibleGlasses,
        descriptor,
        qualityOk,
        qualityHint,
      };
    } catch {
      activeMode = 'optical_fallback';
    }
  }

  // Fallback optical center-oval detector + brightness/texture check
  const box = { x: 0.28, y: 0.16, width: 0.44, height: 0.68 };
  const descriptor = extractDescriptorFromRegion(video, box, []);
  const variance = descriptor.reduce((acc, v) => acc + Math.abs(v), 0) / Math.max(1, descriptor.length);
  const faceDetected = brightnessOk && variance > 0.45;

  return {
    faceDetected,
    confidence: faceDetected ? 0.76 : 0,
    mode: 'optical_fallback',
    box,
    motionDelta,
    antiSpoofScore,
    isSpoofSuspected,
    dimLight,
    possibleMask,
    possibleGlasses,
    descriptor: faceDetected ? descriptor : null,
    qualityOk: faceDetected && !possibleMask,
    qualityHint: dimLight
      ? 'Move to better light'
      : possibleMask
        ? 'Remove mask briefly so face is clear'
        : possibleGlasses
          ? 'Avoid glare on glasses'
          : faceDetected
            ? 'Face region detected (motion liveness mode)'
            : 'Center your face inside the oval',
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function matchDescriptorAgainstEnrolled(
  liveDescriptor: number[],
  enrolledDescriptors: number[][],
): { matched: boolean; confidencePct: number; bestScore: number } {
  if (!liveDescriptor.length || !enrolledDescriptors.length) {
    return { matched: false, confidencePct: 0, bestScore: 0 };
  }

  let bestScore = -1;
  for (const ref of enrolledDescriptors) {
    const score = cosineSimilarity(liveDescriptor, ref);
    if (score > bestScore) bestScore = score;
  }

  // Cosine similarity mapped cleanly to percentage for display
  const confidencePct = Math.max(0, Math.min(99.5, Number((((bestScore + 0.1) / 1.1) * 100).toFixed(1))));
  // Strict enough to reject mismatched faces/blank frames while tolerant to normal light shifts
  const matched = bestScore >= 0.72;
  return { matched, confidencePct, bestScore };
}

// Compress a live video frame or uploaded image file to a tiny JPEG thumbnail (<= 16KB)
// suitable for Firestore profile avatar storage.
export function captureAvatarThumbnail(video: HTMLVideoElement, size = 128): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const side = Math.min(vw, vh);
  const sx = (vw - side) / 2;
  const sy = (vh - side) / 2;
  ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.65);
}

export function compressImageFileToThumb(file: File, size = 128): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', 0.65));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
