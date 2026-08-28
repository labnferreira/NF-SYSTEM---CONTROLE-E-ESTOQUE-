import openpyxl

files = [
    ("2024", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2024.xlsx"),
    ("2025", r"C:\Users\Usuário\Downloads\caixas nfsystem\Caixa 2025.xlsx"),
    ("2026", r"C:\Users\Usuário\Downloads\caixas nfsystem\caixa - 2026.xlsx"),
]

for year, file_path in files:
    print("=" * 70)
    print(f"ANO {year}: {file_path}")
    wb = openpyxl.load_workbook(file_path, data_only=True, read_only=True)
    sheet = wb[wb.sheetnames[0]]
    
    rows = list(sheet.iter_rows(values_only=True))
    for r_idx in range(15, min(35, len(rows))):
        row = rows[r_idx]
        non_empty = [c for c in row if c is not None]
        if non_empty:
            print(f"Linha {r_idx + 1}: {row[:16]}")
    wb.close()
