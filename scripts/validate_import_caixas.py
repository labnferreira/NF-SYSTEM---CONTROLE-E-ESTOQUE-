import openpyxl
from datetime import datetime, date
import re
import unicodedata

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
    # Handle Brazilian number format 1.234,56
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
    # Try formats
    for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%Y-%m-%d %H:%M:%S', '%d-%m-%Y'):
        try:
            return datetime.strptime(s, fmt).strftime('%Y-%m-%d')
        except:
            pass
    return None

all_records = []

for year, file_path in files:
    print(f"\nVerificando ano {year} ({file_path})...")
    wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
    sheet = wb[wb.sheetnames[0]]
    
    rows = list(sheet.iter_rows(values_only=True))
    year_records = []
    skipped_rows = 0
    
    for r_idx, row in enumerate(rows[24:], start=25): # Data starts at row 25
        if not row:
            continue
        
        raw_date = row[0]
        raw_unidade = row[1]
        
        if raw_date is None and raw_unidade is None:
            continue
            
        unidade_str = str(raw_unidade or '').strip()
        if not unidade_str or unidade_str in ('Unidade', 'Somatório', 'Total', 'None'):
            skipped_rows += 1
            continue
            
        dt_str = parse_date(raw_date, year)
        if not dt_str:
            # If date could not be parsed but unit exists
            skipped_rows += 1
            continue
            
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
        
        # Calculate total
        entradas = dinheiro + pix + debito + credito + outros
        total_calc = round(max(0.0, entradas - saidas), 2)
        
        # If sheet has total recebido, use it or fallback to total_calc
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
            "observacoes": f"Importado da planilha {year}" + (f" | Diferença: R$ {diferenca:.2f}" if diferenca != 0 else ""),
            "created_at": f"{dt_str}T12:00:00.000Z",
            "updated_at": f"{datetime.now().strftime('%Y-%m-%d')}T12:00:00.000Z"
        }
        
        year_records.append(item)
        
    print(f"  Ano {year}: {len(year_records)} registros válidos encontrados (linhas ignoradas: {skipped_rows})")
    all_records.extend(year_records)
    wb.close()

print(f"\n========================================================")
print(f"TOTAL GERAL DE REGISTROS A IMPORTAR: {len(all_records)}")
total_valor = sum(r['valorTotal'] for r in all_records)
print(f"VALOR TOTAL DOS CAIXAS: R$ {total_valor:,.2f}")
print(f"AMOSTRA (PRIMEIRO REGISTRO):")
print(all_records[0])
print(f"AMOSTRA (ÚLTIMO REGISTRO):")
print(all_records[-1])
