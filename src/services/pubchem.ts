import type { MoleculeAtom, MoleculeBond, MoleculeRecord } from '../types/molecule';
import {
  buildPubChemSearchPlan,
  resolveCompoundDisplayNamePt,
  resolvePortugueseTermViaWikipedia,
  stripAccents,
  translatePubChemDescriptionToPtBr,
} from './ptBrTranslator';

export interface ExampleLigand {
  query: string;
  label: string;
  subtitle: string;
}

export const EXAMPLE_LIGANDS: ExampleLigand[] = [
  {
    query: 'isoniazida',
    label: 'Isoniazida',
    subtitle: 'Fármaco antimicobacteriano (CID 3767)',
  },
];

export class PubChemFetchError extends Error {
  public readonly code: 'INVALID_QUERY' | 'NOT_FOUND' | 'NO_3D' | 'NETWORK_CORS';
  constructor(
    message: string,
    code: 'INVALID_QUERY' | 'NOT_FOUND' | 'NO_3D' | 'NETWORK_CORS'
  ) {
    super(message);
    this.name = 'PubChemFetchError';
    this.code = code;
  }
}

interface PubChemPropertyRow {
  CID: number;
  Title?: string;
  MolecularFormula?: string;
  MolecularWeight?: string;
  CanonicalSMILES?: string;
  ConnectivitySMILES?: string;
  IsomericSMILES?: string;
  IUPACName?: string;
  InChIKey?: string;
}

function computeBounds(atoms: MoleculeAtom[]): {
  size: [number, number, number];
  center: [number, number, number];
} {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const a of atoms) {
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.z < minZ) minZ = a.z;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    if (a.z > maxZ) maxZ = a.z;
  }
  return {
    size: [maxX - minX, maxY - minY, maxZ - minZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
  };
}

export function parseSdfV2000(sdfText: string): {
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
  has3dCoords: boolean;
} {
  const lines = sdfText.split(/\r?\n/);
  if (lines.length < 5) {
    throw new Error('Arquivo SDF inválido ou incompleto.');
  }

  // Find counts line (ends with V2000 or V3000)
  let countsIdx = 3;
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    if (/V2000|V3000/i.test(lines[i])) {
      countsIdx = i;
      break;
    }
  }

  const countsLine = lines[countsIdx] ?? '';
  if (/V3000/i.test(countsLine)) {
    throw new Error('Formato SDF V3000 ainda não suportado; utilize V2000.');
  }

  const atomCount = parseInt(countsLine.slice(0, 3).trim(), 10);
  const bondCount = parseInt(countsLine.slice(3, 6).trim(), 10);
  if (!Number.isFinite(atomCount) || atomCount <= 0) {
    throw new Error('Nenhum átomo encontrado no bloco SDF.');
  }

  const atoms: MoleculeAtom[] = [];
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < atomCount; i++) {
    const line = lines[countsIdx + 1 + i] ?? '';
    const x = parseFloat(line.slice(0, 10));
    const y = parseFloat(line.slice(10, 20));
    const z = parseFloat(line.slice(20, 30));
    const element = line.slice(31, 34).trim().toUpperCase();
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    atoms.push({ index: atoms.length, element: element || 'C', x, y, z });
  }

  const bonds: MoleculeBond[] = [];
  const bondStart = countsIdx + 1 + atomCount;
  if (Number.isFinite(bondCount) && bondCount > 0) {
    for (let i = 0; i < bondCount; i++) {
      const line = lines[bondStart + i] ?? '';
      const a1 = parseInt(line.slice(0, 3).trim(), 10) - 1;
      const a2 = parseInt(line.slice(3, 6).trim(), 10) - 1;
      const order = parseInt(line.slice(6, 9).trim(), 10) || 1;
      if (a1 >= 0 && a2 >= 0 && a1 < atoms.length && a2 < atoms.length) {
        bonds.push({ atom1: a1, atom2: a2, order });
      }
    }
  }

  const has3dCoords = Math.abs(maxZ - minZ) > 0.05;
  return { atoms, bonds, has3dCoords };
}

