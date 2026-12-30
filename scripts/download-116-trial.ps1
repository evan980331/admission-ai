$baseUrl = "https://www.cac.edu.tw/mobile_apply116/coLqrys_appLyk_cK84rTs6/html"
$rawDir = "D:\落點\data\raw\official\116\application\departments"

# Test departments from different schools and types
$testDepts = @()
$testDepts += @{code="001012"; school="001"; name="NTU-Chinese"; type="Literature"}
$testDepts += @{code="001242"; school="001"; name="NTU-Medicine"; type="Medicine"}
$testDepts += @{code="001572"; school="001"; name="NTU-EE"; type="Engineering"}
$testDepts += @{code="002012"; school="002"; name="NTNU-Education"; type="Education"}
$testDepts += @{code="004012"; school="004"; name="NCKU-Chinese"; type="Literature"}
$testDepts += @{code="004332"; school="004"; name="NCKU-Medicine"; type="Medicine"}
$testDepts += @{code="009432"; school="009"; name="THU-Music-Performance"; type="Tech/Music"}
$testDepts += @{code="011352"; school="011"; name="NCTU-CS"; type="Engineering/CS"}
$testDepts += @{code="013012"; school="013"; name="NYCU-EE"; type="Engineering"}
$testDepts += @{code="015012"; school="015"; name="FJU-MechCE"; type="Engineering/Private"}

foreach ($dept in $testDepts) {
  $url = "$baseUrl/$($dept.code).htm"
  try {
    $response = Invoke-WebRequest -Uri $url -TimeoutSec 15
    $html = $response.Content
    $shaBytes = [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes($html))
    $shaHex = ($shaBytes | ForEach-Object { $_.ToString("x2") }) -join ""
    
    $fileName = "$($dept.code).htm"
    $filePath = Join-Path $rawDir $fileName
    $metaPath = "$filePath.meta.json"
    
    Set-Content -Path $filePath -Value $html -Encoding UTF8
    
    $meta = @{
      sourceType = "official"
      sourceUrl = $url
      fetchedAt = (Get-Date).ToString("o")
      academicYear = 116
      departmentCode = $dept.code
      schoolCode = $dept.school
      sha256 = $shaHex
      acquisitionMethod = "browser_cdp_direct_fetch_trial"
      parserVersion = "official-detail-parser-v0.1.0"
      status = "captured"
      httpStatus = $response.StatusCode
      bytes = $html.Length
    }
    $metaJson = $meta | ConvertTo-Json -Depth 10
    Set-Content -Path $metaPath -Value $metaJson -Encoding UTF8
    
    Write-Host "OK $($dept.code) $($dept.name) - $($response.StatusCode) - $($html.Length) bytes - SHA: $($shaHex.Substring(0,16))"
  } catch {
    Write-Host "FAIL $($dept.code) $($dept.name) - $($_.Exception.Message)"
  }
}

Write-Host "=== Trial download complete ==="
