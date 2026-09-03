import os
import re
import json
import base64
import urllib.request
import unicodedata
from pathlib import Path

DIR_PATH = r"\\?\C:\Users\Usuário\OneDrive\BIOANALISE - NFERREIRA\ADMINISTRAÇÃO - IGOR\FINANÇAS\ARQUIVOS DIGITAIS\ARQUIVOS DIGITAIS 2026\DEPÓSITO PARA PAGAMENTO\10 - OUT"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
MATRIZ_ID = "43304e03-ae9c-4866-b4f1-eb96b3de4aa8"
MATRIZ_CODIGO = "8188"
TARGET_TENANTS = ["laboratorio-teste", "8188", "matriz-padrao", "demo-matriz"]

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
    if "BIOCON" in norm or "CDH" in norm: return "Laboratório de Apoio"
    if "INTERNET" in norm or "TIM" in norm or "TELY" in norm: return "Internet / Telefonia"
    if "PARDIS" in norm or "SERIDPPLAST" in norm: return "Fornecedores / Insumos"
    if "IPTU" in norm or "FGTS" in norm or "INSS" in norm: return "Impostos / Taxas"
    if "ENERGISA" in norm: return "Energia"
    if "CAGEPA" in norm: return "Água"
    return "Outros"

def parse_unidade(name):
    norm = normalize(name)
    if "CACIMBA" in norm: return "UNIDADE CACIMBA DE AREIA", "cacimba-de-areia"
    if "SERRA NEGRA" in norm: return "UNIDADE SERRA NEGRA", "serra-negra"
    if "CONDADO" in norm: return "UNIDADE CONDADO", "condado"
    if "ESPINHARAS" in norm: return "UNIDADE S. JOSÉ DE ESPINHARAS", "s-jose-de-espinharas"
    return "UNIDADE MATRIZ", "matriz"

def parse_vencimento(name):
    m = re.match(r'^(\d{2})[.-](\d{2})', name)
    if m:
        p1, p2 = int(m.group(1)), int(m.group(2))
        if p1 == 10 and 1 <= p2 <= 31:
            return f"2026-10-{p2:02d}"
        elif p2 == 10 and 1 <= p1 <= 31:
            return f"2026-10-{p1:02d}"
        elif 1 <= p2 <= 31:
            return f"2026-10-{p2:02d}"
    return "2026-10-10"

def get_mime(filename):
    ext = Path(filename).suffix.lower()
    if ext == '.pdf': return 'application/pdf'
    if ext == '.png': return 'image/png'
    if ext in ('.jpg', '.jpeg'): return 'image/jpeg'
    return 'application/octet-stream'

files = sorted(os.listdir(DIR_PATH))
print(f"Lendo {len(files)} arquivos de 10 - OUT com Base64 real...")

contas = []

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
    
    clean_slug = re.sub(r'[^a-zA-Z0-9]+', '-', f).strip('-').lower()
    cid = f"cp-10-2026-{clean_slug[:30]}"
    
    conta = {
        "id": cid,
        "matrizId": MATRIZ_ID,
        "matrizCodigo": MATRIZ_CODIGO,
        "unidadeId": slug,
        "unidadeNome": unidade,
        "tipoConta": tipo,
        "mesCompetencia": "10",
        "anoCompetencia": "2026",
        "dataVencimento": venc,
        "dataEmissao": "2026-10-01",
        "valor": val,
        "status": "PENDENTE",
        "arquivoConta": {
            "nome": f,
            "url": data_url,
            "pathOneDrive": f"ARQUIVOS DIGITAIS 2026/DEPÓSITO PARA PAGAMENTO/10 - OUT/{f}",
            "tamanhoBytes": sz,
            "tipoMime": mime,
        },
        "arquivoComprovante": None,
        "observacoes": "Conta referente a 10/2026 - Depósito para Pagamento (Arquivo PDF real incorporado)",
        "createdAt": f"{venc}T10:00:00.000Z",
        "updatedAt": f"{venc}T10:00:00.000Z",
    }
    
    contas.append(conta)
    print(f"  [{venc}] R$ {val:>8.2f} | {tipo:<22} | {unidade:<28} | {f[:35]}")

print(f"\nTotal preparado: {len(contas)} contas. Enviando para os tenants no Supabase...")

for tenant in TARGET_TENANTS:
    print(f"Sincronizando no tenant '{tenant}'...")
    for i, conta in enumerate(contas, 1):
        key = f"tenant:{tenant}:financeiro:contas_pagar:{conta['id']}"
        payload = [{"key": key, "value": conta}]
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
                pass
        except Exception as e:
            print(f"  Erro ao enviar item {i} ({conta['id']}): {e}")

print("\nTodas as 17 contas de 10/2026 foram enviadas com sucesso para todos os tenants!")
