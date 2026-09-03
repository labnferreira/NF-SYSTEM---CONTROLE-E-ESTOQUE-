import os
import re
import json
import base64
import urllib.request
import unicodedata
from pathlib import Path

DIR_SET = r"\\?\C:\Users\Usuário\OneDrive\BIOANALISE - NFERREIRA\ADMINISTRAÇÃO - IGOR\FINANÇAS\ARQUIVOS DIGITAIS\ARQUIVOS DIGITAIS 2026\DEPÓSITO PARA PAGAMENTO\09 - SET"
DIR_OUT = r"\\?\C:\Users\Usuário\OneDrive\BIOANALISE - NFERREIRA\ADMINISTRAÇÃO - IGOR\FINANÇAS\ARQUIVOS DIGITAIS\ARQUIVOS DIGITAIS 2026\DEPÓSITO PARA PAGAMENTO\10 - OUT"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"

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
    norm = unicodedata.normalize('NFD', str(name)).encode('ascii', 'ignore').decode('utf-8').upper()
    if 'MARKETING' in norm: return 'Marketing'
    if 'BIOCON' in norm or 'CDH' in norm: return 'Laboratório de Apoio'
    if 'NUBANK' in norm or 'CARTAO' in norm: return 'Cartão de Crédito'
    if 'TIM' in norm or 'TELY' in norm or 'INTERNET' in norm: return 'Internet / Telefonia'
    if 'ENERGISA' in norm or 'ENERGIA' in norm: return 'Energia'
    if 'CAGEPA' in norm or 'AGUA' in norm: return 'Água'
    if 'CONTABILIDADE' in norm: return 'Contabilidade'
    if 'SERIDPPLAST' in norm or 'PARDIS' in norm: return 'Fornecedores / Insumos'
    if 'FGTS' in norm or 'INSS' in norm or 'IPTU' in norm: return 'Impostos / Taxas'
    return 'Outros'

def parse_unidade(name):
    norm = unicodedata.normalize('NFD', str(name)).encode('ascii', 'ignore').decode('utf-8').upper()
    if 'CACIMBA' in norm: return 'UNIDADE CACIMBA DE AREIA', 'cacimba-de-areia'
    if 'SERRA NEGRA' in norm: return 'UNIDADE SERRA NEGRA', 'serra-negra'
    if 'CONDADO' in norm: return 'UNIDADE CONDADO', 'condado'
    if 'ESPINHARAS' in norm or 'SJ DE ESPINHARAS' in norm: return 'UNIDADE S. JOSÉ DE ESPINHARAS', 's-jose-de-espinharas'
    if 'SABUGI' in norm or 'SJ DO SABUGI' in norm: return 'UNIDADE S. JOSÉ DO SABUGI', 's-jose-do-sabugi'
    if 'EDSON' in norm or 'CASA' in norm: return 'CASA / EDSON', 'casa-edson'
    return 'UNIDADE MATRIZ', 'matriz'

def parse_vencimento(name, mes_padrao):
    m = re.match(r'^(\d{2})[.-](\d{2})', name)
    if m:
        p1, p2 = int(m.group(1)), int(m.group(2))
        mes_int = int(mes_padrao)
        if p1 == mes_int and 1 <= p2 <= 31:
            return f"2026-{mes_padrao}-{p2:02d}"
        elif p2 == mes_int and 1 <= p1 <= 31:
            return f"2026-{mes_padrao}-{p1:02d}"
        elif 1 <= p2 <= 31:
            return f"2026-{mes_padrao}-{p2:02d}"
    return f"2026-{mes_padrao}-10"

def process_dir(dir_path, mes_str):
    contas = []
    files = sorted(os.listdir(dir_path))
    mes_nome = "SET" if mes_str == "09" else "OUT"
    for f in files:
        full = os.path.join(dir_path, f)
        if not os.path.isfile(full): continue
        with open(full, 'rb') as fp:
            b = fp.read()
        ext = Path(f).suffix.lower()
        mime = 'application/pdf' if ext == '.pdf' else ('image/png' if ext == '.png' else 'image/jpeg')
        b64 = base64.b64encode(b).decode('utf-8')
        data_url = f"data:{mime};base64,{b64}"
        
        val = parse_valor(f)
        tipo = parse_tipo(f)
        unidade, slug = parse_unidade(f)
        venc = parse_vencimento(f, mes_str)
        clean = re.sub(r'[^a-zA-Z0-9]+', '-', f).strip('-').lower()
        cid = f"cp-{mes_str}-2026-{clean[:45]}"
        
        contas.append({
            'id': cid,
            'matrizId': '43304e03-ae9c-4866-b4f1-eb96b3de4aa8',
            'matrizCodigo': '8188',
            'unidadeId': slug,
            'unidadeNome': unidade,
            'tipoConta': tipo,
            'mesCompetencia': mes_str,
            'anoCompetencia': '2026',
            'dataVencimento': venc,
            'dataEmissao': f"2026-{mes_str}-01",
            'valor': val,
            'status': 'PENDENTE',
            'arquivoConta': {
                'nome': f,
                'url': data_url,
                'pathOneDrive': f"ARQUIVOS DIGITAIS 2026/DEPÓSITO PARA PAGAMENTO/{mes_str} - {mes_nome}/{f}",
                'tamanhoBytes': len(b),
                'tipoMime': mime
            },
            'arquivoComprovante': None,
            'observacoes': f"Conta referente a {mes_str}/2026 - Depósito para Pagamento (Arquivo real)",
            'createdAt': f"{venc}T10:00:00.000Z",
            'updatedAt': f"{venc}T10:00:00.000Z"
        })
    return contas

def main():
    contas_set = process_dir(DIR_SET, '09')
    contas_out = process_dir(DIR_OUT, '10')
    todas = contas_set + contas_out
    print(f"Total lido do disco: {len(todas)} (Setembro: {len(contas_set)}, Outubro: {len(contas_out)})")

    tenants = ['laboratorio-teste', '8188', 'matriz-padrao']
    for t in tenants:
        print(f"\n--- Sincronizando {len(todas)} contas com tenant {t} ---")
        sucesso = 0
        erros = 0
        for i, c in enumerate(todas, 1):
            key = f"tenant:{t}:financeiro:contas_pagar:{c['id']}"
            req = urllib.request.Request(
                REST_URL,
                data=json.dumps([{'key': key, 'value': c}]).encode('utf-8'),
                headers={
                    'Content-Type': 'application/json',
                    'apikey': ANON_KEY,
                    'Authorization': f'Bearer {ANON_KEY}',
                    'Prefer': 'resolution=merge-duplicates'
                },
                method='POST'
            )
            try:
                with urllib.request.urlopen(req) as resp:
                    sucesso += 1
            except Exception as e:
                erros += 1
                print(f"Erro em {c['arquivoConta']['nome']}: {e}")
        print(f"Tenant {t}: {sucesso} enviados com sucesso, {erros} erros.")

if __name__ == "__main__":
    main()
