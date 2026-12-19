& {
    $ErrorActionPreference = "Stop"

    $cloudName = (Read-Host "Enter Cloud Name").Trim()

    $backendKey = (Read-Host "Enter pizza-cafe-backend API Key").Trim()

    $rootKey = (Read-Host "Enter Root API Key").Trim()

    $secret = Read-Host "Enter Root API Secret" -AsSecureString

    if (
        $cloudName -notmatch '^[a-zA-Z0-9_-]+$' -or
        $backendKey -notmatch '^\d+$' -or
        $rootKey -notmatch '^\d+$' -or
        $backendKey -eq $rootKey
    ) {
        Write-Host "Invalid cloud name or API keys."
        return
    }

    $credential = New-Object System.Management.Automation.PSCredential(
        $rootKey, $secret
    )

    $pair = "${rootKey}:$($credential.GetNetworkCredential().Password)"

    $encoded = [Convert]::ToBase64String(
        [Text.Encoding]::UTF8.GetBytes($pair)
    )

    $headers = @{
        Authorization = "Basic $encoded"
    }

    $base = "https://api.cloudinary.com/v1_1/$cloudName"

    try {
        Write-Host "Finding pizza-cafe folder..."

        $folders = Invoke-RestMethod `
            -Uri "$base/folders" `
            -Headers $headers `
            -Method Get

        $folder = $folders.folders |
            Where-Object { $_.path -eq "pizza-cafe" }

        if (!$folder.external_id) {
            Write-Host "Pizza cafe folder not found."
            return
        }

        Write-Host "Folder found successfully."

        $folderId = $folder.external_id

        $body = @{
            principal = @{
                id = $backendKey
                type = "apiKey"
            }
            operation = "add"
            roles = @("cld::role::folder::manager")
        } | ConvertTo-Json -Depth 5

        $result = Invoke-RestMethod `
            -Uri "$base/folder_operations/invite/$folderId" `
            -Method Post `
            -Headers $headers `
            -ContentType "application/json" `
            -Body $body

        Write-Host "Folder permission request succeeded." `
            -ForegroundColor Green

    } catch {
        Write-Host "Permission request failed." `
            -ForegroundColor Red

        if ($_.Exception.Response) {
            Write-Host "HTTP Status:" ([int]$_.Exception.Response.StatusCode)
        } else {
            Write-Host "Check your connection and input."
        }
    }
}