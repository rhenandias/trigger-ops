import { execFile } from 'child_process';
import * as path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const PYTHON_OFFICE_EXTRACTOR = `
import sys, zipfile, xml.etree.ElementTree as ET

mode = sys.argv[1]
file_path = sys.argv[2]

def col_to_idx(cell_ref):
    col = 0
    for ch in cell_ref:
        if 'A' <= ch <= 'Z':
            col = col * 26 + (ord(ch) - ord('A') + 1)
        elif 'a' <= ch <= 'z':
            col = col * 26 + (ord(ch) - ord('a') + 1)
        else:
            break
    return max(0, col - 1)

def local_name(tag):
    return tag.split('}', 1)[-1] if '}' in tag else tag

if mode == 'docx':
    with zipfile.ZipFile(file_path, 'r') as z:
        if 'word/document.xml' not in z.namelist():
            sys.exit(0)
        root = ET.fromstring(z.read('word/document.xml'))
        body = None
        for elem in root.iter():
            if local_name(elem.tag) == 'body':
                body = elem
                break
        if body is None:
            body = root
        out_lines = []
        for child in list(body):
            lname = local_name(child.tag)
            if lname == 'p':
                texts = [t.text for t in child.iter() if local_name(t.tag) == 't' and t.text]
                line = ''.join(texts).strip()
                if line:
                    out_lines.append(line)
            elif lname == 'tbl':
                rows = []
                for tr in child:
                    if local_name(tr.tag) != 'tr':
                        continue
                    cells = []
                    for tc in tr:
                        if local_name(tc.tag) != 'tc':
                            continue
                        p_texts = []
                        for p in tc:
                            if local_name(p.tag) == 'p':
                                t_str = ''.join(t.text for t in p.iter() if local_name(t.tag) == 't' and t.text).strip()
                                if t_str:
                                    p_texts.append(t_str)
                        cells.append(' '.join(p_texts).replace('|', '\\\\|'))
                    if any(cells):
                        rows.append(cells)
                if rows:
                    col_count = max(len(r) for r in rows)
                    norm = [r + [''] * (col_count - len(r)) for r in rows]
                    out_lines.append('')
                    out_lines.append('| ' + ' | '.join(norm[0]) + ' |')
                    out_lines.append('| ' + ' | '.join(['---'] * col_count) + ' |')
                    for r in norm[1:]:
                        out_lines.append('| ' + ' | '.join(r) + ' |')
                    out_lines.append('')
        print('\\n'.join(out_lines).strip())

elif mode == 'xlsx':
    with zipfile.ZipFile(file_path, 'r') as z:
        names = set(z.namelist())
        shared = []
        if 'xl/sharedStrings.xml' in names:
            ss_root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            for si in ss_root:
                if local_name(si.tag) == 'si':
                    parts = [t.text for t in si.iter() if local_name(t.tag) == 't' and t.text]
                    shared.append(''.join(parts))

        rels = {}
        if 'xl/_rels/workbook.xml.rels' in names:
            rel_root = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
            for rel in rel_root:
                rid = rel.attrib.get('Id')
                target = rel.attrib.get('Target', '')
                if rid and target:
                    if target.startswith('/'):
                        target = target.lstrip('/')
                    elif not target.startswith('xl/'):
                        target = 'xl/' + target
                    rels[rid] = target

        sheets = []
        if 'xl/workbook.xml' in names:
            wb_root = ET.fromstring(z.read('xl/workbook.xml'))
            for elem in wb_root.iter():
                if local_name(elem.tag) == 'sheet':
                    sname = elem.attrib.get('name', 'Planilha')
                    rid = None
                    for k, v in elem.attrib.items():
                        if k.endswith('}id') or k == 'r:id':
                            rid = v
                            break
                    target = rels.get(rid, '')
                    if target in names:
                        sheets.append((sname, target))

        if not sheets:
            for n in sorted(names):
                if n.startswith('xl/worksheets/sheet') and n.endswith('.xml'):
                    sheets.append((n.rsplit('/', 1)[-1].replace('.xml', ''), n))

        out_blocks = []
        for sname, spath in sheets:
            s_root = ET.fromstring(z.read(spath))
            parsed_rows = []
            max_cols = 0
            for row in s_root.iter():
                if local_name(row.tag) != 'row':
                    continue
                row_vals = {}
                next_idx = 0
                for c in row:
                    if local_name(c.tag) != 'c':
                        continue
                    ref = c.attrib.get('r', '')
                    idx = col_to_idx(ref) if ref else next_idx
                    next_idx = idx + 1
                    ctype = c.attrib.get('t', '')
                    val = ''
                    if ctype == 'inlineStr':
                        val = ''.join(t.text for t in c.iter() if local_name(t.tag) == 't' and t.text)
                    else:
                        v_elem = None
                        for sub in c:
                            if local_name(sub.tag) == 'v':
                                v_elem = sub
                                break
                        raw = v_elem.text if (v_elem is not None and v_elem.text is not None) else ''
                        if ctype == 's':
                            try:
                                s_idx = int(raw)
                                val = shared[s_idx] if 0 <= s_idx < len(shared) else raw
                            except Exception:
                                val = raw
                        elif ctype == 'b':
                            val = 'TRUE' if raw == '1' else 'FALSE'
                        else:
                            val = raw
                    val_clean = str(val).replace('\\r', ' ').replace('\\n', ' ').strip()
                    if val_clean:
                        row_vals[idx] = val_clean
                        if idx + 1 > max_cols:
                            max_cols = idx + 1
                if row_vals:
                    line_cells = [row_vals.get(i, '').replace('|', '\\\\|') for i in range(max_cols)]
                    parsed_rows.append(line_cells)

            out_blocks.append(f'## Aba: {sname} ({len(parsed_rows)} linha(s) com dados)')
            if not parsed_rows:
                out_blocks.append('_(aba vazia)_')
            else:
                col_count = max(len(r) for r in parsed_rows)
                norm = [r + [''] * (col_count - len(r)) for r in parsed_rows]
                out_blocks.append('| ' + ' | '.join(norm[0]) + ' |')
                out_blocks.append('| ' + ' | '.join(['---'] * col_count) + ' |')
                for r in norm[1:]:
                    out_blocks.append('| ' + ' | '.join(r) + ' |')
            out_blocks.append('')
        print('\\n'.join(out_blocks).strip())
`;

