/**
 * Self-contained, zero-dependency, pure-SVG Mermaid renderer (no <foreignObject>, no eval).
 * Safe against XSS and never taints HTML5 Canvas when exporting PNG / shareable long images.
 * Supports: flowchart / graph (TD, TB, LR, RL, BT), sequenceDiagram, stateDiagram(-v2), pie.
 */

export interface MermaidRenderResult {
  ok: boolean;
  svg: string;
  kind: string;
  error?: string;
}

interface ThemePalette {
  bg: string;
  nodeBg: string;
  nodeStroke: string;
  nodeText: string;
  accentBg: string;
  accentStroke: string;
  edge: string;
  edgeLabelBg: string;
  mutedText: string;
  pieColors: string[];
}

function getPalette(dark: boolean): ThemePalette {
  if (dark) {
    return {
      bg: "#161b26",
      nodeBg: "#1e2636",
      nodeStroke: "#4f8df7",
      nodeText: "#eef2f8",
      accentBg: "#21314d",
      accentStroke: "#60a5fa",
      edge: "#8aa0c2",
      edgeLabelBg: "#161b26",
      mutedText: "#9aa8be",
      pieColors: ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#f97316"],
    };
  }
  return {
    bg: "#fcfbf9",
    nodeBg: "#ffffff",
    nodeStroke: "#0064e0",
    nodeText: "#141820",
    accentBg: "#eef5ff",
    accentStroke: "#0064e0",
    edge: "#5c687c",
    edgeLabelBg: "#fcfbf9",
    mutedText: "#626d7d",
    pieColors: ["#0064e0", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#ea580c"],
  };
}

function xmlEsc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function measureTextWidth(text: string, fontSize = 13): number {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) || 0;
    units += code > 0x2e80 ? 1.02 : 0.58;
  }
  return Math.ceil(units * fontSize);
}

function wrapLabel(label: string, maxCharsPerLine = 22): string[] {
  const clean = label.replace(/<br\s*\/?>/gi, "\n").replace(/\\n/g, "\n").trim();
  const rawLines = clean.split("\n");
  const out: string[] = [];
  for (const raw of rawLines) {
    let cur = "";
    let widthUnits = 0;
    for (const ch of raw) {
      const u = (ch.codePointAt(0) || 0) > 0x2e80 ? 1.8 : 1;
      if (widthUnits + u > maxCharsPerLine && cur.length > 0) {
        out.push(cur.trim());
        cur = ch;
        widthUnits = u;
      } else {
        cur += ch;
        widthUnits += u;
      }
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.length > 0 ? out.slice(0, 4) : [""];
}

type NodeShape = "rect" | "round" | "diamond" | "circle";

interface FlowNode {
  id: string;
  label: string;
  shape: NodeShape;
}

interface FlowEdge {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
  thick: boolean;
}

function parseNodeToken(token: string): FlowNode | null {
  const t = token.trim();
  if (!t) return null;
  // Patterns: id[label], id(label), id{label}, id((label)), id(["label"]), or bare id
  const patterns: Array<[RegExp, NodeShape]> = [
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)\s*\(\((.+)\)\)$/, "circle"],
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)\s*\(\[(.+)\]\)$/, "round"],
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)\s*\[(.+)\]$/, "rect"],
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)\s*\((.+)\)$/, "round"],
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)\s*\{(.+)\}$/, "diamond"],
    [/^([A-Za-z0-9_.\u4e00-\u9fff-]+)$/, "rect"],
  ];
  for (const [re, shape] of patterns) {
    const m = t.match(re);
    if (m) {
      const id = m[1].trim();
      let label = (m[2] ?? id).trim();
      if ((label.startsWith('"') && label.endsWith('"')) || (label.startsWith("'") && label.endsWith("'"))) {
        label = label.slice(1, -1);
      }
      return { id, label: label || id, shape };
    }
  }
  return null;
}

let mermaidMarkerSeq = 0;

