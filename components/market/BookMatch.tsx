"use client";
import { useState } from "react";

const SETS = [{ n: 2, label: "Two slabs", cols: 2, flips: ["", "scaleX(-1)"] }, { n: 4, label: "Four slabs", cols: 2, flips: ["", "scaleX(-1)", "scaleY(-1)", "scale(-1,-1)"] }, { n: 6, label: "A long wall", cols: 6, flips: ["", "scaleX(-1)", "", "scaleX(-1)", "", "scaleX(-1)"] }];

/** The stone opened like a book, so its veins meet in the middle. */
export default function BookMatch({ src, name, photo }: { src: string; name: string; photo: boolean }) {
  const [i, setI] = useState(0), [turn, setTurn] = useState(false), s = SETS[i];
  return (
    <section className="pt-20" aria-labelledby="bm-h">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4"><h2 id="bm-h" className="cond text-[2.3rem] sm:text-[3rem]">Open it like a book</h2>
        <div role="group" aria-label="How many slabs" className="flex flex-wrap gap-1.5">{SETS.map((x, n) => <button key={x.n} type="button" className="chip focusable" data-on={n === i} aria-pressed={n === i} onClick={() => setI(n)}>{x.label}</button>)}<button type="button" className="chip focusable" data-on={turn} aria-pressed={turn} onClick={() => setTurn(!turn)}>Join the other edge</button></div></div>
      <div role="img" aria-label={`${name}, ${s.n} slabs book-matched`} className="bm mt-6" style={{ gridTemplateColumns: `repeat(${s.cols}, minmax(0, 1fr))` }}>{s.flips.map((f, n) => <span key={`${i}${turn}${n}`} style={{ backgroundImage: `url(${src})`, transform: `${turn ? "scaleX(-1) " : ""}${f}` || undefined, aspectRatio: s.n === 4 ? "8 / 5" : s.n === 6 ? "3 / 5" : undefined, animationDelay: `${n * 90}ms` }} />)}</div>
      <p className="mt-3 max-w-[70ch] text-[0.9rem] text-ink-3">{photo ? "Made by mirroring the company's photo." : "Made by mirroring a drawing of this kind of stone."} Real book-matching needs slabs cut next to each other from one block, so ask the company which slabs are in sequence.</p>
    </section>
  );
}