function tokenizeCifSimple(content: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const n = content.length;
  while (i < n) {
    const ch = content[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '#') {
      while (i < n && content[i] !== '\n') i++;
      continue;
    }
    if (ch === ';' && (i === 0 || content[i - 1] === '\n')) {
      i++;
      const start = i;
      while (i < n && !(content[i] === '\n' && content[i + 1] === ';')) i++;
      tokens.push(content.slice(start, i).trim());
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const q = ch;
      i++;
      const start = i;
      while (i < n && !(content[i] === q && (i + 1 >= n || /\s/.test(content[i + 1])))) {
        i++;
      }
      tokens.push(content.slice(start, i));
      i++;
      continue;
    }
    const start = i;
    while (i < n && !/\s/.test(content[i])) i++;
    tokens.push(content.slice(start, i));
  }
  return tokens;
}

function parseChemCompCif(cifText: string): {
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
} {
  const tokens = tokenizeCifSimple(cifText);
  const atoms: MoleculeAtom[] = [];
  const atomIdToIdx = new Map<string, number>();
  const bonds: MoleculeBond[] = [];

  let i = 0;
  const n = tokens.length;
  while (i < n) {
    if (tokens[i] === 'loop_') {
      i++;
      const headers: string[] = [];
      while (i < n && tokens[i].startsWith('_')) {
        headers.push(tokens[i]);
        i++;
      }
      const cols = headers.length;
      if (cols === 0) continue;
      const colMap = new Map<string, number>();
      headers.forEach((h, idx) => colMap.set(h, idx));

      const isAtom = headers[0].startsWith('_chem_comp_atom.');
      const isBond = headers[0].startsWith('_chem_comp_bond.');

      while (i < n) {
        const t = tokens[i];
        if (
          t === 'loop_' ||
          t.startsWith('_') ||
          t.startsWith('data_') ||
          t.startsWith('#')
        ) {
          break;
        }
        if (i + cols > n) break;

        if (isAtom) {
          const atomId = tokens[i + (colMap.get('_chem_comp_atom.atom_id') ?? -1)] ?? '';
          const elem = (
            tokens[i + (colMap.get('_chem_comp_atom.type_symbol') ?? -1)] ?? 'C'
          ).toUpperCase();
          const mx = parseFloat(
            tokens[i + (colMap.get('_chem_comp_atom.model_Cartn_x') ?? -1)] ?? ''
          );
          const my = parseFloat(
            tokens[i + (colMap.get('_chem_comp_atom.model_Cartn_y') ?? -1)] ?? ''
          );
          const mz = parseFloat(
            tokens[i + (colMap.get('_chem_comp_atom.model_Cartn_z') ?? -1)] ?? ''
          );

          if (atomId && Number.isFinite(mx) && Number.isFinite(my) && Number.isFinite(mz)) {
            atomIdToIdx.set(atomId, atoms.length);
            atoms.push({ index: atoms.length, element: elem, x: mx, y: my, z: mz });
          }
        } else if (isBond) {
          const id1 = tokens[i + (colMap.get('_chem_comp_bond.atom_id_1') ?? -1)] ?? '';
          const id2 = tokens[i + (colMap.get('_chem_comp_bond.atom_id_2') ?? -1)] ?? '';
          const ordStr =
            tokens[i + (colMap.get('_chem_comp_bond.value_order') ?? -1)] ?? 'SING';
          const a1 = atomIdToIdx.get(id1);
          const a2 = atomIdToIdx.get(id2);
          if (a1 !== undefined && a2 !== undefined) {
            const order = ordStr.startsWith('DOUB') ? 2 : ordStr.startsWith('TRIP') ? 3 : 1;
            bonds.push({ atom1: a1, atom2: a2, order });
          }
        }

        i += cols;
      }
      continue;
    }
    i++;
  }

  return { atoms, bonds };
}

async function fetchRcsbCcdByInchiKey(inChiKey: string): Promise<{
  ccdId: string;
  cifUrl: string;
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
} | null> {
  if (!inChiKey) return null;
  try {
    const searchRes = await fetch('https://search.rcsb.org/rcsbsearch/v2/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: {
          type: 'terminal',
          service: 'text_chem',
          parameters: {
            attribute: 'rcsb_chem_comp_descriptor.InChIKey',
            operator: 'exact_match',
            value: inChiKey,
          },
        },
        return_type: 'mol_definition',
      }),
    });
    if (!searchRes.ok) return null;
    const searchJson = await searchRes.json();
    const ccdId: string | undefined = searchJson?.result_set?.[0]?.identifier;
    if (!ccdId) return null;

    const cifUrl = `https://files.rcsb.org/ligands/download/${encodeURIComponent(ccdId)}.cif`;
    const cifRes = await fetch(cifUrl);
    if (!cifRes.ok) return null;
    const cifText = await cifRes.text();
    const parsed = parseChemCompCif(cifText);
    if (parsed.atoms.length === 0) return null;

    // Verify coordinates aren't all zero
    const bounds = computeBounds(parsed.atoms);
    if (Math.max(...bounds.size) < 0.5) return null;

    return { ccdId, cifUrl, ...parsed };
  } catch {
    return null;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&apos;/g, "'");
}

