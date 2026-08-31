import openpyxl
from datetime import datetime, date
from collections import Counter

file_path = r"C:\Users\Usuário\Downloads\caixas nfsystem\CONTROLE CAIXAS ALAN.xlsm"

wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
sheet = wb["Caixas"]

years_count = Counter()
units_set = set()
valid_rows = 0
total_val = 0.0

for r_idx, row in enumerate(sheet.iter_rows(values_only=True), start=1):
    if r_idx < 25:
        continue
    if not row or row[0] is None or row[1] is None:
        continue
        
    raw_date = row[0]
    raw_unidade = row[1]
    
    unidade_str = str(raw_unidade or '').strip()
    if not unidade_str or unidade_str in ('Unidade', 'Somatório', 'Total', 'None'):
        continue
        
    dt = None
    if isinstance(raw_date, (datetime, date)):
        dt = raw_date
    elif isinstance(raw_date, str):
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%Y-%m-%d %H:%M:%S', '%d-%m-%Y'):
            try:
                dt = datetime.strptime(raw_date.strip(), fmt)
                break
            except:
                pass
                
    if not dt:
        continue
        
    year = str(dt.year)
    years_count[year] += 1
    units_set.add(unidade_str)
    valid_rows += 1

wb.close()

print(f"Total de linhas válidas em CONTROLE CAIXAS ALAN.xlsm: {valid_rows}")
print("Contagem por ano:")
for y, cnt in sorted(years_count.items()):
    print(f"  Ano {y}: {cnt} registros")
print(f"\nUnidades encontradas ({len(units_set)}):")
print(sorted(list(units_set)))
