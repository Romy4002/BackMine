!macro NSIS_HOOK_PREUNINSTALL
  ; If the user is uninstalling interactively (not upgrading and not silent) and
  ; did not already check "Delete the application data" on the confirm page,
  ; ask explicitly whether to remove BackMine app data for a clean reinstall.
  ${If} $UpdateMode <> 1
  ${AndIf} $DeleteAppDataCheckboxState <> 1
  ${AndIfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "Do you also want to delete all BackMine application data (settings, cached data, saved passwords, and downloaded Restic binary) so BackMine starts fresh if you reinstall?$\r$\n$\r$\nYour Minecraft worlds and backup repositories will NOT be deleted." \
      /SD IDNO IDNO _bm_skip_appdata_prompt
    StrCpy $DeleteAppDataCheckboxState 1
  _bm_skip_appdata_prompt:
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Tauri removes $APPDATA\${BUNDLEID} and $LOCALAPPDATA\${BUNDLEID} when
  ; $DeleteAppDataCheckboxState = 1. Clean up BackMine's own config/data folders
  ; and saved Windows Credential Manager entries too.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$APPDATA\${PRODUCTNAME}"
    RmDir /r "$LOCALAPPDATA\${PRODUCTNAME}"
    nsExec::Exec `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -Command "cmdkey /list | Where-Object { $$_ -like '*Target:*BackMine*' } | ForEach-Object { $$t = ($$_ -split 'Target:\s*', 2)[1].Trim(); if ($$t -like '*.BackMine') { cmdkey.exe ('/delete:' + $$t) | Out-Null } }"`
    Pop $0
  ${EndIf}
!macroend
