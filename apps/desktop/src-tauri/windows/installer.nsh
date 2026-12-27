; The two Stockfish builds embed the same network; a window wider than one build lets the solid
; LZMA stream store it once.
SetCompressorDictSize 128

; Early builds installed these programs without the sparring- prefix, and an update leaves them
; behind. The three together are ours: the folder may hold a node.exe that is not.
!macro NSIS_HOOK_POSTINSTALL
  ${If} ${FileExists} "$INSTDIR\node.exe"
  ${AndIf} ${FileExists} "$INSTDIR\stockfish.exe"
  ${AndIf} ${FileExists} "$INSTDIR\stockfish-fast.exe"
    Delete "$INSTDIR\node.exe"
    Delete "$INSTDIR\stockfish.exe"
    Delete "$INSTDIR\stockfish-fast.exe"
  ${EndIf}
!macroend
