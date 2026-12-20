// Original inline SVG art for the meeting desk — a hand-illustrated field-guide
// door scene plus small duotone playbook marks. No external assets, no emoji,
// no user data. Everything is static DOM: motion lives in workspace.css and is
// gated on prefers-reduced-motion: no-preference.

const NS = "http://www.w3.org/2000/svg";

function s(tag, attrs = {}, ...children) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of children.flat()) if (c != null) n.append(c);
  return n;
}

/** The empty-desk illustration: an open panelled door in three-quarter view,
 *  brass knocker, warm light across the floor, sun + sketched hills through
 *  the doorway, a sprig in a terracotta pot — loose woodcut pen lines. */
export function deskIllustration() {
  return s(
    "svg",
    {
      class: "dk-door",
      viewBox: "0 0 300 204",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    },
    // sky seen through the doorway — cream wash, sun, sketched hills, clouds
    s("path", { d: "M102 26H198V160H102Z", fill: "#f7ecd0", stroke: "none" }),
    s("circle", { cx: "131", cy: "74", r: "11", fill: "#dd7a2e", stroke: "none" }),
    s("path", { d: "M131 57v-6M145 60l4-5M117 60l-4-5M150 74h8M112 74h-8", stroke: "#dd7a2e", "stroke-width": "1.4" }),
    s("path", { d: "M126 46q6-6 12 0", fill: "none", "stroke-width": "1.2", opacity: ".7" }),
    s("path", { d: "M152 38q5-5 10 0", fill: "none", "stroke-width": "1.2", opacity: ".6" }),
    s("path", { d: "M102 146Q126 118 152 134Q174 120 198 140V160H102Z", fill: "#cdc08f", stroke: "none" }),
    s("path", { d: "M102 152Q134 132 162 142Q182 134 198 146V160H102Z", fill: "#b3a878", stroke: "none" }),
    s("path", { d: "M112 151q4-7 9-3M158 139q4-6 8-2", fill: "none", "stroke-width": "1", opacity: ".65" }),
    // warm light spilling across the floor toward the reader
    s("path", { d: "M102 159H198L119 197 17 181Z", fill: "#edc268", opacity: ".52", stroke: "none" }),
    // door jamb
    s("path", { d: "M93 161V18H207V161H197V27H103V161Z", fill: "#ecd8ad" }),
    s("path", { d: "M93 161V18H207V161M197 161V27H103V161", fill: "none" }),
    // the leaf — forest green, three-quarter perspective, hinged on the right
    s(
      "g",
      { class: "dk-door-leaf" },
      // cast shadow on the floor
      s("path", { d: "M149 185L197 160L212 168L168 199Z", fill: "#1d1a15", opacity: ".12", stroke: "none" }),
      s("path", { d: "M197 26 149 8V185L197 160Z", fill: "#235742" }),
      // panel sketch lines, perspective
      s("path", { d: "M156 21 190 32V85L156 84ZM156 104 190 99V155L156 171Z", stroke: "#b5c3a1", "stroke-width": "1.3" }),
      // chalk highlights along the leaf edge
      s("path", { d: "M151 14v36M151 120v34", stroke: "#e6e0c8", "stroke-width": "1", opacity: ".6" }),
      // little brass knob + hanging knocker ring
      s("circle", { cx: "172", cy: "60", r: "4.5", fill: "#d9a441", stroke: "#7a5a1a", "stroke-width": "1" }),
      s("path", { d: "M172 66a8 8 0 1 0 .01 0", fill: "none", stroke: "#d9a441", "stroke-width": "1.6" }),
      s("path", { d: "M166 84q6 3 12 0", fill: "none", stroke: "#7a5a1a", "stroke-width": "1" }),
    ),
    // sprig in a terracotta pot, left
    s("path", { d: "M46 138h21l-3 23h-15z", fill: "#a34a2a" }),
    s("path", { d: "M44 135h25v4H44z", fill: "#8c3b22" }),
    s("path", { d: "M56 138C56 112 51 96 44 82", fill: "none", stroke: "#2e5e3f", "stroke-width": "1.4" }),
    s("path", { d: "M54 124Q42 120 38 106Q52 108 54 124Z", fill: "#2e5e3f", stroke: "none" }),
    s("path", { d: "M57 110Q68 106 71 92Q58 95 57 110Z", fill: "#2e5e3f", stroke: "none" }),
    s("path", { d: "M50 100Q40 94 38 80Q50 84 50 100Z", fill: "#2e5e3f", stroke: "none" }),
    s("path", { d: "M58 96Q64 84 62 72Q54 82 58 96Z", fill: "#2e5e3f", stroke: "none" }),
    // three little knock rays at the upper right
    s(
      "g",
      { class: "dk-knock-rays", stroke: "#d9a441", "stroke-width": "2" },
      s("path", { d: "M213 58l12 -9" }),
      s("path", { d: "M216 72h14" }),
      s("path", { d: "M213 86l12 8" }),
    ),
    // golden emphasis ticks on the right, thin ground hatching
    s("path", { d: "M250 118h20M256 130h26M246 143h16", stroke: "#d9a441", "stroke-width": "1.4", opacity: ".8" }),
    s("path", { d: "M14 176h42M64 186h56M128 196h50M232 178h57", "stroke-width": "1", opacity: ".4" }),
    s("path", { d: "M30 169h28M226 168h63M142 185h34M96 191h22M252 191h37", "stroke-width": "1", opacity: ".3" }),
  );
}

/** Duotone pictograms ~32×32, dark ink on paper with one accent each. */
const ICONS = {
  general: (accent) => [
    s("rect", { x: "7", y: "5", width: "18", height: "22", rx: "2" }),
    s("path", { d: "M11 5v22" }),
    s("path", { d: "M15 11h6M15 15.5h8M15 20h5", stroke: accent }),
  ],
  sales: (accent) => [
    s("circle", { cx: "15", cy: "16", r: "9" }),
    s("circle", { cx: "15", cy: "16", r: "4" }),
    s("path", { d: "M18.5 12.5L27 4M22 4h5v5", stroke: accent }),
  ],
  partnership: (accent) => [
    s("circle", { cx: "12", cy: "16", r: "7" }),
    s("circle", { cx: "20", cy: "16", r: "7", stroke: accent }),
  ],
  bizdev: (accent) => [
    s("path", { d: "M3 21h26" }),
    s("path", { d: "M6 21Q16 8 26 21", stroke: accent }),
    s("path", { d: "M10 21v5M16 15.5V21M22 21v5" }),
  ],
  investor: (accent) => [
    s("path", { d: "M6 27V5M6 27h21" }),
    s("path", { d: "M9 22l5-7 4 3.5 7-10", stroke: accent }),
    s("path", { d: "M22 8h4v4", stroke: accent }),
  ],
};

export function playbookIcon(kind) {
  const accent = { general: "#2e5e3f", sales: "#a34a2a", partnership: "#c9922f", bizdev: "#2e5e3f", investor: "#a34a2a" }[kind] ?? "#2e5e3f";
  return s(
    "svg",
    {
      viewBox: "0 0 32 32",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    },
    ICONS[kind]?.(accent) ?? ICONS.general(accent),
  );
}

/** Tiny magnifier for the quiet research utility link. */
export function magnifierIcon() {
  return s(
    "svg",
    {
      viewBox: "0 0 14 14",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "aria-hidden": "true",
    },
    s("circle", { cx: "6", cy: "6", r: "4" }),
    s("path", { d: "M9 9l3.5 3.5" }),
  );
}
