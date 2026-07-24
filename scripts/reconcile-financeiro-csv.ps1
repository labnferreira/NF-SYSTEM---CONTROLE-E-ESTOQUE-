param(
  [Parameter(Mandatory = $true)]
  [string]$CsvPath,

  [Parameter(Mandatory = $true)]
  [string]$MatrizSlug,

  [Parameter(Mandatory = $true)]
  [string]$MatrizCodigo,

  [string]$ProjectId = "sqeeplhawcucvtyjrdew",

  [string]$AnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro"
)

$ErrorActionPreference = "Stop"

function Normalize-IsoDate {
  param([string]$Value)

  $text = ""
  if (-not [string]::IsNullOrWhiteSpace($Value)) {
    $text = $Value.Trim()
  }
  if (-not $text) { return $null }

  if ($text -match '^\d{4}-\d{2}-\d{2}$') {
    return $text
  }

  if ($text -match '^\d{1,2}/\d{1,2}/\d{4}$') {
    $parts = $text.Split('/')
    return "{0}-{1}-{2}" -f $parts[2], $parts[1].PadLeft(2, '0'), $parts[0].PadLeft(2, '0')
  }

  if ($text -match '^\d{4}-\d{2}$') {
    return "$text-01"
  }

  return $null
}

function Normalize-Competencia {
  param(
    [string]$Value,
    [string]$FallbackDate
  )

  $text = ""
  if (-not [string]::IsNullOrWhiteSpace($Value)) {
    $text = $Value.Trim()
  }
  if (-not $text) {
    if ($FallbackDate -and $FallbackDate.Length -ge 7) {
      return "{0}-01" -f $FallbackDate.Substring(0, 7)
    }
    return $null
  }

  if ($text -match '^\d{4}-\d{2}(?:-\d{2})?$') {
    return "{0}-01" -f $text.Substring(0, 7)
  }

  $monthMap = @{
    "jan" = "01"; "fev" = "02"; "mar" = "03"; "abr" = "04"; "mai" = "05"; "jun" = "06";
    "jul" = "07"; "ago" = "08"; "set" = "09"; "out" = "10"; "nov" = "11"; "dez" = "12"
  }

  if ($text -match '^([A-Za-z]{3})/(\d{2})$') {
    $monthKey = $matches[1].ToLowerInvariant()
    if ($monthMap.ContainsKey($monthKey)) {
      return "20{0}-{1}-01" -f $matches[2], $monthMap[$monthKey]
    }
  }

  return $null
}

function Normalize-Number {
  param([object]$Value)

  if ($null -eq $Value) { return $null }
  $text = [string]$Value
  if ([string]::IsNullOrWhiteSpace($text)) { return $null }
  $text = $text.Trim()

  if ($text.Contains(',') -and $text.Contains('.')) {
    $text = $text.Replace('.', '').Replace(',', '.')
  } elseif ($text.Contains(',')) {
    $text = $text.Replace(',', '.')
  }

  $number = 0.0
  if ([double]::TryParse($text, [System.Globalization.NumberStyles]::Any, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$number)) {
    return [math]::Round($number, 2)
  }

  throw "Valor numerico invalido: $Value"
}

function Normalize-Text {
  param([object]$Value)

  if ($null -eq $Value) { return $null }
  $text = [string]$Value
  if ([string]::IsNullOrWhiteSpace($text)) { return $null }
  return $text.Trim()
}

function Build-Signature {
  param(
    [string]$DataTransacao,
    [string]$Custo,
    [string]$FonteFinanceira,
    [string]$Unidade,
    [string]$Tipo,
    [string]$Descricao,
    [object]$Valor,
    [string]$Competencia,
    [string]$Vencimento,
    [string]$DataPagamento,
    [string]$FormaPagamento
  )

  $obj = [ordered]@{
    data_transacao   = Normalize-Text $DataTransacao
    custo            = Normalize-Text $Custo
    fonte_financeira = Normalize-Text $FonteFinanceira
    unidade          = Normalize-Text $Unidade
    tipo             = Normalize-Text $Tipo
    descricao        = Normalize-Text $Descricao
    valor            = Normalize-Number $Valor
    competencia      = Normalize-Text $Competencia
    vencimento       = Normalize-Text $Vencimento
    data_pagamento   = Normalize-Text $DataPagamento
    forma_pagamento  = Normalize-Text $FormaPagamento
  }
  return ($obj | ConvertTo-Json -Compress)
}

