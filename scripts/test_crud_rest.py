import urllib.request
import json

ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
REST_URL = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
TENANT_PREFIX = "tenant:laboratorio-teste"

test_id = f"cx-test-crud-{int(time.time() if 'time' in dir() else 123456789)}"
test_key = f"{TENANT_PREFIX}:financeiro:caixa_diario:{test_id}"

print("1. Inserindo novo caixa...")
req_post = urllib.request.Request(
    REST_URL,
    data=json.dumps({
        "key": test_key,
        "value": {
            "id": test_id,
            "unidadeNome": "Matriz",
            "dataCaixa": "2026-08-28",
            "dataRecebimento": "2026-08-28",
            "valorDinheiro": 150.0,
            "valorPix": 50.0,
            "valorDebito": 0.0,
            "valorCredito": 0.0,
            "valorEnvioCaixa": 150.0,
            "valorSaida": 0.0,
            "valorOutros": 0.0,
            "valorTotal": 200.0,
            "status": "conferido",
            "responsavel": "Igor"
        }
    }).encode('utf-8'),
    headers={
        "Authorization": f"Bearer {ANON_KEY}",
        "apikey": ANON_KEY,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    },
    method="POST"
)
with urllib.request.urlopen(req_post) as resp:
    print("Post status:", resp.status)

print("\n2. Consultando caixa inserido...")
url_get = f"{REST_URL}?key=eq.{test_key}"
req_get = urllib.request.Request(url_get, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY})
with urllib.request.urlopen(req_get) as resp:
    data = json.loads(resp.read().decode('utf-8'))
    print("Encontrado:", len(data) == 1, data)

print("\n3. Deletando caixa...")
url_del = f"{REST_URL}?key=eq.{test_key}"
req_del = urllib.request.Request(url_del, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY}, method="DELETE")
with urllib.request.urlopen(req_del) as resp:
    print("Delete status:", resp.status)

print("\n4. Consultando após exclusão...")
req_get2 = urllib.request.Request(url_get, headers={"Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY})
with urllib.request.urlopen(req_get2) as resp:
    data2 = json.loads(resp.read().decode('utf-8'))
    print("Ainda existe?:", len(data2) > 0, data2)
