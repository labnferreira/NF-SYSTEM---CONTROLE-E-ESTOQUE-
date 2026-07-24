param(
  [Parameter(Mandatory = $true)]
  [string]$CsvPath,

  [Parameter(Mandatory = $true)]
  [string]$MatrizSlug,

  [Parameter(Mandatory = $true)]
  [string]$MatrizCodigo,

  [string]$ProjectId = "sqeeplhawcucvtyjrdew",

  [string]$AnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro",

  [switch]$ResetExisting,

  [int]$SkipCount = 0,

  [string]$ErrorLogPath = "",

  [switch]$ContinueOnError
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
  param([string]$Value)

  $text = ""
  if (-not [string]::IsNullOrWhiteSpace($Value)) {
    $text = $Value.Trim()
  }
  if (-not $text) { return $null }

  if ($text.Contains(',') -and $text.Contains('.')) {
    $text = $text.Replace('.', '').Replace(',', '.')
  } elseif ($text.Contains(',')) {
    $text = $text.Replace(',', '.')
  }

  $number = 0.0
  if ([double]::TryParse($text, [System.Globalization.NumberStyles]::Any, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$number)) {
    return [decimal]$number
  }

  throw "Valor numerico invalido: $Value"
}

function Invoke-FinanceiroApi {
  param(
    [string]$Method,
    [string]$Path,
    [object]$Body = $null
  )

  $headers = @{
    Authorization     = "Bearer $AnonKey"
    "x-user-role"     = "gestor"
    "x-matriz-slug"   = $MatrizSlug
    "x-matriz-codigo" = $MatrizCodigo
  }

  $uri = "https://$ProjectId.supabase.co/functions/v1/make-server-6f68749b/financeiro$Path"
  if ($null -eq $Body) {
    return Invoke-RestMethod -Method $Method -Uri $uri -Headers $headers
  }

  return Invoke-RestMethod -Method $Method -Uri $uri -Headers ($headers + @{ "Content-Type" = "application/json" }) -Body ($Body | ConvertTo-Json -Depth 6)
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

if (-not (Test-Path -LiteralPath $CsvPath)) {
  throw "Arquivo nao encontrado: $CsvPath"
}

$existingRaw = Invoke-FinanceiroApi -Method "GET" -Path "/expenses"
$existing = Convert-ToExpenseList $existingRaw

if ($existing.Count -gt 0 -and $SkipCount -eq 0) {
  if (-not $ResetExisting) {
    throw "A matriz $MatrizCodigo ja possui $($existing.Count) despesa(s). Use -ResetExisting para limpar antes da importacao."
  }

  foreach ($item in $existing) {
    try {
      Invoke-FinanceiroApi -Method "DELETE" -Path "/expenses/$($item.id)" | Out-Null
    } catch {
      $statusCode = $null
      if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
        $statusCode = [int]$_.Exception.Response.StatusCode
      }
      if ($statusCode -ne 404) {
        throw
      }
    }
  }
}

$rows = Import-Csv -LiteralPath $CsvPath
$rows = @($rows)
$sourceTotal = $rows.Count
if ($SkipCount -gt 0) {
  if ($SkipCount -ge $rows.Count) {
    throw "SkipCount ($SkipCount) excede ou esgota a quantidade de linhas do CSV ($($rows.Count))."
  }
  $rows = $rows | Select-Object -Skip $SkipCount
}
$total = @($rows).Count
if ($total -eq 0) {
  throw "Nenhuma linha encontrada no CSV."
}

$imported = 0
for ($index = 0; $index -lt $total; $index += 1) {
  $row = $rows[$index]
  try {
    $dataTransacao = Normalize-IsoDate $row.data_transacao
    $vencimento = Normalize-IsoDate $row.vencimento
    $dataPagamento = Normalize-IsoDate $row.data_pagamento
    $competencia = Normalize-Competencia $row.competencia $dataTransacao

    $payload = @{
      data_transacao   = $dataTransacao
      custo            = if ([string]::IsNullOrWhiteSpace($row.custo)) { $null } else { $row.custo.Trim() }
      fonte_financeira = if ([string]::IsNullOrWhiteSpace($row.fonte_financeira)) { $null } else { $row.fonte_financeira.Trim() }
      unidade          = if ([string]::IsNullOrWhiteSpace($row.unidade)) { $null } else { $row.unidade.Trim() }
      tipo             = if ([string]::IsNullOrWhiteSpace($row.tipo)) { $null } else { $row.tipo.Trim() }
      descricao        = if ([string]::IsNullOrWhiteSpace($row.descricao)) { $null } else { $row.descricao.Trim() }
      valor            = Normalize-Number $row.valor
      competencia      = $competencia
      vencimento       = $vencimento
      data_pagamento   = $dataPagamento
      forma_pagamento  = if ([string]::IsNullOrWhiteSpace($row.forma_pagamento)) { $null } else { $row.forma_pagamento.Trim() }
    }

    Invoke-FinanceiroApi -Method "POST" -Path "/expenses" -Body $payload | Out-Null
    $imported += 1
  } catch {
    if (-not $ContinueOnError) {
      throw
    }

    $absoluteRow = $SkipCount + $index + 2
    $message = "Linha $absoluteRow (id origem $($row.id)): $($_.Exception.Message)"
    Write-Warning $message
    if ($ErrorLogPath) {
      Add-Content -LiteralPath $ErrorLogPath -Value $message
    }
  }

  if ((($index + 1) % 100) -eq 0 -or ($index + 1) -eq $total) {
    Write-Output ("Importadas {0}/{1} da execucao atual (origem {2}/{3})" -f ($index + 1), $total, ($SkipCount + $index + 1), $sourceTotal)
  }
}

Write-Output ("Importacao concluida: {0} despesas processadas nesta execucao para a matriz {1} ({2})" -f $imported, $MatrizCodigo, $MatrizSlug)
