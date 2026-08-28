import urllib.request
import json

anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"

test_id = "test-caixa-123"
test_key = f"tenant:laboratorio-teste:financeiro:caixa_diario:{test_id}"

payload = {
    "key": test_key,
    "value": {
        "id": test_id,
        "unidadeNome": "Matriz",
        "dataCaixa": "2026-08-28",
        "dataRecebimento": "2026-08-28",
        "valorDinheiro": 100.0,
        "valorPix": 50.0,
        "valorDebito": 0.0,
        "valorCredito": 0.0,
        "valorEnvioCaixa": 100.0,
        "valorSaida": 0.0,
        "valorOutros": 0.0,
        "valorTotal": 150.0,
        "status": "conferido",
        "responsavel": "Igor",
        "created_at": "2026-08-28T14:50:00.000Z",
        "updated_at": "2026-08-28T14:50:00.000Z"
    }
}

# Upsert
url = "https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b"
req = urllib.request.Request(
    url,
    data=json.dumps(payload).encode('utf-8'),
    headers={
        "Authorization": f"Bearer {anon_key}",
        "apikey": anon_key,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    },
    method="POST"
)

try:
    with urllib.request.urlopen(req) as response:
        print("Upsert status:", response.status)
except Exception as e:
    print("Erro no upsert:", e)

# Query back
url_get = f"https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b?key=eq.{test_key}"
req_get = urllib.request.Request(
    url_get,
    headers={
        "Authorization": f"Bearer {anon_key}",
        "apikey": anon_key,
    },
    method="GET"
)

try:
    with urllib.request.urlopen(req_get) as response:
        data = json.loads(response.read().decode('utf-8'))
        print("Query back:", data)
except Exception as e:
    print("Erro no get:", e)

# Delete test key
url_del = f"https://sqeeplhawcucvtyjrdew.supabase.co/rest/v1/kv_store_6f68749b?key=eq.{test_key}"
req_del = urllib.request.Request(
    url_del,
    headers={
        "Authorization": f"Bearer {anon_key}",
        "apikey": anon_key,
    },
    method="DELETE"
)
try:
    with urllib.request.urlopen(req_del) as response:
        print("Delete test key status:", response.status)
except Exception as e:
    print("Erro no delete:", e)
