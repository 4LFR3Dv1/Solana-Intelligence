const TYPE_TEXT = /"type"\s*:\s*"text"/g;
const CONTENT = /"content"\s*:\s*"/g;

/**
 * The model emits one JSON document. Stream the first text block's content,
 * not the JSON syntax, so the island can show the answer growing token by
 * token while the router is still working.
 */
export function createTextBlockExtractor() {
  let raw = '';
  let started = false;
  let done = false;
  let cursor = 0;
  let escaped = false;
  let unicode = null;

  const emit = char => char;

  return {
    push(delta) {
      if (done || typeof delta !== 'string' || !delta) return '';
      raw += delta;

      if (!started) {
        TYPE_TEXT.lastIndex = 0;
        const type = TYPE_TEXT.exec(raw);
        if (!type) return '';
        CONTENT.lastIndex = type.index + type[0].length;
        const content = CONTENT.exec(raw);
        if (!content) return '';
        started = true;
        cursor = content.index + content[0].length;
      }

      let out = '';
      while (cursor < raw.length && !done) {
        const char = raw[cursor++];
        if (unicode !== null) {
          unicode += char;
          if (unicode.length === 4) {
            const code = Number.parseInt(unicode, 16);
            if (Number.isFinite(code)) out += String.fromCharCode(code);
            unicode = null;
          }
          continue;
        }
        if (escaped) {
          escaped = false;
          if (char === 'u') { unicode = ''; continue; }
          if (char === 'n') { out += '\n'; continue; }
          if (char === 't') { out += '\t'; continue; }
          if (char === 'r') { out += '\r'; continue; }
          if (char === 'b') { out += '\b'; continue; }
          if (char === 'f') { out += '\f'; continue; }
          out += char;
          continue;
        }
        if (char === '\\') { escaped = true; continue; }
        if (char === '"') { done = true; break; }
        out += emit(char);
      }
      return out;
    },
  };
}