function renderFlowchart(lines: string[], header: string, pal: ThemePalette, markerId: string): MermaidRenderResult {
  const dirMatch = header.match(/^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i);
  const dir = (dirMatch ? dirMatch[1].toUpperCase() : "TD") as "TD" | "TB" | "BT" | "LR" | "RL";
  const horizontal = dir === "LR" || dir === "RL";
  const reversed = dir === "BT" || dir === "RL";

  const nodes = new Map<string, FlowNode>();
  const nodeOrder: string[] = [];
  const edges: FlowEdge[] = [];

  const upsertNode = (n: FlowNode) => {
    const existing = nodes.get(n.id);
    if (!existing) {
      nodes.set(n.id, n);
      nodeOrder.push(n.id);
    } else if (n.label !== n.id && existing.label === existing.id) {
      existing.label = n.label;
      existing.shape = n.shape;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/%%.*$/, "").trim();
    if (!line || /^(?:subgraph|end|classDef|class|style|linkStyle|click)\b/i.test(line)) continue;
    // Match edge: LHS (-->|-.->|==>|---) optional |label| RHS
    const edgeRe = /^(.+?)\s*(-->|-\.->|==>|---|--)\s*(?:\|([^|]+)\|)?\s*(.+)$/;
    const labeledArrowRe = /^(.+?)\s*--\s*([^-][^->]*?)\s*-->\s*(.+)$/;
    const mLabel = line.match(labeledArrowRe);
    const mEdge = mLabel ? null : line.match(edgeRe);

    if (mLabel) {
      const left = parseNodeToken(mLabel[1]);
      const right = parseNodeToken(mLabel[3]);
      if (left && right) {
        upsertNode(left);
        upsertNode(right);
        edges.push({ from: left.id, to: right.id, label: mLabel[2].trim(), dashed: false, thick: false });
      }
    } else if (mEdge) {
      const left = parseNodeToken(mEdge[1]);
      const right = parseNodeToken(mEdge[4]);
      if (left && right) {
        upsertNode(left);
        upsertNode(right);
        const op = mEdge[2];
        edges.push({
          from: left.id,
          to: right.id,
          label: (mEdge[3] || "").trim(),
          dashed: op.includes("."),
          thick: op.includes("="),
        });
      }
    } else {
      const solo = parseNodeToken(line);
      if (solo) upsertNode(solo);
    }
  }

  if (nodes.size === 0) {
    return { ok: false, svg: "", kind: "flowchart", error: "未解析到流程图节点" };
  }

  // Assign topological layers via BFS longest-path (cycle-safe)
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const id of nodeOrder) {
    indeg.set(id, 0);
    adj.set(id, []);
  }
  for (const e of edges) {
    adj.get(e.from)?.push(e.to);
    indeg.set(e.to, (indeg.get(e.to) || 0) + 1);
  }
  const layerOf = new Map<string, number>();
  const queue: string[] = nodeOrder.filter((id) => (indeg.get(id) || 0) === 0);
  if (queue.length === 0) queue.push(nodeOrder[0]);
  for (const id of queue) layerOf.set(id, 0);

  let steps = 0;
  const maxSteps = Math.max(64, nodeOrder.length * 8);
  while (queue.length > 0 && steps < maxSteps) {
    steps += 1;
    const u = queue.shift()!;
    const lu = layerOf.get(u) || 0;
    for (const v of adj.get(u) || []) {
      const curLv = layerOf.get(v);
      if (curLv === undefined || (curLv < lu + 1 && lu + 1 < nodeOrder.length)) {
        layerOf.set(v, lu + 1);
        queue.push(v);
      }
    }
  }
  for (const id of nodeOrder) {
    if (!layerOf.has(id)) layerOf.set(id, 0);
  }

  const maxLayer = Math.max(...Array.from(layerOf.values()), 0);
  const buckets = new Map<number, string[]>();
  for (const id of nodeOrder) {
    const rawL = layerOf.get(id) || 0;
    const l = reversed ? maxLayer - rawL : rawL;
    if (!buckets.has(l)) buckets.set(l, []);
    buckets.get(l)!.push(id);
  }

  // Compute node sizes
  const dims = new Map<string, { w: number; h: number; lines: string[] }>();
  for (const [id, node] of nodes) {
    const wrapped = wrapLabel(node.label, 20);
    const maxW = Math.max(...wrapped.map((l) => measureTextWidth(l, 12.5)), 48);
    const padX = node.shape === "diamond" ? 36 : 26;
    const padY = node.shape === "diamond" ? 26 : 18;
    const w = Math.min(220, Math.max(88, maxW + padX));
    const h = Math.max(40, wrapped.length * 17 + padY);
    dims.set(id, { w, h, lines: wrapped });
  }

  const gapMajor = horizontal ? 62 : 52;
  const gapMinor = horizontal ? 28 : 30;
  const margin = 28;
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();

  const layerKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  const layerMajorSize = new Map<number, number>();
  const layerMinorTotal = new Map<number, number>();

  for (const l of layerKeys) {
    const ids = buckets.get(l)!;
    let maxMajor = 0;
    let totalMinor = 0;
    for (const id of ids) {
      const d = dims.get(id)!;
      maxMajor = Math.max(maxMajor, horizontal ? d.w : d.h);
      totalMinor += horizontal ? d.h : d.w;
    }
    totalMinor += Math.max(0, ids.length - 1) * gapMinor;
    layerMajorSize.set(l, maxMajor);
    layerMinorTotal.set(l, totalMinor);
  }

  const maxMinorSpan = Math.max(...Array.from(layerMinorTotal.values()), 160);
  let cursorMajor = margin;
  for (const l of layerKeys) {
    const ids = buckets.get(l)!;
    const majorSz = layerMajorSize.get(l)!;
    const minorSpan = layerMinorTotal.get(l)!;
    let cursorMinor = margin + (maxMinorSpan - minorSpan) / 2;
    for (const id of ids) {
      const d = dims.get(id)!;
      if (horizontal) {
        pos.set(id, { x: cursorMajor + (majorSz - d.w) / 2, y: cursorMinor, w: d.w, h: d.h });
        cursorMinor += d.h + gapMinor;
      } else {
        pos.set(id, { x: cursorMinor, y: cursorMajor + (majorSz - d.h) / 2, w: d.w, h: d.h });
        cursorMinor += d.w + gapMinor;
      }
    }
    cursorMajor += majorSz + gapMajor;
  }

  const totalW = Math.ceil(horizontal ? cursorMajor - gapMajor + margin : maxMinorSpan + margin * 2);
  const totalH = Math.ceil(horizontal ? maxMinorSpan + margin * 2 : cursorMajor - gapMajor + margin);

  const edgeSvgs: string[] = [];
  for (const e of edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    let x1: number, y1: number, x2: number, y2: number, pathD: string, lx: number, ly: number;
    if (horizontal) {
      const forward = a.x <= b.x;
      x1 = forward ? a.x + a.w : a.x;
      y1 = a.y + a.h / 2;
      x2 = forward ? b.x : b.x + b.w;
      y2 = b.y + b.h / 2;
      const mx = (x1 + x2) / 2;
      pathD = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
      lx = mx;
      ly = (y1 + y2) / 2 - 6;
    } else {
      const forward = a.y <= b.y;
      x1 = a.x + a.w / 2;
      y1 = forward ? a.y + a.h : a.y;
      x2 = b.x + b.w / 2;
      y2 = forward ? b.y : b.y + b.h;
      const my = (y1 + y2) / 2;
      pathD = `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
      lx = (x1 + x2) / 2;
      ly = my - 4;
    }
    const dashAttr = e.dashed ? ` stroke-dasharray="5,4"` : "";
    const sw = e.thick ? "2.4" : "1.6";
    edgeSvgs.push(
      `<path d="${pathD}" fill="none" stroke="${pal.edge}" stroke-width="${sw}"${dashAttr} marker-end="url(#${markerId})" />`
    );
    if (e.label) {
      const lw = measureTextWidth(e.label, 11) + 12;
      edgeSvgs.push(
        `<rect x="${lx - lw / 2}" y="${ly - 10}" width="${lw}" height="18" rx="4" fill="${pal.edgeLabelBg}" />` +
          `<text x="${lx}" y="${ly + 3}" text-anchor="middle" font-size="11" fill="${pal.mutedText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(e.label)}</text>`
      );
    }
  }

  const nodeSvgs: string[] = [];
  for (const id of nodeOrder) {
    const n = nodes.get(id)!;
    const p = pos.get(id)!;
    const d = dims.get(id)!;
    let shapeSvg = "";
    if (n.shape === "diamond") {
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      shapeSvg = `<polygon points="${cx},${p.y} ${p.x + p.w},${cy} ${cx},${p.y + p.h} ${p.x},${cy}" fill="${pal.accentBg}" stroke="${pal.accentStroke}" stroke-width="1.6" />`;
    } else if (n.shape === "circle") {
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      const rx = p.w / 2;
      const ry = p.h / 2;
      shapeSvg = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${pal.accentBg}" stroke="${pal.accentStroke}" stroke-width="1.6" />`;
    } else {
      const rx = n.shape === "round" ? 18 : 10;
      shapeSvg = `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${rx}" fill="${pal.nodeBg}" stroke="${pal.nodeStroke}" stroke-width="1.6" />`;
    }
    const lineH = 16;
    const startY = p.y + p.h / 2 - ((d.lines.length - 1) * lineH) / 2 + 4;
    const textSvg = d.lines
      .map(
        (ln, i) =>
          `<text x="${p.x + p.w / 2}" y="${startY + i * lineH}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(ln)}</text>`
      )
      .join("");
    nodeSvgs.push(shapeSvg + textSvg);
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="Mermaid Flowchart">` +
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${pal.edge}" /></marker></defs>` +
    `<rect width="${totalW}" height="${totalH}" rx="10" fill="${pal.bg}" />` +
    edgeSvgs.join("") +
    nodeSvgs.join("") +
    `</svg>`;
  return { ok: true, svg, kind: "flowchart" };
}

