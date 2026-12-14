import { shallowRef, ref } from 'vue';

/** Screen-space anchors for canvas-drawn targets (Market Flow endpoints). */
export const pointAnchors = new Map();
export const flowPoint = shallowRef(null);
export const flowSpeech = shallowRef(null);
export const layoutTick = ref(0);

export const bumpLayout = () => { layoutTick.value++; };

export function setPointAnchor(name, point) {
  pointAnchors.set(name, point);
}

export const rover = shallowRef({ mode: 'docked', target: null, label: '' });

export function resolveAnchor(name) {
  if (!name) return null;
  const point = pointAnchors.get(name);
  if (point) return { ...point, kind: 'point' };
  const element = document.querySelector(`[data-xenos-anchor="${name}"]`);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, rect, kind: 'dom' };
}
