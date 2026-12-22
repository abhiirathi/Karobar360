"use client";
import { useEffect, useRef, useState } from "react";
import { texUrl } from "@/lib/market/stones";
import { ROOMS, type RoomKey } from "@/lib/market/rooms";

// Puts a stone into a rendered room. Each room was lit and rendered once with plain white stone and is kept as three
// pictures: the light, the reflections, and where the stone is. Here the stone's own picture is laid on each surface at
// real size and lit by them, on the graphics card, so any slab photo can be tried in a moment.
const VS = `#version 300 es
in vec2 p; out vec2 q; void main(){ q=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 q; out vec4 o;
uniform sampler2D light,shine,mask,a,b; uniform mat3 h1,h2,h3; uniform vec3 on; uniform vec2 fit; uniform float mixv,turn,joint; uniform vec2 px;
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec2 uvOf(mat3 h,vec2 s){ vec3 v=h*vec3(s,1.); return v.xy/v.z; }
// Mirrored neighbours: slabs from one block opened like a book.
vec3 slab(sampler2D t,vec2 u,vec2 dx,vec2 dy){ return lin(textureGrad(t,vec2(u.x,u.y),dx,dy).rgb); }
vec3 stone(mat3 h,bool stood,float wipe){ vec2 u=uvOf(h,q); vec2 dx=dFdx(u),dy=dFdy(u); vec2 g=abs(fract(u+.5)-.5)/max(abs(dx)+abs(dy),vec2(1e-5)); float seam=joint*(1.-smoothstep(.35,1.25,min(g.x,g.y)));
  if(stood){ u=u.yx; dx=dx.yx; dy=dy.yx; }
  vec3 c=mix(slab(a,u*fit+(.5-.5*fit),dx*fit,dy*fit),slab(b,u*fit+(.5-.5*fit),dx*fit,dy*fit),wipe); return c*(1.-.35*seam); }
vec3 tone(vec3 x){ x*=.70; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec3 l=lin(texture(light,q).rgb)*3.; vec3 s=lin(texture(shine,q).rgb)*2.; vec3 m=texture(mask,q).rgb*on; float M=clamp(m.r+m.g+m.b,0.,1.);
  float edge=mixv*1.24-.12; float w=1.-smoothstep(edge-.012,edge+.012,q.x+(q.y-.5)*.12); // the new stone is pulled across like a sheet
  vec3 c=vec3(0.); if(m.r>.002) c+=m.r*stone(h1,turn>.5,w); if(m.g>.002) c+=m.g*stone(h2,false,w); if(m.b>.002) c+=m.b*stone(h3,false,w);
  vec3 alb=mix(vec3(1.),c/max(M,.001)*1.06,M);
  vec3 r=tone(l*alb+s*M);
  float line=smoothstep(.006,.0,abs(q.x+(q.y-.5)*.12-edge))*step(.001,mixv)*step(mixv,.999)*M; r=mix(r,vec3(1.),line*.55);
  o=vec4(pow(r,vec3(1./2.2)),1.); }`;

const pics = new Map<string, Promise<HTMLImageElement>>();
const load = (src: string) => {
  let p = pics.get(src);
  if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.decoding = "async"; i.onload = () => ok(i); i.onerror = no; i.src = src; }); p.catch(() => pics.delete(src)); pics.set(src, p); }
  return p;
};
/** A yard photo often shows the floor and a hand around the slab: the middle of it is the stone. */
function cut(i: HTMLImageElement, photo: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas"), k = photo ? 0.72 : 1, sw = i.naturalWidth * k, sh = i.naturalHeight * k;
  const r = 1.6, w = Math.min(sw, sh * r), h = w / r;
  c.width = 1600; c.height = 1000;
  c.getContext("2d")!.drawImage(i, (i.naturalWidth - w) / 2, (i.naturalHeight - h) / 2, w, h, 0, 0, 1600, 1000);
  return c;
}

type GL = { gl: WebGL2RenderingContext; u: (n: string) => WebGLUniformLocation | null; tex: Record<string, WebGLTexture>; room: string; stone: string };