function renderSequence(lines: string[], pal: ThemePalette, markerId: string): MermaidRenderResult {
  const participants: Array<{ id: string; label: string }> = [];
  const addParticipant = (id: string, label?: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    const existing = participants.find((p) => p.id === cleanId);
    if (!existing) {
      participants.push({ id: cleanId, label: (label || cleanId).trim() });
    } else if (label && existing.label === existing.id) {
      existing.label = label.trim();
    }
  };
  const msgs: Array<{ from: string; to: string; text: string; dashed: boolean }> = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/%%.*$/, "").trim();
    if (!line || /^(?:autonumber|note|loop|alt|else|opt|end|activate|deactivate)\b/i.test(line)) continue;
    const pm = line.match(/^(?:participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i);
    if (pm) {
      addParticipant(pm[1], pm[2]);
      continue;
    }
    const mm = line.match(/^([^:-]+?)\s*(-->>|->>|-->|->)\s*([^:]+?)\s*:\s*(.*)$/);
    if (mm) {
      addParticipant(mm[1]);
      addParticipant(mm[3]);
      msgs.push({
        from: mm[1].trim(),
        to: mm[3].trim(),
        text: mm[4].trim(),
        dashed: mm[2].startsWith("--"),
      });
    }
  }

  if (participants.length === 0) {
    return { ok: false, svg: "", kind: "sequenceDiagram", error: "未解析到时序图参与者" };
  }

  const colW = 148;
  const margin = 24;
  const headerH = 38;
  const rowH = 44;
  const totalW = Math.max(320, participants.length * colW + margin * 2);
  const totalH = margin * 2 + headerH + Math.max(1, msgs.length) * rowH + 24;

  const xOf = new Map<string, number>();
  const partsSvg: string[] = [];
  participants.forEach((p, idx) => {
    const cx = margin + idx * colW + colW / 2;
    xOf.set(p.id, cx);
    const boxW = Math.min(colW - 14, Math.max(80, measureTextWidth(p.label, 12.5) + 24));
    partsSvg.push(
      `<line x1="${cx}" y1="${margin + headerH}" x2="${cx}" y2="${totalH - margin}" stroke="${pal.edge}" stroke-width="1.2" stroke-dasharray="4,4" opacity="0.65" />` +
        `<rect x="${cx - boxW / 2}" y="${margin}" width="${boxW}" height="${headerH}" rx="8" fill="${pal.nodeBg}" stroke="${pal.nodeStroke}" stroke-width="1.6" />` +
        `<text x="${cx}" y="${margin + 23}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(p.label.slice(0, 18))}</text>`
    );
  });

  const msgsSvg: string[] = [];
  msgs.forEach((m, idx) => {
    const x1 = xOf.get(m.from);
    const x2 = xOf.get(m.to);
    if (x1 === undefined || x2 === undefined) return;
    const y = margin + headerH + 28 + idx * rowH;
    const dash = m.dashed ? ` stroke-dasharray="5,4"` : "";
    if (x1 === x2) {
      msgsSvg.push(
        `<path d="M ${x1} ${y - 6} C ${x1 + 42} ${y - 6}, ${x1 + 42} ${y + 12}, ${x1 + 2} ${y + 12}" fill="none" stroke="${pal.edge}" stroke-width="1.5"${dash} marker-end="url(#${markerId})" />` +
          `<text x="${x1 + 46}" y="${y + 4}" font-size="11.5" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(m.text.slice(0, 32))}</text>`
      );
    } else {
      const mx = (x1 + x2) / 2;
      msgsSvg.push(
        `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${pal.edge}" stroke-width="1.6"${dash} marker-end="url(#${markerId})" />` +
          `<text x="${mx}" y="${y - 7}" text-anchor="middle" font-size="11.5" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(m.text.slice(0, 36))}</text>`
      );
    }
  });

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="Mermaid Sequence Diagram">` +
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${pal.edge}" /></marker></defs>` +
    `<rect width="${totalW}" height="${totalH}" rx="10" fill="${pal.bg}" />` +
    partsSvg.join("") +
    msgsSvg.join("") +
    `</svg>`;
  return { ok: true, svg, kind: "sequenceDiagram" };
}

