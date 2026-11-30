import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import {
  AudioController,
  detectSpeechCapabilities,
  selectLocalVoice,
} from "./audio"
import type { FollowUp, Locale, Preset, SpeakerTag, Stage, Template } from "./domain/contracts"
import {
  buildReceiptPayload,
  buildSessionParseInput,
  createInitialState,
  rehearsalReducer,
  type RehearsalState,
} from "./domain/machine"
import { parseMedicalTeachBack, SEED } from "./domain/parser"
import {
  ExitDraftDialog,
  Frame1Home,
  Frame2Console,
  Frame3Prepare,
  Frame4TeachBack,
  Frame5Scenario,
  Frame6Review,
  Frame7Receipt,
} from "./frames"
import { parsePatientShareUrl, type ParsedPatientShareLink } from "./lib/patientShareLink"
import {
  defaultDb,
  generateSessionId,
  loadAndVerifyReceipt,
  prepareReceiptCommit,
  ReceiptConflictError,
  saveReceiptAtomically,
  updateWardCaseStatus,
  verifyStoredReceipt,
} from "./storage"

function frameToPath(state: RehearsalState): string {
  switch (state.frame) {
    case "F1":
      return "/"
    case "F2":
      return "/console"
    case "F3":
      return "/prepare"
    case "F4":
      return "/teach-back"
    case "F5":
      return "/scenario"
    case "F6":
      return "/review"
    case "F7":
      return `/receipt/${state.sealedRecord?.sessionId ?? state.sessionId ?? ""}`
  }
}

function summarizeLiveAnnouncement(state: RehearsalState): string {
  const lastTurn = state.turns[state.turns.length - 1]
  if (state.frame === "F4" && state.voiceState === "a_review" && lastTurn) {
    if (lastTurn.result.outcome === "READY") return "Teach-back matched 3 of 3. Scenario question ready."
    if (lastTurn.result.outcome === "RED") return "Acknowledgment only. Please explain the card."
    if (lastTurn.result.outcome === "UNCLEAR") return "Signal unclear. No reliable final answer."
    return `Needs repair: ${lastTurn.result.reason.toLowerCase().replace(/_/g, " ")}.`
  }
  if (state.frame === "F5" && state.voiceState === "b_review" && lastTurn) {
    if (state.acceptedB !== null) return "Scenario passed. Review pending."
    return `Scenario requires repair: ${lastTurn.result.reason.toLowerCase().replace(/_/g, " ")}.`
  }
  if (state.frame === "F7" && state.voiceState === "closed" && state.sealedRecord) {
    return `Receipt ${state.verificationStatus.toLowerCase()}.`
  }
  return ""
}

type RehearsalAction = Parameters<typeof rehearsalReducer>[1]
type AppAction =
  | RehearsalAction
  | { type: "RESTART_HOME_PRACTICE"; template: Template; sessionId: string }

function appReducer(state: RehearsalState, action: AppAction): RehearsalState {
  if (action.type === "RESTART_HOME_PRACTICE") {
    return rehearsalReducer(
      {
        ...createInitialState(),
        frame: "F2",
        consoleTab: "LIVE",
        originMode: "LIVE",
        viewRole: "PATIENT",
        handoffTemplateId: action.template.templateId,
        handoffTemplate: action.template,
        caseContext: {},
        notice: null,
      },
      {
        type: "START_PATIENT_HANDOFF_REHEARSAL",
        template: action.template,
        sessionId: action.sessionId,
      }
    )
  }
  return rehearsalReducer(state, action)
}

const INVALID_PATIENT_LINK_NOTICE =
  "This patient link is invalid or incomplete. Ask your ward nurse for a fresh link."

function resolveBootShareTemplate(parsed: ParsedPatientShareLink): Template | null {
  if (parsed.kind === "custom") return parsed.card
  if (parsed.kind === "builtin") {
    return SEED.templates.find(t => t.templateId === parsed.cardId) ?? null
  }
  return null
}

function createBootState(parsed: ParsedPatientShareLink): RehearsalState {
  const base = createInitialState()
  if (parsed.kind === "none") return base
  const tpl = resolveBootShareTemplate(parsed)
  return {
    ...base,
    frame: "F2",
    consoleTab: "LIVE",
    originMode: "LIVE",
    viewRole: "PATIENT",
    handoffTemplateId: tpl ? tpl.templateId : null,
    handoffTemplate: tpl,
    caseContext: {},
    notice: null,
  }
}

