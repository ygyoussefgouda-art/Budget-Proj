import { describe, expect, it } from 'vitest';
import { guessColumns, toRows } from './statement';
import { columnIndex, readXlsx } from './xlsxRead';

const enc = new TextEncoder();

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A minimal zip (CRC left at 0: the reader doesn't check it). `stored` names are not compressed. */
async function zip(files: Record<string, string>, stored: string[] = []): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const store = stored.includes(name);
    const data = store ? raw : await deflate(raw);
    const nameBytes = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, store ? 0 : 8, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(10, store ? 0 : 8, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, raw.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const a of all) {
    out.set(a, p);
    p += a.length;
  }
  return out.buffer;
}

const workbook = `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Statement" sheetId="1" r:id="rId7"/></sheets></workbook>`;
const rels = `<Relationships><Relationship Id="rId7" Type="worksheet" Target="worksheets/data.xml"/></Relationships>`;
const shared = `<sst><si><t>Date</t></si><si><t>Description</t></si><si><t>Debit</t></si><si><t>Credit</t></si><si><r><t>POS </t></r><r><t>CARREFOUR &amp; CO</t></r></si><si><t>الراتب</t></si></sst>`;
const sheet = `<worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
<row r="2"/>
<row r="3"><c r="A3"><v>46361</v></c><c r="B3" t="s"><v>4</v></c><c r="C3"><v>1250.5</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>06/12/2026</t></is></c><c r="B4" t="s"><v>5</v></c><c r="D4"><v>15000</v></c></row>
</sheetData></worksheet>`;

describe('readXlsx', () => {
  it('reads the first sheet of a compressed workbook', async () => {
    const buf = await zip({ 'xl/workbook.xml': workbook, 'xl/_rels/workbook.xml.rels': rels, 'xl/sharedStrings.xml': shared, 'xl/worksheets/data.xml': sheet }, ['xl/workbook.xml']);
    const t = await readXlsx(buf);
    expect(t).toEqual([
      ['Date', 'Description', 'Debit', 'Credit'],
      ['46361', 'POS CARREFOUR & CO', '1250.5'],
      ['06/12/2026', 'الراتب', '', '15000'],
    ]);
    expect(toRows(t, guessColumns(t[0]), 0).rows).toEqual([
      { date: '2026-12-05', description: 'POS CARREFOUR & CO', amount: 125050, kind: 'expense' },
      { date: '2026-12-06', description: 'الراتب', amount: 1500000, kind: 'income' },
    ]);
  });
  it('falls back to sheet1.xml and refuses files that are not zips', async () => {
    const buf = await zip({ 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c t="inlineStr"><is><t>a</t></is></c><c><v>1</v></c></row></sheetData></worksheet>' });
    expect(await readXlsx(buf)).toEqual([['a', '1']]);
    await expect(readXlsx(enc.encode('Date,Amount').buffer)).rejects.toThrow();
  });
  it('turns column letters into indexes', () => {
    expect(columnIndex('A1')).toBe(0);
    expect(columnIndex('Z9')).toBe(25);
    expect(columnIndex('AB12')).toBe(27);
  });
});
