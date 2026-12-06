param(
    [ValidateSet('run', 'migrate')]
    [string]$Task = 'run'
)

$ErrorActionPreference = 'Stop'

if (-not $env:SPRING_DATASOURCE_URL -or -not $env:API_PORT) {
    $projectRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
    $envFile = Join-Path $projectRoot '.env'
    if (Test-Path -LiteralPath $envFile) {
        foreach ($line in Get-Content -LiteralPath $envFile) {
            if ($line -match '^\s*(DATABASE_URL|API_PORT)\s*=\s*(.*?)\s*$') {
                $name = $Matches[1]
                if ([Environment]::GetEnvironmentVariable($name)) { continue }
                $value = $Matches[2]
                if ($value.Length -ge 2 -and $value[0] -eq $value[-1] -and $value[0] -in @('"', "'")) {
                    $value = $value.Substring(1, $value.Length - 2)
                }
                Set-Item -Path "Env:$name" -Value $value
            }
        }
    }
}

if (-not $env:SPRING_DATASOURCE_URL) {
    if (-not $env:DATABASE_URL) {
        throw 'Set SPRING_DATASOURCE_URL or DATABASE_URL in the environment or project .env file.'
    }

    $schemeSeparator = $env:DATABASE_URL.IndexOf('://')
    if ($schemeSeparator -lt 1 -or $env:DATABASE_URL.Substring(0, $schemeSeparator) -notin @('postgres', 'postgresql')) {
        throw 'DATABASE_URL must use the PostgreSQL URI scheme.'
    }

    $uriRemainder = $env:DATABASE_URL.Substring($schemeSeparator + 3)
    $authoritySeparator = $uriRemainder.LastIndexOf('@')
    if ($authoritySeparator -lt 1) {
        throw 'DATABASE_URL must include PostgreSQL username and password credentials.'
    }
    $userInfo = $uriRemainder.Substring(0, $authoritySeparator)
    $endpoint = $uriRemainder.Substring($authoritySeparator + 1)
    $credentialSeparator = $userInfo.IndexOf(':')
    if ($credentialSeparator -lt 1) {
        throw 'DATABASE_URL must include PostgreSQL username and password credentials.'
    }

    try {
        $databaseUri = [Uri]::new("postgresql://$endpoint")
    } catch {
        throw 'DATABASE_URL must be a valid PostgreSQL connection URI.'
    }
    if (-not $databaseUri.Host -or $databaseUri.AbsolutePath.Length -lt 2) {
        throw 'DATABASE_URL must include a PostgreSQL host and database name.'
    }

    $username = [Uri]::UnescapeDataString($userInfo.Substring(0, $credentialSeparator))
    $password = [Uri]::UnescapeDataString($userInfo.Substring($credentialSeparator + 1))
    $port = if ($databaseUri.IsDefaultPort) { 5432 } else { $databaseUri.Port }
    $env:SPRING_DATASOURCE_URL = "jdbc:postgresql://$($databaseUri.Host):$port$($databaseUri.AbsolutePath)$($databaseUri.Query)"
    if (-not $env:SPRING_DATASOURCE_USERNAME) { $env:SPRING_DATASOURCE_USERNAME = $username }
    if (-not $env:SPRING_DATASOURCE_PASSWORD) { $env:SPRING_DATASOURCE_PASSWORD = $password }
}

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'mvnw.cmd'))) {
    throw 'The Maven Wrapper is missing from apps/service.'
}

Push-Location $PSScriptRoot
try {
    if ($Task -eq 'migrate') {
        & .\mvnw.cmd '-Dspring-boot.run.arguments=--spring.main.web-application-type=none' spring-boot:run
    } else {
        & .\mvnw.cmd spring-boot:run
    }
    $commandExitCode = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $commandExitCode
