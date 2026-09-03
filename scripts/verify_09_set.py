import urllib.request
import urllib.parse
import json

anon_key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro'
rest_url = 'https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b'
prefix = 'tenant:laboratorio-teste:financeiro:contas_pagar:'

url = f'{rest_url}?key=ilike.{urllib.parse.quote(prefix)}%25&select=key,value&order=key.asc'
req = urllib.request.Request(url, headers={'apikey': anon_key, 'Authorization': f'Bearer {anon_key}'})

with urllib.request.urlopen(req) as resp:
    data = json.loads(resp.read().decode('utf-8'))
    print(f'Total de contas no Supabase para Matriz 8188: {len(data)}')
    total_valor = 0.0
    for i, item in enumerate(data, 1):
        v = item['value']
        nome = v['arquivoConta']['nome']
        val = v['valor']
        total_valor += val
        url = v['arquivoConta']['url']
        is_pdf_real = url.startswith('data:application/pdf;base64,') or url.startswith('data:image/')
        kb = len(url) // 1024
        print(f"[{i:02d}] {nome[:40]:<40} | R$ {val:>8.2f} | Venc: {v['dataVencimento']} | PDF embutido: {is_pdf_real} ({kb} KB)")
    print(f"\nValor total das contas de 09/2026: R$ {total_valor:,.2f}")