function renderPie(lines: string[], header: string, pal: ThemePalette): MermaidRenderResult {
  let title = header.replace(/^pie\b/i, "").replace(/\bshowData\b/i, "").replace(/^title\s+/i, "").trim();
  const items: Array<{ label: string; value: number }> = [];
  for (const raw of lines) {
    const line = raw.replace(/%%.*$/, "").trim();
    if (!line) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) {
      title = tm[1].trim();
      continue;
    }
    const im = line.match(/^"([^"]+)"\s*:\s*([0-9]+(?:\.[0-9]+)?)$/);
    if (im) {
      const v = Number(im[2]);
      if (Number.isFinite(v) && v > 0) items.push({ label: im[1], value: v });
    }
  }
  const sum = items.reduce((a, b) => a + b.value, 0);
  if (items.length === 0 || sum <= 0) {
    return { ok: false, svg: "", kind: "pie", error: "未解析到饼图数据" };
  }
  const w = 440;
  const h = Math.max(210, items.length * 24 + 74);
  const cx = 116;
  const cy = h / 2 + (title ? 12 : 0);
  const r = 74;
  let angle = -Math.PI / 2;
  const slices: string[] = [];
  const legend: string[] = [];
  items.forEach((it, i) => {
    const frac = it.value / sum;
    const sweep = frac * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(angle + sweep);
    const y2 = cy + r * Math.sin(angle + sweep);
    const largeArc = sweep > Math.PI ? 1 : 0;
    const color = pal.pieColors[i % pal.pieColors.length];
    if (items.length === 1) {
      slices.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`);
    } else {
      slices.push(
        `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color}" />`
      );
    }
    const ly = (title ? 54 : 34) + i * 24;
    const pct = Math.round(frac * 100);
    legend.push(
      `<rect x="220" y="${ly - 10}" width="11" height="11" rx="3" fill="${color}" />` +
        `<text x="238" y="${ly}" font-size="12" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(it.label.slice(0, 18))} (${pct}%)</text>`
    );
    angle += sweep;
  });
  const titleSvg = title
    ? `<text x="${w / 2}" y="26" text-anchor="middle" font-size="13.5" font-weight="700" fill="${pal.nodeText}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">${xmlEsc(title.slice(0, 36))}</text>`
    : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Mermaid Pie Chart">` +
    `<rect width="${w}" height="${h}" rx="10" fill="${pal.bg}" />` +
    titleSvg +
    slices.join("") +
    legend.join("") +
    `</svg>`;
  return { ok: true, svg, kind: "pie" };
}

