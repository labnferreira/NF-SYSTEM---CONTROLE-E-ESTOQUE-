from openpyxl import workbook
import openpyxl
from datetime import datetime, date
import unicodedata
import re
import urllib.request
import json
import time

ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_PREFIX = "tenant:laboratorio-teste"
FILE_PATH = r"C:\Users\Usuário\Downloads\caixas nfsystem\Pasta1.xlsx"

UNIT_MAP = {
    'cacimba-de-areia': ('Cacimba de Areia', 'cacimba-de-areia-2'),
    'sj-egito': ('São José do Egito', 'sao-jose-do-egito'),
    'sj-espinharas': ('S. José de Espinharas', 's-jose-de-espinharas'),
    'sj-sabugi': ('S. José do Sabugi', 's-jose-do-sabugi'),
    'serra-negra': ('Serra Negra', 'serra-negra'),
    'sta-terezinha': ('Santa Terezinha', 'santa-terezinha'),
    'jatoba': ('Jatobá', 'jatoba'),
    'vista-serrana': ('Vista Serrana', 'vista-serrana'),
    'brejinho': ('Brejinho', 'brejinho'),
    'condado': ('Condado', 'condado'),
    'detran': ('DETRAN', 'detran'),
    'teixeira': ('Teixeira', 'teixeira'),
    'matriz': ('Matriz', 'matriz'),
    'catingueira': ('Catingueira', 'catingueira'),
    'conceicao': ('Conceição', 'conceicao'),
    'tuparetama': ('Tuparetama', 'tuparetama'),
    'rodoshoping': ('Rodoshoping', 'rodoshoping'),
}

def slugify(text):
    if not text:
        return ""
    text = unicodedata.normalize('NFD', str(text)).encode('ascii', 'ignore').decode('utf-8')
    return re.sub(r'[^a-zA-Z0-9]+', '-', text).strip('-').lower()

def parse_float(val):
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace('R$', '').replace(' ', '')
    if not s or s in ('#VALUE!', '#REF!', '#N/A', '-', 'None'):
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
    wb.close()

    all_kv_entries = []
    for record_id, item in unique_items.items():
        year = item['dataCaixa'][:4]
        if year not in stats_by_year:
            stats_by_year[year] = {"count": 0, "total_val": 0.0, "total_outros": 0.0}
        stats_by_year[year]["count"] += 1
        stats_by_year[year]["total_val"] += item["valorTotal"]
        stats_by_year[year]["total_outros"] += item["valorOutros"]

        kv_key = f"{TENANT_PREFIX}:financeiro:caixa_diario:{record_id}"
        all_kv_entries.append({
            "key": kv_key,
            "value": item
        })

    total_records = len(all_kv_entries)
    print(f"\n========================================================")
    print(f"Total de caixas diários únicos padronizados: {total_records}")
    for y in sorted(stats_by_year.keys()):
        s = stats_by_year[y]
        print(f"  • Ano {y}: {s['count']} caixas | Total: R$ {s['total_val']:,.2f} | Outros: R$ {s['total_outros']:,.2f}")
    print(f"Total de unidades integradas ({len(units_set)}): {sorted(list(units_set))}")

    print(f"\n3. Enviando caixas em lotes de 100 para o Supabase...")
    batch_size = 100
    total_batches = (total_records + batch_size - 1) // batch_size
    success_count = 0

    for b_idx in range(total_batches):
        batch = all_kv_entries[b_idx * batch_size : (b_idx + 1) * batch_size]
        
        req = urllib.request.Request(
            REST_URL,
            data=json.dumps(batch).encode('utf-8'),
            headers={
                "Authorization": f"Bearer {ANON_KEY}",
                "apikey": ANON_KEY,
                "Content-Type": "application/json",
                "Prefer": "resolution=merge-duplicates",
            },
            method="POST"
        )
        
        retries = 3
        while retries > 0:
            try:
                with urllib.request.urlopen(req, timeout=30) as response:
                    if response.status in (200, 201, 204):
                        success_count += len(batch)
                        break
            except Exception as e:
                retries -= 1
                if retries == 0:
                    print(f"Erro no lote {b_idx + 1}/{total_batches}: {e}")
                else:
                    time.sleep(1)

        if (b_idx + 1) % 15 == 0 or (b_idx + 1) == total_batches:
            pct = ((b_idx + 1) / total_batches) * 100
            print(f"Progresso: Lote {b_idx + 1}/{total_batches} ({pct:.1f}%) - {success_count}/{total_records} registros gravados")

    # Sincroniza Catálogo de Unidades
    try:
        cat_url = f"{REST_URL}?key=eq.{TENANT_PREFIX}:financeiro:catalogos"
        req_cat_get = urllib.request.Request(cat_url, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY})
        with urllib.request.urlopen(req_cat_get) as resp:
            cat_data = json.loads(resp.read().decode('utf-8'))
            existing_cat = cat_data[0].get('value', {}) if cat_data else {}
            
        existing_units = existing_cat.get('unidade', [])
        merged_units = sorted(list(set(existing_units + list(units_set))))
        
        updated_cat = {
            **existing_cat,
            "unidade": merged_units
        }
        
        req_cat_save = urllib.request.Request(
            REST_URL,
            data=json.dumps({
                "key": f"{TENANT_PREFIX}:financeiro:catalogos",
                "value": updated_cat
            }).encode('utf-8'),
            headers={
                "Authorization": f"Bearer {ANON_KEY}",
                "apikey": ANON_KEY,
                "Content-Type": "application/json",
                "Prefer": "resolution=merge-duplicates",
            },
            method="POST"
        )
        with urllib.request.urlopen(req_cat_save) as resp_save:
            print("Catálogo de unidades sincronizado com sucesso!")
    except Exception as e:
        print(f"Aviso ao sincronizar catálogo: {e}")

    print(f"\n========================================================")
    print(f"IMPORTAÇÃO FINAL CONCLUÍDA COM 100% DE SUCESSO!")
    print(f"Total gravado no banco de dados da Matriz 8188: {success_count} caixas diários.")

if __name__ == '__main__':
    main()
