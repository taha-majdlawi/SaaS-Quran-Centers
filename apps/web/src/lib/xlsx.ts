/**
 * Reads the first sheet of an Excel (.xlsx) file in the browser, as rows of text - no library:
 * an .xlsx is a zip of XML files, the browser unzips (DecompressionStream) and parses XML
 * (DOMParser). Runs on the user's device, so a large file costs the website nothing. Cells
 * formatted as dates come out as yyyy-mm-dd; other numbers as Excel stored them.
 */

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** name -> file bytes, from the zip's central directory. */
async function unzip(buf: Uint8Array): Promise<Map<string, () => Promise<Uint8Array>>> {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (u32(buf, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('not a zip');
  const count = u16(buf, end + 10);
  let p = u32(buf, end + 16);
  const files = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(buf, p) !== 0x02014b50) throw new Error('bad zip');
    const method = u16(buf, p + 10);
    const size = u32(buf, p + 20);
    const nameLen = u16(buf, p + 28);
    const extraLen = u16(buf, p + 30);
    const commentLen = u16(buf, p + 32);
    const local = u32(buf, p + 42);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, () => (method === 0 ? Promise.resolve(raw) : method === 8 ? inflate(raw) : Promise.reject(new Error('zip method'))));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function xml(files: Map<string, () => Promise<Uint8Array>>, name: string): Promise<Document | null> {
  const get = files.get(name) ?? files.get(name.replace(/^\//, ''));
  if (!get) return null;
  return new DOMParser().parseFromString(new TextDecoder().decode(await get()), 'application/xml');
}

const byTag = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS('*', tag));

/** Excel's built-in date formats, and custom ones that show a day or a year. */
function isDateFormat(id: number, code: string | undefined): boolean {
  if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
  if (!code) return false;
  const bare = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dy]/i.test(bare);
}

function serialToIso(serial: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
  return d.toISOString().slice(0, 10);
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function readXlsx(file: Blob): Promise<string[][]> {
  const files = await unzip(new Uint8Array(await file.arrayBuffer()));

  // the first sheet, through the workbook and its relationships
  const wb = await xml(files, 'xl/workbook.xml');
  const rels = await xml(files, 'xl/_rels/workbook.xml.rels');
  const first = wb && byTag(wb, 'sheet')[0];
  const rid = first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? first?.getAttribute('r:id');
  const target = rels && byTag(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const sheet = await xml(files, sheetPath);
  if (!sheet) throw new Error('no sheet');

  const shared = await xml(files, 'xl/sharedStrings.xml');
  const strings = shared
    ? byTag(shared, 'si').map((si) =>
        byTag(si, 't')
          .filter((t) => !t.parentElement || t.parentElement.localName !== 'rPh')
          .map((t) => t.textContent ?? '')
          .join(''),
      )
    : [];

  const styles = await xml(files, 'xl/styles.xml');
  const custom = new Map<number, string>();
  const dateStyle: boolean[] = [];
  if (styles) {
    for (const f of byTag(styles, 'numFmt')) custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '');
    const xfs = byTag(styles, 'cellXfs')[0];
    if (xfs) {
      for (const xf of Array.from(xfs.children)) {
        const id = Number(xf.getAttribute('numFmtId') ?? 0);
        dateStyle.push(isDateFormat(id, custom.get(id)));
      }
    }
  }

  const rows: string[][] = [];
  for (const row of byTag(sheet, 'row')) {
    const out: string[] = [];
    for (const c of byTag(row, 'c')) {
      const ref = c.getAttribute('r');
      const col = ref ? colIndex(ref) : out.length;
      const type = c.getAttribute('t');
      const v = byTag(c, 'v')[0]?.textContent ?? '';
      let text: string;
      if (type === 's') text = strings[Number(v)] ?? '';
      else if (type === 'inlineStr') text = byTag(c, 't').map((t) => t.textContent ?? '').join('');
      else if (type === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'str' || type === 'e') text = v;
      else if (v !== '' && dateStyle[Number(c.getAttribute('s') ?? 0)]) text = serialToIso(Number(v));
      else text = v;
      while (out.length < col) out.push('');
      out[col] = text.trim();
    }
    rows.push(out);
  }
  // empty lines at the end
  while (rows.length && rows[rows.length - 1].every((x) => !x)) rows.pop();
  return rows;
}

/** Rows back to CSV text (the import reads CSV). */
export function toCsv(rows: string[][]): string {
  const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join(',')).join('\n');
}
