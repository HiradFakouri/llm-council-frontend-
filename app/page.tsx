'use client';

import { useState, useEffect, useRef } from 'react';

interface Message {
  id?: number;
  role: 'user' | 'ai';
  content: string;
  data?: AIResponse;
  timestamp?: string;
}

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  messages?: Message[];
}

interface AIResponse {
  type: 'analysis' | 'answer';
  format: 'card' | 'bullets' | 'plain' | 'step_by_step';
  title: string;
  content: any; // or create specific types for each format
}

interface PlainContent {
  text: string;
  disclaimer?: string;
}

interface BulletsContent {
  bullets: string[];
  learning?: string;
  disclaimer?: string;
}


const API_BASE = 'http://localhost:8000';

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  
  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load chat sessions from backend
  const loadSessions = async () => {
    try {
      const response = await fetch(`${API_BASE}/sessions`);
      const sessions = await response.json();
      console.log('Loaded sessions:', sessions);
      setChatSessions(sessions);
      
      // If there are sessions but none selected, load the first one
      if (!currentSessionId && sessions.length > 0) {
        await loadChat(sessions[0].id);
      } else if (sessions.length === 0) {
        // No sessions exist, create a new one
        console.log('No sessions found, creating new one');
        await createNewChat();
      }
    } catch (error) {
      console.error('Error loading sessions:', error);
      // Create a new session even if loading fails
      await createNewChat();
    }
  };

  // Load on mount
  useEffect(() => {
    loadSessions();
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Connect WebSocket when session changes
  useEffect(() => {
    if (!currentSessionId) return;

    console.log('Connecting WebSocket for session:', currentSessionId);

    // Close existing connection
    if (wsRef.current) {
      wsRef.current.close();
    }

    const ws = new WebSocket(`ws://localhost:8000/ws/${currentSessionId}`);
    
    ws.onopen = () => {
      console.log('WebSocket connected');
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      console.log('Received message:', event.data);
      
      try {
        const parsed = JSON.parse(event.data);
        const newMessage: Message = {
          role: 'ai',
          content: event.data,
          data: parsed,
          timestamp: new Date().toISOString()
        };
        
        setMessages(prev => [...prev, newMessage]);
        
        // Reload sessions to update counts
        loadSessions();
      } catch (e) {
        console.error('Error parsing message:', e);
        const newMessage: Message = {
          role: 'ai',
          content: event.data,
          timestamp: new Date().toISOString()
        };
        setMessages(prev => [...prev, newMessage]);
      }
      
      setIsLoading(false);
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      setIsConnected(false);
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setIsConnected(false);
    };

    wsRef.current = ws;

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [currentSessionId]);

  const createNewChat = async () => {
    const newSessionId = Date.now().toString();
    
    try {
      console.log('Creating new session:', newSessionId);
      const response = await fetch(`${API_BASE}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: newSessionId,
          title: 'New Chat'
        })
      });
      
      if (!response.ok) {
        throw new Error(`Failed to create session: ${response.status}`);
      }
      
      const newSession = await response.json();
      console.log('Session created:', newSession);
      
      setChatSessions(prev => [newSession, ...prev]);
      setCurrentSessionId(newSessionId);
      setMessages([]);
      setShowSidebar(false);
    } catch (error) {
      console.error('Error creating session:', error);
      // Fallback: create session locally
      setCurrentSessionId(newSessionId);
      setMessages([]);
      setShowSidebar(false);
    }
  };

  const loadChat = async (sessionId: string) => {
    try {
      console.log('Loading chat:', sessionId);
      const response = await fetch(`${API_BASE}/sessions/${sessionId}`);
      
      if (!response.ok) {
        throw new Error(`Failed to load session: ${response.status}`);
      }
      
      const session = await response.json();
      console.log('Loaded chat session:', session);
      
      setCurrentSessionId(sessionId);
      setMessages(session.messages || []);
      setShowSidebar(false);
    } catch (error) {
      console.error('Error loading chat:', error);
      // Fallback: just switch to the session
      setCurrentSessionId(sessionId);
      setMessages([]);
      setShowSidebar(false);
    }
  };

  const deleteChat = async (sessionId: string) => {
    try {
      await fetch(`${API_BASE}/sessions/${sessionId}`, {
        method: 'DELETE'
      });
      
      setChatSessions(prev => prev.filter(s => s.id !== sessionId));
      
      if (currentSessionId === sessionId) {
        await createNewChat();
      }
    } catch (error) {
      console.error('Error deleting chat:', error);
    }
  };

  const deleteAllChats = async () => {
    if (!confirm('Delete all chat history?')) return;
    
    try {
      await fetch(`${API_BASE}/sessions`, {
        method: 'DELETE'
      });
      
      setChatSessions([]);
      await createNewChat();
    } catch (error) {
      console.error('Error deleting all chats:', error);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!input.trim()) return;

    const messageText = input;
    setInput('');

    // Create new session if none exists
    if (!currentSessionId) {
      console.log('No session, creating one before sending');
      await createNewChat();
      
      // Wait a bit for WebSocket to connect
      setTimeout(() => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          console.log('Sending message after new session');
          wsRef.current.send(messageText);
          
          const userMessage: Message = {
            role: 'user',
            content: messageText,
            timestamp: new Date().toISOString()
          };
          setMessages(prev => [...prev, userMessage]);
          setIsLoading(true);
        } else {
          console.error('WebSocket not ready after creating session');
        }
      }, 1000);
      
      return;
    }

    if (!isConnected) {
      console.error('WebSocket not connected');
      return;
    }

    const userMessage: Message = {
      role: 'user',
      content: messageText,
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    wsRef.current?.send(messageText);
    setIsLoading(true);
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="flex h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Sidebar */}
      <div className={`${showSidebar ? 'translate-x-0' : '-translate-x-full'} fixed lg:relative lg:translate-x-0 z-40 w-72 bg-slate-900/95 backdrop-blur-xl border-r border-slate-800 transition-transform duration-300 ease-in-out flex flex-col h-full`}>
        {/* Sidebar Header */}
        <div className="p-4 border-b border-slate-800">
          <button
            onClick={createNewChat}
            className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white rounded-lg px-4 py-3 font-semibold transition-all shadow-lg flex items-center justify-center gap-2"
          >
            <span className="text-xl">+</span>
            New Chat
          </button>
        </div>

        {/* Chat History */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Chat History</h3>
          
          {chatSessions.length === 0 ? (
            <div className="text-slate-500 text-sm text-center py-8">
              No chat history yet
            </div>
          ) : (
            chatSessions.map((session) => (
              <div
                key={session.id}
                className={`group relative rounded-lg p-3 cursor-pointer transition-all ${
                  currentSessionId === session.id
                    ? 'bg-slate-800 border border-blue-500/50'
                    : 'bg-slate-800/50 hover:bg-slate-800 border border-transparent'
                }`}
                onClick={() => loadChat(session.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white truncate">{session.title}</p>
                    <p className="text-xs text-slate-400 mt-1">{formatTime(session.updated_at)}</p>
                    <p className="text-xs text-slate-500">{session.message_count} messages</p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteChat(session.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-300 transition-opacity"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Clear All */}
        {chatSessions.length > 0 && (
          <div className="p-4 border-t border-slate-800">
            <button
              onClick={deleteAllChats}
              className="w-full text-sm text-red-400 hover:text-red-300 py-2"
            >
              Clear All History
            </button>
          </div>
        )}
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="bg-slate-900/80 backdrop-blur-xl border-b border-slate-800 p-4 shadow-xl">
          <div className="max-w-5xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowSidebar(!showSidebar)}
                className="lg:hidden text-white p-2 hover:bg-slate-800 rounded-lg"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
                <span className="text-xl">📊</span>
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">llm-council</h1>
                <p className="text-xs text-slate-400">AI Assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
              <span className="text-sm text-slate-300">
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
          </div>
        </div>

        {/* Messages Container */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-5xl mx-auto space-y-6">
            {messages.length === 0 && (
              <div className="text-center text-slate-400 mt-20">
                <div className="text-6xl mb-4">💬</div>
                <h2 className="text-2xl font-semibold mb-2 text-white">Ask me about any thing</h2>
                <p className="text-slate-400">Get signals with clear reasoning</p>
                <div className="mt-8 flex flex-wrap justify-center gap-2">
                  {['Should I buy AAPL?', 'Is TSLA a good investment?', 'What about NVDA?'].map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setInput(suggestion)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm transition-colors"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index}>
                {message.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[80%] bg-gradient-to-r from-blue-600 to-blue-500 text-white rounded-2xl px-5 py-3 shadow-lg">
                      <p className="whitespace-pre-wrap break-words">{message.content}</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-start">
                    <div className="max-w-[95%] w-full">
                      {message.data ? (
                        <AIResponseRenderer data={message.data} />
                      ) : (
                        <div className="bg-slate-800 text-slate-100 rounded-2xl px-5 py-3 shadow-lg">
                          <p className="whitespace-pre-wrap break-words">{message.content}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-slate-800 text-slate-100 rounded-2xl px-5 py-3 shadow-lg">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🤖</span>
                    <div className="flex gap-1">
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Form */}
        <div className="border-t border-slate-800 bg-slate-900/80 backdrop-blur-xl p-4 shadow-2xl">
          <form onSubmit={sendMessage} className="max-w-5xl mx-auto">
            <div className="flex gap-3">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isConnected ? "Ask about any thing" : "Connecting..."}
                disabled={!isConnected && currentSessionId !== null}
                className="flex-1 bg-slate-800 text-white rounded-xl px-6 py-4 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed placeholder-slate-500"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white rounded-xl px-8 py-4 font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-xl"
              >
                Send
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Overlay for mobile sidebar */}
      {showSidebar && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setShowSidebar(false)}
        />
      )}
    </div>
  );
}

function AIResponseRenderer({ data }: { data: AIResponse }) {
  console.log('Rendering AI response:', data);
  console.log('Format:', data.format);
  
  try {
    if (data.format === 'card') {
      return <AnalysisCard data={data} />;
    } else if (data.format === 'bullets') {
      return <BulletsCard data={data} />;
    } else if (data.format === 'plain') {
      return <PlainCard data={data} />;
    } else if (data.format === 'step_by_step') {
      console.log('Rendering StepByStepCard');
      return <StepByStepCard data={data} />;
    }
    
    // Fallback for unknown format
    console.warn('Unknown format:', data.format);
    return (
      <div className="bg-slate-800 text-slate-100 rounded-2xl px-5 py-3 shadow-lg">
        <h3 className="text-lg font-semibold mb-2">{data.title}</h3>
        <pre className="whitespace-pre-wrap text-xs overflow-auto">
          {JSON.stringify(data, null, 2)}
        </pre>
      </div>
    );
  } catch (error) {
    console.error('Error rendering AI response:', error);
    return (
      <div className="bg-red-900/20 border border-red-500/50 text-red-200 rounded-2xl px-5 py-3 shadow-lg">
        <h3 className="text-lg font-semibold mb-2">Rendering Error</h3>
        <p className="text-sm">Failed to display the response. Please try again.</p>
      </div>
    );
  }
}

function AnalysisCard({ data }: { data: AIResponse }) {
  const content = data.content;
  
  const signalColors = {
    BUY: 'from-emerald-500 to-green-500',
    HOLD: 'from-yellow-500 to-orange-500',
    SELL: 'from-red-500 to-rose-500',
  };

  const signalBgColors = {
    BUY: 'bg-emerald-500/10 border-emerald-500/30',
    HOLD: 'bg-yellow-500/10 border-yellow-500/30',
    SELL: 'bg-red-500/10 border-red-500/30',
  };

  return (
    <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl overflow-hidden border border-slate-700">
      {/* Header */}
      <div className="p-6 border-b border-slate-700">
        <h3 className="text-2xl font-bold text-white mb-3">{data.title}</h3>
        <div className="flex items-center gap-4 flex-wrap">
          <div className={`px-4 py-2 rounded-lg border ${signalBgColors[content.signal as keyof typeof signalBgColors]}`}>
            <span className={`text-xl font-bold bg-gradient-to-r ${signalColors[content.signal as keyof typeof signalColors]} bg-clip-text text-transparent`}>
              {content.signal}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">Confidence:</span>
            <div className="bg-slate-700 rounded-full h-2 w-32">
              <div 
                className="bg-gradient-to-r from-blue-500 to-purple-500 h-2 rounded-full transition-all"
                style={{ width: `${content.confidence}%` }}
              />
            </div>
            <span className="text-white font-semibold">{content.confidence}%</span>
          </div>
          <div className="px-3 py-1 bg-slate-700 rounded-full">
            <span className="text-slate-300 text-sm">{content.horizon}</span>
          </div>
        </div>
      </div>

      {/* One Line Why */}
      <div className="p-6 bg-slate-800/50">
        <p className="text-lg text-slate-200 italic">"{content.oneLineWhy}"</p>
      </div>

      {/* Key Reasons */}
      <div className="p-6">
        <h4 className="text-white font-semibold mb-3 flex items-center gap-2">
          <span className="text-blue-400">⭐</span> Key Reasons
        </h4>
        <ul className="space-y-2">
          {content.keyReasons?.map((reason: string, i: number) => (
            <li key={i} className="flex gap-3 text-slate-300">
              <span className="text-blue-400 mt-1">•</span>
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Three Columns: Macro, Fundamentals, Technicals */}
      <div className="grid md:grid-cols-3 gap-4 p-6 bg-slate-800/30">
        {/* Macro */}
        <div>
          <h4 className="text-white font-semibold mb-3 flex items-center gap-2">
            <span className="text-purple-400">🌍</span> Macro
          </h4>
          <ul className="space-y-2">
            {content.macro?.map((item: string, i: number) => (
              <li key={i} className="text-sm text-slate-300 flex gap-2">
                <span className="text-purple-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Fundamentals */}
        <div>
          <h4 className="text-white font-semibold mb-3 flex items-center gap-2">
            <span className="text-cyan-400">📈</span> Fundamentals
          </h4>
          <ul className="space-y-2">
            {content.fundamentals?.map((item: string, i: number) => (
              <li key={i} className="text-sm text-slate-300 flex gap-2">
                <span className="text-cyan-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Technicals */}
        <div>
          <h4 className="text-white font-semibold mb-3 flex items-center gap-2">
            <span className="text-pink-400">📊</span> Technicals
          </h4>
          <ul className="space-y-2">
            {content.technicals?.map((item: string, i: number) => (
              <li key={i} className="text-sm text-slate-300 flex gap-2">
                <span className="text-pink-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Risks */}
      <div className="p-6 bg-red-500/5 border-t border-red-500/20">
        <h4 className="text-white font-semibold mb-3 flex items-center gap-2">
          <span className="text-red-400">⚠️</span> Risks
        </h4>
        <ul className="space-y-2">
          {content.risks?.map((risk: string, i: number) => (
            <li key={i} className="text-sm text-slate-300 flex gap-2">
              <span className="text-red-400">•</span>
              <span>{risk}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Learning */}
      <div className="p-6 bg-blue-500/5 border-t border-blue-500/20">
        <h4 className="text-white font-semibold mb-2 flex items-center gap-2">
          <span className="text-blue-400">💡</span> Learning
        </h4>
        <p className="text-sm text-slate-300">{content.learning}</p>
      </div>

      {/* Disclaimer */}
      <div className="p-4 bg-slate-900 border-t border-slate-700">
        <p className="text-xs text-slate-500 italic">{content.disclaimer}</p>
      </div>
    </div>
  );
}

function BulletsCard({ data }: { data: AIResponse }) {
  const content = data.content;
  
  return (
    <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-xl overflow-hidden border border-slate-700 p-6">
      <h3 className="text-xl font-bold text-white mb-4">{data.title}</h3>
      <ul className="space-y-3">
        {content.bullets?.map((bullet: string, i: number) => (
          <li key={i} className="flex gap-3 text-slate-300">
            <span className="text-blue-400 mt-1">•</span>
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
      {content.learning && (
        <div className="mt-6 p-4 bg-blue-500/5 border border-blue-500/20 rounded-lg">
          <p className="text-sm text-slate-300"><strong className="text-blue-400">💡 Learning:</strong> {content.learning}</p>
        </div>
      )}
      <p className="text-xs text-slate-500 italic mt-4">{content.disclaimer}</p>
    </div>
  );
}

function PlainCard({ data }: { data: AIResponse }) {
  const content = data.content as PlainContent;
  
  return (
    <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-xl overflow-hidden border border-slate-700 p-6">
      <h3 className="text-xl font-bold text-white mb-4">{data.title}</h3>
      <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">
        {content.text || 'No content available'}
      </p>
      {content.disclaimer && (
        <p className="text-xs text-slate-500 italic mt-4">{content.disclaimer}</p>
      )}
    </div>
  );
}

function StepByStepCard({ data }: { data: AIResponse }) {
  const content = data.content;
  
  return (
    <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl overflow-hidden border border-slate-700">
      <div className="p-6 border-b border-slate-700">
        <h3 className="text-2xl font-bold text-white">{data.title}</h3>
      </div>

      {/* Steps */}
      <div className="p-6 space-y-4">
        {content.steps?.map((step: any, i: number) => (
          <div key={i} className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold">
              {i + 1}
            </div>
            <div className="flex-1">
              <h4 className="text-white font-semibold mb-2">{step.label}</h4>
              <p className="text-slate-300 text-sm leading-relaxed">{step.text}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Summary */}
      {content.summary && (
        <div className="p-6 bg-slate-800/50 border-t border-slate-700">
          <h4 className="text-white font-semibold mb-2">📝 Summary</h4>
          <p className="text-slate-300 text-sm">{content.summary}</p>
        </div>
      )}

      {/* Learning */}
      {content.learning && (
        <div className="p-6 bg-blue-500/5 border-t border-blue-500/20">
          <h4 className="text-white font-semibold mb-2 flex items-center gap-2">
            <span className="text-blue-400">💡</span> Learning
          </h4>
          <p className="text-sm text-slate-300">{content.learning}</p>
        </div>
      )}

      {/* Disclaimer */}
      <div className="p-4 bg-slate-900 border-t border-slate-700">
        <p className="text-xs text-slate-500 italic">{content.disclaimer}</p>
      </div>
    </div>
  );
}