import os
import openpyxl

files = [
    r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2024.xlsx",
    r"C:\Users\Usuário\Downloads\caixas nfsystem\Caixa 2025.xlsx",
    r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2026.xlsx",
]

for file_path in files:
    print("=" * 60)
    print("ARQUIVO:", file_path)
    wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
    sheet = wb[wb.sheetnames[0]]
    
    non_empty = []
    for idx, row in enumerate(sheet.iter_rows(values_only=True)):
        if any(cell is not None for cell in row):
            non_empty.append((idx, [c for c in row if c is not None]))
            if len(non_empty) >= 15:
                break
                
    print(f"Primeiras linhas não-vazias ({len(non_empty)} encontradas):")
    for r_idx, r_val in non_empty:
        print(f"Linha original {r_idx}: {r_val}")
        
    wb.close()
