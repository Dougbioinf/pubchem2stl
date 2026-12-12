/**
 * Camada de tradução e interpretação em Português (Brasil) entre a API do PubChem e a interface.
 *
 * REGRA FUNDAMENTAL:
 * Fórmulas moleculares, SMILES, InChI, InChIKey, identificadores CID, nomes IUPAC e
 * coordenadas 2D/3D nunca são traduzidos, modificados ou reformatados.
 */

export interface ChemicalDictionaryEntry {
  pt: string;
  en: string;
  aliases: string[];
}

const CHEMICAL_DICTIONARY: ChemicalDictionaryEntry[] = [
  // Fármacos comuns e antimicrobianos
  { pt: 'Isoniazida', en: 'Isoniazid', aliases: ['isoniazida', 'hidrazida do acido isonicotinico'] },
  { pt: 'Rifampicina', en: 'Rifampicin', aliases: ['rifampicina', 'rifampin'] },
  { pt: 'Etambutol', en: 'Ethambutol', aliases: ['etambutol'] },
  { pt: 'Pirazinamida', en: 'Pyrazinamide', aliases: ['pirazinamida'] },
  { pt: 'Ampicilina', en: 'Ampicillin', aliases: ['ampicilina'] },
  { pt: 'Amoxicilina', en: 'Amoxicillin', aliases: ['amoxicilina'] },
  { pt: 'Penicilina G', en: 'Penicillin G', aliases: ['penicilina', 'penicilina g', 'benzilpenicilina'] },
  { pt: 'Azitromicina', en: 'Azithromycin', aliases: ['azitromicina'] },
  { pt: 'Cefalexina', en: 'Cephalexin', aliases: ['cefalexina'] },
  { pt: 'Ciprofloxacino', en: 'Ciprofloxacin', aliases: ['ciprofloxacino', 'ciprofloxacina'] },
  { pt: 'Tetraciclina', en: 'Tetracycline', aliases: ['tetraciclina'] },
  { pt: 'Doxiciclina', en: 'Doxycycline', aliases: ['doxiciclina'] },
  { pt: 'Cloranfenicol', en: 'Chloramphenicol', aliases: ['cloranfenicol'] },
  { pt: 'Metronidazol', en: 'Metronidazole', aliases: ['metronidazol'] },
  { pt: 'Fluconazol', en: 'Fluconazole', aliases: ['fluconazol'] },
  { pt: 'Aciclovir', en: 'Acyclovir', aliases: ['aciclovir'] },
  { pt: 'Oseltamivir', en: 'Oseltamivir', aliases: ['oseltamivir', 'tamiflu'] },
  { pt: 'Cloroquina', en: 'Chloroquine', aliases: ['cloroquina'] },
  { pt: 'Hidroxicloroquina', en: 'Hydroxychloroquine', aliases: ['hidroxicloroquina'] },
  { pt: 'Ivermectina', en: 'Ivermectin', aliases: ['ivermectina'] },

  // Analgésicos, anti-inflamatórios e medicamentos populares no Brasil
  { pt: 'Dipirona (Metamizol)', en: 'Metamizole', aliases: ['dipirona', 'dipirona sodica', 'novalgina', 'metamizol'] },
  { pt: 'Paracetamol (Acetaminofeno)', en: 'Acetaminophen', aliases: ['paracetamol', 'acetaminofeno', 'tylenol'] },
  { pt: 'Aspirina (Ácido acetilsalicílico)', en: 'Aspirin', aliases: ['aspirina', 'aas', 'acido acetilsalicilico'] },
  { pt: 'Ibuprofeno', en: 'Ibuprofen', aliases: ['ibuprofeno', 'advil'] },
  { pt: 'Diclofenaco', en: 'Diclofenac', aliases: ['diclofenaco'] },
  { pt: 'Naproxeno', en: 'Naproxen', aliases: ['naproxeno'] },
  { pt: 'Nimesulida', en: 'Nimesulide', aliases: ['nimesulida'] },
  { pt: 'Cetoprofeno', en: 'Ketoprofen', aliases: ['cetoprofeno'] },
  { pt: 'Meloxicam', en: 'Meloxicam', aliases: ['meloxicam'] },
  { pt: 'Omeprazol', en: 'Omeprazole', aliases: ['omeprazol'] },
  { pt: 'Pantoprazol', en: 'Pantoprazole', aliases: ['pantoprazol'] },
  { pt: 'Metformina', en: 'Metformin', aliases: ['metformina'] },
  { pt: 'Losartana', en: 'Losartan', aliases: ['losartana', 'losartan'] },
  { pt: 'Enalapril', en: 'Enalapril', aliases: ['enalapril'] },
  { pt: 'Captopril', en: 'Captopril', aliases: ['captopril'] },
  { pt: 'Atenolol', en: 'Atenolol', aliases: ['atenolol'] },
  { pt: 'Propranolol', en: 'Propranolol', aliases: ['propranolol'] },
  { pt: 'Sinvastatina', en: 'Simvastatin', aliases: ['sinvastatina'] },
  { pt: 'Atorvastatina', en: 'Atorvastatin', aliases: ['atorvastatina'] },
  { pt: 'Fluoxetina', en: 'Fluoxetine', aliases: ['fluoxetina', 'prozac'] },
  { pt: 'Sertralina', en: 'Sertraline', aliases: ['sertralina'] },
  { pt: 'Diazepam', en: 'Diazepam', aliases: ['diazepam'] },
  { pt: 'Clonazepam', en: 'Clonazepam', aliases: ['clonazepam', 'rivotril'] },
  { pt: 'Alprazolam', en: 'Alprazolam', aliases: ['alprazolam'] },
  { pt: 'Loratadina', en: 'Loratadine', aliases: ['loratadina'] },
  { pt: 'Prednisona', en: 'Prednisone', aliases: ['prednisona'] },
  { pt: 'Dexametasona', en: 'Dexamethasone', aliases: ['dexametasona'] },
  { pt: 'Morfina', en: 'Morphine', aliases: ['morfina'] },
  { pt: 'Codeína', en: 'Codeine', aliases: ['codeina'] },
  { pt: 'Tramadol', en: 'Tramadol', aliases: ['tramadol'] },
  { pt: 'Lidocaína', en: 'Lidocaine', aliases: ['lidocaina'] },

  // Alcaloides, estimulantes e compostos naturais conhecidos
  { pt: 'Cafeína', en: 'Caffeine', aliases: ['cafeina'] },
  { pt: 'Nicotina', en: 'Nicotine', aliases: ['nicotina'] },
  { pt: 'Teobromina', en: 'Theobromine', aliases: ['teobromina'] },
  { pt: 'Canabidiol (CBD)', en: 'Cannabidiol', aliases: ['canabidiol', 'cbd'] },
  { pt: 'Tetrahidrocanabinol (THC)', en: 'Tetrahydrocannabinol', aliases: ['tetrahidrocanabinol', 'thc'] },
  { pt: 'Quinina', en: 'Quinine', aliases: ['quinina'] },
  { pt: 'Atropina', en: 'Atropine', aliases: ['atropina'] },
  { pt: 'Capsaicina', en: 'Capsaicin', aliases: ['capsaicina'] },
  { pt: 'Mentol', en: 'Menthol', aliases: ['mentol'] },
  { pt: 'Vanilina', en: 'Vanillin', aliases: ['vanilina'] },
  { pt: 'Eugenol', en: 'Eugenol', aliases: ['eugenol'] },
  { pt: 'Limoneno', en: 'Limonene', aliases: ['limoneno'] },
  { pt: 'Curcumina', en: 'Curcumin', aliases: ['curcumina'] },
  { pt: 'Resveratrol', en: 'Resveratrol', aliases: ['resveratrol'] },
  { pt: 'Quercetina', en: 'Quercetin', aliases: ['quercetina'] },

  // Neurotransmissores e hormônios
  { pt: 'Dopamina', en: 'Dopamine', aliases: ['dopamina'] },
  { pt: 'Serotonina', en: 'Serotonin', aliases: ['serotonina'] },
  { pt: 'Adrenalina (Epinefrina)', en: 'Epinephrine', aliases: ['adrenalina', 'epinefrina'] },
  { pt: 'Noradrenalina (Norepinefrina)', en: 'Norepinephrine', aliases: ['noradrenalina', 'norepinefrina'] },
  { pt: 'Melatonina', en: 'Melatonin', aliases: ['melatonina'] },
  { pt: 'Histamina', en: 'Histamine', aliases: ['histamina'] },
  { pt: 'Acetilcolina', en: 'Acetylcholine', aliases: ['acetilcolina'] },
  { pt: 'GABA (Ácido gama-aminobutírico)', en: 'Gamma-aminobutyric acid', aliases: ['gaba', 'acido gama-aminobutirico', 'acido gama aminobutirico'] },
  { pt: 'Glutamato', en: 'Glutamic acid', aliases: ['glutamato', 'acido glutamico'] },
  { pt: 'Testosterona', en: 'Testosterone', aliases: ['testosterona'] },
  { pt: 'Estradiol', en: 'Estradiol', aliases: ['estradiol'] },
  { pt: 'Progesterona', en: 'Progesterone', aliases: ['progesterona'] },
  { pt: 'Cortisol (Hidrocortisona)', en: 'Hydrocortisone', aliases: ['cortisol', 'hidrocortisona'] },
  { pt: 'Tiroxina (T4)', en: 'Thyroxine', aliases: ['tiroxina', 't4'] },

  // Vitaminas
  { pt: 'Vitamina A (Retinol)', en: 'Retinol', aliases: ['vitamina a', 'retinol'] },
  { pt: 'Vitamina B1 (Tiamina)', en: 'Thiamine', aliases: ['vitamina b1', 'tiamina'] },
  { pt: 'Vitamina B2 (Riboflavina)', en: 'Riboflavin', aliases: ['vitamina b2', 'riboflavina'] },
  { pt: 'Vitamina B3 (Niacina)', en: 'Niacin', aliases: ['vitamina b3', 'niacina', 'acido nicotinico'] },
  { pt: 'Vitamina B6 (Piridoxina)', en: 'Pyridoxine', aliases: ['vitamina b6', 'piridoxina'] },
  { pt: 'Vitamina B9 (Ácido fólico)', en: 'Folic acid', aliases: ['vitamina b9', 'acido folico', 'folato'] },
  { pt: 'Vitamina B12 (Cianocobalamina)', en: 'Cyanocobalamin', aliases: ['vitamina b12', 'cobalamina', 'cianocobalamina'] },
  { pt: 'Vitamina C (Ácido ascórbico)', en: 'Ascorbic acid', aliases: ['vitamina c', 'acido ascorbico'] },
  { pt: 'Vitamina D3 (Colecalciferol)', en: 'Cholecalciferol', aliases: ['vitamina d', 'vitamina d3', 'colecalciferol'] },
  { pt: 'Vitamina E (Alfa-tocoferol)', en: 'Alpha-tocopherol', aliases: ['vitamina e', 'tocoferol', 'alfa-tocoferol'] },
  { pt: 'Vitamina K1 (Filoquinona)', en: 'Phylloquinone', aliases: ['vitamina k', 'vitamina k1', 'filoquinona'] },

  // Açúcares, lipídios, nucleotídeos, bases e aminoácidos
  { pt: 'Glicose', en: 'Glucose', aliases: ['glicose', 'dextrose', 'd-glicose'] },
  { pt: 'Frutose', en: 'Fructose', aliases: ['frutose'] },
  { pt: 'Galactose', en: 'Galactose', aliases: ['galactose'] },
  { pt: 'Sacarose (Açúcar de cana)', en: 'Sucrose', aliases: ['sacarose', 'acucar', 'acucar de cana', 'acucar comum'] },
  { pt: 'Lactose', en: 'Lactose', aliases: ['lactose', 'acucar do leite'] },
  { pt: 'Maltose', en: 'Maltose', aliases: ['maltose'] },
  { pt: 'Ribose', en: 'Ribose', aliases: ['ribose'] },
  { pt: 'Desoxirribose', en: 'Deoxyribose', aliases: ['desoxirribose'] },
  { pt: 'Colesterol', en: 'Cholesterol', aliases: ['colesterol'] },
  { pt: 'Trifosfato de adenosina (ATP)', en: 'Adenosine triphosphate', aliases: ['atp', 'trifosfato de adenosina', 'adenosina trifosfato'] },
  { pt: 'Difosfato de adenosina (ADP)', en: 'Adenosine diphosphate', aliases: ['adp', 'difosfato de adenosina', 'adenosina difosfato'] },
  { pt: 'Monofosfato de adenosina (AMP)', en: 'Adenosine monophosphate', aliases: ['amp', 'monofosfato de adenosina'] },
  { pt: 'Adenina', en: 'Adenine', aliases: ['adenina'] },
  { pt: 'Guanina', en: 'Guanine', aliases: ['guanina'] },
  { pt: 'Citosina', en: 'Cytosine', aliases: ['citosina'] },
  { pt: 'Timina', en: 'Thymine', aliases: ['timina'] },
  { pt: 'Uracila', en: 'Uracil', aliases: ['uracila'] },
  { pt: 'Heme', en: 'Heme', aliases: ['heme', 'grupo heme'] },
  { pt: 'Clorofila A', en: 'Chlorophyll a', aliases: ['clorofila', 'clorofila a'] },
  { pt: 'Alanina', en: 'Alanine', aliases: ['alanina'] },
  { pt: 'Arginina', en: 'Arginine', aliases: ['arginina'] },
  { pt: 'Asparagina', en: 'Asparagine', aliases: ['asparagina'] },
  { pt: 'Ácido aspártico', en: 'Aspartic acid', aliases: ['acido aspartico', 'aspartato'] },
  { pt: 'Cisteína', en: 'Cysteine', aliases: ['cisteina'] },
  { pt: 'Glutamina', en: 'Glutamine', aliases: ['glutamina'] },
  { pt: 'Glicina', en: 'Glycine', aliases: ['glicina'] },
  { pt: 'Histidina', en: 'Histidine', aliases: ['histidina'] },
  { pt: 'Isoleucina', en: 'Isoleucine', aliases: ['isoleucina'] },
  { pt: 'Leucina', en: 'Leucine', aliases: ['leucina'] },
  { pt: 'Lisina', en: 'Lysine', aliases: ['lisina'] },
  { pt: 'Metionina', en: 'Methionine', aliases: ['metionina'] },
  { pt: 'Fenilalanina', en: 'Phenylalanine', aliases: ['fenilalanina'] },
  { pt: 'Prolina', en: 'Proline', aliases: ['prolina'] },
  { pt: 'Serina', en: 'Serine', aliases: ['serina'] },
  { pt: 'Treonina', en: 'Threonine', aliases: ['treonina'] },
  { pt: 'Triptofano', en: 'Tryptophan', aliases: ['triptofano'] },
  { pt: 'Tirosina', en: 'Tyrosine', aliases: ['tirosina'] },
  { pt: 'Valina', en: 'Valine', aliases: ['valina'] },

  // Substâncias populares, ácidos, bases, sais e solventes do cotidiano/laboratório
  { pt: 'Água', en: 'Water', aliases: ['agua'] },
  { pt: 'Peróxido de hidrogênio (Água oxigenada)', en: 'Hydrogen peroxide', aliases: ['agua oxigenada', 'peroxido de hidrogenio'] },
  { pt: 'Cloreto de sódio (Sal de cozinha)', en: 'Sodium chloride', aliases: ['sal de cozinha', 'sal comum', 'sal marinho', 'cloreto de sodio'] },
  { pt: 'Bicarbonato de sódio', en: 'Sodium bicarbonate', aliases: ['bicarbonato de sodio', 'bicarbonato'] },
  { pt: 'Hidróxido de sódio (Soda cáustica)', en: 'Sodium hydroxide', aliases: ['soda caustica', 'hidroxido de sodio'] },
  { pt: 'Ácido acético (Vinagre)', en: 'Acetic acid', aliases: ['vinagre', 'acido acetico'] },
  { pt: 'Etanol (Álcool etílico)', en: 'Ethanol', aliases: ['etanol', 'alcool', 'alcool etilico'] },
  { pt: 'Metanol (Álcool metílico)', en: 'Methanol', aliases: ['metanol', 'alcool metilico'] },
  { pt: 'Isopropanol (Álcool isopropílico)', en: 'Isopropanol', aliases: ['isopropanol', 'alcool isopropilico'] },
  { pt: 'Glicerol (Glicerina)', en: 'Glycerol', aliases: ['glicerol', 'glicerina'] },
  { pt: 'Formaldeído (Formol)', en: 'Formaldehyde', aliases: ['formol', 'formaldeido'] },
  { pt: 'Acetona', en: 'Acetone', aliases: ['acetona', 'propanona'] },
  { pt: 'Amônia', en: 'Ammonia', aliases: ['amonia', 'amoniaco'] },
  { pt: 'Dióxido de carbono (Gás carbônico)', en: 'Carbon dioxide', aliases: ['gas carbonico', 'dioxido de carbono'] },
  { pt: 'Monóxido de carbono', en: 'Carbon monoxide', aliases: ['monoxido de carbono'] },
  { pt: 'Ozônio', en: 'Ozone', aliases: ['ozonio'] },
  { pt: 'Metano', en: 'Methane', aliases: ['metano'] },
  { pt: 'Etano', en: 'Ethane', aliases: ['etano'] },
  { pt: 'Propano', en: 'Propane', aliases: ['propano', 'gas de cozinha'] },
  { pt: 'Butano', en: 'Butane', aliases: ['butano'] },
  { pt: 'Etileno (Eteno)', en: 'Ethylene', aliases: ['etileno', 'eteno'] },
  { pt: 'Acetileno (Etino)', en: 'Acetylene', aliases: ['acetileno', 'etino'] },
  { pt: 'Benzeno', en: 'Benzene', aliases: ['benzeno'] },
  { pt: 'Tolueno', en: 'Toluene', aliases: ['tolueno'] },
  { pt: 'Fenol', en: 'Phenol', aliases: ['fenol'] },
  { pt: 'Anilina', en: 'Aniline', aliases: ['anilina'] },
  { pt: 'Naftaleno (Naftalina)', en: 'Naphthalene', aliases: ['naftaleno', 'naftalina'] },
  { pt: 'Antraceno', en: 'Anthracene', aliases: ['antraceno'] },
  { pt: 'Clorofórmio', en: 'Chloroform', aliases: ['cloroformio'] },
  { pt: 'Éter etílico', en: 'Diethyl ether', aliases: ['eter etilico', 'eter dietilico'] },
  { pt: 'Ureia', en: 'Urea', aliases: ['ureia'] },
  { pt: 'Ácido cítrico', en: 'Citric acid', aliases: ['acido citrico'] },
  { pt: 'Ácido lático', en: 'Lactic acid', aliases: ['acido latico'] },
  { pt: 'Ácido tartárico', en: 'Tartaric acid', aliases: ['acido tartarico'] },
  { pt: 'Ácido málico', en: 'Malic acid', aliases: ['acido malico'] },
  { pt: 'Ácido oxálico', en: 'Oxalic acid', aliases: ['acido oxalico'] },
  { pt: 'Ácido fórmico', en: 'Formic acid', aliases: ['acido formico'] },
  { pt: 'Ácido benzoico', en: 'Benzoic acid', aliases: ['acido benzoico'] },
  { pt: 'Ácido salicílico', en: 'Salicylic acid', aliases: ['acido salicilico'] },
  { pt: 'Ácido úrico', en: 'Uric acid', aliases: ['acido urico'] },
  { pt: 'Ácido sulfúrico', en: 'Sulfuric acid', aliases: ['acido sulfurico'] },
  { pt: 'Ácido clorídrico', en: 'Hydrochloric acid', aliases: ['acido cloridrico', 'acido muriatico'] },
  { pt: 'Ácido nítrico', en: 'Nitric acid', aliases: ['acido nitrico'] },
  { pt: 'Ácido fosfórico', en: 'Phosphoric acid', aliases: ['acido fosforico'] },
  { pt: 'Fenolftaleína', en: 'Phenolphthalein', aliases: ['fenolftaleina'] },
  { pt: 'Azul de metileno', en: 'Methylene blue', aliases: ['azul de metileno'] },
];

