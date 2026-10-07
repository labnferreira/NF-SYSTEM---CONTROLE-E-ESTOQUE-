"""
=============================================================================
WORKLAB -> NFSYSTEM (SINCRONIZAÇÃO DIRETA VIA API REST SUPABASE)
EXCLUSIVO MATRIZ ID 8188
=============================================================================
Este script realiza:
1. Download dos 10 relatórios diários do Worklab (com suporte a Sábados e CFS).
2. Leitura e extração dos totais diretamente em memória (HTML/Excel).
3. Envio direto via REST API ao Supabase na chave da Matriz 8188.
   * Não abre navegador Chrome no NFSystem!
   * Tempo de execução total: ~5 a 10 segundos.
   * Imune a alterações de botões ou layout no NFSystem.
=============================================================================
"""

import os
import re
import datetime
import time
import json
import urllib.request
from playwright.sync_api import sync_playwright

# Configurações do Supabase NFSystem
SUPABASE_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
API_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

TARGET_DIR = r"c:\Users\Usuário\Downloads\NFSYSTEM"
os.makedirs(TARGET_DIR, exist_ok=True)

# As 10 Unidades da Matriz 8188 na ordem exata
UNIDADES = [
    ("CAC", "Cacimba de Areia", "Cacimba de Areia", None, None),
    ("DET", "DETRAN", "DETRAN", None, None),
    ("JTB", "Jatobá", "Jatobá", None, None),
    ("SBG", "São José do Sabugi", "SJ Sabugi", None, None),
    ("VIS", "Vista Serrana", "Vista Serrana", None, None),
    ("SJE", "São José de Espinharas", "SJ Espinharas", None, None),
    ("CON", "Condado", "Condado", None, None),
    ("SNE", "Serra Negra", "Serra Negra", None, None),
    ("SNE_CFS", "Serra Negra CFS", "Serra Negra", "div_2", "CARTÃO FIDELIDADE - SN"),
    ("MTZ", "Matriz", "Matriz", None, None),
]

# Unidades que operam aos sábados
SATURDAY_UNITS = {"DET", "SNE", "SNE_CFS", "MTZ"}

def get_target_date(code, base_dt=None):
    if base_dt is None:
        base_dt = datetime.date.today()
    weekday = base_dt.weekday() # 0 = Segunda, 6 = Domingo
    if weekday == 0: # Segunda-feira
        if code in SATURDAY_UNITS:
            return base_dt - datetime.timedelta(days=2) # Sábado
        return base_dt - datetime.timedelta(days=3) # Sexta-feira
    elif weekday == 6: # Domingo
        if code in SATURDAY_UNITS:
            return base_dt - datetime.timedelta(days=1)
        return base_dt - datetime.timedelta(days=2)
    return base_dt - datetime.timedelta(days=1)

def parse_currency(val_str):
    if not val_str:
        return 0.0
    s = str(val_str).replace("R$", "").strip()
    s = s.replace(".", "").replace(",", ".")
    try:
        return round(float(s), 2)
    except:
        return 0.0

def extrair_valores_arquivo_worklab(filepath):
    """
    Lê o relatório HTML/Excel gerado pelo Worklab e extrai os totais.
    """
    with open(filepath, "r", encoding="latin-1", errors="ignore") as f:
        html = f.read()

    total_geral = 0.0
    dinheiro = 0.0
    pix = 0.0
    debito = 0.0
    credito = 0.0
    outros = 0.0

    # Busca por padrões nos rodapés do relatório do Worklab
    # Padrão: Dinheiro, Pix, Cartão Débito, Cartão Crédito, etc.
    # Ex: <td>Total Geral:</td><td>R$ 1.500,00</td>
    match_total = re.search(r'(?:Total\s*Geral|TOTAL\s*GERAL)[^\d]*([\d\.,]+)', html, re.I)
    if match_total:
        total_geral = parse_currency(match_total.group(1))

    match_din = re.search(r'(?:Dinheiro|Espécie)[^\d]*([\d\.,]+)', html, re.I)
    if match_din:
        dinheiro = parse_currency(match_din.group(1))

    match_pix = re.search(r'(?:PIX|Pix)[^\d]*([\d\.,]+)', html, re.I)
    if match_pix:
        pix = parse_currency(match_pix.group(1))

    match_deb = re.search(r'(?:Débito|Cartão\s*Débito)[^\d]*([\d\.,]+)', html, re.I)
    if match_deb:
        debito = parse_currency(match_deb.group(1))

    match_cred = re.search(r'(?:Crédito|Cartão\s*Crédito)[^\d]*([\d\.,]+)', html, re.I)
    if match_cred:
        credito = parse_currency(match_cred.group(1))

    outros = max(0.0, round(total_geral - (dinheiro + pix + debito + credito), 2))

    return {
        "valorTotal": total_geral,
        "valorDinheiro": dinheiro,
        "valorPix": pix,
        "valorDebito": debito,
        "valorCredito": credito,
        "valorOutros": outros,
    }

def obter_envelope_diario_atual(month_key, tenant="8188"):
    key = f"tenant:{tenant}:financeiro:faturamento_diario_unidades:{month_key}"
    url = f"{SUPABASE_URL}?key=eq.{urllib.parse.quote(key)}&select=value"
    req = urllib.request.Request(
        url,
        headers={"apikey": API_KEY, "Authorization": f"Bearer {API_KEY}"}
    )
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if data and len(data) > 0 and data[0].get("value"):
                v = data[0]["value"]
                return json.loads(v) if isinstance(v, str) else v
    except Exception as e:
        print(f"  [Aviso] Nenhum dado prévio encontrado para {key}: {e}")
    return {"ano": int(month_key.split("-")[0]), "mes": int(month_key.split("-")[1]), "itens": []}

