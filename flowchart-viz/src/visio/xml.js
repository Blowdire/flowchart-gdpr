// Tiny non-validating XML reader, enough for the well-formed XML parts of a
// .vsdx. Works in Node and the browser alike (no DOMParser needed).
//
// An element is { name, attrs, children }: `name` is the local name (prefix
// dropped), `attrs` keeps attribute names as written ("r:id"), and `children`
// holds child elements and text strings in document order.

const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== "#") return ENTITY[e] ?? m;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return String.fromCodePoint(code);
  });
}

const localName = (qname) => qname.slice(qname.indexOf(":") + 1);
const ATTR = /\s*([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

export function parseXml(source) {
  // XML parsers normalise line endings before anything else.
  const src = source.replace(/\r\n?/g, "\n");
  const doc = { name: "#document", attrs: {}, children: [] };
  const stack = [doc];
  const top = () => stack[stack.length - 1];
  let i = 0;

  const skipPast = (token, from) => {
    const end = src.indexOf(token, from);
    if (end < 0) throw new Error(`Malformed XML: missing "${token}"`);
    return end + token.length;
  };

  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break; // trailing text after the root element
    if (lt > i && stack.length > 1) top().children.push(decode(src.slice(i, lt)));

    if (src.startsWith("<!--", lt)) {
      i = skipPast("-->", lt + 4);
    } else if (src.startsWith("<![CDATA[", lt)) {
      const end = src.indexOf("]]>", lt + 9);
      if (end < 0) throw new Error("Malformed XML: unterminated CDATA");
      top().children.push(src.slice(lt + 9, end));
      i = end + 3;
    } else if (src[lt + 1] === "?" || src[lt + 1] === "!") {
      i = skipPast(">", lt + 2); // declaration, processing instruction, doctype
    } else if (src[lt + 1] === "/") {
      if (stack.length < 2) throw new Error("Malformed XML: unexpected closing tag");
      stack.pop();
      i = skipPast(">", lt + 2);
    } else {
      const m = /^[^\s/>]+/.exec(src.slice(lt + 1, lt + 256));
      if (!m) throw new Error("Malformed XML: bad tag");
      const el = { name: localName(m[0]), attrs: {}, children: [] };
      let p = lt + 1 + m[0].length;
      for (;;) {
        ATTR.lastIndex = p;
        const a = ATTR.exec(src);
        if (!a) break;
        // Attribute-value normalisation: literal tabs/newlines become spaces.
        el.attrs[a[1]] = decode((a[2] ?? a[3]).replace(/[\t\n]/g, " "));
        p = ATTR.lastIndex;
      }
      while (/\s/.test(src[p])) p++;
      top().children.push(el);
      if (src.startsWith("/>", p)) {
        i = p + 2;
      } else if (src[p] === ">") {
        stack.push(el);
        i = p + 1;
      } else {
        throw new Error(`Malformed XML near <${m[0]}>`);
      }
    }
  }
  const root = doc.children.find((c) => typeof c !== "string");
  if (!root) throw new Error("Malformed XML: no root element");
  return root;
}

// Direct child elements, optionally only those with a given local name.
export const kids = (el, name) =>
  el.children.filter((c) => typeof c !== "string" && (name === undefined || c.name === name));
export const kid = (el, name) => el.children.find((c) => typeof c !== "string" && c.name === name);

// All descendant elements with a given local name, in document order.
export function descendants(el, name, out = []) {
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.name === name) out.push(c);
    descendants(c, name, out);
  }
  return out;
}

// Concatenated text of an element and everything inside it.
export const textOf = (el) => el.children.map((c) => (typeof c === "string" ? c : textOf(c))).join("");

// Attribute by local name, whatever prefix it was written with ("r:id" -> "id").
export function attrLocal(el, name) {
  for (const [k, v] of Object.entries(el.attrs)) if (localName(k) === name) return v;
  return undefined;
}