export default function Room({ room, src, photo = false, className = "", label }: { room: RoomKey; src: string; /** a photo of a real slab, not one of our drawings */ photo?: boolean; className?: string; label: string }) {
  const cv = useRef<HTMLCanvasElement>(null), g = useRef<GL | null>(null), raf = useRef(0), seq = useRef(0);
  const [ready, setReady] = useState(false), [bad, setBad] = useState(false);

  useEffect(() => {
    const c = cv.current;
    const gl = c?.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "low-power" });
    if (!c || !gl) { setBad(true); return; }
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? "shader"); return x; };
    try {
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(p, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      const u = (n: string) => gl.getUniformLocation(p, n), tex: Record<string, WebGLTexture> = {};
      ["light", "shine", "mask", "a", "b"].forEach((n, i) => { tex[n] = gl.createTexture()!; gl.uniform1i(u(n), i); });
      g.current = { gl, u, tex, room: "", stone: "" };
    } catch (e) { console.warn("room view", e); setBad(true); }
    const lost = (e: Event) => { e.preventDefault(); setBad(true); };
    c.addEventListener("webglcontextlost", lost);
    return () => { cancelAnimationFrame(raf.current); c.removeEventListener("webglcontextlost", lost); g.current = null; };
  }, []);

  useEffect(() => {
    const s = g.current;
    if (!s || bad) return;
    const me = ++seq.current, R = ROOMS[room], { gl, u, tex } = s;
    const put = (slot: number, n: string, img: TexImageSource, repeat: boolean) => {
      gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, tex[n]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const wrap = repeat ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      if (repeat) { gl.generateMipmap(gl.TEXTURE_2D); const ext = gl.getExtension("EXT_texture_filter_anisotropic"); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    };
    const draw = (m: number) => { gl.uniform1f(u("mixv"), m); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const key = `${src}|${photo}`;
    const small = window.innerWidth < 640 ? "-s" : "";
    Promise.all([load(src), ...(s.room === room ? [] : ["light", "shine", "mask"].map((n) => load(`/market/rooms/${room}-${n}${small}.webp`)))]).then(([st, L, S, M]) => {
      if (me !== seq.current || !g.current) return;
      cancelAnimationFrame(raf.current);
      const fresh = s.room !== room;
      if (fresh) {
        const c = cv.current!; c.width = L.naturalWidth; c.height = L.naturalHeight; gl.viewport(0, 0, c.width, c.height);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        put(0, "light", L, false); put(1, "shine", S, false); put(2, "mask", M, false);
        for (const k of [1, 2, 3] as const) { const h = R.h[k] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]; gl.uniformMatrix3fv(u(`h${k}`), true, h); }
        gl.uniform3f(u("on"), R.h[1] ? 1 : 0, R.h[2] ? 1 : 0, R.h[3] ? 1 : 0); gl.uniform2f(u("fit"), 1, 1); gl.uniform1f(u("turn"), R.stood ? 1 : 0); gl.uniform1f(u("joint"), R.joint); s.room = room;
      }
      const pic = cut(st, photo);
      const still = fresh || !s.stone || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (still) { put(3, "a", pic, true); put(4, "b", pic, true); s.stone = key; draw(0); setReady(true); return; }
      if (s.stone === key) return;
      put(4, "b", pic, true); s.stone = key;
      const t0 = performance.now(), D = 1100;
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / D), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        draw(e);
        if (k < 1) raf.current = requestAnimationFrame(step); else { put(3, "a", pic, true); draw(0); }
      };
      raf.current = requestAnimationFrame(step);
      setReady(true);
    }).catch(() => { if (me === seq.current && !s.stone) setBad(true); });
  }, [room, src, photo, bad]);

  return (
    <div className={`relative overflow-hidden rounded-[12px] bg-surface-2 ${className}`}>
      {bad ? <img src={src} alt={label} className="absolute inset-0 h-full w-full object-cover" /> : <canvas ref={cv} role="img" aria-label={label} className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`} />}
      {bad && <p className="absolute inset-x-0 bottom-0 bg-black/60 px-4 py-2 text-[0.88rem] text-white">The room view needs a newer browser. This is the stone itself.</p>}
    </div>
  );
}

export function RoomTabs({ room, onRoom }: { room: RoomKey; onRoom: (r: RoomKey) => void }) {
  return (
    <div role="group" aria-label="Room" className="flex flex-wrap gap-1.5">
      {(Object.keys(ROOMS) as RoomKey[]).map((k) => <button key={k} type="button" className="chip focusable" data-on={k === room} aria-pressed={k === room} onClick={() => onRoom(k)}>{ROOMS[k].label}</button>)}
    </div>
  );
}

/** Home page: pick a stone, see it laid. */
export function RoomTry({ stones }: { stones: { key: string; name: string; href: string }[] }) {
  const [room, setRoom] = useState<RoomKey>("kitchen"), [i, setI] = useState(0);
  const s = stones[i];
  return (
    <div>
      <Room room={room} src={texUrl(s.key)} label={`${s.name} in the ${ROOMS[room].label.toLowerCase()}`} className="aspect-[4/5] w-full sm:aspect-[8/5]" />
      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <RoomTabs room={room} onRoom={setRoom} />
        <div role="group" aria-label="Stone" className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
          {stones.map((x, n) => (
            <button key={x.key} type="button" title={x.name} aria-label={x.name} aria-pressed={n === i} onClick={() => setI(n)}
              className={`focusable h-12 w-full rounded-[9px] bg-cover bg-center transition-transform duration-300 sm:w-14 ${n === i ? "scale-100 ring-2 ring-accent ring-offset-2 ring-offset-surface" : "hover:-translate-y-0.5"}`} style={{ backgroundImage: `url(${texUrl(x.key, true)})` }} />
          ))}
        </div>
      </div>
      <p className="mt-3 text-[0.95rem] text-ink-2" aria-live="polite"><b className="font-semibold text-ink">{s.name}</b>, {ROOMS[room].what}. <a className="mk-link font-medium text-accent" href={s.href}>See {s.name} in stock</a></p>
    </div>
  );
}