export function renderMermaidToSvg(source: string, dark = false): MermaidRenderResult {
  const cleaned = String(source || "").replace(/\r\n?/g, "\n").trim();
  if (!cleaned) {
    return { ok: false, svg: "", kind: "unknown", error: "空图表" };
  }
  const allLines = cleaned.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("%%"));
  if (allLines.length === 0) {
    return { ok: false, svg: "", kind: "unknown", error: "空图表" };
  }
  const header = allLines[0];
  const body = allLines.slice(1);
  const pal = getPalette(dark);
  const markerId = `m-arrow-${++mermaidMarkerSeq}`;

  if (/^(?:flowchart|graph)\b/i.test(header)) {
    return renderFlowchart(body, header, pal, markerId);
  }
  if (/^sequenceDiagram\b/i.test(header)) {
    return renderSequence(body, pal, markerId);
  }
  if (/^stateDiagram(?:-v2)?\b/i.test(header)) {
    // Convert state transitions `A --> B : label` to flowchart lines
    const normalized = body.map((ln) =>
      ln
        .replace(/\[\*\]/g, "StartEnd((●))")
        .replace(/^(.+?)\s*-->\s*([^:]+?)\s*:\s*(.+)$/, "$1 -->|$3| $2")
    );
    const res = renderFlowchart(normalized, "flowchart TD", pal, markerId);
    return { ...res, kind: "stateDiagram" };
  }
  if (/^pie\b/i.test(header)) {
    return renderPie(body, header, pal);
  }
  return { ok: false, svg: "", kind: header.split(/\s+/)[0] || "unknown", error: "暂不支持此 Mermaid 图表类型，已展示源码" };
}
