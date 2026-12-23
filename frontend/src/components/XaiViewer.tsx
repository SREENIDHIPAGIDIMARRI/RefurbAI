import { useRef, useState } from "react";
import { Columns2, Flame, Layers, Square } from "lucide-react";
import type { Region, Xai } from "../api";

const SEQ = ["--seq-1", "--seq-2", "--seq-3", "--seq-4", "--seq-5", "--seq-6", "--seq-7"];

function seqColor(t: number) {
  const i = Math.max(0, Math.min(SEQ.length - 1, Math.floor(t * SEQ.length)));
  return { bg: `var(${SEQ[i]})`, fg: i >= 4 ? "var(--on-seq-high)" : "var(--text)" };
}

interface Props {
  image: string;
  xai: Xai;
  regions: Region[];
  tag: string;
  /** maps a raw grid value to 0-1 for colouring */
  normalize: (v: number) => number;
  format: (v: number) => string;
}

export default function XaiViewer({ image, xai, regions, tag, normalize, format }: Props) {
  const [heat, setHeat] = useState(true);
  const [mask, setMask] = useState(false);
  const [boxes, setBoxes] = useState(true);
  const [opacity, setOpacity] = useState(0.7);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(0.5);
  const [cell, setCell] = useState<[number, number] | null>(null);
  const frame = useRef<HTMLDivElement>(null);

  const onDrag = (e: React.PointerEvent) => {
    if (!frame.current) return;
    const move = (ev: PointerEvent) => {
      const r = frame.current!.getBoundingClientRect();
      setSplit(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)));
    };
    move(e.nativeEvent);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", move), { once: true });
  };

  const clip = compare ? { clipPath: `inset(0 0 0 ${split * 100}%)` } : undefined;
  const n = xai.grid.length;

  return (
    <div className="grid xai-layout">
      <div>
        <div className="viewer" ref={frame}>
          <img src={image} alt={`${tag} input`} draggable={false} />
          <img className="layer" src={xai.heat_layer} alt="" style={{ opacity: heat ? opacity : 0, ...clip }} />
          <img className="layer" src={xai.mask_layer} alt="" style={{ opacity: mask ? 1 : 0, ...clip }} />
          <svg className="layer" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ opacity: boxes ? 1 : 0, ...clip }}>
            {regions.map((r, i) => (
              <g key={i}>
                <rect className="box-shadow" x={r.nx} y={r.ny} width={r.nw} height={r.nh} rx={0.006} />
                <rect className="box" x={r.nx} y={r.ny} width={r.nw} height={r.nh} rx={0.006} />
              </g>
            ))}
          </svg>
          {cell && (
            <svg className="layer" viewBox="0 0 1 1" preserveAspectRatio="none">
              <rect className="cell" x={cell[1] / n} y={cell[0] / n} width={1 / n} height={1 / n} />
            </svg>
          )}
          {compare && (
            <div className="compare-handle" style={{ left: `${split * 100}%` }} onPointerDown={onDrag}
              role="slider" aria-label="Compare original and explanation" aria-valuenow={Math.round(split * 100)}
              aria-valuemin={0} aria-valuemax={100} tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setSplit((s) => Math.max(0, s - 0.05));
                if (e.key === "ArrowRight") setSplit((s) => Math.min(1, s + 0.05));
              }} />
          )}
          <span className="tag">{xai.method}</span>
        </div>
        <div className="viewer-tools">
          <div className="segmented" role="group" aria-label="Explanation layers">
            <button aria-pressed={heat} onClick={() => setHeat(!heat)}><Flame size={14} /> Heatmap</button>
            <button aria-pressed={mask} onClick={() => setMask(!mask)}><Layers size={14} /> Mask</button>
            <button aria-pressed={boxes} onClick={() => setBoxes(!boxes)}><Square size={14} /> Regions ({regions.length})</button>
            <button aria-pressed={compare} onClick={() => setCompare(!compare)}><Columns2 size={14} /> Compare</button>
          </div>
          <label className="opacity">
            Opacity
            <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)}
              disabled={!heat} aria-label="Heatmap opacity" />
          </label>
        </div>
        <div className="row small muted" style={{ marginTop: 8 }}>
          <span>Low</span><div className="legend-ramp" style={{ flex: 1, maxWidth: 200 }} /><span>High</span>
          <span style={{ marginLeft: 8 }}>{xai.target_layer ? `Layer ${xai.target_layer}` : ""}</span>
        </div>
      </div>

      <div className="stack-sm">
        <span className="upper">7 × 7 map</span>
        <div className="heatgrid" onMouseLeave={() => setCell(null)}>
          {xai.grid.flatMap((row, r) =>
            row.map((v, c) => {
              const col = seqColor(normalize(v));
              const on = cell?.[0] === r && cell?.[1] === c;
              return (
                <button key={`${r}-${c}`} className={on ? "on" : ""} style={{ background: col.bg, color: col.fg }}
                  onMouseEnter={() => setCell([r, c])} onFocus={() => setCell([r, c])}
                  aria-label={`Row ${r + 1} column ${c + 1}: ${format(v)}`}>
                  {normalize(v) >= 0.5 ? format(v).replace(/^0/, "") : ""}
                </button>
              );
            }),
          )}
        </div>
        <span className="tiny muted">{xai.grid_label}</span>
        <div className="card" style={{ padding: "8px 10px", boxShadow: "none" }}>
          {cell ? (
            <div className="tiny">
              <div className="muted">Cell r{cell[0] + 1} c{cell[1] + 1}</div>
              <div className="num" style={{ fontSize: 16, fontWeight: 600 }}>{format(xai.grid[cell[0]][cell[1]])}</div>
            </div>
          ) : (
            <span className="tiny muted">Hover a cell to locate it on the image.</span>
          )}
        </div>
      </div>
    </div>
  );
}
