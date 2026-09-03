import urllib.request
import urllib.parse
import json

anon_key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro'
rest_url = 'https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b'
prefix = 'tenant:laboratorio-teste:financeiro:contas_pagar:'

url = f'{rest_url}?key=ilike.{urllib.parse.quote(prefix)}%25&select=key,value'
req = urllib.request.Request(url, headers={'apikey': anon_key, 'Authorization': f'Bearer {anon_key}'})
with urllib.request.urlopen(req) as resp:
    data = json.loads(resp.read().decode('utf-8'))
    print('Total de contas no Supabase para laboratorio-teste:', len(data))
    set_09 = [d for d in data if d['value'].get('mesCompetencia') == '09']
    set_10 = [d for d in data if d['value'].get('mesCompetencia') == '10']
    print(f'Contas de 09/2026 (Setembro): {len(set_09)} contas | Total: R$ {sum(d["value"]["valor"] for d in set_09):,.2f}')
    print(f'Contas de 10/2026 (Outubro):  {len(set_10)} contas | Total: R$ {sum(d["value"]["valor"] for d in set_10):,.2f}')
    print(f'Total Geral (09 + 10):        {len(data)} contas | Total: R$ {sum(d["value"]["valor"] for d in data):,.2f}')
