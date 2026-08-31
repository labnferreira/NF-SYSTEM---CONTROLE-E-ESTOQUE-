import openpyxl
from datetime import datetime, date
import re
import unicodedata
import urllib.request
import json

file_path = r"C:\Users\Usuário\Downloads\caixas nfsystem\CONTROLE CAIXAS ALAN.xlsm"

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

def parse_date(val):
    if val is None:
        return None
    if isinstance(val, (datetime, date)):
        if val.year < 2020:
            return None
        return val.strftime('%Y-%m-%d')
    s = str(val).strip()
    if not s or s in ('Data', 'Somatório', 'None'):
        return None
    for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%Y-%m-%d %H:%M:%S', '%d-%m-%Y'):
        try:
            d = datetime.strptime(s, fmt)
            if d.year < 2020:
                return None
            return d.strftime('%Y-%m-%d')
        except:
            pass
    return None

wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
sheet = wb["Caixas"]

records_2026 = []
for r_idx, row in enumerate(sheet.iter_rows(values_only=True), start=1):
    if r_idx < 25 or not row or row[0] is None or row[1] is None:
        continue
    u_str = str(row[1]).strip()
    if not u_str or u_str in ('Unidade', 'Somatório', 'Total'):
        continue
    dt_str = parse_date(row[0])
    if not dt_str:
        continue
    if dt_str.startswith('2026'):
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
        
        records_2026.append({
            'row': r_idx,
            'data': dt_str,
            'unidade': u_str,
            'dinheiro': dinheiro,
            'pix': pix,
            'envio': envio,
            'saidas': saidas,
            'outros': outros,
            'total': total_final
        })

wb.close()

print(f"Total de registros de 2026 encontrados na nova planilha: {len(records_2026)}")
print(f"Primeiros 3 de 2026:")
for r in records_2026[:3]:
    print(" ", r)
print(f"Últimos 3 de 2026:")
for r in records_2026[-3:]:
    print(" ", r)
print(f"Soma total 2026: R$ {sum(r['total'] for r in records_2026):,.2f}")