export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeLookupKey(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const ALIAS_TO_ENTRY = new Map<string, ChemicalDictionaryEntry>();
const EN_TO_ENTRY = new Map<string, ChemicalDictionaryEntry>();

for (const entry of CHEMICAL_DICTIONARY) {
  EN_TO_ENTRY.set(normalizeLookupKey(entry.en), entry);
  ALIAS_TO_ENTRY.set(normalizeLookupKey(entry.pt), entry);
  for (const alias of entry.aliases) {
    ALIAS_TO_ENTRY.set(normalizeLookupKey(alias), entry);
  }
}

// Common PubChem English synonyms that map to our PT-BR display entries
const EXTRA_EN_SYNONYMS: Record<string, string> = {
  'd-glucose': 'Glicose',
  'd-glucopyranose': 'Glicose',
  'acetylsalicylic acid': 'Aspirina (Ácido acetilsalicílico)',
  'rifampin': 'Rifampicina',
  'paracetamol': 'Paracetamol (Acetaminofeno)',
  'dipyrone': 'Dipirona (Metamizol)',
  'adrenaline': 'Adrenalina (Epinefrina)',
  'noradrenaline': 'Noradrenalina (Norepinefrina)',
  'cortisol': 'Cortisol (Hidrocortisona)',
  '2-hydroxybenzoic acid': 'Ácido salicílico',
  'ethyl alcohol': 'Etanol (Álcool etílico)',
  'methyl alcohol': 'Metanol (Álcool metílico)',
  'isopropyl alcohol': 'Isopropanol (Álcool isopropílico)',
  'vitamin c': 'Vitamina C (Ácido ascórbico)',
  'l-ascorbic acid': 'Vitamina C (Ácido ascórbico)',
};

const PT_INORGANIC_PARTS: Record<string, string> = {
  sodio: 'sodium',
  potassio: 'potassium',
  calcio: 'calcium',
  magnesio: 'magnesium',
  ferro: 'iron',
  cobre: 'copper',
  zinco: 'zinc',
  prata: 'silver',
  aluminio: 'aluminum',
  amonio: 'ammonium',
  litio: 'lithium',
  bario: 'barium',
  chumbo: 'lead',
  mercurio: 'mercury',
  hidrogenio: 'hydrogen',
  etila: 'ethyl',
  metila: 'methyl',
  propila: 'propyl',
  butila: 'butyl',
  fenila: 'phenyl',
  benzila: 'benzyl',
};

const PT_ANION_PARTS: Record<string, string> = {
  cloreto: 'chloride',
  brometo: 'bromide',
  iodeto: 'iodide',
  fluoreto: 'fluoride',
  oxido: 'oxide',
  hidroxido: 'hydroxide',
  peroxido: 'peroxide',
  sulfeto: 'sulfide',
  sulfato: 'sulfate',
  sulfito: 'sulfite',
  nitrato: 'nitrate',
  nitrito: 'nitrite',
  carbonato: 'carbonate',
  bicarbonato: 'bicarbonate',
  fosfato: 'phosphate',
  acetato: 'acetate',
  citrato: 'citrate',
  permanganato: 'permanganate',
  dicromato: 'dichromate',
  cianeto: 'cyanide',
  clorato: 'chlorate',
  hipoclorito: 'hypochlorite',
};

/**
 * Gera possíveis equivalentes morfológicos em inglês para nomes químicos em português
 * que não estejam no dicionário curado (ex.: "cloreto de cálcio", "ácido propanoico").
 */
export function generateMorphologicalEnglishCandidates(ptQuery: string): string[] {
  const norm = normalizeLookupKey(ptQuery);
  const candidates: string[] = [];

  // 1. Padrão "<ânion> de <cátion>" -> "<cation> <anion>"
  const saltMatch = norm.match(/^([a-z-]+)\s+de\s+([a-z-]+)$/);
  if (saltMatch) {
    const [, anionPt, cationPt] = saltMatch;
    const anionEn = PT_ANION_PARTS[anionPt];
    const cationEn = PT_INORGANIC_PARTS[cationPt];
    if (anionEn && cationEn) {
      candidates.push(`${cationEn} ${anionEn}`);
    }
  }

  // 2. Padrão "ácido <radical>ico / <radical>oso"
  const acidMatch = norm.match(/^acido\s+([a-z0-9,-]+?)(ico|oso)$/);
  if (acidMatch) {
    const [, stemRaw, ending] = acidMatch;
    let stem = stemRaw
      .replace(/^fosf/, 'phosph')
      .replace(/^sulf/, 'sulf')
      .replace(/^fen/, 'phen')
      .replace(/^clor/, 'chlor')
      .replace(/^ti/, 'th')
      .replace(/f/, 'ph');
    const enEnding = ending === 'ico' ? 'ic' : 'ous';
    candidates.push(`${stem}${enEnding} acid`);
    if (stem !== stemRaw) {
      candidates.push(`${stemRaw}${enEnding} acid`);
    }
  }

  // 3. Sufixos químicos gerais PT -> EN (palavra única)
  if (!norm.includes(' ')) {
    const phoneticEn = norm
      .replace(/^fen/, 'phen')
      .replace(/^fosf/, 'phosph')
      .replace(/tia/g, 'thia')
      .replace(/tio/g, 'thio');

    const rules: Array<[RegExp, string]> = [
      [/ina$/, 'ine'],
      [/eno$/, 'ene'],
      [/ano$/, 'ane'],
      [/ona$/, 'one'],
      [/ato$/, 'ate'],
      [/ito$/, 'ite'],
      [/eto$/, 'ide'],
      [/al$/, 'al'],
      [/ol$/, 'ol'],
    ];
    for (const [re, rep] of rules) {
      if (re.test(norm)) {
        candidates.push(norm.replace(re, rep));
      }
      if (phoneticEn !== norm && re.test(phoneticEn)) {
        candidates.push(phoneticEn.replace(re, rep));
      }
    }
  }

  return Array.from(new Set(candidates)).filter((c) => c !== norm);
}

export interface SearchQueryPlan {
  directCandidates: string[];
  matchedDictEntry: ChemicalDictionaryEntry | null;
}

export function buildPubChemSearchPlan(rawQuery: string): SearchQueryPlan {
  const clean = rawQuery.trim();
  const norm = normalizeLookupKey(clean);
  const noAccents = stripAccents(clean).trim();
  const dictEntry = ALIAS_TO_ENTRY.get(norm) ?? null;

  const candidates: string[] = [];
  if (dictEntry) {
    // Prioriza termo canônico em inglês do dicionário quando há correspondência em PT-BR
    candidates.push(dictEntry.en);
  }
  candidates.push(clean);
  if (noAccents && noAccents.toLowerCase() !== clean.toLowerCase()) {
    candidates.push(noAccents);
  }
  for (const morph of generateMorphologicalEnglishCandidates(clean)) {
    candidates.push(morph);
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const c of candidates) {
    const k = c.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(c);
    }
  }

  return {
    directCandidates: unique,
    matchedDictEntry: dictEntry,
  };
}

