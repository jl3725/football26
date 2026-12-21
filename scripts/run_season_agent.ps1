param([string]$Root)
# 로컬 시즌 빌드 agent (주 1회) — 선수 시즌 스탯·라인업·히트맵을 다시 만들어 data 만 commit·push.
#
# FBref·Sofascore 는 브라우저(seleniumbase UC)가 필요하고 Transfermarkt 는 GH 러너를 막아서
# 선수 스탯 체인은 이 PC 에서만 돌릴 수 있다(scripts/build_season.py — 리그×16단계, 약 1.5시간).
# 순위·일정·라인업 증분은 GH daily_data 가 매일 따로 갱신한다.
#
# 커밋은 활성 시즌 데이터 파일 + 홈 스냅샷으로만 한정 — 작업 중인 코드 변경이 섞이지 않는다.
# 로그: logs/season-agent-YYYYMMDD.log (단계별 상세는 logs/season-<시즌>-YYYYMMDD.log)
$ErrorActionPreference = "Continue"
if (-not $Root) { $Root = Resolve-Path (Join-Path $PSScriptRoot "..") }
$Python = Join-Path $Root ".venv\Scripts\python.exe"
Set-Location $Root
. (Join-Path $PSScriptRoot "git_sync.ps1")   # Sync-Main · Push-Main(충돌이면 -X theirs, scripts/ci_push.sh 와 같은 규칙)
$env:PYTHONIOENCODING = "utf-8"

$LogDir = Join-Path $Root "logs"
New-Item -ItemType Directory -Force $LogDir | Out-Null
Start-Transcript -Path (Join-Path $LogDir ("season-agent-{0:yyyyMMdd}.log" -f (Get-Date))) -Append | Out-Null

function Finish([int]$code) {
    Stop-Transcript | Out-Null
    exit $code
}

# 깨어남·로그온·잠금 해제 트리거로도 불린다 — 160시간(6.7일) 안에 끝까지 돈 적 있으면 건너뜀. 144시간이면 잠금 해제가 잦아
# 화요일 오후에 하루 일찍 돌 수 있었다 → 수요일 아침 이후에만 따라잡기
if (Test-RecentRun "season-weekly" 160) {
    Write-Host "[season-agent] 160시간 안에 이미 빌드함 — 건너뜀"
    Finish 0
}
if (-not (Wait-Network)) { Finish 1 }
Write-Host "[season-agent] $(Get-Date -Format s) git pull"
if (-not (Sync-Main)) {
    Write-Host "[season-agent] pull 실패 — 중단"
    Finish 1
}

$Season = (& $Python -c "import sys; sys.path.insert(0, 'src'); from leagues import SEASON; print(SEASON)").Trim()
Write-Host "[season-agent] 시즌 $Season 빌드 시작"
# 실패한 리그×단계는 build_season 이 끝에 2분 뒤 한 번 더 돈다(2026-10-14 히트맵 2개 리그 연결 끊김 — 손으로 재수집했었다)
# 단계마다 실행 원장 data/ops/runs/local-season-weekly.jsonl 에 남는다(DATA STATUS 화면)
$env:LEDGER_RUNNER = "local-season-weekly"
& $Python scripts\build_season.py
$BuildCode = $LASTEXITCODE

# 경기별 평점(Sofascore, 14개 리그 + 컵·유럽) — 수요일은 일일 agent 가 쉬어 여기서(src/fetch_sofa_match_ratings.py)
$t0 = Get-Date
& $Python src\fetch_sofa_match_ratings.py
& $Python src\run_ledger.py add $env:LEDGER_RUNNER "sofa_match_ratings" $LASTEXITCODE ([int]((Get-Date) - $t0).TotalSeconds)

# 품질 게이트 → 홈 스냅샷 재생성
& $Python scripts\build_db.py | Out-Null
& $Python scripts\validate_data.py --no-optional
if ($LASTEXITCODE -ne 0) {
    Write-Host "[season-agent] validate_data 실패 — 커밋하지 않음(변경은 작업 트리에 남김)"
    Finish 1
}
& $Python scripts\precompute_hub.py

$Paths = @("data/*_$Season.csv", "data/home_all.json", "data/ops/runs/local-season-weekly.jsonl")
$Paths = @($Paths | Where-Object { Test-Path $_ })   # 없는 경로가 섞이면 git add 가 통째로 실패한다
Enter-GitLock   # 다른 로컬 수집의 pull 과 겹치지 않게(scripts/git_sync.ps1)
try {
    git add -- $Paths
    git diff --cached --quiet -- $Paths
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[season-agent] 변경 없음 — 커밋 생략"
    } else {
        $msg = "chore(data): 시즌 $Season 주간 빌드 — 선수 스탯·라인업·히트맵 [skip ci]"
        if ($BuildCode -ne 0) { $msg += "`n`n일부 단계 실패 — logs/season-$Season-*.log 참고" }
        git commit -m $msg -- $Paths
        # 충돌이면 충돌 칸은 이번 수집 값으로(scripts/git_sync.ps1) — 예전엔 '충돌 중'으로 멈춰 주간 수집분이 안 올라갔다(10/28)
        $pushed = Push-Main "season-agent"
    }
} finally { Exit-GitLock }
Set-RunDone "season-weekly"
Write-Host "[season-agent] done (build exit $BuildCode)"
Finish $BuildCode
