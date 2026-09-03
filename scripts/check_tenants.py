import urllib.request
import urllib.parse
import json

anon_key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro'
rest_url = 'https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b'

for t in ['laboratorio-teste', '8188', 'matriz-padrao', 'demo-matriz', 'matriz']:
    prefix = f'tenant:{t}:financeiro:contas_pagar:'
    url = f'{rest_url}?key=ilike.{urllib.parse.quote(prefix)}%25&select=key'
    req = urllib.request.Request(url, headers={'apikey': anon_key, 'Authorization': f'Bearer {anon_key}'})
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            print(f'Tenant "{t}": {len(data)} contas encontradas')
    except Exception as e:
        print(f'Tenant "{t}": Erro {e}')
