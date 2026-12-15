import { describe, expect, it } from "vitest";
import { cornersUsed, FACES, faceGeo, faceSources, lineDir, makeSolid, quadOk, sheetNormal, squareTo, startCorners, straighten, wholeFaces, type Pic, type V3 } from "@/lib/stone/blockphotos";
import { defaultTex, paintPlane, type TexParams } from "@/lib/stone/stonetex";
import type { FaceKey, PhotoPt } from "@/lib/stone/types";

const d = { l: 300, w: 180, h: 160 };
/** A photo of one face of a block whose inside is known. */
const shoot = (tex: TexParams, f: FaceKey): Pic => { const g = faceGeo(f, d), w = Math.round(Math.hypot(...g.du) * 2), h = Math.round(Math.hypot(...g.dv) * 2); return { data: paintPlane(tex, g.o, g.du, g.dv, w, h), w, h }; };
const diff = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]); n++; } return s / n; };

describe("block photos: corners and faces", () => {
  it("maps the square onto the marked corners, perspective included", () => {
    const q: PhotoPt[] = [[0.1, 0.2], [0.8, 0.1], [0.9, 0.95], [0.05, 0.7]];
    const m = squareTo(q);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = m(u, v); expect(p[0]).toBeCloseTo(q[i][0], 6); expect(p[1]).toBeCloseTo(q[i][1], 6); });
  });
  it("starts with usable corners for either end, with or without the top", () => {
    for (const end of ["right", "left"] as const) for (const top of [true, false]) {
      const p = startCorners(end);
      for (const c of Object.values(wholeFaces(end, top))) expect(quadOk(c!.map((i) => p[i]))).toBe(true);
      expect(cornersUsed(end, top)).toHaveLength(top ? 7 : 6);
    }
    expect(quadOk([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(false); // crossed over
  });
  it("uses a face's own photo before the whole-block photo", () => {
    const own = { src: "b", quad: [[0, 0], [1, 0], [1, 1], [0, 1]] as PhotoPt[] };
    const s = faceSources({ whole: { src: "a", end: "right", top: true, pts: startCorners("right") }, faces: { top: own } });
    expect(Object.keys(s).sort()).toEqual(["front", "right", "top"]);
    expect(s.top!.src).toBe("b"); expect(s.front!.src).toBe("a");
    expect(faceSources(undefined)).toEqual({});
  });
  it("straightens a face to its true shape", () => {
    const p = straighten(shoot(defaultTex("marble", 4), "front"), [[0, 0], [1, 0], [1, 1], [0, 1]], 300, 160);
    expect(p.w / p.h).toBeCloseTo(300 / 160, 1);
  });
});

describe("block photos: cutting through", () => {
  const tex: TexParams = { ...defaultTex("marble", 7), bedding: "diag" };
  it("shows the photo itself on a photographed face", () => {
    const pic = shoot(tex, "front"), g = faceGeo("front", d);
    const s = makeSolid({ front: pic }, d, 1)!;
    expect(diff(s.paint(g.o, g.du, g.dv, pic.w, pic.h), pic.data)).toBeLessThan(2);
  });
  it("reads which way slanting veins run from three faces", () => {
    const faces = (["front", "top", "right"] as FaceKey[]).map((face) => ({ face, ...lineDir(shoot(tex, face)) }));
    const n = sheetNormal(faces, d)!;
    expect(Math.abs(n[1] * 0.7071 + n[2] * 0.7071)).toBeGreaterThan(0.93); // the block was made with (0, 1, 1)
  });
  it("finds no vein direction in granite", () => {
    const g = { ...defaultTex("granite", 3), spacing: 4 };
    expect(makeSolid({ front: shoot(g, "front"), top: shoot(g, "top") }, d, 1)!.normal).toBeNull();
  });
  it("keeps the stone's colour on leaning and cross cuts, with one photo or six", () => {
    const mean = (b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < b.length; i += 4) s += b[i]; return s / (b.length / 4); };
    const cuts: [V3, V3, V3][] = [[[0, 130, 160], [300, 0, 0], [0, -92, -160]], [[150, 180, 160], [0, -180, 0], [0, 0, -160]]];
    for (const use of [["front"], FACES] as FaceKey[][]) {
      const s = makeSolid(Object.fromEntries(use.map((f) => [f, shoot(tex, f)])), d, 1)!;
      for (const [o, u, v] of cuts) {
        const b = s.paint(o, u, v, 200, 120);
        expect(Math.abs(mean(b) - mean(paintPlane(tex, o, u, v, 200, 120)))).toBeLessThan(8);
        for (let i = 3; i < b.length; i += 4) if (b[i] !== 255) throw new Error("gap");
      }
    }
  });
  it("gives nothing without photos", () => { expect(makeSolid({}, d, 1)).toBeNull(); });
});
