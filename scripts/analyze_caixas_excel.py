import os
import openpyxl
from datetime import datetime, date

files = [
    ("2024", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2024.xlsx"),
    ("2025", r"C:\Users\Usuário\Downloads\caixas nfsystem\Caixa 2025.xlsx"),
    ("2026", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2026.xlsx"),
]

for year, file_path in files:
    print("=" * 70)
    print(f"ANO {year}: {file_path}")
    wb = openpyxl.load_workbook(file_path, data_only=True)
    
    for sheet_name in wb.sheetnames:
        sheet = wb[sheet_name]
        print(f"\n--- ABA: '{sheet_name}' (max_row={sheet.max_row}, max_column={sheet.max_column}) ---")
        
        header_row_idx = None
        headers = []
        
        for r_idx in range(1, min(40, sheet.max_row + 1)):
            row_vals = [sheet.cell(r_idx, c_idx).value for c_idx in range(1, sheet.max_column + 1)]
            row_str = [str(v).strip().replace('\n', ' ') if v is not None else '' for v in row_vals]
            if 'Data' in row_str and 'Unidade' in row_str:
                header_row_idx = r_idx
                headers = row_str
                print(f"Cabeçalho encontrado na linha {header_row_idx}: {headers[:16]}")
                break
                
        if header_row_idx is None:
            print("Cabeçalho NÃO encontrado nesta aba!")
            continue
            
        data_count = 0
        units_found = set()
        dates_found = []
        
        for r_idx in range(header_row_idx + 1, sheet.max_row + 1):
            val_data = sheet.cell(r_idx, 1).value
            val_unidade = sheet.cell(r_idx, 2).value
            
            if val_data is None and val_unidade is None:
                continue
                
            # If val_data is a datetime or string or number
            if val_unidade and str(val_unidade).strip():
                data_count += 1
                units_found.add(str(val_unidade).strip())
                if isinstance(val_data, (datetime, date)):
                    dates_found.append(val_data)
                    
        print(f"Total de registros de caixas válidos: {data_count}")
        print(f"Unidades encontradas ({len(units_found)}): {sorted(list(units_found))}")
        if dates_found:
            print(f"Período de datas: {min(dates_found)} até {max(dates_found)}")
            
    wb.close()