function Invoke-FinanceiroApi {
  param(
    [string]$Method,
    [string]$Path
  )

  $headers = @{
    Authorization     = "Bearer $AnonKey"
    "x-user-role"     = "gestor"
    "x-matriz-slug"   = $MatrizSlug
    "x-matriz-codigo" = $MatrizCodigo
  }

  $uri = "https://$ProjectId.supabase.co/functions/v1/make-server-6f68749b/financeiro$Path"
  return Invoke-RestMethod -Method $Method -Uri $uri -Headers $headers
}

function Convert-ToExpenseList {
  param([object]$Value)

  if ($null -eq $Value) {
    return @()
  }

  if ($Value -is [System.Array]) {
    return @($Value)
  }

  $properties = @($Value.PSObject.Properties | Where-Object { $_.MemberType -eq "NoteProperty" })
  if ($properties.Count -eq 0) {
    return @($Value)
  }

  $arrayProperties = @(
    $properties | Where-Object {
      $propValue = $_.Value
      $propValue -is [System.Array] -or (
        $propValue -is [System.Collections.IList] -and -not ($propValue -is [string])
      )
    }
  )
  if ($arrayProperties.Count -eq 0) {
    return @($Value)
  }

  $counts = @($arrayProperties | ForEach-Object { @($_.Value).Count } | Where-Object { $_ -gt 0 })
  if ($counts.Count -eq 0) {
    return @()
  }

  $rowCount = ($counts | Measure-Object -Maximum).Maximum
  $items = @()
  for ($index = 0; $index -lt $rowCount; $index += 1) {
    $row = [ordered]@{}
    foreach ($property in $properties) {
      $propValue = $property.Value
      if ($propValue -is [System.Array] -or (
        $propValue -is [System.Collections.IList] -and -not ($propValue -is [string])
      )) {
        $values = @($propValue)
        if ($index -lt $values.Count) {
          $row[$property.Name] = $values[$index]
        } else {
          $row[$property.Name] = $null
        }
      } else {
        $row[$property.Name] = $propValue
      }
    }
    $items += [pscustomobject]$row
  }

  return $items
}

$desiredCounts = @{}
$rows = Import-Csv -LiteralPath $CsvPath
foreach ($row in $rows) {
  $dataTransacao = Normalize-IsoDate $row.data_transacao
  $vencimento = Normalize-IsoDate $row.vencimento
  $dataPagamento = Normalize-IsoDate $row.data_pagamento
  $competencia = Normalize-Competencia $row.competencia $dataTransacao
  $signature = Build-Signature `
    -DataTransacao $dataTransacao `
    -Custo $row.custo `
    -FonteFinanceira $row.fonte_financeira `
    -Unidade $row.unidade `
    -Tipo $row.tipo `
    -Descricao $row.descricao `
    -Valor $row.valor `
    -Competencia $competencia `
    -Vencimento $vencimento `
    -DataPagamento $dataPagamento `
    -FormaPagamento $row.forma_pagamento

  if (-not $desiredCounts.ContainsKey($signature)) {
    $desiredCounts[$signature] = 0
  }
  $desiredCounts[$signature] += 1
}

$existing = Convert-ToExpenseList (Invoke-FinanceiroApi -Method "GET" -Path "/expenses")
$groups = @{}
foreach ($item in $existing) {
  $signature = Build-Signature `
    -DataTransacao $item.data_transacao `
    -Custo $item.custo `
    -FonteFinanceira $item.fonte_financeira `
    -Unidade $item.unidade `
    -Tipo $item.tipo `
    -Descricao $item.descricao `
    -Valor $item.valor `
    -Competencia $item.competencia `
    -Vencimento $item.vencimento `
    -DataPagamento $item.data_pagamento `
    -FormaPagamento $item.forma_pagamento

  if (-not $groups.ContainsKey($signature)) {
    $groups[$signature] = @()
  }
  $groups[$signature] += $item
}

$deleted = 0
foreach ($signature in $groups.Keys) {
  $items = @($groups[$signature] | Sort-Object id)
  $desired = 0
  if ($desiredCounts.ContainsKey($signature)) {
    $desired = [int]$desiredCounts[$signature]
  }

  if ($items.Count -le $desired) {
    continue
  }

  $toDelete = $items | Select-Object -Skip $desired
  foreach ($item in $toDelete) {
    Invoke-FinanceiroApi -Method "DELETE" -Path "/expenses/$($item.id)" | Out-Null
    $deleted += 1
  }
}

Write-Output ("Reconciliacao concluida. Registros excluidos: {0}" -f $deleted)