export function App() {
  const initialBootShareRef = useRef<ParsedPatientShareLink | null>(null)
  if (initialBootShareRef.current === null) {
    initialBootShareRef.current =
      typeof window !== "undefined" ? parsePatientShareUrl(window.location.search) : { kind: "none" }
  }
  const bootShare = initialBootShareRef.current

  const [homePracticeTemplate, setHomePracticeTemplate] = useState<Template | null>(() =>
    resolveBootShareTemplate(bootShare)
  )
  const [invalidPatientLinkMessage, setInvalidPatientLinkMessage] = useState<string | null>(() =>
    bootShare.kind === "invalid" ? INVALID_PATIENT_LINK_NOTICE : null
  )
  const isHomePracticeLink = homePracticeTemplate !== null
  const isHomePracticeLinkRef = useRef(isHomePracticeLink)
  isHomePracticeLinkRef.current = isHomePracticeLink

  const [state, dispatch] = useReducer(appReducer, bootShare, createBootState)
  const stateRef = useRef(state)
  stateRef.current = state

  const audioRef = useRef<AudioController | null>(null)
  if (!audioRef.current) {
    audioRef.current = new AudioController()
  }
  const audio = audioRef.current

  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const tokenCounterRef = useRef(100)
  const nextToken = useCallback(() => {
    tokenCounterRef.current += 1
    return tokenCounterRef.current
  }, [])

  const [hydratingRoute, setHydratingRoute] = useState(() =>
    typeof window !== "undefined" &&
    bootShare.kind === "none" &&
    window.location.pathname.startsWith("/receipt/")
  )
  const [capabilities, setCapabilities] = useState(() => detectSpeechCapabilities())
  const [hasLocalVoice, setHasLocalVoice] = useState(false)
  const [liveInterim, setLiveInterim] = useState("")
  const [liveFinals, setLiveFinals] = useState("")
  const liveTranscriptRef = useRef({ finals: "", interim: "" })
  liveTranscriptRef.current = { finals: liveFinals, interim: liveInterim }
  const sealingInFlightRef = useRef(false)
  const [isSubmittingSampleAudio, setIsSubmittingSampleAudio] = useState(false)
  const sampleAbortRef = useRef<{ aborted: boolean; resolve?: () => void } | null>(null)
  const [countdownSec, setCountdownSec] = useState(5)
  const [rmsLevel, setRmsLevel] = useState(0)
  const [isPlayingClip, setIsPlayingClip] = useState(false)
  const [storageAvailable, setStorageAvailable] = useState(true)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [exitPrompt, setExitPrompt] = useState<{
    open: boolean
    targetFrame: "F1" | "F2"
    tab?: "LIVE" | "EVALUATOR"
  }>({ open: false, targetFrame: "F2" })
  const [clinicianTakeoverSessionId, setClinicianTakeoverSessionId] = useState<string | null>(null)

  useEffect(() => {
    if (!state.sessionId || state.frame === "F1" || state.frame === "F2") {
      setClinicianTakeoverSessionId(null)
    }
  }, [state.frame, state.sessionId])

  // Track local voices cleanly without remote TTS assumptions
  useEffect(() => {
    const refreshCapabilities = () => {
      setCapabilities(detectSpeechCapabilities())
      if (typeof globalThis.speechSynthesis !== "undefined") {
        try {
          const voices = globalThis.speechSynthesis.getVoices()
          setHasLocalVoice(selectLocalVoice(voices, stateRef.current.locale) !== null)
        } catch {
          setHasLocalVoice(false)
        }
      }
    }
    refreshCapabilities()
    if (typeof globalThis.speechSynthesis !== "undefined") {
      globalThis.speechSynthesis.addEventListener?.("voiceschanged", refreshCapabilities)
      return () => {
        globalThis.speechSynthesis.removeEventListener?.("voiceschanged", refreshCapabilities)
      }
    }
    return undefined
  }, [state.locale])

  // Check IndexedDB availability on F6 entry
  const probeStorage = useCallback(async () => {
    try {
      await defaultDb.open()
      setStorageAvailable(true)
      setStorageError(null)
    } catch (err) {
      setStorageAvailable(false)
      setStorageError(err instanceof Error ? err.message : "IndexedDB unavailable")
    }
  }, [])

  useEffect(() => {
    if (state.frame === "F6" && !isHomePracticeLink) {
      void probeStorage()
    }
  }, [state.frame, isHomePracticeLink, probeStorage])

  const settleInterruptedAudioState = useCallback(() => {
    const cur = stateRef.current
    if (sampleAbortRef.current) {
      sampleAbortRef.current.aborted = true
      sampleAbortRef.current.resolve?.()
      sampleAbortRef.current = null
      setIsSubmittingSampleAudio(false)
    }
    if (cur.activePromptPlayback && cur.promptToken !== null) {
      dispatch({ type: "END_PROMPT_PLAYBACK", token: cur.promptToken })
    }
    if ((cur.voiceState === "a_listening" || cur.voiceState === "b_listening") && cur.activeInputToken !== null) {
      const finals = liveTranscriptRef.current.finals
      const preserved = [finals, liveTranscriptRef.current.interim].filter(Boolean).join(" ").trim()
      setLiveInterim("")
      setLiveFinals("")
      dispatch({
        type: "ASR_SEGMENT_ENDED",
        token: cur.activeInputToken,
        finalsText: finals,
        preservedText: preserved,
      })
    }
    if (cur.voiceState === "mic_release" && cur.activeReleaseToken !== null) {
      dispatch({
        type: "MIC_RELEASE_FAILED",
        token: cur.activeReleaseToken,
        error: "Microphone check paused — tap Retry release check.",
      })
    }
    if (
      cur.voiceState === "clip_recording" ||
      cur.voiceState === "clip_encoding" ||
      (cur.voiceState === "clip_ready" && cur.activeRecorderToken !== null)
    ) {
      dispatch({
        type: "RECORDER_CANCELLED_OR_FAILED",
        token: cur.activeRecorderToken ?? cur.opToken,
        error: "Recording stopped when tab lost focus.",
      })
    }
    setIsPlayingClip(false)
  }, [])

  // Lifecycle cleanup for unmount, visibilitychange, and pagehide
  useEffect(() => {
    const unbind = audio.attachLifecycleGuards(() => {
      settleInterruptedAudioState()
    })
    return () => {
      unbind()
      audio.teardown()
    }
  }, [audio, settleInterruptedAudioState])

  const applyReceiptResult = useCallback(
    (res: Awaited<ReturnType<typeof loadAndVerifyReceipt>>, replaceUrlOnMissing: boolean) => {
      if (res.status === "NOT_FOUND") {
        if (replaceUrlOnMissing) {
          window.history.replaceState(null, "", "/console")
        }
        dispatch({ type: "OPEN_CONSOLE", notice: "Receipt unavailable." })
        return
      }
      dispatch({
        type: "OPEN_SAVED_RECEIPT",
        record: res.record!,
        audio: "audio" in res ? (res.audio ?? null) : null,
        verificationStatus: res.status,
        verificationReason: res.status === "VERIFIED" ? null : res.reason,
      })
    },
    []
  )

  // Deep-link hydration on initial mount
  useEffect(() => {
    if (typeof window === "undefined") return
    if (initialBootShareRef.current && initialBootShareRef.current.kind !== "none") {
      return
    }
    const path = window.location.pathname
    if (path === "/" || path === "") {
      return
    }
    if (path === "/console") {
      dispatch({ type: "OPEN_CONSOLE" })
      return
    }
    const receiptMatch = /^\/receipt\/([0-9a-f]{32})$/.exec(path)
    if (receiptMatch) {
      const id = receiptMatch[1]
      void loadAndVerifyReceipt(defaultDb, id)
        .then(res => applyReceiptResult(res, true))
        .catch(() => {
          window.history.replaceState(null, "", "/console")
          dispatch({ type: "OPEN_CONSOLE", notice: "Receipt unavailable." })
        })
        .finally(() => {
          setHydratingRoute(false)
        })
      return
    }

    if (path.startsWith("/receipt/")) {
      window.history.replaceState(null, "", "/console")
      dispatch({ type: "OPEN_CONSOLE", notice: "Receipt unavailable." })
      setHydratingRoute(false)
      return
    }

    window.history.replaceState(null, "", "/console")
    dispatch({ type: "OPEN_CONSOLE", notice: "Start a new rehearsal." })
  }, [applyReceiptResult])

  // Sync URL with reducer frame
  useEffect(() => {
    if (typeof window === "undefined" || hydratingRoute) return
    const targetPath = frameToPath(state)
    if (state.frame === "F2" && (isHomePracticeLink || invalidPatientLinkMessage)) {
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(
          { frame: state.frame },
          "",
          `${targetPath}${window.location.search}`
        )
      }
      return
    }
    if (window.location.pathname !== targetPath || window.location.search.includes("mode=patient")) {
      window.history.pushState({ frame: state.frame }, "", targetPath)
    }
  }, [
    state.frame,
    state.sealedRecord?.sessionId,
    hydratingRoute,
    isHomePracticeLink,
    invalidPatientLinkMessage,
  ])

  // Move focus to page heading when entering a new frame
  useEffect(() => {
    if (hydratingRoute) return
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true })
    })
  }, [state.frame, hydratingRoute])

  // Stop and release any 5s WAV reminder audio whenever leaving F7 or switching receipts
  const prevF7RouteRef = useRef<{ frame: RehearsalState["frame"]; receiptId: string | null }>({
    frame: state.frame,
    receiptId: state.frame === "F7" ? (state.sealedRecord?.sessionId ?? null) : null,
  })
  useEffect(() => {
    const prev = prevF7RouteRef.current
    const currentReceiptId = state.frame === "F7" ? (state.sealedRecord?.sessionId ?? null) : null
    const leftF7 = prev.frame === "F7" && state.frame !== "F7"
    const switchedReceipt =
      prev.frame === "F7" &&
      state.frame === "F7" &&
      prev.receiptId !== null &&
      prev.receiptId !== currentReceiptId
    if (leftF7 || switchedReceipt) {
      audio.stopPreview()
      audio.cancelOutput()
      setIsPlayingClip(false)
    }
    prevF7RouteRef.current = { frame: state.frame, receiptId: currentReceiptId }
  }, [audio, state.frame, state.sealedRecord?.sessionId])

  // Guard browser Back/Forward navigation
  useEffect(() => {
    if (typeof window === "undefined") return
    const handlePopState = () => {
      const cur = stateRef.current
      if (cur.voiceState === "committing") {
        window.history.pushState({ frame: cur.frame }, "", frameToPath(cur))
        return
      }
      const nextPath = window.location.pathname
      if (cur.frame === "F3" || cur.frame === "F4" || cur.frame === "F5" || cur.frame === "F6") {
        // Restore current path and ask via discard dialog while safely pausing any capture
        audio.teardown()
        settleInterruptedAudioState()
        window.history.pushState({ frame: cur.frame }, "", frameToPath(cur))
        setExitPrompt({
          open: true,
          targetFrame: nextPath === "/" || isHomePracticeLinkRef.current ? "F1" : "F2",
          tab: cur.originMode ?? cur.consoleTab,
        })
        return
      }
      if (cur.frame === "F7") {
        // Stop and clean up any playing 5s WAV reminder immediately on Browser Back/Forward out of F7
        audio.stopPreview()
        audio.cancelOutput()
        setIsPlayingClip(false)
      }
      if (nextPath === "/" || nextPath === "") {
        dispatch({ type: "GO_HOME" })
      } else if (nextPath === "/console") {
        dispatch({ type: "OPEN_CONSOLE" })
      } else {
        const m = /^\/receipt\/([0-9a-f]{32})$/.exec(nextPath)
        if (m) {
          void loadAndVerifyReceipt(defaultDb, m[1]).then(res => applyReceiptResult(res, true))
        } else {
          window.history.replaceState(null, "", "/console")
          dispatch({ type: "OPEN_CONSOLE", notice: "Start a new rehearsal." })
        }
      }
    }
    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [applyReceiptResult, audio, settleInterruptedAudioState])

  const openSavedReceiptById = useCallback(
    async (sessionId: string) => {
      audio.teardown()
      setIsPlayingClip(false)
      const res = await loadAndVerifyReceipt(defaultDb, sessionId)
      applyReceiptResult(res, false)
    },
    [applyReceiptResult, audio]
  )

  const handleSpeakPrompt = useCallback(
    async (text: string) => {
      const cur = stateRef.current
      if (cur.voiceState === "a_listening" || cur.voiceState === "b_listening") return
      if (audio.getOwner() === "OUTPUT") {
        audio.cancelOutput()
        if (cur.promptToken !== null) {
          dispatch({ type: "END_PROMPT_PLAYBACK", token: cur.promptToken })
        }
      }
      const token = nextToken()
      dispatch({ type: "START_PROMPT_PLAYBACK", token })
      try {
        await audio.speakLocalPrompt(text, stateRef.current.locale)
      } catch {
        // Output superseded or hardware busy; state is reset cleanly in finally.
      } finally {
        dispatch({ type: "END_PROMPT_PLAYBACK", token })
      }
    },
    [audio, nextToken]
  )

  const handleCancelDoubtAudio = useCallback(() => {
    audio.cancelOutput()
  }, [audio])

  const handleSpeakDoubt = useCallback(
    async (text: string, locale: Locale) => {
      audio.cancelOutput()
      await audio.speakLocalPrompt(text, locale)
    },
    [audio]
  )

  const handleStopPrompt = useCallback(() => {
    audio.cancelOutput()
    if (stateRef.current.promptToken !== null) {
      dispatch({ type: "END_PROMPT_PLAYBACK", token: stateRef.current.promptToken })
    }
  }, [audio])

  const handleStartListening = useCallback(
    async (append: boolean) => {
      const cur = stateRef.current
      if (!cur.template) return
      if (cur.promptToken !== null || audio.getOwner() === "OUTPUT") {
        audio.cancelOutput()
        if (cur.promptToken !== null) {
          dispatch({ type: "END_PROMPT_PLAYBACK", token: cur.promptToken })
        }
      }
      const token = nextToken()
      const stage: Stage = cur.frame === "F5" ? "B" : "A"
      setLiveInterim("")
      if (!append) setLiveFinals("")
      dispatch({ type: "START_LISTENING", token })
      try {
        await audio.startRecognition({
          locale: cur.locale,
          templateId: cur.template.templateId,
          stage,
          appendToExisting: append,
          callbacks: {
            onInterim: text => setLiveInterim(text),
            onFinalsChanged: joined => setLiveFinals(joined),
            onQuietTimeout: () => dispatch({ type: "LISTENING_QUIET_TIMEOUT", token }),
            onSegmentCap: finalsText => {
              setLiveInterim("")
              setLiveFinals("")
              dispatch({ type: "LISTENING_SEGMENT_CAP", token, finalsText })
            },
            onEnded: ({ finalsText, preservedText, endedAt, error }) => {
              setLiveInterim("")
              setLiveFinals("")
              dispatch({
                type: "ASR_SEGMENT_ENDED",
                token,
                finalsText,
                preservedText,
                endedAt,
                error,
              })
            },
          },
        })
      } catch (err) {
        if (stateRef.current.activeInputToken !== token) return
        const preservedFallback = [liveTranscriptRef.current.finals, liveTranscriptRef.current.interim]
          .filter(Boolean)
          .join(" ")
          .trim()
        setLiveInterim("")
        setLiveFinals("")
        dispatch({
          type: "ASR_SEGMENT_ENDED",
          token,
          finalsText: "",
          preservedText: preservedFallback,
          error: err instanceof Error ? err.message : "Live mic unavailable — dictate here with Wispr Flow or type",
        })
      }
    },
    [audio, nextToken]
  )

  const handlePauseListening = useCallback(() => {
    audio.stopRecognitionOnce()
  }, [audio])

  const handleFinishLiveSpeech = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.template) return
    const stage: Stage = cur.frame === "F5" ? "B" : "A"
    const subToken = nextToken()
    dispatch({ type: "BEGIN_SUBMIT_STAGE", token: subToken })
    try {
      const drained = await audio.finishAndDrainRecognition()
      setLiveInterim("")
      setLiveFinals("")
      const input = buildSessionParseInput(cur.template, stage, drained.raw, drained.quality)
      const result = parseMedicalTeachBack(input)
      const matched = result.outcome === "READY" || result.outcome === "GREEN"
      void audio.playCue("SLOT_RESULT", matched)
      dispatch({
        type: "SUBMIT_TURN",
        token: subToken,
        stage,
        input,
        result,
        at: new Date().toISOString(),
        asrEndedAt: drained.endedAt,
      })
    } catch (err) {
      setLiveInterim("")
      setLiveFinals("")
      dispatch({
        type: "SUBMIT_FAILED_DEVICE",
        token: subToken,
        message: err instanceof Error ? err.message : "Live mic unavailable — dictate here with Wispr Flow or type",
      })
    }
  }, [audio, nextToken])

  const handleSubmitManualSpeech = useCallback(
    (stage: Stage, rawText: string) => {
      const cur = stateRef.current
      if (!cur.template) return
      const trimmed = rawText.trim()
      if (!trimmed) return
      const subToken = nextToken()
      dispatch({ type: "BEGIN_SUBMIT_STAGE", token: subToken })
      setLiveInterim("")
      setLiveFinals("")
      const input = buildSessionParseInput(cur.template, stage, trimmed, "USABLE")
      const result = parseMedicalTeachBack(input)
      const matched = result.outcome === "READY" || result.outcome === "GREEN"
      void audio.playCue("SLOT_RESULT", matched)
      dispatch({
        type: "SUBMIT_TURN",
        token: subToken,
        stage,
        input,
        result,
        at: new Date().toISOString(),
      })
    },
    [audio, nextToken]
  )

  const handlePrepareManualInput = useCallback(() => {
    audio.teardown()
    settleInterruptedAudioState()
  }, [audio, settleInterruptedAudioState])

  const handleRunEvaluatorSample = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.template || !cur.presetId || !cur.sessionId) return
    if (cur.pendingSubmissionToken !== null || sampleAbortRef.current !== null) return
    const preset = SEED.presets.find(p => p.presetId === cur.presetId)
    if (!preset) return
    const stage: Stage = cur.frame === "F5" ? "B" : "A"
    const scriptTurn = preset.turns.find(t => t.stage === stage) ?? preset.turns[0]
    if (!scriptTurn) return

    const subToken = nextToken()
    const startSessionId = cur.sessionId
    const startFrame = cur.frame
    const startRevision = cur.revision
    const startTemplateId = cur.template.templateId
    dispatch({ type: "BEGIN_SUBMIT_STAGE", token: subToken })

    if (hasLocalVoice && scriptTurn.raw.trim().length > 0) {
      setIsSubmittingSampleAudio(true)
      const abortHandle: { aborted: boolean; resolve?: () => void } = { aborted: false }
      sampleAbortRef.current = abortHandle
      try {
        await Promise.race([
          audio.speakLocalPrompt(scriptTurn.raw, cur.locale),
          new Promise<void>(resolve => {
            abortHandle.resolve = resolve
          }),
        ])
      } catch {
        // Scripted evaluator input can be reviewed without optional playback.
      } finally {
        if (sampleAbortRef.current === abortHandle) {
          sampleAbortRef.current = null
          setIsSubmittingSampleAudio(false)
        }
      }
    }

    const latest = stateRef.current
    if (
      latest.sessionId !== startSessionId ||
      latest.frame !== startFrame ||
      latest.revision !== startRevision ||
      !latest.template ||
      latest.template.templateId !== startTemplateId
    ) {
      return
    }
    const input = buildSessionParseInput(latest.template, stage, scriptTurn.raw, scriptTurn.quality)
    const result = parseMedicalTeachBack(input)
    dispatch({
      type: "SUBMIT_TURN",
      token: subToken,
      stage,
      input,
      result,
      at: new Date().toISOString(),
    })
  }, [audio, hasLocalVoice, nextToken])

  const handleSkipSampleAudio = useCallback(() => {
    audio.cancelOutput()
    if (sampleAbortRef.current) {
      sampleAbortRef.current.aborted = true
      sampleAbortRef.current.resolve?.()
    }
  }, [audio])

  const runMicRelease = useCallback(
    async (token: number) => {
      try {
        const releasedAt = await audio.confirmHardwareRelease()
        dispatch({ type: "MIC_RELEASE_SUCCEEDED", token, releasedAt })
      } catch (err) {
        dispatch({
          type: "MIC_RELEASE_FAILED",
          token,
          error: err instanceof Error ? err.message : "Microphone release failed.",
        })
      }
    },
    [audio]
  )

  const handlePrepareReminder = useCallback(() => {
    audio.cancelOutput()
    if (stateRef.current.promptToken !== null) {
      dispatch({ type: "END_PROMPT_PLAYBACK", token: stateRef.current.promptToken })
    }
    const token = nextToken()
    dispatch({ type: "ENTER_MIC_RELEASE", token })
    void runMicRelease(token)
  }, [audio, nextToken, runMicRelease])

  const handleRetryRelease = useCallback(() => {
    const token = nextToken()
    dispatch({ type: "ENTER_MIC_RELEASE", token })
    // Re-trigger release check from mic_release state
    void audio
      .confirmHardwareRelease()
      .then(releasedAt => dispatch({ type: "MIC_RELEASE_SUCCEEDED", token, releasedAt }))
      .catch(err =>
        dispatch({
          type: "MIC_RELEASE_FAILED",
          token,
          error: err instanceof Error ? err.message : "Microphone release failed.",
        })
      )
  }, [audio, nextToken])

  const handleRecordFiveSeconds = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.speaker) return
    const token = nextToken()
    dispatch({ type: "REQUEST_RECORDING", token })
    setCountdownSec(5)
    setRmsLevel(0)

    let countdownTimer: ReturnType<typeof setInterval> | null = null
    try {
      const recorded = await audio.recordFiveSeconds(cur.speaker, {
        onStarted: () => {
          dispatch({ type: "RECORDER_STARTED", token })
          const startAt = Date.now()
          countdownTimer = setInterval(() => {
            const left = Math.max(0, Math.ceil((5000 - (Date.now() - startAt)) / 1000))
            setCountdownSec(left)
          }, 200)
        },
        onLevel: rms => setRmsLevel(rms),
        onEncoding: () => {
          if (countdownTimer) {
            clearInterval(countdownTimer)
            countdownTimer = null
          }
          dispatch({ type: "RECORDER_STOPPING", token })
        },
      })
      dispatch({
        type: "RECORDER_ENCODED",
        token,
        meta: recorded.meta,
        wav: recorded.wav,
      })
    } catch (err) {
      if (countdownTimer) clearInterval(countdownTimer)
      dispatch({
        type: "RECORDER_CANCELLED_OR_FAILED",
        token,
        error: err instanceof Error ? err.message : "Recording failed.",
      })
    } finally {
      if (countdownTimer) clearInterval(countdownTimer)
    }
  }, [audio, nextToken])

  const handleCancelRecording = useCallback(() => {
    const token = stateRef.current.activeRecorderToken ?? stateRef.current.opToken
    audio.teardown()
    dispatch({ type: "RECORDER_CANCELLED_OR_FAILED", token })
  }, [audio])

  const handlePlayWav = useCallback(
    (wav: Blob, sha256?: string) => {
      setIsPlayingClip(true)
      void audio.playPreview(wav, {
        onEnded: () => {
          setIsPlayingClip(false)
          if (sha256) dispatch({ type: "CLIP_PLAYBACK_ENDED", sha256 })
        },
        onError: () => {
          setIsPlayingClip(false)
        },
      })
    },
    [audio]
  )

  const handleStopWav = useCallback(() => {
    audio.stopPreview()
    setIsPlayingClip(false)
  }, [audio])

  const executeCommit = useCallback(
    async (
      token: number,
      prepared: { record: import("./domain/contracts").SessionRecord; audio: import("./domain/contracts").AudioBlobRecord | null }
    ) => {
      try {
        const res = await saveReceiptAtomically(defaultDb, prepared)
        if (res.status === "VERIFIED") {
          const linkedCaseId = res.record.payload.caseContext?.caseId
          if (linkedCaseId) {
            const nextStatus =
              res.record.kind === "ASSISTED_FOLLOWUP" ? "NEEDS_FOLLOW_UP" : "CLEARED"
            await updateWardCaseStatus(linkedCaseId, nextStatus, res.record.sessionId).catch(
              () => undefined
            )
          }
          if (res.fallbackMemory) {
            setStorageAvailable(false)
          }
          dispatch({
            type: "COMMIT_SUCCEEDED",
            token,
            record: res.record,
            audio: res.audio,
          })
          if (res.record.kind !== "ASSISTED_FOLLOWUP") {
            void audio.playCue("RECEIPT_SEALED")
          }
        } else {
          dispatch({
            type: "COMMIT_FAILED",
            token,
            error: {
              message: res.reason ?? "Readback verification failed.",
              indeterminate: true,
              conflict: false,
            },
          })
        }
      } catch (err) {
        dispatch({
          type: "COMMIT_FAILED",
          token,
          error: {
            message: err instanceof Error ? err.message : "Failed to save receipt.",
            indeterminate: false,
            conflict: err instanceof ReceiptConflictError,
          },
        })
      }
    },
    [audio]
  )

  const handleApproveAndSeal = useCallback(async () => {
    const cur = stateRef.current
    if (sealingInFlightRef.current || cur.voiceState === "committing") return
    sealingInFlightRef.current = true
    audio.stopPreview()
    setIsPlayingClip(false)
    const token = nextToken()
    const commitAt = new Date().toISOString()
    try {
      const payload = buildReceiptPayload(cur, commitAt)
      const prepared = await prepareReceiptCommit(payload, cur.draftClip?.wav ?? null)
      dispatch({ type: "APPROVE_AND_SEAL", token, prepared })
      await executeCommit(token, prepared)
    } catch (err) {
      dispatch({
        type: "COMMIT_FAILED",
        token,
        error: {
          message: err instanceof Error ? err.message : "Unable to prepare receipt.",
          indeterminate: false,
          conflict: false,
        },
      })
    } finally {
      sealingInFlightRef.current = false
    }
  }, [audio, executeCommit, nextToken])

  const handleSelectFollowUp = useCallback(
    async (followUp: FollowUp) => {
      const cur = stateRef.current
      if (sealingInFlightRef.current || cur.voiceState === "committing") return
      sealingInFlightRef.current = true
      audio.stopPreview()
      setIsPlayingClip(false)
      const token = nextToken()
      const commitAt = new Date().toISOString()
      try {
        const payload = buildReceiptPayload(cur, commitAt, followUp)
        const prepared = await prepareReceiptCommit(payload, null)
        dispatch({ type: "SELECT_ASSISTED_FOLLOWUP", token, followUp, prepared })
        await executeCommit(token, prepared)
      } catch (err) {
        dispatch({
          type: "COMMIT_FAILED",
          token,
          error: {
            message: err instanceof Error ? err.message : "Unable to prepare follow-up.",
            indeterminate: false,
            conflict: false,
          },
        })
      } finally {
        sealingInFlightRef.current = false
      }
    },
    [audio, executeCommit, nextToken]
  )

  const handleRetrySave = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.preparedCommit) return
    const token = nextToken()
    dispatch({ type: "RETRY_COMMIT", token })
    await executeCommit(token, cur.preparedCommit)
  }, [executeCommit, nextToken])

  const handleVerifyAgain = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.sealedRecord) return
    const res = await verifyStoredReceipt(cur.sealedRecord, cur.sealedAudio)
    dispatch({
      type: "REVERIFY_RECEIPT",
      verificationStatus: res.status === "NOT_FOUND" ? "FAILED" : res.status,
      verificationReason: res.status === "VERIFIED" ? null : res.reason,
    })
  }, [])

  const requestDiscard = useCallback(
    (targetFrame: "F1" | "F2", tab?: "LIVE" | "EVALUATOR") => {
      if (stateRef.current.voiceState === "committing") return
      setExitPrompt({ open: true, targetFrame, tab })
    },
    []
  )

  const confirmDiscard = useCallback(() => {
    if (sampleAbortRef.current) {
      sampleAbortRef.current.aborted = true
      sampleAbortRef.current.resolve?.()
      sampleAbortRef.current = null
      setIsSubmittingSampleAudio(false)
    }
    audio.teardown()
    audio.resetSessionBuffers()
    setLiveInterim("")
    setLiveFinals("")
    setIsPlayingClip(false)
    setHomePracticeTemplate(null)
    setInvalidPatientLinkMessage(null)
    setExitPrompt(prev => ({ ...prev, open: false }))
    if (
      typeof window !== "undefined" &&
      (exitPrompt.targetFrame === "F1" ||
        isHomePracticeLinkRef.current ||
        window.location.search.includes("mode=patient"))
    ) {
      window.history.replaceState(null, "", exitPrompt.targetFrame === "F1" ? "/" : "/console")
    }
    dispatch({
      type: "DISCARD_DRAFT",
      targetFrame: exitPrompt.targetFrame,
      tab: exitPrompt.tab,
    })
  }, [audio, exitPrompt.tab, exitPrompt.targetFrame])

  const exitHomePracticeToPublicHome = useCallback(() => {
    if (sampleAbortRef.current) {
      sampleAbortRef.current.aborted = true
      sampleAbortRef.current.resolve?.()
      sampleAbortRef.current = null
      setIsSubmittingSampleAudio(false)
    }
    audio.teardown()
    audio.resetSessionBuffers()
    setLiveInterim("")
    setLiveFinals("")
    setIsPlayingClip(false)
    setExitPrompt(prev => ({ ...prev, open: false }))
    setHomePracticeTemplate(null)
    setInvalidPatientLinkMessage(null)
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/")
    }
    const curFrame = stateRef.current.frame
    if (curFrame === "F3" || curFrame === "F4" || curFrame === "F5" || curFrame === "F6") {
      dispatch({ type: "DISCARD_DRAFT", targetFrame: "F1" })
    } else {
      dispatch({ type: "GO_HOME" })
    }
  }, [audio])

  if (hydratingRoute) {
    return (
      <div role="status" className="p-8 text-sm font-semibold text-[#07164D]">
        Verifying saved receipt…
      </div>
    )
  }

  const liveAnnouncement = summarizeLiveAnnouncement(state)

  return (
    <>
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {state.frame === "F1" && (
        <Frame1Home
          headingRef={headingRef}
          onStartLive={() => dispatch({ type: "OPEN_CONSOLE", tab: "LIVE" })}
          onStartEvaluator={() => dispatch({ type: "OPEN_CONSOLE", tab: "EVALUATOR" })}
        />
      )}

      {state.frame === "F2" && (
        <Frame2Console
          headingRef={headingRef}
          consoleTab={state.consoleTab}
          viewRole={state.viewRole}
          nurseIdDemo={state.nurseIdDemo}
          handoffTemplateId={state.handoffTemplateId}
          handoffTemplate={state.handoffTemplate}
          caseContext={state.caseContext}
          notice={state.notice}
          isHomePracticeLink={isHomePracticeLink}
          invalidPatientLinkMessage={invalidPatientLinkMessage}
          onSetTab={tab => dispatch({ type: "SET_CONSOLE_TAB", tab })}
          onSetViewRole={viewRole => dispatch({ type: "SET_VIEW_ROLE", viewRole })}
          onExitHomePractice={exitHomePracticeToPublicHome}
          onSpeakDoubt={handleSpeakDoubt}
          onCancelDoubtAudio={handleCancelDoubtAudio}
          onSetNurseIdDemo={value => dispatch({ type: "SET_NURSE_ID_DEMO", value })}
          onStartCaseInNurseDesk={(wardCase, template, notice) =>
            dispatch({
              type: "START_CASE_IN_NURSE_DESK",
              wardCase,
              template,
              notice,
              sessionId: generateSessionId(),
            })
          }
          onHandoffCaseToPatient={(wardCase, template, notice) =>
            dispatch({ type: "HANDOFF_CASE_TO_PATIENT", wardCase, template, notice })
          }
          onStartPatientHandoffRehearsal={template => {
            audio.cancelOutput()
            dispatch({
              type: "START_PATIENT_HANDOFF_REHEARSAL",
              template,
              sessionId: generateSessionId(),
            })
          }}
          onSelectTemplate={(template: Template) =>
            dispatch({
              type: "SELECT_TEMPLATE",
              template,
              sessionId: generateSessionId(),
            })
          }
          onSelectPreset={(preset: Preset, template: Template) =>
            dispatch({
              type: "SELECT_PRESET",
              preset,
              template,
              sessionId: generateSessionId(),
            })
          }
          onOpenReceipt={id => void openSavedReceiptById(id)}
          onGoHome={() => dispatch({ type: "GO_HOME" })}
        />
      )}

      {state.frame === "F3" && (
        <>
          {state.notice && (
            <div className="nurse-container pt-4">
              <div
                role="status"
                className="rounded-[var(--control-radius)] border border-[#D8E2EF] border-l-4 border-l-[#D97706] bg-[#FFFFFF] px-4 py-3 text-sm font-semibold text-[#07164D]"
              >
                {state.notice}
              </div>
            </div>
          )}
          <Frame3Prepare
            headingRef={headingRef}
            state={state}
            capabilities={capabilities}
            isHomePracticeLink={isHomePracticeLink}
            onSelectSpeaker={(speaker: SpeakerTag) =>
              dispatch({
                type: "SET_SPEAKER",
                speaker,
                sessionId: state.speaker && state.speaker !== speaker ? generateSessionId() : undefined,
              })
            }
            onSelectLocale={(locale: Locale) =>
              dispatch({
                type: "SET_LOCALE",
                locale,
                sessionId: state.locale !== locale ? generateSessionId() : undefined,
              })
            }
            onSetConsent={consented => dispatch({ type: "SET_SPEECH_CONSENT", consented })}
            onStartPractice={() => {
              audio.cancelOutput()
              dispatch({
                type: "START_PRACTICE",
                capabilities: {
                  secureContext: capabilities.secureContext,
                  speechRecognition: capabilities.speechRecognition,
                },
              })
            }}
            onNurseHelp={() => {
              audio.teardown()
              audio.resetSessionBuffers()
              dispatch({ type: "ENTER_NURSE_HELP" })
            }}
            onChooseAnotherCard={() => {
              if (state.speaker !== null || state.speechConsent) {
                requestDiscard("F2", state.originMode ?? state.consoleTab)
              } else {
                dispatch({ type: "DISCARD_DRAFT", targetFrame: "F2", tab: state.originMode ?? state.consoleTab })
              }
            }}
            onExitHomePractice={() => {
              audio.cancelOutput()
              if (state.speaker !== null || state.speechConsent) {
                requestDiscard("F1", "LIVE")
              } else {
                exitHomePracticeToPublicHome()
              }
            }}
            onSpeakDoubt={handleSpeakDoubt}
            onCancelDoubtAudio={handleCancelDoubtAudio}
          />
        </>
      )}

      {state.frame === "F4" && (
        <Frame4TeachBack
          headingRef={headingRef}
          state={state}
          hasLocalVoice={hasLocalVoice}
          isHomePracticeLink={isHomePracticeLink}
          liveInterim={liveInterim}
          liveFinals={liveFinals}
          isSubmittingSampleAudio={isSubmittingSampleAudio}
          onSpeakPrompt={txt => void handleSpeakPrompt(txt)}
          onStopPrompt={handleStopPrompt}
          onStartListening={append => void handleStartListening(append)}
          onPauseListening={handlePauseListening}
          onFinishSpeech={() => void handleFinishLiveSpeech()}
          onPrepareManualInput={handlePrepareManualInput}
          onSubmitManualTranscript={raw => handleSubmitManualSpeech("A", raw)}
          onRunSample={() => void handleRunEvaluatorSample()}
          onSkipSampleAudio={handleSkipSampleAudio}
          onAdvanceToB={() => {
            audio.cancelOutput()
            audio.resetSessionBuffers()
            setLiveInterim("")
            setLiveFinals("")
            dispatch({ type: "ADVANCE_TO_STAGE_B" })
          }}
          onStartRepair={() => {
            audio.cancelOutput()
            audio.resetSessionBuffers()
            setLiveInterim("")
            setLiveFinals("")
            dispatch({ type: "START_REPAIR" })
          }}
          onResumeAfterRepair={() => {
            audio.resetSessionBuffers()
            dispatch({ type: "RESUME_AFTER_REPAIR" })
          }}
          onNurseHelp={() => {
            audio.teardown()
            audio.resetSessionBuffers()
            dispatch({ type: "ENTER_NURSE_HELP" })
          }}
          onRequestExit={() => {
            if (isHomePracticeLink) {
              audio.cancelOutput()
              const cur = stateRef.current
              if (cur.voiceState === "a_listening") {
                audio.teardown()
                settleInterruptedAudioState()
              }
              if (
                cur.turns.length > 0 ||
                cur.repairs.length > 0 ||
                cur.pausedSegments.length > 0 ||
                cur.voiceState === "a_listening"
              ) {
                requestDiscard("F1", "LIVE")
              } else {
                exitHomePracticeToPublicHome()
              }
            } else {
              requestDiscard("F2", state.originMode ?? state.consoleTab)
            }
          }}
          onUseEvaluatorExit={() => requestDiscard("F2", "EVALUATOR")}
          onGoHome={() => {
            if (sampleAbortRef.current) {
              sampleAbortRef.current.aborted = true
              sampleAbortRef.current.resolve?.()
            }
            audio.teardown()
            audio.resetSessionBuffers()
            setLiveInterim("")
            setLiveFinals("")
            setIsPlayingClip(false)
            setExitPrompt(prev => ({ ...prev, open: false }))
            dispatch({ type: "GO_HOME" })
          }}
        />
      )}

      {state.frame === "F5" && (
        <Frame5Scenario
          headingRef={headingRef}
          state={state}
          hasLocalVoice={hasLocalVoice}
          isHomePracticeLink={isHomePracticeLink}
          liveInterim={liveInterim}
          liveFinals={liveFinals}
          isSubmittingSampleAudio={isSubmittingSampleAudio}
          countdownSec={countdownSec}
          rmsLevel={rmsLevel}
          isPlayingClip={isPlayingClip}
          onSpeakPrompt={txt => void handleSpeakPrompt(txt)}
          onStopPrompt={handleStopPrompt}
          onStartListening={append => void handleStartListening(append)}
          onPauseListening={handlePauseListening}
          onFinishSpeech={() => void handleFinishLiveSpeech()}
          onPrepareManualInput={handlePrepareManualInput}
          onSubmitManualTranscript={raw => handleSubmitManualSpeech("B", raw)}
          onRunSample={() => void handleRunEvaluatorSample()}
          onSkipSampleAudio={handleSkipSampleAudio}
          onStartRepair={() => {
            audio.cancelOutput()
            audio.resetSessionBuffers()
            setLiveInterim("")
            setLiveFinals("")
            dispatch({ type: "START_REPAIR" })
          }}
          onPrepareReminder={handlePrepareReminder}
          onRetryRelease={handleRetryRelease}
          onReviewDemo={() => {
            audio.cancelOutput()
            dispatch({ type: "REVIEW_DEMO" })
          }}
          onRecordFiveSeconds={() => void handleRecordFiveSeconds()}
          onCancelRecording={handleCancelRecording}
          onPlayClip={() =>
            state.draftClip && handlePlayWav(state.draftClip.wav, state.draftClip.meta.sha256)
          }
          onStopClip={handleStopWav}
          onRetakeClip={() => {
            handleStopWav()
            dispatch({ type: "RETAKE_CLIP" })
          }}
          onUseClip={() => {
            handleStopWav()
            dispatch({ type: "USE_CLIP" })
          }}
          onOmitClip={disposition => {
            handleStopWav()
            dispatch({ type: "OMIT_CLIP", disposition })
          }}
          onNurseHelp={() => {
            audio.teardown()
            audio.resetSessionBuffers()
            setIsPlayingClip(false)
            dispatch({ type: "ENTER_NURSE_HELP" })
          }}
          onRequestExit={() => {
            if (isHomePracticeLink) {
              audio.cancelOutput()
              handleStopWav()
              const cur = stateRef.current
              if (
                cur.voiceState === "b_listening" ||
                cur.voiceState === "mic_release" ||
                cur.voiceState === "clip_recording" ||
                cur.voiceState === "clip_encoding" ||
                (cur.voiceState === "clip_ready" && cur.activeRecorderToken !== null)
              ) {
                audio.teardown()
                settleInterruptedAudioState()
              }
              requestDiscard("F1", "LIVE")
            } else {
              requestDiscard("F2", state.originMode ?? state.consoleTab)
            }
          }}
          onUseEvaluatorExit={() => requestDiscard("F2", "EVALUATOR")}
        />
      )}

      {state.frame === "F6" && (
        <Frame6Review
          headingRef={headingRef}
          state={state}
          clinicianTakenOver={Boolean(state.sessionId && clinicianTakeoverSessionId === state.sessionId)}
          isHomePracticeLink={isHomePracticeLink}
          storageAvailable={storageAvailable}
          storageError={storageError}
          isPlayingClip={isPlayingClip}
          onClinicianTakeover={() => {
            if (state.sessionId) setClinicianTakeoverSessionId(state.sessionId)
          }}
          onRestartHomePractice={() => {
            if (!homePracticeTemplate) return
            audio.cancelOutput()
            handleStopWav()
            audio.resetSessionBuffers()
            dispatch({
              type: "RESTART_HOME_PRACTICE",
              template: homePracticeTemplate,
              sessionId: generateSessionId(),
            })
          }}
          onExitHomePractice={exitHomePracticeToPublicHome}
          onSpeakDoubt={handleSpeakDoubt}
          onCancelDoubtAudio={handleCancelDoubtAudio}
          onPlayClip={() =>
            state.draftClip && handlePlayWav(state.draftClip.wav, state.draftClip.meta.sha256)
          }
          onStopClip={handleStopWav}
          onSetCheckedAnswers={checked => dispatch({ type: "SET_CHECKED_ANSWERS", checked })}
          onSetCheckedClip={checked => dispatch({ type: "SET_CHECKED_CLIP", checked })}
          onSetDischargeType={dischargeType => dispatch({ type: "SET_DISCHARGE_TYPE", dischargeType })}
          onSetLamaRisksExplained={checked => dispatch({ type: "SET_LAMA_RISKS_EXPLAINED", checked })}
          onSetShowMeStatus={status => dispatch({ type: "SET_SHOW_ME_STATUS", status })}
          onUpdateCaseContext={patch => dispatch({ type: "UPDATE_CASE_CONTEXT", patch })}
          onApproveAndSeal={() => void handleApproveAndSeal()}
          onSelectFollowUp={fu => void handleSelectFollowUp(fu)}
          onReteach={() => {
            handleStopWav()
            audio.resetSessionBuffers()
            dispatch({ type: "START_REPAIR" })
          }}
          onNurseHelp={() => {
            handleStopWav()
            audio.resetSessionBuffers()
            dispatch({ type: "ENTER_NURSE_HELP" })
          }}
          onRetrySave={() => void handleRetrySave()}
          onReturnToReview={() => dispatch({ type: "RETURN_TO_REVIEW" })}
          onRetryStorage={() => void probeStorage()}
          onDiscardExit={() => requestDiscard("F2", state.originMode ?? state.consoleTab)}
        />
      )}

      {state.frame === "F7" && state.sealedRecord && (
        <Frame7Receipt
          headingRef={headingRef}
          state={state}
          clinicianTakenOver={Boolean(state.sessionId && clinicianTakeoverSessionId === state.sessionId)}
          isPlayingReminder={isPlayingClip}
          storageUnavailable={!storageAvailable}
          onPlayReminder={() =>
            state.sealedAudio && handlePlayWav(state.sealedAudio.wav)
          }
          onStopReminder={handleStopWav}
          onVerifyAgain={() => void handleVerifyAgain()}
          onNewRehearsal={() => {
            handleStopWav()
            dispatch({ type: "OPEN_CONSOLE", tab: "LIVE" })
          }}
          onGoHome={() => {
            handleStopWav()
            dispatch({ type: "GO_HOME" })
          }}
        />
      )}

      <ExitDraftDialog
        open={exitPrompt.open}
        onOpenChange={open => setExitPrompt(prev => ({ ...prev, open }))}
        onKeepPracticing={() => setExitPrompt(prev => ({ ...prev, open: false }))}
        onDiscard={confirmDiscard}
      />
    </>
  )
}
