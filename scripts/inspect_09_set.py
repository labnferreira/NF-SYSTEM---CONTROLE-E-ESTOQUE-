import os
import re
import base64
import hashlib
import unicodedata
from pathlib import Path

DIR_PATH = r"\\?\C:\Users\Usuário\OneDrive\BIOANALISE - NFERREIRA\ADMINISTRAÇÃO - IGOR\FINANÇAS\ARQUIVOS DIGITAIS\ARQUIVOS DIGITAIS 2026\DEPÓSITO PARA PAGAMENTO\09 - SET"

def normalize(text):
    if not text: return ""
    return unicodedata.normalize('NFD', str(text)).encode('ascii', 'ignore').decode('utf-8').upper().strip()

def parse_valor(name):
    matches = list(re.finditer(r'(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})(?![./-]\d)', name, re.IGNORECASE))
    if matches:
        last = matches[-1].group(1)
        if ',' in last and '.' in last:
            last = last.replace('.', '').replace(',', '.')
        elif ',' in last:
            last = last.replace(',', '.')
        try:
            return round(float(last), 2)
        except:
            pass
    # Se for número inteiro como "1400"
    m_int = re.search(r'-\s*(\d{3,5})\s*\.pdf', name, re.IGNORECASE)
    if m_int:
        try:
            return float(m_int.group(1))
        except:
            pass
    return 0.0

def parse_tipo(name):
    norm = normalize(name)
    if "MARKETING" in norm: return "Marketing"
    if "BIOCON" in norm or "CDH" in norm: return "Laboratório de Apoio"
    if "NUBANK" in norm or "CARTAO" in norm: return "Cartão de Crédito"
    if "TIM" in norm or "TELY" in norm or "INTERNET" in norm: return "Internet / Telefonia"
    if "ENERGISA" in norm or "ENERGIA" in norm: return "Energia"
    if "CAGEPA" in norm or "AGUA" in norm: return "Água"
    if "CONTABILIDADE" in norm: return "Contabilidade"
    if "SERIDPPLAST" in norm or "PARDIS" in norm: return "Fornecedores / Insumos"
    if "FGTS" in norm or "INSS" in norm or "IPTU" in norm: return "Impostos / Taxas"
    if "ACREDITE" in norm: return "Outros"
    return "Outros"

def parse_unidade(name):
    norm = normalize(name)
    if "CACIMBA" in norm: return "UNIDADE CACIMBA DE AREIA", "cacimba-de-areia"
    if "SERRA NEGRA" in norm: return "UNIDADE SERRA NEGRA", "serra-negra"
    if "CONDADO" in norm: return "UNIDADE CONDADO", "condado"
    if "ESPINHARAS" in norm or "SJ DE ESPINHARAS" in norm: return "UNIDADE S. JOSÉ DE ESPINHARAS", "s-jose-de-espinharas"
    if "SABUGI" in norm or "SJ DO SABUGI" in norm: return "UNIDADE S. JOSÉ DO SABUGI", "s-jose-do-sabugi"
    if "EDSON" in norm or "CASA" in norm: return "CASA / EDSON", "casa-edson"
    return "UNIDADE MATRIZ", "matriz"

def parse_vencimento(name):
    # Formatos comuns: "05.09 - ..." -> vencimento 2026-09-05
    # "09.03 - ..." -> vencimento 2026-09-03
    # "09.15 - ..." -> vencimento 2026-09-15
    m = re.match(r'^(\d{2})[.-](\d{2})', name)
    if m:
        p1, p2 = int(m.group(1)), int(m.group(2))
        if p1 == 9 and 1 <= p2 <= 31:
            return f"2026-09-{p2:02d}"
        elif p2 == 9 and 1 <= p1 <= 31:
            return f"2026-09-{p1:02d}"
        elif 1 <= p2 <= 31:
            return f"2026-09-{p2:02d}"
    return "2026-09-10"

files = sorted(os.listdir(DIR_PATH))
print(f"Total de arquivos na pasta: {len(files)}")

for i, f in enumerate(files, 1):
    val = parse_valor(f)
    tipo = parse_tipo(f)
    unidade, slug = parse_unidade(f)
    venc = parse_vencimento(f)
    full_path = os.path.join(DIR_PATH, f)
    sz = os.path.getsize(full_path)
    print(f"{i:02d}. [{venc}] R$ {val:>8.2f} | {tipo:<22} | {unidade:<28} | {sz:>7} bytes | {f}")