export interface ExtractedDocumentContent {
  ok: boolean;
  format: 'pdf' | 'xlsx' | 'docx';
  text: string;
  pageCount?: number;
  isScannedOrEmptyPdf?: boolean;
  error?: string;
}

export async function extractPdfText(
  filePath: string,
  options?: { startPage?: number; endPage?: number; timeoutMs?: number },
): Promise<ExtractedDocumentContent> {
  const timeout = options?.timeoutMs ?? 20_000;
  let pageCount: number | undefined;

  try {
    const { stdout: infoOut } = await execFileAsync('pdfinfo', [filePath], {
      timeout: 8_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const match = infoOut.match(/^Pages:\s+(\d+)/m);
    if (match) {
      pageCount = parseInt(match[1], 10);
    }
  } catch {
    // pdfinfo opcional; segue para pdftotext
  }

  const args: string[] = ['-layout', '-enc', 'UTF-8'];
  if (options?.startPage && options.startPage >= 1) {
    args.push('-f', String(options.startPage));
  }
  if (options?.endPage && options.endPage >= 1) {
    args.push('-l', String(options.endPage));
  }
  args.push(filePath, '-');

  try {
    const { stdout } = await execFileAsync('pdftotext', args, {
      timeout,
      maxBuffer: 32 * 1024 * 1024,
    });
    const cleaned = stdout.replace(/\r\n/g, '\n').trim();
    return {
      ok: true,
      format: 'pdf',
      text: cleaned,
      pageCount,
      isScannedOrEmptyPdf: cleaned.length === 0,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      format: 'pdf',
      text: '',
      pageCount,
      error: `Falha ao extrair texto do PDF via pdftotext: ${msg}`,
    };
  }
}

export async function extractOfficeText(
  filePath: string,
  format: 'xlsx' | 'docx',
  timeoutMs = 20_000,
): Promise<ExtractedDocumentContent> {
  try {
    const { stdout } = await execFileAsync(
      'python3',
      ['-c', PYTHON_OFFICE_EXTRACTOR, format, filePath],
      {
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
      },
    );
    return {
      ok: true,
      format,
      text: stdout.replace(/\r\n/g, '\n').trim(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      format,
      text: '',
      error: `Falha ao extrair conteúdo de ${format.toUpperCase()}: ${msg}`,
    };
  }
}

export async function extractStructuredBinaryDocument(
  filePath: string,
  options?: { startPage?: number; endPage?: number; timeoutMs?: number },
): Promise<ExtractedDocumentContent | null> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') {
    return extractPdfText(filePath, options);
  }
  if (ext === '.xlsx') {
    return extractOfficeText(filePath, 'xlsx', options?.timeoutMs);
  }
  if (ext === '.docx') {
    return extractOfficeText(filePath, 'docx', options?.timeoutMs);
  }
  return null;
}
