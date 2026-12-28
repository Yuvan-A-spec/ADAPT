import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Brain,
  ChevronDown,
  ChevronUp,
  Cpu,
  Mic,
  MicOff,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { generateAICopilotReply } from '../utils/adaptAI';

const STUDENT_PROMPTS = [
  'Give me portal & upload links',
  'What should I do next for clearance?',
  'How much fee did I pay across all years?',
  'Show all departments & features',
];

const TEACHER_PROMPTS = [
  'Give me portal links & overview',
  'Show student login info',
  'Open deadlines & defaulters',
  'Compare Aarav and Diya',
];

function getChatStorageKeys(user) {
  const scope = `${user?.role || 'user'}_${user?.identifier || 'anon'}_${user?.department || 'all'}`;
  return {
    chat: `adapt_ai_chat_${scope}`,
    open: `adapt_ai_open_${scope}`,
    draft: `adapt_ai_draft_${scope}`,
  };
}

export default function AdaptAIWidget({
  user,
  students,
  documents,
  currentStudentProfile,
  onAction,
}) {
  const storageKeys = getChatStorageKeys(user);

  const [isOpen, setIsOpen] = useState(() => {
    try {
      return window.localStorage.getItem(storageKeys.open) === 'true';
    } catch {
      return false;
    }
  });
  const [showSettings, setShowSettings] = useState(false);
  const [input, setInput] = useState(() => {
    try {
      return window.localStorage.getItem(storageKeys.draft) || '';
    } catch {
      return '';
    }
  });
  const [isThinking, setIsThinking] = useState(false);
  const [expandedThoughts, setExpandedThoughts] = useState({});
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState(null);
  const [voiceError, setVoiceError] = useState('');

  const [aiOnline, setAiOnline] = useState(true);
  const [activeEngineLabel, setActiveEngineLabel] = useState('Online');

  const [messages, setMessages] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKeys.chat);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return [
      {
        id: 'welcome',
        sender: 'ai',
        ...generateAICopilotReply({
          query: '',
          user,
          students,
          documents,
          currentStudentProfile,
        }),
      },
    ];
  });

  const scrollRef = useRef(null);
  const msgIdRef = useRef(messages.length + 1);
  const recognitionRef = useRef(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKeys.open, String(isOpen));
    } catch {
      // ignore
    }
  }, [isOpen, storageKeys.open]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKeys.chat, JSON.stringify(messages));
    } catch {
      // ignore
    }
  }, [messages, storageKeys.chat]);

  useEffect(() => {
    try {
      if (input) {
        window.localStorage.setItem(storageKeys.draft, input);
      } else {
        window.localStorage.removeItem(storageKeys.draft);
      }
    } catch {
      // ignore
    }
  }, [input, storageKeys.draft]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        window.localStorage.removeItem('adapt_ollama_model');
        window.localStorage.removeItem('adapt_qwen_config');
      } catch {
        // ignore
      }
      try {
        const resp = await fetch('/api/ai/status');
        if (!resp.ok || cancelled) return;
        const data = await resp.json();
        if (cancelled) return;
        const availableModels = data.models || [];
        const ready = Boolean(data.ollamaRunning) && availableModels.length > 0;
        setAiOnline(ready);
        setActiveEngineLabel(ready ? 'Online' : 'Offline');
      } catch {
        // ignore status check error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isThinking, isOpen, interimTranscript, showSettings]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakMessage = (msg) => {
    if (
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      !msg?.text
    ) {
      return;
    }
    window.speechSynthesis.cancel();

    const bulletSummary =
      msg.bullets && msg.bullets.length > 0
        ? ` ${msg.bullets.slice(0, 3).join('. ')}`
        : '';
    const spokenText = `${msg.text}${bulletSummary}`.replace(/₹/g, 'rupees ');

    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.rate = 1.03;
    utterance.pitch = 1.0;
    utterance.lang = 'en-IN';
    utterance.onstart = () => setSpeakingMsgId(msg.id);
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);

    window.speechSynthesis.speak(utterance);
  };

  const quickPrompts =
    user.role === 'teacher' ? TEACHER_PROMPTS : STUDENT_PROMPTS;

  const sendQuery = async (text, shouldSpeak = voiceEnabled) => {
    const trimmed = (text || '').trim();
    if (!trimmed || isThinking) return;

    setVoiceError('');
    setShowSettings(false);
    msgIdRef.current += 1;
    const userMsg = {
      id: `u-${msgIdRef.current}`,
      sender: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsThinking(true);

    // Derive contextual quick-action buttons from current portal view
    const { actions } = generateAICopilotReply({
      query: trimmed,
      user,
      students,
      documents,
      currentStudentProfile,
    });

    let finalReply = {
      text: 'ADAPT AI is currently offline. Please try again in a moment.',
      reasoning: [],
      bullets: [],
      actions: actions || [],
      engineTag: '',
    };

    try {
      const resp = await fetch('/api/ai/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          user,
          history: nextHistory.slice(-5),
        }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data.available) {
          setAiOnline(true);
          setActiveEngineLabel('Online');
          const mergedActions = [];
          for (const act of [...(data.actions || []), ...(actions || [])]) {
            if (act?.label && !mergedActions.some((x) => x.label === act.label)) {
              mergedActions.push(act);
            }
          }
          finalReply = {
            text: data.text,
            reasoning: data.reasoning || [],
            bullets: data.bullets || [],
            actions: mergedActions.slice(0, 5),
            links: Array.isArray(data.links) ? data.links : [],
            engineTag: '',
          };
        } else {
          setAiOnline(false);
          setActiveEngineLabel('Offline');
          finalReply = {
            text: 'ADAPT AI is currently unavailable. Please try again shortly.',
            reasoning: [],
            bullets: [],
            actions: actions || [],
            engineTag: '',
          };
        }
      }
    } catch {
      setAiOnline(false);
      setActiveEngineLabel('Offline');
    }

    msgIdRef.current += 1;
    const aiMsg = {
      id: `ai-${msgIdRef.current}`,
      sender: 'ai',
      ...finalReply,
    };

    setMessages((prev) => [...prev, aiMsg]);
    setIsThinking(false);

    if (shouldSpeak) {
      speakMessage(aiMsg);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  };

  const startListening = () => {
    setVoiceError('');
    stopSpeaking();

    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setVoiceError(
        'Voice input requires Chrome, Edge, or Safari with microphone access.'
      );
      return;
    }

    if (isListening) {
      stopListening();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += transcript;
          } else {
            interim += transcript;
          }
        }
        setInterimTranscript(interim || finalText);

        if (finalText.trim()) {
          setIsListening(false);
          setInterimTranscript('');
          sendQuery(finalText.trim(), true);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript('');
        if (event.error === 'not-allowed') {
          setVoiceError('Microphone permission denied. Allow mic access in browser.');
        } else if (event.error !== 'aborted') {
          setVoiceError('Could not capture voice cleanly. Try speaking again.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start voice recognition in this browser.');
    }
  };

  const handleActionClick = (action) => {
    if (action.type === 'ask') {
      sendQuery(action.payload);
      return;
    }
    onAction(action);
  };

  const handleClearChat = () => {
    stopSpeaking();
    stopListening();
    setVoiceError('');
    setExpandedThoughts({});
    setInput('');
    msgIdRef.current += 1;
    const freshWelcome = [
      {
        id: `welcome-${msgIdRef.current}`,
        sender: 'ai',
        ...generateAICopilotReply({
          query: '',
          user,
          students,
          documents,
          currentStudentProfile,
        }),
      },
    ];
    setMessages(freshWelcome);
    try {
      window.localStorage.setItem(storageKeys.chat, JSON.stringify(freshWelcome));
      window.localStorage.removeItem(storageKeys.draft);
    } catch {
      // ignore
    }
  };

  const handleToggleVoice = () => {
    if (voiceEnabled) {
      stopSpeaking();
    }
    setVoiceEnabled((prev) => !prev);
  };

  const toggleThought = (id) => {
    setExpandedThoughts((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div className="fixed bottom-4 right-3 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end">
      {/* Copilot Drawer */}
      {isOpen && (
        <div className="mb-3 w-[calc(100vw-1.5rem)] sm:w-[420px] max-h-[78dvh] bg-white rounded-3xl border border-gray-200/90 shadow-[0_24px_60px_-15px_rgba(15,17,21,0.28)] overflow-hidden flex flex-col animate-modal">
          {/* Header */}
          <div className="bg-[#0F1115] text-white px-5 py-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-2xl bg-[#00D084] text-[#0F1115] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-display text-sm font-extrabold text-white">
                    ADAPT AI
                  </h3>
                  <span className="rounded-full bg-[#6366F1]/25 border border-[#6366F1]/40 px-2 py-0.5 text-[10px] font-bold text-indigo-200 truncate max-w-[130px]">
                    {activeEngineLabel}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 truncate">
                  {user.department || 'Smart Academic Assistant'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSettings((prev) => !prev)}
                title="AI Status"
                aria-label="AI Status"
                className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  showSettings
                    ? 'bg-[#6366F1] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-gray-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleVoice}
                title={voiceEnabled ? 'Mute Voice Replies' : 'Enable Voice Replies'}
                aria-label={
                  voiceEnabled ? 'Mute Voice Replies' : 'Enable Voice Replies'
                }
                className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  voiceEnabled
                    ? 'bg-[#00D084]/20 text-[#00D084] hover:bg-[#00D084]/30'
                    : 'bg-white/10 text-gray-400 hover:bg-white/20'
                }`}
              >
                {voiceEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear Chat"
                aria-label="Clear Chat"
                className="h-8 w-8 rounded-full bg-white/10 hover:bg-rose-500/80 text-gray-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  stopSpeaking();
                  setIsOpen(false);
                }}
                aria-label="Close ADAPT AI"
                className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* AI Status Drawer */}
          {showSettings && (
            <div className="p-4 bg-white border-b border-gray-200 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-display font-extrabold text-[#0F1115]">
                  <Cpu className="w-3.5 h-3.5 text-[#6366F1]" />
                  ADAPT AI Assistant
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    aiOnline
                      ? 'bg-[#00D084]/15 text-[#059669]'
                      : 'bg-[#F5F6F8] text-gray-600'
                  }`}
                >
                  {aiOnline ? 'Connected • Ready' : 'Offline'}
                </span>
              </div>
              <p className="text-[11px] text-gray-500 leading-snug">
                Grounded in live SQLite portal records with persistent conversation history.
              </p>
            </div>
          )}

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#F5F6F8]"
          >
            {messages.map((msg) => {
              const isThoughtExpanded = Boolean(expandedThoughts[msg.id]);
              return (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.sender === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-[#0F1115] text-white rounded-br-sm'
                        : 'bg-white border border-gray-200/80 text-[#0F1115] rounded-bl-sm shadow-xs'
                    }`}
                  >
                    {/* Collapsible Thought Process */}
                    {msg.sender === 'ai' &&
                      msg.reasoning &&
                      msg.reasoning.length > 0 && (
                        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleThought(msg.id)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#6366F1]/10 hover:bg-[#6366F1]/15 border border-[#6366F1]/25 px-2.5 py-1 text-[10px] font-bold text-[#6366F1] transition-colors cursor-pointer"
                          >
                            <Brain className="w-3 h-3" />
                            Thought through {msg.reasoning.length} steps
                            {isThoughtExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>

                          {msg.engineTag && (
                            <span className="rounded-full bg-[#F5F6F8] border border-gray-200 px-2 py-0.5 text-[10px] font-mono text-gray-500">
                              {msg.engineTag}
                            </span>
                          )}

                          {isThoughtExpanded && (
                            <div className="w-full mt-1.5 rounded-xl bg-[#F5F6F8] border border-gray-200/70 p-2.5 space-y-1 text-[11px] text-gray-600">
                              {msg.reasoning.map((step, idx) => (
                                <p key={idx} className="leading-snug">
                                  <span className="font-mono font-bold text-[#6366F1] mr-1">
                                    {idx + 1}.
                                  </span>
                                  {step}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{msg.text}</p>
                      {msg.sender === 'ai' && (
                        <button
                          type="button"
                          onClick={() =>
                            speakingMsgId === msg.id
                              ? stopSpeaking()
                              : speakMessage(msg)
                          }
                          title={
                            speakingMsgId === msg.id ? 'Stop speaking' : 'Listen'
                          }
                          aria-label={
                            speakingMsgId === msg.id ? 'Stop speaking' : 'Listen'
                          }
                          className={`shrink-0 h-6 w-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            speakingMsgId === msg.id
                              ? 'bg-rose-100 text-rose-600'
                              : 'bg-[#F5F6F8] text-gray-500 hover:bg-[#0F1115] hover:text-white'
                          }`}
                        >
                          {speakingMsgId === msg.id ? (
                            <Square className="w-2.5 h-2.5 fill-current" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>

                    {msg.bullets && msg.bullets.length > 0 && (
                      <ul className="mt-2 space-y-1.5 border-t border-gray-100 pt-2">
                        {msg.bullets.map((b, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2 text-[11px] text-gray-700"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#00D084] shrink-0" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {((msg.actions && msg.actions.length > 0) ||
                      (msg.links && msg.links.length > 0)) && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(msg.links || []).map((lnk, i) => (
                          <a
                            key={`lnk-${i}`}
                            href={lnk.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-[#6366F1]/15 hover:bg-[#6366F1] border border-[#6366F1]/35 text-[#6366F1] hover:text-white font-bold text-[11px] px-3 py-1 transition-all"
                          >
                            {lnk.label}
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        ))}
                        {(msg.actions || []).map((act, i) => (
                          <button
                            key={`act-${i}`}
                            type="button"
                            onClick={() => handleActionClick(act)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#00D084]/15 hover:bg-[#00D084] border border-[#00D084]/35 text-[#0F1115] font-bold text-[11px] px-3 py-1 transition-all cursor-pointer"
                          >
                            {act.label}
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {isListening && (
              <div className="flex justify-end">
                <div className="rounded-2xl bg-[#0F1115] text-white px-4 py-2.5 text-xs flex items-center gap-2.5 border border-[#00D084]/40">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-3 rounded-full bg-[#00D084] animate-pulse" />
                    <span className="w-1.5 h-4 rounded-full bg-[#00D084] animate-pulse" />
                    <span className="w-1.5 h-2.5 rounded-full bg-[#00D084] animate-pulse" />
                  </span>
                  <span className="text-gray-200">
                    {interimTranscript || 'Listening... speak your command'}
                  </span>
                </div>
              </div>
            )}

            {isThinking && (
              <div className="flex justify-start">
                <div
                  role="status"
                  aria-label="AI is thinking"
                  className="rounded-2xl rounded-bl-sm bg-white border border-gray-200/80 px-4 py-3 shadow-xs inline-flex items-center gap-1.5"
                >
                  <span className="thinking-dot h-2 w-2 rounded-full bg-[#6366F1]" />
                  <span
                    className="thinking-dot h-2 w-2 rounded-full bg-[#00D084]"
                    style={{ animationDelay: '0.2s' }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Voice Error Notice */}
          {voiceError && (
            <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-[11px] font-medium text-rose-700 flex items-center justify-between gap-2">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError('')}
                className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Quick Prompt Chips */}
          <div className="px-4 py-2.5 bg-white border-t border-gray-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendQuery(prompt)}
                className="shrink-0 rounded-full bg-[#F5F6F8] hover:bg-[#0F1115] hover:text-white border border-gray-200/80 px-3 py-1 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Bar with Voice Mic */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery(input);
            }}
            className="p-3 bg-white border-t border-gray-200/80 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startListening}
              title={isListening ? 'Stop Listening' : 'Speak to ADAPT AI'}
              aria-label={isListening ? 'Stop Listening' : 'Speak to ADAPT AI'}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                isListening
                  ? 'bg-rose-600 text-white animate-pulse shadow-md'
                  : 'bg-[#F5F6F8] hover:bg-[#00D084] text-[#0F1115] border border-gray-200/80'
              }`}
            >
              {isListening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? 'Listening...'
                  : user.role === 'teacher'
                  ? 'Ask ADAPT AI: compare, attendance <85%, fees...'
                  : 'Ask ADAPT AI: clearance plan, 2nd year fees...'
              }
              className="flex-1 rounded-full bg-[#F5F6F8] border border-gray-200/80 px-4 py-2.5 text-base sm:text-xs text-[#0F1115] placeholder:text-gray-400 focus:bg-white focus:border-[#0F1115] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isThinking}
              aria-label="Send message to ADAPT AI"
              className="h-9 w-9 rounded-full bg-[#0F1115] hover:bg-[#00D084] text-white hover:text-[#0F1115] disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Robot AI Launcher */}
      <button
        type="button"
        onClick={() => {
          if (isOpen) {
            stopListening();
            stopSpeaking();
          }
          setIsOpen((prev) => !prev);
        }}
        title={isOpen ? 'Close Assistant' : 'Open AI Assistant'}
        aria-label={isOpen ? 'Close Assistant' : 'Open AI Assistant'}
        className="relative h-14 w-14 rounded-full bg-[#00D084] hover:bg-[#10B981] text-[#0F1115] shadow-[0_14px_34px_-8px_rgba(0,208,132,0.55)] border border-white/30 flex items-center justify-center hover:-translate-y-0.5 transition-all cursor-pointer"
      >
        {isOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <Bot className="w-6 h-6" />
        )}
      </button>
    </div>
  );
}
