# 로컬 agent 공용 git 동기화 — 클라우드 scripts/ci_push.sh 와 같은 규칙(2026-11-02).
#
# 예전엔 스크립트마다 'git pull --rebase' 한 줄이었다. 다른 작업이 같은 데이터 파일(players_full·home_all 등)을 먼저 고치면
# 충돌로 멈춰 저장소를 'rebase 중' 상태로 남겼고, 다음 실행은 시작 pull 실패 → 중단으로 끝나 로컬 수집분이 며칠씩 안 올라갔다
# (10/28 주간 빌드, 10/30~11/2 Sofascore 평점 일일 갱신).
#   0) 앞 실행이 남긴 보관본 충돌(unmerged) 정리(Repair-Unmerged) → 1) 보통 pull --rebase → 2) 충돌이면 되돌리고 충돌 칸은 이번 수집 값으로(-X theirs: rebase 에선 다시 얹는 내 커밋 쪽),
#      다른 줄은 양쪽 변경을 다 살린다 → 3) 그래도 안 되면 되돌리고 실패(저장소를 rebase 중으로 남기지 않는다)
# 사용: . (Join-Path $PSScriptRoot "git_sync.ps1") 뒤 Sync-Main / Push-Main "태그" — agent 의 add/commit 구간은 Enter-GitLock … Exit-GitLock 으로 감싼다
# git 출력은 Out-Host 로 — 함수 반환값에 섞이면 늘 참으로 읽힌다.

# 절전에서 깨어난 직후엔 와이파이가 늦게 붙는다 — 그 사이 pull 이 실패·멈춤(11/07 05:08 실행이 절전을 끼고 50시간 걸림).
# 느린 연결은 60초에 끊고(멈춘 채 남지 않게) 실행 시작 전에 github.com 연결을 기다린다.
$env:GIT_HTTP_LOW_SPEED_LIMIT = "1000"
$env:GIT_HTTP_LOW_SPEED_TIME = "60"

function Wait-Network([int]$Seconds = 600) {
    # 시계가 아니라 시도 횟수로 — 기다리는 사이 PC 가 다시 잠들면(11/09 19:16 시작 → 11/10 07:54 깨어남) 깨어난 뒤
    # 마감 시각이 이미 지나 한 번도 안 해 보고 '네트워크 없음'으로 끝났다. 깨어난 뒤에도 남은 횟수만큼 다시 해 본다
    $tries = [math]::Ceiling($Seconds / 15)
    $first = $true
    for ($i = 0; $i -lt $tries; $i++) {
        try {
            $c = New-Object System.Net.Sockets.TcpClient
            $ok = $c.ConnectAsync("github.com", 443).Wait(5000) -and $c.Connected
            $c.Close()
            if ($ok) { return $true }
        } catch { }
        if ($first) { Write-Host "[git-sync] 네트워크 기다리는 중(최대 $Seconds 초)"; $first = $false }
        Start-Sleep -Seconds 15
    }
    Write-Host "[git-sync] 네트워크 없음 — 중단"
    return $false
}

# 놓친 실행 따라잡기 — 작업 스케줄러의 '놓친 실행 시작'(StartWhenAvailable)이 Modern Standby·최대 절전 뒤엔 안 돌 때가 있다
# (11/09 07:54 깨어난 뒤 sofascore-daily 11/07·11/08 분이 안 돎). 그래서 '깨어남·로그온' 트리거를 더 걸고, 정해진 시간 안에
# 이미 끝까지 돈 적 있으면 건너뛴다. 표시 파일: logs/.ok-<이름> (마지막으로 끝까지 돈 시각)
function Test-RecentRun([string]$Name, [double]$Hours) {
    $f = Join-Path $PSScriptRoot "..\logs\.ok-$Name"
    if (-not (Test-Path $f)) { return $false }
    return ((Get-Date) - (Get-Item $f).LastWriteTime).TotalHours -lt $Hours
}

function Set-RunDone([string]$Name) {
    $f = Join-Path $PSScriptRoot "..\logs\.ok-$Name"
    Set-Content -Path $f -Value (Get-Date -Format s) -Encoding ascii
}

