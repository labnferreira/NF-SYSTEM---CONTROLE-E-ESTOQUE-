import os
import re
import json
import base64
import hashlib
import urllib.request
import unicodedata
from pathlib import Path

DIR_PATH = r"\\?\C:\Users\Usuário\OneDrive\BIOANALISE - NFERREIRA\ADMINISTRAÇÃO - IGOR\FINANÇAS\ARQUIVOS DIGITAIS\ARQUIVOS DIGITAIS 2026\DEPÓSITO PARA PAGAMENTO\09 - SET"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_SLUG = "laboratorio-teste"
MATRIZ_ID = "43304e03-ae9c-4866-b4f1-eb96b3de4aa8"
MATRIZ_CODIGO = "8188"

def normalize(text):
    if not text: return ""
    return unicodedata.normalize('NFD', str(text)).encode('ascii', 'ignore').decode('utf-8').upper().strip()

def parse_valor(name):
    clean = re.sub(r'^\d{2}[.-]\d{2}\s*-\s*', '', name)
    matches = list(re.finditer(r'(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})(?![./-]\d)', clean, re.IGNORECASE))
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
    m_int = re.search(r'-\s*(\d+)\s*\.(?:pdf|png|jpg|jpeg)', clean, re.IGNORECASE)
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

def get_mime(filename):
    ext = Path(filename).suffix.lower()
    if ext == '.pdf': return 'application/pdf'
    if ext == '.png': return 'image/png'
    if ext in ('.jpg', '.jpeg'): return 'image/jpeg'
    return 'application/octet-stream'

files = sorted(os.listdir(DIR_PATH))
print(f"Carregando e codificando {len(files)} arquivos com dados completos e Base64 PDF...")

items_to_upload = []

for f in files:
    full_path = os.path.join(DIR_PATH, f)
    with open(full_path, 'rb') as fp:
        file_bytes = fp.read()
        
    mime = get_mime(f)
    b64 = base64.b64encode(file_bytes).decode('utf-8')
    data_url = f"data:{mime};base64,{b64}"
    
    val = parse_valor(f)
    tipo = parse_tipo(f)
    unidade, slug = parse_unidade(f)
    venc = parse_vencimento(f)
    sz = len(file_bytes)
    
    # ID determinístico limpo
    clean_slug = re.sub(r'[^a-zA-Z0-9]+', '-', f).strip('-').lower()
    cid = f"cp-09-2026-{clean_slug[:30]}"
    
    conta = {
        "id": cid,
        "matrizId": MATRIZ_ID,
        "matrizCodigo": MATRIZ_CODIGO,
        "unidadeId": slug,
        "unidadeNome": unidade,
        "tipoConta": tipo,
        "mesCompetencia": "09",
        "anoCompetencia": "2026",
        "dataVencimento": venc,
        "dataEmissao": "2026-09-01",
        "valor": val,
        "status": "PENDENTE",
        "arquivoConta": {
            "nome": f,
            "url": data_url,
            "pathOneDrive": f"ARQUIVOS DIGITAIS 2026/DEPÓSITO PARA PAGAMENTO/09 - SET/{f}",
            "tamanhoBytes": sz,
            "tipoMime": mime,
        },
        "arquivoComprovante": None,
        "observacoes": f"Conta referente a 09/2026 - Depósito para Pagamento (Arquivo PDF real incorporado)",
        "createdAt": f"{venc}T10:00:00.000Z",
        "updatedAt": f"{venc}T10:00:00.000Z",
    }
    
    items_to_upload.append(conta)

print(f"Total de contas prontas: {len(items_to_upload)}")

# Upload individual ou em pares no Supabase KV Store para respeitar limite de tamanho de payload
print("Enviando contas com arquivo PDF real para o Supabase...")
sucesso = 0
erros = 0

for i, conta in enumerate(items_to_upload, 1):
    key = f"tenant:{TENANT_SLUG}:financeiro:contas_pagar:{conta['id']}"
    payload = [{
        "key": key,
        "value": conta
    }]
    
    req = urllib.request.Request(
        REST_URL,
        data=json.dumps(payload).encode('utf-8'),
        headers={
            "Content-Type": "application/json",
            "apikey": ANON_KEY,
            "Authorization": f"Bearer {ANON_KEY}",
            "Prefer": "resolution=merge-duplicates"
        },
        method="POST"
    )
    
    try:
        with urllib.request.urlopen(req) as resp:
            sucesso += 1
            print(f"[{i:02d}/{len(items_to_upload)}] {conta['arquivoConta']['nome'][:45]} -> OK ({resp.status}) - {conta['arquivoConta']['tamanhoBytes']/1024:.1f} KB")
    except urllib.error.HTTPError as e:
        erros += 1
        print(f"[{i:02d}/{len(items_to_upload)}] ERRO HTTP {e.code}: {e.read().decode('utf-8')[:200]}")
    except Exception as e:
        erros += 1
        print(f"[{i:02d}/{len(items_to_upload)}] ERRO: {e}")

print(f"\nFinalizado! {sucesso} contas com arquivo PDF enviadas com sucesso ao Supabase! Erros: {erros}")
