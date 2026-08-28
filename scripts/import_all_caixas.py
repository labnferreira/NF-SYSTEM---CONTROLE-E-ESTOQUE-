import openpyxl
from datetime import datetime, date
import re
import unicodedata
import urllib.request
import json
import time

ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_PREFIX = "tenant:laboratorio-teste"

files = [
    ("2024", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2024.xlsx"),
    ("2025", r"C:\Users\Usuário\Downloads\caixas nfsystem\Caixa 2025.xlsx"),
    ("2026", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2026.xlsx"),
]

def slugify(text):
    if not text:
        return ""
    text = unicodedata.normalize('NFD', str(text)).encode('ascii', 'ignore').decode('utf-8')
    text = re.sub(r'[^a-zA-Z0-9]+', '-', text).strip('-').lower()
    return text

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

def parse_date(val, default_year):
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.strftime('%Y-%m-%d')
    if isinstance(val, date):
        return val.strftime('%Y-%m-%d')
    s = str(val).strip()
    if not s or s in ('Data', 'Somatório', 'None'):
        return None
    for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%Y-%m-%d %H:%M:%S', '%d-%m-%Y'):
        try:
            return datetime.strptime(s, fmt).strftime('%Y-%m-%d')
        except:
            pass
    return None

def main():
    all_kv_entries = []
    units_set = set()
    summary_by_year = {}

    print("Iniciando leitura das planilhas de caixas diários...")

    for year, file_path in files:
        print(f"\nLendo {year} ({file_path})...")
        wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
        sheet = wb[wb.sheetnames[0]]
        
        rows = list(sheet.iter_rows(values_only=True))
        year_records = []
        year_total_val = 0.0
        
        for r_idx, row in enumerate(rows[24:], start=25):
            if not row:
                continue
            
            raw_date = row[0]
            raw_unidade = row[1]
            
            if raw_date is None and raw_unidade is None:
                continue
                
            unidade_str = str(raw_unidade or '').strip()
            if not unidade_str or unidade_str in ('Unidade', 'Somatório', 'Total', 'None'):
                continue
                
            dt_str = parse_date(raw_date, year)
            if not dt_str:
                continue
                
            units_set.add(unidade_str)
            
            dinheiro = parse_float(row[2] if len(row) > 2 else 0)
            pix = parse_float(row[3] if len(row) > 3 else 0)
            credito = parse_float(row[4] if len(row) > 4 else 0)
            debito = parse_float(row[5] if len(row) > 5 else 0)
            nao_inf = parse_float(row[6] if len(row) > 6 else 0)
            boleto = parse_float(row[7] if len(row) > 7 else 0)
            transf = parse_float(row[8] if len(row) > 8 else 0)
            cheque = parse_float(row[9] if len(row) > 9 else 0)
            envio = parse_float(row[10] if len(row) > 10 else 0)
            saidas = parse_float(row[11] if len(row) > 11 else 0)
            diferenca = parse_float(row[12] if len(row) > 12 else 0)
            tot_rec = parse_float(row[13] if len(row) > 13 else 0)
            tot_fat = parse_float(row[14] if len(row) > 14 else 0)
            
            outros = round(nao_inf + boleto + transf + cheque, 2)
            entradas = dinheiro + pix + debito + credito + outros
            total_calc = round(max(0.0, entradas - saidas), 2)
            total_final = tot_rec if tot_rec > 0 else total_calc
            
            unidade_slug = slugify(unidade_str)
            record_id = f"cx-{year}-{unidade_slug}-{dt_str}-r{r_idx}"
            
            item = {
                "id": record_id,
                "unidadeNome": unidade_str,
                "unidadeSlug": unidade_slug,
                "dataCaixa": dt_str,
                "dataRecebimento": dt_str,
                "valorDinheiro": round(dinheiro, 2),
                "valorPix": round(pix, 2),
                "valorDebito": round(debito, 2),
                "valorCredito": round(credito, 2),
                "valorEnvioCaixa": round(envio, 2),
                "valorSaida": round(saidas, 2),
                "valorOutros": outros,
                "valorTotal": round(total_final, 2),
                "status": "conferido",
                "responsavel": "Igor",
                "observacoes": f"Importado da planilha {year}" + (f" | Diferenca: R$ {diferenca:.2f}" if diferenca != 0 else ""),
                "created_at": f"{dt_str}T12:00:00.000Z",
                "updated_at": f"{datetime.now().strftime('%Y-%m-%d')}T12:00:00.000Z"
            }
            
            kv_key = f"{TENANT_PREFIX}:financeiro:caixa_diario:{record_id}"
            all_kv_entries.append({
                "key": kv_key,
                "value": item
            })
            
            year_records.append(item)
            year_total_val += total_final
            
        summary_by_year[year] = {
            "count": len(year_records),
            "total_val": year_total_val
        }
        print(f"  {year}: {len(year_records)} registros prontos | Total: R$ {year_total_val:,.2f}")
        wb.close()

    total_records = len(all_kv_entries)
    print(f"\n========================================================")
    print(f"Iniciando envio para o Supabase (Matriz 8188 - Laboratorio NFerreira)...")
    print(f"Total de registros a gravar: {total_records}")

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
                    else:
                        print(f"Aviso no lote {b_idx + 1}/{total_batches}: status {response.status}")
                        break
            except Exception as e:
                retries -= 1
                if retries == 0:
                    print(f"ERRO no lote {b_idx + 1}/{total_batches}: {e}")
                else:
                    time.sleep(1)

        if (b_idx + 1) % 10 == 0 or (b_idx + 1) == total_batches:
            pct = ((b_idx + 1) / total_batches) * 100
            print(f"Progresso: Lote {b_idx + 1}/{total_batches} ({pct:.1f}%) - {success_count}/{total_records} registros gravados")

    # Update Catalogos with all units
    try:
        cat_url = f"{REST_URL}?key=eq.{TENANT_PREFIX}:financeiro:catalogos"
        req_cat_get = urllib.request.Request(
            cat_url,
            headers={
                "Authorization": f"Bearer {ANON_KEY}",
                "apikey": ANON_KEY,
            },
            method="GET"
        )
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
            print("Catalogo de unidades atualizado com sucesso!")
    except Exception as e:
        print(f"Aviso ao atualizar catalogo: {e}")

    print(f"\n========================================================")
    print("IMPORTAÇÃO CONCLUÍDA COM SUCESSO!")
    print(f"Total gravado no banco de dados da Matriz 8188: {success_count} caixas diários.")
    for year, stats in summary_by_year.items():
        print(f"  • Ano {year}: {stats['count']} caixas | Total: R$ {stats['total_val']:,.2f}")
    print(f"Total de unidades integradas: {len(units_set)}")
    print(f"Unidades: {sorted(list(units_set))}")

if __name__ == '__main__':
    main()