function Repair-Unmerged {
    # 자동 보관(autostash)을 다시 얹다 충돌해 남은 파일 — 'unmerged' 가 남으면 그 뒤 모든 로컬 수집의 pull 이 실패했다
    # (10/31 · 11/03 팬 투표 · Sofascore 평점이 그동안 안 올라감). data/ 아래 파일은 올라온 값(HEAD)이 기준 — 로컬 수정은 평가 실행 등
    # 이 PC 산출물이고 각 수집기는 자기 산출물을 pull 전에 이미 커밋한다. 코드 파일 충돌은 건드리지 않고 실패(손으로 정리).
    $files = @(git diff --name-only --diff-filter=U 2>$null | Where-Object { $_ })
    if ($files.Count -eq 0) { return $true }
    $other = @($files | Where-Object { -not $_.StartsWith("data/") })
    if ($other.Count -gt 0) {
        Write-Host "[git-sync] 코드 파일 충돌 — 손으로 정리 필요: $($other -join ', ')"
        return $false
    }
    foreach ($f in $files) { git checkout HEAD -- $f 2>$null | Out-Host }
    git reset -q 2>$null | Out-Host
    $top = (git stash list -n 1 2>$null | Out-String)
    if ($top -match "autostash") { git stash drop 2>$null | Out-Host }
    Write-Host "[git-sync] 충돌 정리(올라온 값으로): $($files -join ', ')"
    return $true
}

# 로컬 agent 끼리 git 명령이 겹치지 않게 — 절전에서 깨어나면 팬 투표·Sofascore 평점·주간 빌드가 한꺼번에 시작해 같은 폴더에서
# pull --rebase 를 동시에 했다(11/30 07:59: index.lock 'File exists' → 'could not move back' → 팬 투표 pull 실패·중단).
# 수집 전체가 아니라 git 구간(Sync-Main · Push-Main · 각 agent 의 add/commit)만 잠근다 — 주간 빌드가 3시간이라 수집까지 줄 세우면
# Sofascore 평점이 실행 제한(3시간)에 걸린다. 파일 잠금이라 프로세스가 죽으면 OS 가 풀어 준다(남는 잠금 없음).
$script:GitLock = $null
$script:GitLockDepth = 0

function Enter-GitLock([int]$Seconds = 900) {
    $script:GitLockDepth++
    if ($script:GitLockDepth -gt 1) { return }               # Push-Main → Sync-Main 처럼 안에서 다시 부르면 이미 쥔 잠금
    $dir = Join-Path $PSScriptRoot "..\logs"
    New-Item -ItemType Directory -Force $dir | Out-Null
    $f = Join-Path $dir ".git-lock"
    $tries = [math]::Ceiling($Seconds / 5)
    for ($i = 0; $i -lt $tries; $i++) {
        try {
            $script:GitLock = [System.IO.File]::Open($f, [System.IO.FileMode]::OpenOrCreate,
                                                     [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
            return
        } catch [System.IO.IOException] {
            if ($i -eq 0) { Write-Host "[git-sync] 다른 로컬 수집이 git 작업 중 — 기다림(최대 $Seconds 초)" }
            Start-Sleep -Seconds 5
        } catch {
            Write-Host "[git-sync] git 잠금 파일 열기 실패 — 잠금 없이 진행: $($_.Exception.Message)"
            return
        }
    }
    Write-Host "[git-sync] $Seconds 초 안에 git 잠금을 못 받음 — 잠금 없이 진행"
}

function Exit-GitLock {
    if ($script:GitLockDepth -gt 0) { $script:GitLockDepth-- }
    if ($script:GitLockDepth -eq 0 -and $script:GitLock) { $script:GitLock.Dispose(); $script:GitLock = $null }
}

function Sync-Main {
    Enter-GitLock
    try { Sync-MainUnlocked } finally { Exit-GitLock }
}

function Sync-MainUnlocked {
    # 선수 표 CSV 칸 단위 병합 드라이버(.gitattributes merge=csvcells, scripts/csv_cell_merge.py) — 줄 단위 병합이 다른 작업의 칸을 덮었다(11/02)
    git config merge.csvcells.name "players csv cell merge" | Out-Host
    git config merge.csvcells.driver "python scripts/csv_cell_merge.py %O %A %B" | Out-Host
    if (-not (Repair-Unmerged)) { return $false }            # 앞 실행이 남긴 충돌부터
    git pull --rebase --autostash origin main | Out-Host
    $pulled = ($LASTEXITCODE -eq 0)
    if (-not (Repair-Unmerged)) { return $false }            # 보관본을 다시 얹다 난 충돌
    if ($pulled) { return $true }
    git rebase --abort 2>$null | Out-Host
    git fetch origin main | Out-Host
    git rebase -X theirs --autostash origin/main | Out-Host
    if ($LASTEXITCODE -eq 0) { return $true }
    git rebase --abort 2>$null | Out-Host
    return $false
}

function Push-Main([string]$Tag) {
    Enter-GitLock
    try {
        for ($i = 1; $i -le 3; $i++) {
            if (Sync-Main) {
                git push origin HEAD:main | Out-Host
                if ($LASTEXITCODE -eq 0) { return $true }
            }
            Start-Sleep -Seconds (5 * $i)
        }
        Write-Host "[$Tag] push 실패 — 다음 실행 때 함께 push 됨"
        return $false
    } finally { Exit-GitLock }
}