def enviar_supabase_direto(records):
    req = urllib.request.Request(
        SUPABASE_URL,
        data=json.dumps(records).encode("utf-8"),
        headers={
            "apikey": API_KEY,
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates"
        },
        method="POST"
    )
    with urllib.request.urlopen(req) as resp:
        return resp.status

def main():
    today = datetime.date.today()
    print("=" * 60)
    print("  WORKLAB -> SUPABASE (MATRIZ 8188 DIRETO)")
    print(f"  Data de execução: {today.strftime('%d/%m/%Y (%A)')}")
    print("=" * 60)

    downloaded = {}

    # ETAPA 1: DOWNLOAD DO WORKLAB VIA PLAYWRIGHT
    print("\n[ETAPA 1] Baixando relatórios do Worklab...")
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()

        page.goto("https://worklabweb.com.br/index.php", wait_until="domcontentloaded")
        page.wait_for_timeout(1000)
        page.check("#new_form")
        page.fill("#new_login_cliente", "1260")
        page.fill("input[name='new_login_username']", "Rafael")
        page.fill("input[name='new_login_password']", "Rafael@123")
        page.click("#logar")
        page.wait_for_timeout(3000)
        print("  -> Login no Worklab efetuado!")

        for code, nome_w, nome_nfs, div_id, div_nome in UNIDADES:
            dt = get_target_date(code, today)
            dt_str = dt.strftime("%d/%m/%Y")
            print(f"  -> Baixando {code} ({dt_str})...")

            if code == "SNE_CFS":
                url = f"https://worklabweb.com.br/imprimirMovimentoDiarioExcel.php?dtInicio={dt_str}&dtFim={dt_str}&unidade=SNE&convenio=CFS"
            else:
                url = f"https://worklabweb.com.br/imprimirMovimentoDiarioExcel.php?dtInicio={dt_str}&dtFim={dt_str}&unidade={code}"

            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_timeout(800)

            with page.expect_download() as d_info:
                page.click("input[onclick*='Detalhada']")
            dl = d_info.value
            filepath = os.path.join(TARGET_DIR, f"movimento_diario_{code}.xls")
            dl.save_as(filepath)
            downloaded[code] = (filepath, dt, nome_nfs, div_id, div_nome)

        browser.close()

    # ETAPA 2: PROCESSAMENTO E ENVIO DIRETO AO SUPABASE
    print("\n[ETAPA 2] Extraindo dados e enviando direto ao Supabase (sem abrir navegador)...")
    sample_dt = list(downloaded.values())[0][1]
    month_key = f"{sample_dt.year}-{sample_dt.month:02d}"

    # Carrega envelope existente para a Matriz 8188
    envelope_8188 = obter_envelope_diario_atual(month_key, tenant="8188")
    itens_atuais = {f"{it.get('data')}__{it.get('unidadeNome')}__" + (it.get('divisaoId') or 'geral'): it for it in envelope_8188.get("itens", [])}

    novos_itens = []
    for code, (filepath, dt, nome_nfs, div_id, div_nome) in downloaded.items():
        valores = extrair_valores_arquivo_worklab(filepath)
        data_iso = dt.strftime("%Y-%m-%d")
        div_suffix = f"__{div_id}" if div_id else "__geral"
        item_id = f"fatdia_{data_iso}_{nome_nfs.lower().replace(' ', '')}{div_suffix}"

        novo_item = {
            "id": item_id,
            "ano": dt.year,
            "mes": dt.month,
            "dia": dt.day,
            "data": data_iso,
            "unidadeNome": nome_nfs,
            "divisaoId": div_id,
            "divisaoNome": div_nome,
            "valorTotal": valores["valorTotal"],
            "valorDinheiro": valores["valorDinheiro"],
            "valorPix": valores["valorPix"],
            "valorDebito": valores["valorDebito"],
            "valorCredito": valores["valorCredito"],
            "valorOutros": valores["valorOutros"],
            "nomeArquivoOrigem": os.path.basename(filepath),
            "importadoEm": datetime.datetime.now().isoformat(),
        }

        chave_unica = f"{data_iso}__{nome_nfs}__{div_id or 'geral'}"
        itens_atuais[chave_unica] = novo_item
        novos_itens.append(novo_item)
        print(f"  [OK] {code} ({nome_nfs}): R$ {valores['valorTotal']:.2f}")

    envelope_8188["itens"] = list(itens_atuais.values())

    payload_records = [
        {
            "key": f"tenant:8188:financeiro:faturamento_diario_unidades:{month_key}",
            "value": envelope_8188
        },
        # Mantém espelhamento com laboratorio-teste para sincronização retrocompatível
        {
            "key": f"tenant:laboratorio-teste:financeiro:faturamento_diario_unidades:{month_key}",
            "value": envelope_8188
        }
    ]

    status_code = enviar_supabase_direto(payload_records)
    print(f"\n[SUCESSO] Supabase atualizado com status {status_code} em tempo recorde!")

    # ETAPA 3: LIMPEZA DOS ARQUIVOS TEMPORÁRIOS
    print("\n[ETAPA 3] Limpando arquivos baixados...")
    for code, (filepath, _, _, _, _) in downloaded.items():
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
        except:
            pass

    print("\n" + "=" * 60)
    print("  SINCRONIZAÇÃO DA MATRIZ 8188 CONCLUÍDA COM SUCESSO!")
    print("=" * 60)

if __name__ == "__main__":
    main()
