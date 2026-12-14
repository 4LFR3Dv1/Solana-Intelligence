// Shape-preserving cubic Hermite interpolation on the chart's uniform sample grid.
// The renderer and moving tip must use the same derivatives. A reversal stops
// the tangent, while a continuing trend keeps its slope through the sample.
export function tangent(values, i) {
  const value = values[i];
  if (value == null) return 0;
  const left = values[i - 1],
    right = values[i + 1];
  if (left == null) return right == null ? 0 : right - value;
  if (right == null) return value - left;
  const a = value - left,
    b = right - value;
  if (a * b <= 0) return 0;
  return (2 * a * b) / (a + b);
}

// Only used for visual coordinates. Quote labels read the original samples.
export function curveAt(values, fraction) {
  const last = values.length - 1;
  if (last < 0 || fraction < 0 || fraction > 1) return null;
  if (!last) return fraction === 1 ? values[0] : null;
  const x = fraction * last;
  if (Math.abs(x - Math.round(x)) < 1e-9) return values[Math.round(x)];
  const i = Math.floor(x),
    t = x - i,
    s = 1 - t;
  const a = values[i],
    b = values[i + 1];
  if (a == null || b == null) return null;
  return a + (b - a) * t * t * (3 - 2 * t) + t * s * (s * tangent(values, i) - t * tangent(values, i + 1));
}
