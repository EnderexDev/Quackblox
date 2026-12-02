#!/usr/bin/env bash
# Test only: a fake tray Roblox that a link already handed a game, for the Dev app's tray rule
# (clients.rs end_waiting_trays). A copy of PING.EXE named RobloxPlayerBeta.exe stands for the
# process, and a log in Roblox's folder carries the lines of the real case of 02/12/26 00:14.
# Usage: tools/tray-handed.sh <userid> <referral_page>   (RequestGame, RequestPrivateGame...)
# Prints whether the process is still alive 4 s later; removes the log and the process after.
user=$1
page=${2:-RequestGame}
dir="$TEMP/quackblox-fake-roblox"
mkdir -p "$dir"
cp /c/Windows/System32/PING.EXE "$dir/RobloxPlayerBeta.exe"
logs="$LOCALAPPDATA/Roblox/logs"
pid=$(powershell -NoProfile -Command "(Start-Process -FilePath '$(cygpath -w "$dir")\\RobloxPlayerBeta.exe' -ArgumentList '-n','60','127.0.0.1' -WindowStyle Hidden -PassThru).Id")
stamp=$(date -u +%Y%m%dT%H%M%S)
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
log="$logs/0.749.0.7491426_${stamp}Z_Player_FAKE${RANDOM}_last.log"
{
  echo "[FLog::Output] fake log for the Quackblox tray test"
  echo "$now,0.124,1,6,Warning [FLog::RobloxStarter] Starting module: Logging"
  echo "$now,0.124,1,6,Warning [FLog::RobloxStarter] Starting module: Network"
  echo "$now,0.125,1,6,Warning [FLog::RobloxStarterNetworkStarterModule] userAgent: Roblox/WinInetRobloxApp/0.749.0.7491426 (GlobalDist; RobloxDirectDownload) AppState/TrayMode"
  echo "$now,0.680,1,6,Info [FLog::WndProcessCheck] waitForNewPlayerProcess new waiting for mutex result is 0X000102, ERROR Unknown error code 0x00000000."
  echo "$now,3.269,1,6,Info [FLog::Systray] Tray: the remote source is legitimate"
  echo "$now,4.485,1,6 [FLog::Output] ! Joining game '3b28dbfa-1cd9-42d7-b549-8606135ce658' place 119925538689885 at 10.33.4.78"
  echo "$now,4.485,1,6 [FLog::GameJoinLoadTime] Report game_join_loadtime: placeid:119925538689885, join_time:0.78, universeid:10765841403, referral_page:$page, sid:x, clienttime:1, userid:$user, "
} > "$log"
echo "$(date -u +%T) fake pid $pid, log $(basename "$log")"
sleep 4
alive=$(powershell -NoProfile -Command "if (Get-Process -Id $pid -EA SilentlyContinue) {'vivo'} else {'fechado'}")
echo "$(date -u +%T) fake pid $pid: $alive"
powershell -NoProfile -Command "Stop-Process -Id $pid -EA SilentlyContinue"
rm -f "$log"