function extractFirstSentence(text: string): string {
  const cleaned = decodeHtmlEntities(text).replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const match = cleaned.match(/^(.{12,}?[.!?])(?=\s+[A-Z0-9(]|$)/);
  if (match && match[1].length <= 220) {
    return match[1];
  }
  if (cleaned.length <= 200) return cleaned;
  const truncated = cleaned.slice(0, 197).replace(/\s+\S*$/, '');
  return `${truncated}...`;
}

interface PugViewInfoItem {
  Name?: string;
  Description?: string;
  Value?: {
    StringWithMarkup?: Array<{ String?: string }>;
  };
}

interface PugViewSection {
  TOCHeading?: string;
  Information?: PugViewInfoItem[];
  Section?: PugViewSection[];
}

function collectRecordDescriptionInfos(
  sections: PugViewSection[] | undefined
): PugViewInfoItem[] {
  if (!sections) return [];
  const collected: PugViewInfoItem[] = [];
  for (const sec of sections) {
    if (sec.TOCHeading === 'Record Description' && Array.isArray(sec.Information)) {
      collected.push(...sec.Information);
    }
    if (Array.isArray(sec.Section)) {
      collected.push(...collectRecordDescriptionInfos(sec.Section));
    }
  }
  return collected;
}

function pickBestShortDescription(infos: PugViewInfoItem[]): string | null {
  const candidates: Array<{ score: number; text: string }> = [];

  for (const inf of infos) {
    if (inf.Name === 'See Also') continue;
    const raw = (inf.Value?.StringWithMarkup ?? [])
      .map((s) => s.String ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) continue;

    const desc = (inf.Description ?? '').trim();
    const text = extractFirstSentence(raw);
    if (!text) continue;

    let score = 0;
    if (desc === 'FDA Pharmacology Summary') {
      score += 100;
    } else if (
      desc === '' &&
      !/has been reported in|metabolite found in|can cause .* toxicity|^See also:/i.test(raw)
    ) {
      score += 60;
    } else if (desc === 'Ontology Summary' && !/can cause .* toxicity/i.test(raw)) {
      score += 45;
    } else if (desc === 'LiverTox Summary') {
      score += 30;
    } else if (desc === 'Physical Description') {
      score += 20;
    } else if (/has been reported in|metabolite found in/i.test(raw)) {
      score += 5;
    } else {
      score += 25;
    }

    if (text.length >= 20 && text.length <= 140) score += 15;
    else if (text.length > 180) score -= 10;

    candidates.push({ score, text });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.text ?? null;
}

async function fetchPubChemShortDescription(cid: number): Promise<string | null> {
  try {
    const viewUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${cid}/JSON?heading=Record+Description`;
    const viewRes = await fetch(viewUrl);
    if (viewRes.ok) {
      const viewJson = await viewRes.json();
      const infos = collectRecordDescriptionInfos(viewJson?.Record?.Section);
      const best = pickBestShortDescription(infos);
      if (best) return best;
    }
  } catch {
    // Fallback to PUG REST description endpoint
  }

  try {
    const descUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/description/JSON`;
    const descRes = await fetch(descUrl);
    if (descRes.ok) {
      const descJson = await descRes.json();
      const list: Array<{ Description?: string }> =
        descJson?.InformationList?.Information ?? [];
      for (const item of list) {
        if (item.Description) {
          const short = extractFirstSentence(item.Description);
          if (short) return short;
        }
      }
    }
  } catch {
    // Ignore optional description failures
  }

  return null;
}

async function fetchPubChemPropertiesByNamespace(
  namespace: string
): Promise<{ status: number; row?: PubChemPropertyRow }> {
  const propsUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${namespace}/property/Title,MolecularFormula,MolecularWeight,CanonicalSMILES,IUPACName,InChIKey/JSON`;
  let propRes: Response;
  try {
    propRes = await fetch(propsUrl);
  } catch {
    throw new PubChemFetchError(
      'Falha de conexão ou bloqueio de CORS ao consultar o PubChem. Você pode importar manualmente um arquivo .SDF/.MOL 3D.',
      'NETWORK_CORS'
    );
  }

  if (propRes.status === 404) {
    return { status: 404 };
  }

  if (!propRes.ok) {
    throw new PubChemFetchError(
      `A API do PubChem retornou erro HTTP ${propRes.status}. Tente novamente em instantes.`,
      'NETWORK_CORS'
    );
  }

  const propJson = await propRes.json();
  const row: PubChemPropertyRow | undefined = propJson?.PropertyTable?.Properties?.[0];
  return { status: 200, row };
}

export async function fetchPubChemLigand(rawQuery: string): Promise<MoleculeRecord> {
  const query = rawQuery.trim();
  if (!query) {
    throw new PubChemFetchError(
      'Informe um código CID (ex.: 6249) ou nome da molécula em português ou inglês (ex.: aspirina, cafeína, ampicillin).',
      'INVALID_QUERY'
    );
  }

  const isNumericCid = /^\d+$/.test(query);
  let resolvedRow: PubChemPropertyRow | undefined;
  let interpretedQueryEn: string | null = null;
  let hintedPtName: string | null = null;

  if (isNumericCid) {
    const res = await fetchPubChemPropertiesByNamespace(`cid/${encodeURIComponent(query)}`);
    resolvedRow = res.row;
  } else {
    const plan = buildPubChemSearchPlan(query);
    hintedPtName = plan.matchedDictEntry?.pt ?? null;

    for (const candidate of plan.directCandidates) {
      const res = await fetchPubChemPropertiesByNamespace(
        `name/${encodeURIComponent(candidate)}`
      );
      if (res.status === 200 && res.row?.CID) {
        resolvedRow = res.row;
        if (stripAccents(candidate).toLowerCase() !== stripAccents(query).toLowerCase()) {
          interpretedQueryEn = candidate;
        }
        break;
      }
    }

    // Fallback via Wikipédia PT + Wikidata caso o termo popular/científico não esteja no índice direto do PubChem
    if (!resolvedRow) {
      const wpMatch = await resolvePortugueseTermViaWikipedia(query);
      if (wpMatch?.cid) {
        const res = await fetchPubChemPropertiesByNamespace(`cid/${wpMatch.cid}`);
        if (res.status === 200 && res.row?.CID) {
          resolvedRow = res.row;
          interpretedQueryEn = wpMatch.englishName || `CID ${wpMatch.cid}`;
          hintedPtName = wpMatch.ptTitle ?? hintedPtName;
        }
      }
      if (!resolvedRow && wpMatch?.englishName) {
        const res = await fetchPubChemPropertiesByNamespace(
          `name/${encodeURIComponent(wpMatch.englishName)}`
        );
        if (res.status === 200 && res.row?.CID) {
          resolvedRow = res.row;
          interpretedQueryEn = wpMatch.englishName;
          hintedPtName = wpMatch.ptTitle ?? hintedPtName;
        }
      }
    }
  }

  if (!resolvedRow || !resolvedRow.CID) {
    throw new PubChemFetchError(
      `Composto "${query}" não encontrado no PubChem. Tente outro sinônimo popular, nome científico ou código CID numérico.`,
      'NOT_FOUND'
    );
  }

  const row = resolvedRow;
  const cid = row.CID;
  // REGRA FUNDAMENTAL: Dados químicos preservados rigorosamente idênticos aos retornados pelo PubChem
  const inChiKey = row.InChIKey ?? '';
  const canonicalSmiles =
    row.CanonicalSMILES ?? row.ConnectivitySMILES ?? row.IsomericSMILES ?? '';
  const officialTitle = row.Title || query;
  const namePt = resolveCompoundDisplayNamePt(officialTitle, hintedPtName);

  // Busca descrição resumida e a traduz para PT-BR em paralelo com a obtenção das coordenadas 3D
  const shortDescriptionPromise = fetchPubChemShortDescription(cid).then(
    async (enDesc) => {
      if (!enDesc) return { pt: null, en: null };
      const ptDesc = await translatePubChemDescriptionToPtBr(enDesc);
      return { pt: ptDesc || enDesc, en: enDesc };
    }
  );

  // Passo 1: Tenta obter o confôrmero 3D diretamente do PubChem
  const sdf3dUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/SDF?record_type=3d`;
  try {
    const sdfRes = await fetch(sdf3dUrl);
    if (sdfRes.ok) {
      const sdfText = await sdfRes.text();
      const parsed = parseSdfV2000(sdfText);
      if (parsed.atoms.length > 0 && parsed.has3dCoords) {
        const desc = await shortDescriptionPromise;
        return {
          cid,
          ccdId: null,
          name: officialTitle,
          namePt,
          interpretedQueryEn,
          molecularFormula: row.MolecularFormula || 'Não informada',
          molecularWeight: row.MolecularWeight ? `${row.MolecularWeight} g/mol` : 'Não informada',
          canonicalSmiles,
          iupacName: row.IUPACName || 'Não informado',
          inChiKey,
          shortDescription: desc.pt,
          shortDescriptionEn: desc.en,
          sourceLabel: 'PubChem PUG REST (Confôrmero 3D)',
          coordinateSourceUrl: sdf3dUrl,
          atoms: parsed.atoms,
          bonds: parsed.bonds,
          boundsAngstrom: computeBounds(parsed.atoms),
        };
      }
    }
  } catch {
    // Segue para verificação via RCSB CCD
  }

  // Passo 2: Ligantes grandes (como Rifampicina) frequentemente não possuem confôrmero 3D OMEGA no PubChem;
  // busca coordenadas cristalográficas reais via InChIKey exato no RCSB CCD
  const [rcsbMatch, desc] = await Promise.all([
    fetchRcsbCcdByInchiKey(inChiKey),
    shortDescriptionPromise,
  ]);
  if (rcsbMatch) {
    return {
      cid,
      ccdId: rcsbMatch.ccdId,
      name: officialTitle,
      namePt,
      interpretedQueryEn,
      molecularFormula: row.MolecularFormula || 'Não informada',
      molecularWeight: row.MolecularWeight ? `${row.MolecularWeight} g/mol` : 'Não informada',
      canonicalSmiles,
      iupacName: row.IUPACName || 'Não informado',
      inChiKey,
      shortDescription: desc.pt,
      shortDescriptionEn: desc.en,
      sourceLabel: `PubChem CID ${cid} + Coordenadas 3D experimentais RCSB CCD (${rcsbMatch.ccdId})`,
      coordinateSourceUrl: rcsbMatch.cifUrl,
      atoms: rcsbMatch.atoms,
      bonds: rcsbMatch.bonds,
      boundsAngstrom: computeBounds(rcsbMatch.atoms),
    };
  }

  throw new PubChemFetchError(
    `O composto "${namePt || officialTitle}" (CID ${cid}) foi localizado no PubChem, mas não possui coordenadas 3D pré-computadas no PubChem nem no RCSB CCD (compostos iônicos ou moléculas muito grandes podem possuir apenas estrutura 2D). Importe um arquivo .SDF/.MOL 3D manualmente.`,
    'NO_3D'
  );
}

export function parseManualLigandSdf(content: string, filename: string): MoleculeRecord {
  const parsed = parseSdfV2000(content);
  if (!parsed.has3dCoords) {
    throw new Error(
      `O arquivo "${filename}" contém coordenadas planas (2D, Z = 0). Para impressão 3D é necessário um arquivo SDF/MOL com coordenadas tridimensionais.`
    );
  }
  const titleLine = content.split(/\r?\n/)[0]?.trim();
  const baseName = filename.replace(/\.(sdf|mol)$/i, '');
  return {
    cid: null,
    ccdId: null,
    name: titleLine && titleLine.length > 0 ? titleLine : baseName,
    namePt: null,
    interpretedQueryEn: null,
    molecularFormula: 'Arquivo local',
    molecularWeight: 'Não informada',
    canonicalSmiles: '',
    iupacName: 'Importado manualmente',
    inChiKey: '',
    shortDescription: null,
    shortDescriptionEn: null,
    sourceLabel: 'Arquivo SDF/MOL 3D local',
    coordinateSourceUrl: `Arquivo local: ${filename}`,
    atoms: parsed.atoms,
    bonds: parsed.bonds,
    boundsAngstrom: computeBounds(parsed.atoms),
  };
}