/**
 * Fallback via Wikipedia em Português + Wikidata quando um termo popular/científico em PT-BR
 * não foi resolvido diretamente pelo PubChem.
 */
export async function resolvePortugueseTermViaWikipedia(
  rawQuery: string
): Promise<{ cid?: number; englishName?: string; ptTitle?: string } | null> {
  const clean = rawQuery.trim();
  if (!clean || /^\d+$/.test(clean)) return null;

  const tryWikipediaPage = async (
    titleOrQuery: string
  ): Promise<{ cid?: number; englishName?: string; ptTitle?: string } | null> => {
    try {
      const url = `https://pt.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        titleOrQuery
      )}&redirects=1&prop=langlinks|pageprops&lllang=en&format=json&origin=*`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      const pages = Object.values(json?.query?.pages ?? {}) as Array<{
        missing?: string;
        title?: string;
        langlinks?: Array<{ '*': string }>;
        pageprops?: { wikibase_item?: string };
      }>;
      const page = pages[0];
      if (!page || page.missing !== undefined) return null;

      const englishName = page.langlinks?.[0]?.['*'];
      const ptTitle = page.title;
      const wikidataId = page.pageprops?.wikibase_item;

      // Tenta obter CID exato via Wikidata (P662 = PubChem CID)
      if (wikidataId) {
        try {
          const wdRes = await fetch(
            `https://www.wikidata.org/wiki/Special:EntityData/${encodeURIComponent(
              wikidataId
            )}.json`
          );
          if (wdRes.ok) {
            const wdJson = await wdRes.json();
            const claims = wdJson?.entities?.[wikidataId]?.claims;
            const p662 = claims?.P662?.[0]?.mainsnak?.datavalue?.value;
            if (p662 && /^\d+$/.test(String(p662))) {
              return {
                cid: Number(p662),
                englishName,
                ptTitle,
              };
            }
          }
        } catch {
          // Segue apenas com englishName
        }
      }

      if (englishName) {
        return { englishName, ptTitle };
      }
      return null;
    } catch {
      return null;
    }
  };

  // Tentativa 1: título direto na Wikipédia PT
  const direct = await tryWikipediaPage(clean);
  if (direct) return direct;

  // Tentativa 2: busca textual na Wikipédia PT (ex: nomes populares com grafia livre)
  try {
    const searchUrl = `https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      clean
    )}&srlimit=2&format=json&origin=*`;
    const searchRes = await fetch(searchUrl);
    if (searchRes.ok) {
      const searchJson = await searchRes.json();
      const hits: Array<{ title?: string }> = searchJson?.query?.search ?? [];
      for (const hit of hits) {
        if (hit.title) {
          const hitResolved = await tryWikipediaPage(hit.title);
          if (hitResolved) return hitResolved;
        }
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * Resolve o nome de exibição em Português (Brasil) mantendo o título oficial do PubChem intacto em `molecule.name`.
 */
export function resolveCompoundDisplayNamePt(
  pubchemTitle: string,
  hintedPtName?: string | null
): string | null {
  const normTitle = normalizeLookupKey(pubchemTitle);

  const byEn = EN_TO_ENTRY.get(normTitle);
  if (byEn) return byEn.pt;

  const extra = EXTRA_EN_SYNONYMS[normTitle];
  if (extra) return extra;

  if (hintedPtName && hintedPtName.trim()) {
    return hintedPtName.trim();
  }

  // Se for sigla química ou código curto (ex.: ATP, NADH, 2,4-D), preserva como está
  if (/^[A-Z0-9,._-]+$/.test(pubchemTitle.trim()) && pubchemTitle.trim().length <= 8) {
    return null;
  }

  // Conversão morfológica conservadora EN -> PT-BR para títulos químicos comuns
  const lower = pubchemTitle.trim().toLowerCase();
  if (/^[a-z-]+ acid$/.test(lower)) {
    const stem = lower.replace(/ acid$/, '');
    const ptStem = stem
      .replace(/^phosph/, 'fosf')
      .replace(/^phen/, 'fen')
      .replace(/ic$/, 'ico')
      .replace(/ous$/, 'oso');
    return `Ácido ${ptStem}`;
  }

  if (/^[a-z]{4,}ine$/.test(lower)) {
    const converted = lower.replace(/ine$/, 'ina');
    return converted.charAt(0).toUpperCase() + converted.slice(1);
  }
  if (/^[a-z]{4,}ene$/.test(lower)) {
    const converted = lower.replace(/ene$/, 'eno');
    return converted.charAt(0).toUpperCase() + converted.slice(1);
  }
  if (/^[a-z]{4,}one$/.test(lower)) {
    const converted = lower.replace(/one$/, 'ona');
    return converted.charAt(0).toUpperCase() + converted.slice(1);
  }

  return null;
}

/**
 * Protege fórmulas químicas, códigos estruturais e identificadores antes de traduzir descrições em texto.
 */
function protectChemicalTokens(text: string): {
  maskedText: string;
  restore: (translated: string) => string;
} {
  const tokens: string[] = [];
  const tokenPattern =
    /\b(?:CID\s*\d+|EC\s*\d+(?:\.\d+){1,3}|[A-Z]{14}-[A-Z]{10}-[A-Z]|(?:[A-Z][a-z]?\d*){2,}[+-]?)\b/g;

  const maskedText = text.replace(tokenPattern, (match) => {
    // Só mascara se parecer fórmula/código químico real (ex: H2O, C6H12O6, ATP, CID 6249)
    const hasDigitOrCode = /\d|^[A-Z]{2,}$|^[A-Z]{14}-/.test(match);
    if (!hasDigitOrCode) return match;
    const idx = tokens.length;
    tokens.push(match);
    return `__CHEM${idx}__`;
  });

  const restore = (translated: string) =>
    translated.replace(/__CHEM(\d+)__/gi, (_, idxStr) => {
      const idx = Number(idxStr);
      return tokens[idx] ?? _;
    });

  return { maskedText, restore };
}

function fallbackTranslateDescriptionPtBr(enText: string): string {
  const clean = enText.trim();

  // Padrões frequentes do FDA Pharmacology Summary e Ontology Summary no PubChem
  const fdaAntibacterial = clean.match(
    /^(.+?)\s+is\s+an?\s+([A-Za-z-]+?)(?:-class)?\s+Antibacterial\.?$/i
  );
  if (fdaAntibacterial) {
    const [, subj, cls] = fdaAntibacterial;
    const subjPt = resolveCompoundDisplayNamePt(subj) ?? subj;
    const clsPt = resolveCompoundDisplayNamePt(cls) ?? cls;
    return `${subjPt} é um antibacteriano da classe ${clsPt.toLowerCase()}.`;
  }

  const classMap: Array<[RegExp, string]> = [
    [/\bAntimycobacterial\b/gi, 'antimicobacteriano'],
    [/\bAntibacterial\b/gi, 'antibacteriano'],
    [/\bAntibiotic\b/gi, 'antibiótico'],
    [/\bNonsteroidal Anti-inflammatory Drug\b/gi, 'anti-inflamatório não esteroide'],
    [/\bPlatelet Aggregation Inhibitor\b/gi, 'inibidor da agregação plaquetária'],
    [/\bCentral Nervous System Stimulant\b/gi, 'estimulante do sistema nervoso central'],
    [/\bAnalgesic\b/gi, 'analgésico'],
    [/\bAntipyretic\b/gi, 'antipirético'],
    [/\bCatecholamine\b/gi, 'catecolamina'],
    [/\bMethylxanthine\b/gi, 'metilxantina'],
    [/\bmonosaccharide\b/gi, 'monossacarídeo'],
    [/\bsimple sugar\b/gi, 'açúcar simples'],
    [/\bneurotransmitter\b/gi, 'neurotransmissor'],
  ];

  let out = clean;
  out = out.replace(/^([A-Za-z0-9-]+)\s+is\s+an?\s+/i, (_, subj) => {
    const subjPt = resolveCompoundDisplayNamePt(subj) ?? subj;
    return `${subjPt} é um(a) `;
  });
  for (const [re, pt] of classMap) {
    out = out.replace(re, pt);
  }
  return out;
}

const DESCRIPTION_PT_CACHE = new Map<string, string>();

/**
 * Traduz a descrição resumida do PubChem (EN -> PT-BR) preservando fórmulas e códigos químicos.
 */
export async function translatePubChemDescriptionToPtBr(
  enDescription: string
): Promise<string> {
  const clean = enDescription.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const cached = DESCRIPTION_PT_CACHE.get(clean);
  if (cached) return cached;

  const { maskedText, restore } = protectChemicalTokens(clean);

  try {
    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(() => controller.abort(), 4500);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      maskedText
    )}&langpair=en|pt-BR`;

    const res = await fetch(url, { signal: controller.signal });
    globalThis.clearTimeout(timeoutId);

    if (res.ok) {
      const json = await res.json();
      const rawPt: unknown = json?.responseData?.translatedText;
      if (
        typeof rawPt === 'string' &&
        rawPt.trim().length > 0 &&
        !/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(rawPt)
      ) {
        const restored = restore(rawPt).replace(/\s+/g, ' ').trim();
        DESCRIPTION_PT_CACHE.set(clean, restored);
        return restored;
      }
    }
  } catch {
    // Segue para tradutor determinístico local em caso de falha de rede ou timeout
  }

  const fallback = fallbackTranslateDescriptionPtBr(clean);
  DESCRIPTION_PT_CACHE.set(clean, fallback);
  return fallback;
}
