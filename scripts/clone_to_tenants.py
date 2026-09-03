import urllib.request
import urllib.parse
import json

anon_key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro'
rest_url = 'https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b'

# 1. Busca as 37 contas existentes em laboratorio-teste
prefix_src = 'tenant:laboratorio-teste:financeiro:contas_pagar:'
url = f'{rest_url}?key=ilike.{urllib.parse.quote(prefix_src)}%25&select=key,value&order=key.asc'
req = urllib.request.Request(url, headers={'apikey': anon_key, 'Authorization': f'Bearer {anon_key}'})

with urllib.request.urlopen(req) as resp:
    items = json.loads(resp.read().decode('utf-8'))

print(f'Total de contas lidas de laboratorio-teste: {len(items)}')

# 2. Clona para os outros tenants para garantir 100% de compatibilidade
target_tenants = ['8188', 'matriz-padrao', 'demo-matriz']

for target in target_tenants:
    print(f'Clonando para tenant "{target}"...')
    for i, item in enumerate(items, 1):
        v = item['value'].copy()
        v['matrizCodigo'] = '8188'
        cid = v['id']
        key = f'tenant:{target}:financeiro:contas_pagar:{cid}'
        payload = [{'key': key, 'value': v}]
        req_post = urllib.request.Request(
            rest_url,
            data=json.dumps(payload).encode('utf-8'),
            headers={
                'Content-Type': 'application/json',
                'apikey': anon_key,
                'Authorization': f'Bearer {anon_key}',
                'Prefer': 'resolution=merge-duplicates'
            },
            method='POST'
        )
        try:
            with urllib.request.urlopen(req_post) as r:
                pass
        except Exception as e:
            print(f'  Erro no item {i}: {e}')
    print(f'  Concluído para "{target}"!')

print('\nTodos os tenants sincronizados!')
