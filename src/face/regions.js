// Facial region classification in the Lee Perry-Smith scan's model space.
// Model faces +Z, Y up. Measured landmarks (model units, 1 mm = 0.02 units):
//   head centre x≈-0.07, eyes y≈1.75 (|dx| 0.25..1.2), brows y≈2.05,
//   nose tip (−0.1, 1.0, 2.58), lips y≈0.5, chin bottom y≈−0.67,
//   ears |x|≈1.55..1.9, y 0.65..1.95, z −0.2..0.55.
export const CX = -0.07;
export const MM = 0.02; // model units per millimetre

const inEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;

export const REGION_NAMES = {
  forehead: 'Forehead', nose: 'Nose', cheekL: 'Left cheek', cheekR: 'Right cheek', chin: 'Chin',
  jawL: 'Left jawline', jawR: 'Right jawline', earL: 'Around left ear', earR: 'Around right ear',
  neck: 'Neck', temple: 'Temple', lip: 'Upper lip', scalp: 'Scalp', ear: 'Ear', eye: 'Eye', mouth: 'Lips', body: 'Shoulders',
};

// Returns a region key for any surface point (for the hover label).
export function regionOf(p, n) {
  const x = p.x - CX, y = p.y, z = p.z;
  const side = x < 0 ? 'R' : 'L'; // model -x is the patient's right side
  if (y < -2.0) return 'body';
  if (y < -0.75) return 'neck';
  if (Math.abs(x) > 1.45 && y > 0.55 && y < 2.05 && z < 0.6 && z > -0.45) return 'ear';
  if (z < -0.2) return y > 1.0 ? 'scalp' : 'neck';
  if (z > 1.4 && inEllipse(Math.abs(x), y, 0.72, 1.74, 0.55, 0.26)) return 'eye';
  if (z > 1.6 && inEllipse(x, y, 0, 0.5, 0.55, 0.2)) return 'mouth';
  if (y > 2.2) return z > 0.9 ? 'forehead' : 'scalp';
  if (Math.abs(x) > 1.05 && y > 1.35 && z < 1.4) return 'temple';
  if (Math.abs(x) > 1.1 && y > 0.4 && z < 1.0 && z > 0.0) return 'ear' + side;
  if (Math.abs(x) < 0.42 && y > 0.82 && y < 2.15 && z > 1.75) return 'nose';
  if (Math.abs(x) < 0.5 && y > 0.62 && y <= 0.92 && z > 1.8) return 'lip';
  if (y < 0.32 && Math.abs(x) < 0.6) return 'chin';
  if (y < 0.5) return 'jaw' + side;
  return 'cheek' + side;
}

// Placement weights: where pimples are allowed to spawn (0 = never).
export const SPAWN_WEIGHT = {
  forehead: 1.4, nose: 1.3, cheekL: 1.2, cheekR: 1.2, chin: 1.4, jawL: 1.0, jawR: 1.0,
  earL: 0.9, earR: 0.9, neck: 0.35, temple: 0.6, lip: 0.5,
};

// Points that are on skin but too close to features we never want pimples on.
export function spawnAllowed(p, n) {
  const x = p.x - CX, y = p.y, z = p.z;
  if (inEllipse(Math.abs(x), y, 0.7, 1.76, 0.68, 0.38) && z > 1.2) return false; // eyes + lids
  if (inEllipse(Math.abs(x), y, 0.72, 2.07, 0.62, 0.14) && z > 1.3) return false; // brow hair
  if (inEllipse(x, y, 0, 0.5, 0.66, 0.27) && z > 1.5) return false; // lips
  if (Math.abs(x) < 0.5 && y > 0.78 && y < 1.12 && n.y < -0.35) return false; // nostrils / underside
  if (y > 3.05) return false; // top of scalp
  if (y < -1.55) return false; // low neck / collarbones
  if (Math.abs(x) > 1.4 && y > 0.5 && y < 2.1 && z < 0.62 && z > -0.5) return false; // the ear itself
  return true;
}
