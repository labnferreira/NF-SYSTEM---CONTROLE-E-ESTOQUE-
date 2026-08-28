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
    for r_idx in range(24, min(40, len(rows))):
        row = rows[r_idx]
        data = row[0]
        unidade = row[1]
        dinheiro = row[2] or 0
        pix = row[3] or 0
        credito = row[4] or 0
        debito = row[5] or 0
        nao_inf = row[6] or 0
        boleto = row[7] or 0
        transf = row[8] or 0
        cheque = row[9] or 0
        envio = row[10] or 0
        saidas = row[11] or 0
        dif = row[12] or 0
        tot_rec = row[13] or 0
        tot_fat = row[14] or 0
        
        # Calculate
        entradas = sum([float(x) for x in [dinheiro, pix, credito, debito, nao_inf, boleto, transf, cheque, envio] if isinstance(x, (int, float))])
        saida_val = float(saidas) if isinstance(saidas, (int, float)) else 0.0
        total_calc = max(0.0, entradas - saida_val)
        
        print(f"Data: {data} | Unidade: {unidade}")
        print(f"  Dinheiro: {dinheiro}, Pix: {pix}, Credito: {credito}, Debito: {debito}, NaoInf: {nao_inf}, Boleto: {boleto}, Transf: {transf}, Cheque: {cheque}, Envio: {envio}, Saidas: {saidas}")
        print(f"  Total Calc: {total_calc:.2f} | Tot Rec: {tot_rec} | Tot Fat: {tot_fat}")
        
    wb.close()
