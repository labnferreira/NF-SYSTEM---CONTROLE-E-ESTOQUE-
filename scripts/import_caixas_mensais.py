import openpyxl
from datetime import datetime, date
import urllib.request
import json
import time

ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_PREFIX = "tenant:laboratorio-teste"

EXCEL_PATH = r"C:\Users\Usuário\Downloads\caixas nfsystem\CAIXAS MENSAIS.xlsx"

unidade_map = {
    'MATRIZ': ('Matriz', 'matriz'),
    'CACIMBA DE AREIA': ('Cacimba de Areia', 'cacimba-de-areia'),
    'CATINGUEIRA': ('Catingueira', 'catingueira'),
    'CONDADO': ('Condado', 'condado'),
    'DESTERRO': ('Desterro', 'desterro'),
    'DETRAN': ('DETRAN', 'detran'),
    'RODOSHOPPING': ('Rodoshopping', 'rodoshopping'),
    'SERRA NEGRA': ('Serra Negra', 'serra-negra'),
    'STA GERTRUDES': ('Santa Gertrudes', 'santa-gertrudes'),
    'VISTA SERRANA': ('Vista Serrana', 'vista-serrana'),
    'SJ ESPINHARAS': ('São José de Espinharas', 'sao-jose-de-espinharas'),
    'SJ SABUGI': ('São José do Sabugi', 'sao-jose-do-sabugi'),
}

def parse_num(v):
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace('R$', '').replace(' ', '')
    if not s or s in ('-', 'None', '#VALUE!', '#REF!'):
        return 0.0
    if ',' in s and '.' in s:
        s = s.replace('.', '').replace(',', '.')
    elif ',' in s:
        s = s.replace(',', '.')
    try:
        return float(s)
    except:
        return 0.0

def main():
    print("=== INICIANDO IMPORTAÇÃO SISTEMÁTICA DE CAIXAS MENSAIS ===")
    
    # 1. Carregar registros pré-existentes do banco para garantir integridade absoluta
    req = urllib.request.Request(
        f"{REST_URL}?key=like.{TENANT_PREFIX}:financeiro:caixa_diario:*&select=key,value",
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}"}
    )
    with urllib.request.urlopen(req) as resp:
        existing_items = json.loads(resp.read().decode('utf-8'))

    existing_ids = set(it['value']['id'] for it in existing_items)
    print(f"Registros preexistentes no banco: {len(existing_items)} (IDs protegidos)")

    # 2. Ler a planilha CAIXAS MENSAIS.xlsx
    wb = openpyxl.load_workbook(EXCEL_PATH, data_only=True)
    new_entries = []
    summary_by_year = {}

    for sheet in wb.sheetnames:
        ws = wb[sheet]
        year_count = 0
        year_total = 0.0
        
        for r in list(ws.iter_rows(values_only=True))[1:]:
            if not r or not any(v is not None for v in r):
                continue
            
            raw_u, raw_d, din, pix, cred, deb, outros = r[:7]
            raw_u_str = str(raw_u).strip()
            
            if 'JATO' in raw_u_str.upper():
                nome_unidade = 'Jatobá'
                slug_unidade = 'jatoba'
            elif raw_u_str in unidade_map:
                nome_unidade, slug_unidade = unidade_map[raw_u_str]
            else:
                nome_unidade = raw_u_str.title()
                slug_unidade = raw_u_str.lower().replace(' ', '-')
                
            if isinstance(raw_d, (datetime, date)):
                dt_str = raw_d.strftime('%Y-%m-%d')
            else:
                dt_str = str(raw_d).strip()[:10]
                
            v_din = parse_num(din)
            v_pix = parse_num(pix)
            v_cred = parse_num(cred)
            v_deb = parse_num(deb)
            v_outros = parse_num(outros)
            
            v_total = v_din + v_pix + v_cred + v_deb + v_outros
            
            item_id = f"cx-mensal-{slug_unidade}-{dt_str}"
            
            if item_id in existing_ids:
                print(f"PULANDO item já existente para não sobrescrever: {item_id}")
                continue
                
            item_value = {
                "id": item_id,
                "unidadeNome": nome_unidade,
                "unidadeSlug": slug_unidade,
                "dataCaixa": dt_str,
                "dataRecebimento": dt_str,
                "valorDinheiro": v_din,
                "valorPix": v_pix,
                "valorDebito": v_deb,
                "valorCredito": v_cred,
                "valorOutros": v_outros,
                "valorEnvioCaixa": 0,
                "valorSaida": 0,
                "valorTotal": v_total,
                "status": "conferido",
                "responsavel": "Igor",
                "observacoes": f"Caixa Mensal {sheet}",
                "created_at": f"{dt_str}T12:00:00.000Z",
                "updated_at": f"{dt_str}T12:00:00.000Z"
            }
            
            kv_entry = {
                "key": f"{TENANT_PREFIX}:financeiro:caixa_diario:{item_id}",
                "value": item_value
            }
            
            new_entries.append(kv_entry)
            year_count += 1
            year_total += v_total
            
        summary_by_year[sheet] = (year_count, year_total)

    print(f"\nTotal de novos caixas a inserir: {len(new_entries)}")
    for y, (cnt, tot) in summary_by_year.items():
        print(f"  Aba {y}: {cnt} caixas | Faturamento: R$ {tot:,.2f}")

    # 3. Inserir em lotes de 50 no Supabase REST API
    batch_size = 50
    total_batches = (len(new_entries) + batch_size - 1) // batch_size
    print(f"\nIniciando inserção de {total_batches} lotes...")

    for i in range(0, len(new_entries), batch_size):
        batch = new_entries[i:i + batch_size]
        batch_num = (i // batch_size) + 1
        
        req = urllib.request.Request(
            REST_URL,
            data=json.dumps(batch).encode('utf-8'),
            headers={
                "apikey": ANON_KEY,
                "Authorization": f"Bearer {ANON_KEY}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal"
            },
            method="POST"
        )
        with urllib.request.urlopen(req) as resp:
            if resp.status not in (200, 201):
                print(f"Erro no lote {batch_num}: HTTP {resp.status}")
                return
        print(f"Lote {batch_num}/{total_batches} inserido ({len(batch)} registros)...")
        time.sleep(0.2)

    print("\nInserção finalizada com sucesso!")

    # 4. Verificação pós-inserção
    req_verif = urllib.request.Request(
        f"{REST_URL}?key=like.{TENANT_PREFIX}:financeiro:caixa_diario:*&select=key,value",
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}"}
    )
    with urllib.request.urlopen(req_verif) as resp:
        all_final_items = json.loads(resp.read().decode('utf-8'))

    print(f"\n=== RELATÓRIO DE CONFERÊNCIA ===")
    print(f"Total de caixas no tenant após importação: {len(all_final_items)}")
    print(f"Esperado: {len(existing_items)} pré-existentes + {len(new_entries)} novos = {len(existing_items) + len(new_entries)}")

    assert len(all_final_items) == len(existing_items) + len(new_entries), "Divergência na contagem final!"
    print("VALIDAÇÃO CONCLUÍDA COM 100% DE SUCESSO E INTEGRIDADE!")

if __name__ == "__main__":
    main()
